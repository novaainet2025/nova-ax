/**
 * Nova-AX ↔ NCO 상호 인증 브릿지
 *
 * HMAC-SHA256 서명 기반 요청 검증:
 * - AX → NCO: X-AX-Signature + X-AX-Timestamp 헤더
 * - NCO → AX: X-NCO-Signature + X-NCO-Timestamp 헤더
 *
 * Replay attack 방지: 타임스탬프 ±30초 이내만 허용
 */

import crypto from "crypto";

const NCO_RESPONSE_FRESHNESS_MS = 5 * 60_000;

export interface AuthConfig {
  /** 공유 시크릿 (양측 동일) */
  sharedSecret: string;
  /** 타임스탬프 허용 오차 (ms) - 기본 30초 */
  timestampTolerance: number;
  /** 서비스 식별자 */
  serviceId: "nova-ax" | "nco";
}

export class AuthBridge {
  private readonly secret: string;
  private readonly tolerance: number;
  private readonly serviceId: string;
  private readonly nonceCache = new Map<string, number>();
  private nonceCleanupInterval: ReturnType<typeof setInterval>;

  constructor(config: AuthConfig) {
    this.secret = config.sharedSecret;
    this.tolerance = config.timestampTolerance;
    this.serviceId = config.serviceId;

    // 5분마다 오래된 nonce 정리.
    // unref 로 이벤트 루프를 붙잡지 않게 한다. 정리 타이머 하나 때문에 프로세스가
    // 종료하지 못하면 안 된다 — logger 의 correlation 타이머가 같은 이유로 종료를
    // 5분 지연시켰다. 서버는 종료 시 stop() 으로 명시적으로 걷어낸다.
    this.nonceCleanupInterval = setInterval(() => {
      this.pruneNonceCache(Date.now());
    }, 60_000);
    this.nonceCleanupInterval.unref?.();
  }

  /**
   * 요청에 서명을 생성
   * signature = HMAC-SHA256(secret, method + path + timestamp + body)
   */
  sign(method: string, path: string, body?: string): { signature: string; timestamp: string; nonce: string } {
    const timestamp = Date.now().toString();
    const nonce = crypto.randomBytes(8).toString("hex");
    const payload = `${method.toUpperCase()}:${path}:${timestamp}:${nonce}:${body || ""}`;
    const signature = crypto.createHmac("sha256", this.secret).update(payload).digest("hex");
    return { signature, timestamp, nonce };
  }

  /**
   * 수신된 요청의 서명을 검증
   */
  verify(method: string, path: string, signature: string, timestamp: string, nonce: string, body?: string): { valid: boolean; error?: string } {
    // 1. 타임스탬프 검증 (replay attack 방지)
    const now = Date.now();
    const reqTime = parseInt(timestamp, 10);
    if (isNaN(reqTime) || Math.abs(now - reqTime) > this.tolerance) {
      return { valid: false, error: `Timestamp expired (drift: ${Math.abs(now - reqTime)}ms, tolerance: ${this.tolerance}ms)` };
    }

    // 2. Nonce 중복 검사 (replay)
    this.pruneNonceCache(now);
    const requestNonceKey = `request:${nonce}`;
    if ((this.nonceCache.get(requestNonceKey) ?? 0) > now) {
      return { valid: false, error: "Duplicate nonce (replay detected)" };
    }

    // 3. HMAC 검증
    // 서명은 인증되지 않은 입력이다. 인코딩을 먼저 검사한다 — timingSafeEqual 은
    // 길이가 다르면 false 를 주는 게 아니라 RangeError 를 던진다. 검사 없이 넘기면
    // 잘못된 서명 하나가 검증 실패가 아니라 예외로 번진다(실측: "abcd"·"zzzz"·""
    // 모두 RangeError). verifyNcoResponse 는 이 가드를 갖고 있었는데 여기만 없었다.
    if (!/^[a-f0-9]{64}$/i.test(signature)) {
      return { valid: false, error: "Invalid signature encoding" };
    }
    const payload = `${method.toUpperCase()}:${path}:${timestamp}:${nonce}:${body || ""}`;
    const expected = crypto.createHmac("sha256", this.secret).update(payload).digest("hex");

    if (!crypto.timingSafeEqual(new Uint8Array(Buffer.from(signature, "hex")), new Uint8Array(Buffer.from(expected, "hex")))) {
      return { valid: false, error: "Invalid signature" };
    }

    this.nonceCache.set(requestNonceKey, reqTime + this.tolerance);
    return { valid: true };
  }

