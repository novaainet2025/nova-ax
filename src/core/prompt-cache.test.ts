import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { PromptCacheManager } from "./prompt-cache.js";

/**
 * 캐시는 틀려도 조용히 지나간다 — 잘못된 히트는 옛 응답을 새 요청에 돌려주고,
 * 잘못된 미스는 비용만 늘린다. 키 동일성·TTL·퇴출·집계를 고정한다.
 */
describe("PromptCacheManager", () => {
  test("키는 도구 순서에 무관하고 내용이 다르면 갈린다", () => {
    const cache = new PromptCacheManager();
    const a = cache.computeKey("sys", ["b", "a"], "msg");
    const b = cache.computeKey("sys", ["a", "b"], "msg");
    assert.equal(a, b, "tool order must not split the cache");

    assert.notEqual(a, cache.computeKey("other", ["a", "b"], "msg"));
    assert.notEqual(a, cache.computeKey("sys", ["a", "c"], "msg"));
    assert.notEqual(a, cache.computeKey("sys", ["a", "b"], "other"));
  });

  // Array.sort 는 제자리 정렬이다. 사본 없이 부르면 키 계산이 호출자의 도구 목록을
  // 바꿔 놓는다 — 순서에 의미를 두는 호출자에게는 조용한 오염이다.
  test("키 계산이 호출자의 도구 배열을 건드리지 않는다", () => {
    const cache = new PromptCacheManager();
    const tools = ["zeta", "alpha", "mid"];
    cache.computeKey("sys", tools, "msg");
    assert.deepEqual(tools, ["zeta", "alpha", "mid"]);
  });

  test("저장한 응답은 그대로 돌아오고 히트가 집계된다", () => {
    const cache = new PromptCacheManager();
    cache.set("k", "response-body", 120);
    assert.equal(cache.get("k"), "response-body");
    const metrics = cache.getMetrics();
    assert.equal(metrics.size, 1);
    assert.equal(metrics.hits, 1);
    assert.equal(metrics.savedTokens, 120);
  });

  test("TTL 이 지난 엔트리는 미스로 처리하고 즉시 버린다", () => {
    const cache = new PromptCacheManager(100, 50);
    cache.set("k", "stale", 10);
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 1_000;
      assert.equal(cache.get("k"), null);
    } finally { Date.now = realNow; }
    // 만료 조회가 엔트리를 남겨두면 size 가 계속 부풀어 LRU 판단이 틀어진다.
    assert.equal(cache.getMetrics().size, 0);
  });

  test("없는 키는 미스로 집계된다", () => {
    const cache = new PromptCacheManager();
    assert.equal(cache.get("ghost"), null);
    const metrics = cache.getMetrics();
    assert.equal(metrics.misses, 1);
    assert.equal(metrics.hits, 0);
    assert.equal(metrics.hitRate, 0);
  });

  test("상한을 넘으면 가장 오래된 것부터 퇴출한다", () => {
    const cache = new PromptCacheManager(2, 300_000);
    const realNow = Date.now;
    try {
      let clock = realNow();
      Date.now = () => clock;
      cache.set("oldest", "1", 1); clock += 10;
      cache.set("middle", "2", 1); clock += 10;
      cache.set("newest", "3", 1);
    } finally { Date.now = realNow; }
    assert.equal(cache.getMetrics().size, 2);
    assert.equal(cache.get("oldest"), null, "oldest entry must be evicted first");
    assert.equal(cache.get("newest"), "3");
  });

  test("hitRate 는 히트와 미스의 비율이다", () => {
    const cache = new PromptCacheManager();
    cache.set("k", "v", 5);
    cache.get("k");
    cache.get("k");
    cache.get("miss");
    const metrics = cache.getMetrics();
    assert.equal(metrics.hits, 2);
    assert.equal(metrics.misses, 1);
    assert.ok(Math.abs(metrics.hitRate - 2 / 3) < 1e-9);
  });

  test("전체 무효화는 엔트리를 비운다", () => {
    const cache = new PromptCacheManager();
    cache.set("a", "1", 1);
    cache.set("b", "2", 1);
    cache.invalidateAll();
    assert.equal(cache.getMetrics().size, 0);
    assert.equal(cache.get("a"), null);
  });
});
