import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { CredentialPool } from "./credential-pool.js";

/**
 * 자격증명 풀은 순수 인메모리라 스모크가 아니라 실제 동작을 검증할 수 있다.
 * 여기서 지키는 것은 두 가지다 — 소진된 키를 다시 내주지 않는 것, 그리고 키가
 * 어떤 경로로도 평문 노출되지 않는 것.
 */
describe("CredentialPool", () => {
  test("fill-first 는 우선순위가 높은 키를 먼저 쓴다", () => {
    const pool = new CredentialPool();
    pool.addCredential("openai", "sk-low-0001", 1);
    pool.addCredential("openai", "sk-high-0002", 9);
    assert.equal(pool.acquire("openai"), "sk-high-0002");
  });

  test("round-robin 은 순환하고 least-used 는 최소 사용분을 고른다", () => {
    const rr = new CredentialPool();
    rr.addCredential("nco", "key-a-0001", 0, "round-robin");
    rr.addCredential("nco", "key-b-0002", 0, "round-robin");
    const first = rr.acquire("nco");
    const second = rr.acquire("nco");
    assert.notEqual(first, second, "round-robin must not repeat the same key back to back");

    const lu = new CredentialPool();
    lu.addCredential("nco", "key-c-0003", 0, "least-used");
    lu.addCredential("nco", "key-d-0004", 0, "least-used");
    const picked = lu.acquire("nco")!;
    // 한 번 쓴 키는 다음 차례에서 밀린다.
    assert.notEqual(lu.acquire("nco"), picked);
  });

  test("소진된 키는 쿨다운 동안 절대 재발급되지 않는다", () => {
    const pool = new CredentialPool();
    pool.addCredential("anthropic", "sk-only-0001");
    const key = pool.acquire("anthropic")!;
    pool.markExhausted("anthropic", key, 429);
    // 429 는 1시간 쿨다운이다. 그동안 이 provider 는 내줄 키가 없다.
    assert.equal(pool.acquire("anthropic"), null);
    assert.deepEqual(pool.getStats("anthropic"), { total: 1, available: 0, exhausted: 1 });
    // 쿨다운이 안 지났으므로 recover 는 아무것도 되살리지 않는다.
    assert.equal(pool.recover("anthropic"), 0);
  });

  test("등록되지 않은 provider 는 null 을 주고 통계는 0 이다", () => {
    const pool = new CredentialPool();
    assert.equal(pool.acquire("unknown"), null);
    assert.deepEqual(pool.getStats("unknown"), { total: 0, available: 0, exhausted: 0 });
    assert.equal(pool.recover("unknown"), 0);
    // 없는 키를 소진 처리해도 터지지 않는다.
    pool.markExhausted("unknown", "nope", 401);
  });

  test("키는 어떤 보고 경로로도 평문으로 새지 않는다", () => {
    const secret = "sk-supersecret-abcdef123456";
    const pool = new CredentialPool();
    pool.addCredential("openai", secret);
    pool.markExhausted("openai", secret, 401);

    const all = pool.getAllStats();
    const serialized = JSON.stringify(all);
    assert.ok(!serialized.includes(secret), "getAllStats must never expose a raw key");
    // 마스킹은 앞뒤 4자만 남긴다 — 어느 키인지 식별은 되되 재사용은 불가하다.
    assert.ok(all.openai.keys[0].startsWith("sk-s"));
    assert.ok(all.openai.keys[0].endsWith("3456"));
    assert.ok(all.openai.keys[0].includes("****"));
  });

  test("짧은 키도 마스킹된다 — 길이로 예외를 만들지 않는다", () => {
    const pool = new CredentialPool();
    pool.addCredential("tiny", "abc");
    assert.equal(pool.getAllStats().tiny.keys[0], "****");
  });
});
