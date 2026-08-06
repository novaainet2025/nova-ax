import test, { describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { AuthBridge } from "./auth-bridge.js";

const SECRET = "shared-secret-for-auth-bridge-tests";

function bridge(serviceId: "nova-ax" | "nco" = "nova-ax", tolerance = 30_000) {
  return new AuthBridge({ sharedSecret: SECRET, timestampTolerance: tolerance, serviceId });
}

/**
 * 이 계층은 NCO 와의 상호 인증 경계다. 검증 결과가 잘못되면 위조된 응답이
 * 감사 증거로 들어오거나, 정상 요청이 막힌다. 서명·재전송·인코딩 세 축을 고정한다.
 */
describe("AuthBridge", () => {
  test("자기 서명은 자기 검증을 통과한다", () => {
    const ax = bridge();
    try {
      const { signature, timestamp, nonce } = ax.sign("POST", "/api/task", "{\"a\":1}");
      assert.deepEqual(ax.verify("POST", "/api/task", signature, timestamp, nonce, "{\"a\":1}"), { valid: true });
    } finally { ax.stop(); }
  });

  test("서명은 메서드·경로·본문에 묶인다 — 하나만 바뀌어도 거부", () => {
    const ax = bridge();
    try {
      const { signature, timestamp, nonce } = ax.sign("POST", "/api/task", "body");
      // nonce 를 매번 새로 줘야 replay 가 아니라 서명 불일치로 갈린다.
      assert.equal(ax.verify("GET", "/api/task", signature, timestamp, `${nonce}-m`, "body").valid, false);
      assert.equal(ax.verify("POST", "/api/other", signature, timestamp, `${nonce}-p`, "body").valid, false);
      assert.equal(ax.verify("POST", "/api/task", signature, timestamp, `${nonce}-b`, "tampered").valid, false);
    } finally { ax.stop(); }
  });

  test("같은 nonce 재사용은 재전송으로 거부한다", () => {
    const ax = bridge();
    try {
      const { signature, timestamp, nonce } = ax.sign("POST", "/api/task", "b");
      assert.equal(ax.verify("POST", "/api/task", signature, timestamp, nonce, "b").valid, true);
      const replay = ax.verify("POST", "/api/task", signature, timestamp, nonce, "b");
      assert.equal(replay.valid, false);
      assert.match(replay.error!, /Duplicate nonce/);
    } finally { ax.stop(); }
  });

  test("허용 오차를 벗어난 타임스탬프는 거부한다", () => {
    const ax = bridge("nova-ax", 1_000);
    try {
      const stale = String(Date.now() - 60_000);
      const result = ax.verify("GET", "/x", "a".repeat(64), stale, "n", "");
      assert.equal(result.valid, false);
      assert.match(result.error!, /Timestamp expired/);
      assert.equal(ax.verify("GET", "/x", "a".repeat(64), "not-a-number", "n2", "").valid, false);
    } finally { ax.stop(); }
  });

  // 서명은 인증되지 않은 입력이다. timingSafeEqual 은 길이가 다르면 false 가 아니라
  // RangeError 를 던지므로, 인코딩 검사가 없으면 잘못된 서명 하나가 검증 실패가
  // 아니라 예외로 번진다. 실측: "abcd" · "zzzz" · "" 모두 RangeError 였다.
  test("잘못된 서명 인코딩은 예외가 아니라 거부로 처리한다", () => {
    const ax = bridge();
    try {
      const timestamp = String(Date.now());
      for (const bad of ["abcd", "zzzz", "", "a".repeat(63), "a".repeat(65), "g".repeat(64)]) {
        const result = ax.verify("GET", "/x", bad, timestamp, `n-${bad.length}-${bad[0] ?? "e"}`, "");
        assert.equal(result.valid, false, `signature ${JSON.stringify(bad)} must be rejected, not thrown`);
      }
    } finally { ax.stop(); }
  });

  test("헤더가 빠지면 검증 이전에 거부한다", () => {
    const ax = bridge();
    try {
      const result = ax.verifyRequest({ method: "GET", url: "/x", headers: {} });
      assert.equal(result.valid, false);
      assert.match(result.error!, /Missing auth headers/);
    } finally { ax.stop(); }
  });

  test("signHeaders 가 만든 헤더는 상대 서비스가 그대로 검증한다", () => {
    const ax = bridge("nova-ax");
    const nco = bridge("nco");
    try {
      // AX 가 x-ax-* 로 서명하고, NCO 쪽 브릿지가 그 접두사를 읽어 검증한다.
      const headers = ax.signHeaders("POST", "/api/task", "payload");
      assert.equal(headers["x-ax-service"], "nova-ax");
      const result = nco.verifyRequest({
        method: "POST", url: "/api/task", headers, body: "payload",
      });
      assert.deepEqual(result, { valid: true });
    } finally { ax.stop(); nco.stop(); }
  });

  test("NCO 응답 검증은 상태·본문·서비스 헤더에 묶인다", () => {
    const ax = bridge();
    try {
      const rawBody = JSON.stringify({ ok: true });
      const timestamp = String(Date.now());
      const nonce = "resp-1";
      const digest = crypto.createHash("sha256").update(rawBody).digest("hex");
      const sign = (status: number) => crypto.createHmac("sha256", SECRET)
        .update(["GET", "/api/x", String(status), timestamp, nonce, digest].join(":"))
        .digest("hex");

      const headers = new Headers({
        "x-nco-response-signature": sign(200),
        "x-nco-response-timestamp": timestamp,
        "x-nco-response-nonce": nonce,
        "x-nco-service": "nco",
      });
      assert.deepEqual(
        ax.verifyNcoResponse({ method: "GET", path: "/api/x", status: 200, headers, rawBody }),
        { valid: true },
      );

      // 상태코드가 바뀌면 같은 서명이 통과하면 안 된다 — 200 서명을 409 에 못 쓴다.
      const reused = new Headers({
        "x-nco-response-signature": sign(200),
        "x-nco-response-timestamp": timestamp,
        "x-nco-response-nonce": "resp-2",
        "x-nco-service": "nco",
      });
      assert.equal(
        ax.verifyNcoResponse({ method: "GET", path: "/api/x", status: 409, headers: reused, rawBody }).valid,
        false,
      );
    } finally { ax.stop(); }
  });

  test("NCO 서비스 헤더가 없거나 다르면 거부한다", () => {
    const ax = bridge();
    try {
      const headers = new Headers({
        "x-nco-response-signature": "a".repeat(64),
        "x-nco-response-timestamp": String(Date.now()),
        "x-nco-response-nonce": "n",
        "x-nco-service": "impostor",
      });
      const result = ax.verifyNcoResponse({ method: "GET", path: "/x", status: 200, headers, rawBody: "" });
      assert.equal(result.valid, false);
      assert.match(result.error!, /Missing or invalid NCO response authentication headers/);
    } finally { ax.stop(); }
  });

  test("nonce 정리 타이머가 이벤트 루프를 붙잡지 않는다", () => {
    const before = (process as any)._getActiveHandles().length;
    const bridges = Array.from({ length: 5 }, () => bridge());
    try {
      assert.equal(
        (process as any)._getActiveHandles().length,
        before,
        "unref'd cleanup timers must not keep the process alive",
      );
    } finally { for (const b of bridges) b.stop(); }
  });
});