  /**
   * Fastify 요청 헤더에서 인증 정보 추출 + 검증
   */
  verifyRequest(req: { method: string; url: string; headers: Record<string, string | undefined>; body?: any }): { valid: boolean; error?: string } {
    const prefix = this.serviceId === "nova-ax" ? "x-nco" : "x-ax";
    const signature = req.headers[`${prefix}-signature`];
    const timestamp = req.headers[`${prefix}-timestamp`];
    const nonce = req.headers[`${prefix}-nonce`];

    if (!signature || !timestamp || !nonce) {
      return { valid: false, error: `Missing auth headers (${prefix}-signature/timestamp/nonce)` };
    }

    const body = req.body ? (typeof req.body === "string" ? req.body : JSON.stringify(req.body)) : "";
    return this.verify(req.method, req.url, signature, timestamp, nonce, body);
  }

  /**
   * fetch 요청에 서명 헤더 추가
   */
  signHeaders(method: string, path: string, body?: string): Record<string, string> {
    const prefix = this.serviceId === "nova-ax" ? "x-ax" : "x-nco";
    const { signature, timestamp, nonce } = this.sign(method, path, body);
    return {
      [`${prefix}-signature`]: signature,
      [`${prefix}-timestamp`]: timestamp,
      [`${prefix}-nonce`]: nonce,
      [`${prefix}-service`]: this.serviceId,
    };
  }

  /**
   * Verify an NCO response before Nova-AX attributes and signs its body as NCO
   * evidence. The MAC binds the originating request path (including query),
   * HTTP status, freshness nonce, and exact raw response body digest.
   */
  verifyNcoResponse(input: {
    method: string;
    path: string;
    status: number;
    headers: Headers;
    rawBody: string;
  }): { valid: boolean; error?: string } {
    const signature = input.headers.get("x-nco-response-signature") || "";
    const timestamp = input.headers.get("x-nco-response-timestamp") || "";
    const nonce = input.headers.get("x-nco-response-nonce") || "";
    const service = input.headers.get("x-nco-service") || "";
    if (!signature || !timestamp || !nonce || service !== "nco") {
      return { valid: false, error: "Missing or invalid NCO response authentication headers" };
    }
    if (!/^[a-f0-9]{64}$/i.test(signature)) {
      return { valid: false, error: "Invalid NCO response signature encoding" };
    }
    const responseTime = Number(timestamp);
    const drift = Math.abs(Date.now() - responseTime);
    if (!Number.isFinite(responseTime) || drift > NCO_RESPONSE_FRESHNESS_MS) {
      return { valid: false, error: `NCO response timestamp expired (drift: ${drift}ms)` };
    }
    this.pruneNonceCache(Date.now());
    const responseNonceKey = `response:${nonce}`;
    if ((this.nonceCache.get(responseNonceKey) ?? 0) > Date.now()) {
      return { valid: false, error: "Duplicate NCO response nonce (replay detected)" };
    }
    const bodyDigest = crypto.createHash("sha256").update(input.rawBody).digest("hex");
    const payload = [
      input.method.toUpperCase(),
      input.path,
      String(input.status),
      timestamp,
      nonce,
      bodyDigest,
    ].join(":");
    const expected = crypto.createHmac("sha256", this.secret).update(payload).digest("hex");
    const signatureBytes = Buffer.from(signature, "hex");
    const expectedBytes = Buffer.from(expected, "hex");
    if (
      signatureBytes.length !== expectedBytes.length
      || !crypto.timingSafeEqual(new Uint8Array(signatureBytes), new Uint8Array(expectedBytes))
    ) {
      return { valid: false, error: "Invalid NCO response signature" };
    }
    this.nonceCache.set(responseNonceKey, responseTime + NCO_RESPONSE_FRESHNESS_MS);
    return { valid: true };
  }

  private pruneNonceCache(now: number): void {
    for (const [nonce, expiresAt] of this.nonceCache) {
      if (expiresAt <= now) this.nonceCache.delete(nonce);
    }
  }

  stop() {
    clearInterval(this.nonceCleanupInterval);
  }
}
