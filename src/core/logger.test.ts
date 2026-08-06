import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { Logger } from "./logger.js";

/**
 * 로거는 인메모리 버퍼라 실제 동작을 검증할 수 있다. 여기서 지키는 것은
 * 레벨 게이트, 버퍼 상한, 그리고 correlation 이 요청 경계를 넘어 새지 않는 것이다.
 * 콘솔 출력은 warn 이상만 나므로 테스트 중 표준 출력이 오염되지 않는다.
 */
describe("Logger", () => {
  test("minLevel 아래는 버퍼에도 남지 않는다", () => {
    const logger = new Logger("test", "warn");
    logger.log("debug", "m", "버려짐");
    logger.log("info", "m", "버려짐");
    logger.log("warn", "m", "남음");
    assert.equal(logger.getStats().totalLogs, 1);
    assert.deepEqual(logger.getRecent().map(e => e.level), ["warn"]);
  });

  test("버퍼는 상한을 넘으면 오래된 것부터 버린다", () => {
    const logger = new Logger("test", "debug");
    // 상한(1000)을 넘겨도 프로세스 메모리가 무한히 늘면 안 된다.
    for (let i = 0; i < 1_050; i++) logger.log("debug", "m", `entry-${i}`);
    const stats = logger.getStats();
    assert.ok(stats.totalLogs <= 1_000, `buffer must stay bounded, got ${stats.totalLogs}`);
    // 남은 것은 최신 쪽이어야 한다.
    assert.equal(logger.getRecent(1)[0].message, "entry-1049");
  });

  test("조회는 레벨·모듈로 좁혀지고 limit 은 최신 기준이다", () => {
    const logger = new Logger("test", "debug");
    logger.log("info", "alpha", "a1");
    logger.log("error", "alpha", "a2");
    logger.log("info", "beta", "b1");

    assert.deepEqual(logger.getRecent(50, "error").map(e => e.message), ["a2"]);
    assert.deepEqual(logger.getRecent(50, undefined, "alpha").map(e => e.message), ["a1", "a2"]);
    assert.deepEqual(logger.getRecent(1).map(e => e.message), ["b1"]);
    assert.deepEqual(logger.getRecent(50, "info", "beta").map(e => e.message), ["b1"]);
  });

  test("레벨별 집계가 실제 기록과 일치한다", () => {
    const logger = new Logger("test", "debug");
    logger.log("debug", "m", "d");
    logger.log("info", "m", "i");
    logger.log("warn", "m", "w");
    logger.log("error", "m", "e");
    logger.log("fatal", "m", "f");
    assert.deepEqual(logger.getStats().byLevel, {
      debug: 1, info: 1, warn: 1, error: 1, fatal: 1,
    });
  });

  test("correlation 은 요청 id 로만 조회되고 서로 섞이지 않는다", () => {
    const logger = new Logger("test", "debug");
    const first = logger.createCorrelationId();
    const second = logger.createCorrelationId();
    assert.notEqual(first, second, "correlation ids must be unique");

    logger.bindCorrelation("req-1", first);
    logger.bindCorrelation("req-2", second);
    assert.equal(logger.getCorrelation("req-1"), first);
    assert.equal(logger.getCorrelation("req-2"), second);
    assert.equal(logger.getCorrelation("req-unknown"), undefined);
    assert.equal(logger.getStats().activeCorrelations, 2);
  });

  test("correlation 바인딩이 이벤트 루프를 붙잡지 않는다", () => {
    // 예전에는 바인딩마다 unref 없는 setTimeout(300_000) 을 걸어, 요청 하나가
    // 프로세스 종료를 5분 지연시키고 타이머가 계속 쌓였다. 이 테스트 파일 자체가
    // 60초 타임아웃에 걸렸던 것이 그 증상이다.
    const before = (process as any)._getActiveHandles().length;
    const logger = new Logger("test", "debug");
    for (let i = 0; i < 50; i++) logger.bindCorrelation(`req-${i}`, `cor-${i}`);
    assert.equal(logger.getStats().activeCorrelations, 50);
    assert.equal(
      (process as any)._getActiveHandles().length,
      before,
      "binding must not create timers that keep the loop alive",
    );
  });

  test("만료된 correlation 은 타이머 없이 정리된다", () => {
    const logger = new Logger("test", "debug");
    logger.bindCorrelation("req-old", "cor-old");
    // TTL 을 지난 것처럼 시계를 밀어 만료 경로를 결정론적으로 태운다.
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 300_001;
      assert.equal(logger.getCorrelation("req-old"), undefined);
      // 새 바인딩 시점의 스윕이 만료분을 걷어낸다.
      logger.bindCorrelation("req-new", "cor-new");
      assert.equal(logger.getStats().activeCorrelations, 1);
    } finally {
      Date.now = realNow;
    }
    assert.equal(logger.getCorrelation("req-new"), "cor-new");
  });

  test("child 로거는 모듈명을 붙여 부모 버퍼에 기록한다", () => {
    const logger = new Logger("test", "debug");
    const child = logger.child("verification");
    child.debug("d");
    child.info("i");
    child.warn("w");
    child.error("e");
    child.fatal("f");
    const entries = logger.getRecent(50, undefined, "verification");
    assert.equal(entries.length, 5);
    assert.deepEqual(entries.map(e => e.level), ["debug", "info", "warn", "error", "fatal"]);
    // 부모의 service 이름이 유지돼야 로그 수집기가 출처를 구분한다.
    assert.ok(entries.every(e => e.service === "test"));
  });

  test("기록에는 correlation 과 data 가 보존된다", () => {
    const logger = new Logger("test", "debug");
    logger.log("info", "m", "with-context", { taskId: "task_1" }, "cor-123");
    const [entry] = logger.getRecent(1);
    assert.equal(entry.correlationId, "cor-123");
    assert.deepEqual(entry.data, { taskId: "task_1" });
    assert.ok(Date.parse(entry.timestamp) > 0);
  });
});
