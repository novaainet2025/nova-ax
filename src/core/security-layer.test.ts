import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { SecurityLayer } from "./security-layer.js";

/**
 * 보안 판정은 조용히 뒤집히는 부류다 — 거부해야 할 것을 통과시켜도 예외가 나지
 * 않고 호출부가 그대로 진행한다. 각 정책이 실제로 무엇을 막는지, 그리고 판정이
 * 감사에 남는지를 고정한다.
 */
describe("SecurityLayer", () => {
  test("경로 탈출을 막는다", () => {
    const layer = new SecurityLayer();
    const denied = layer.evaluate({ action: "read", actor: "codex", target: "../../etc/passwd" });
    assert.equal(denied.allowed, false);
    assert.match(denied.reason!, /traversal|Path/i);
  });

  test("위험한 명령을 막는다", () => {
    const layer = new SecurityLayer();
    const denied = layer.evaluate({ action: "exec", actor: "codex", content: "rm -rf /" });
    assert.equal(denied.allowed, false);
  });

  test("SQL 주입 패턴을 critical 로 막는다", () => {
    const layer = new SecurityLayer();
    const denied = layer.evaluate({
      action: "query", actor: "codex", content: "'; DROP TABLE agents",
    });
    assert.equal(denied.allowed, false);
    // 심각도가 낮게 잡히면 경보가 묻힌다.
    assert.equal(denied.severity, "critical");
  });

  test("XSS 패턴을 막는다", () => {
    const layer = new SecurityLayer();
    assert.equal(
      layer.evaluate({ action: "render", actor: "agy", content: "<script>alert(1)</script>" }).allowed,
      false,
    );
    assert.equal(
      layer.evaluate({ action: "render", actor: "agy", content: "<a href=\"javascript:x\">" }).allowed,
      false,
    );
  });

  test("정상 요청은 통과시킨다", () => {
    const layer = new SecurityLayer();
    const allowed = layer.evaluate({
      action: "read", actor: "codex", target: "src/index.ts", content: "SELECT plain text",
    });
    assert.equal(allowed.allowed, true);
  });

  test("모든 판정이 감사에 남는다 — 허용도 거부도", () => {
    const layer = new SecurityLayer();
    layer.evaluate({ action: "read", actor: "a", target: "ok.txt" });
    layer.evaluate({ action: "exec", actor: "b", content: "rm -rf /" });

    const log = layer.getAuditLog();
    assert.equal(log.length, 2);
    // 허용만 남기면 차단 이력이 사라지고, 거부만 남기면 정상 흐름을 못 재구성한다.
    assert.deepEqual(log.map(e => e.decision.allowed), [true, false]);
    assert.deepEqual(log.map(e => e.actor), ["a", "b"]);
  });

  test("감사 조회는 심각도로 좁혀지고 limit 은 최신 기준이다", () => {
    const layer = new SecurityLayer();
    layer.evaluate({ action: "read", actor: "a", target: "ok.txt" });
    layer.evaluate({ action: "query", actor: "b", content: "'; DROP TABLE x" });
    layer.evaluate({ action: "render", actor: "c", content: "<script>x</script>" });

    assert.deepEqual(layer.getAuditLog(50, "critical").map(e => e.actor), ["b"]);
    assert.deepEqual(layer.getAuditLog(50, "warning").map(e => e.actor), ["c"]);
    assert.deepEqual(layer.getAuditLog(1).map(e => e.actor), ["c"]);
  });

  test("정책을 끄면 그 검사만 사라지고 나머지는 살아 있다", () => {
    const layer = new SecurityLayer();
    assert.equal(layer.togglePolicy("sql-injection", false), true);
    // 끈 정책은 통과해야 한다.
    assert.equal(
      layer.evaluate({ action: "query", actor: "a", content: "'; DROP TABLE agents" }).allowed,
      true,
    );
    // 끄지 않은 정책은 그대로 막아야 한다.
    assert.equal(layer.evaluate({ action: "exec", actor: "a", content: "rm -rf /" }).allowed, false);
    // 없는 정책 토글은 조용히 성공했다고 하면 안 된다.
    assert.equal(layer.togglePolicy("does-not-exist", false), false);
  });

  test("추가한 정책도 평가 사슬에 들어간다", () => {
    const layer = new SecurityLayer();
    layer.addPolicy({
      id: "custom", name: "Custom", type: "input", enabled: true,
      rule: (ctx: { actor: string }) => ctx.actor === "banned"
        ? { allowed: false, reason: "actor is banned", severity: "warning" }
        : { allowed: true },
    } as any);
    assert.equal(layer.evaluate({ action: "read", actor: "banned" }).allowed, false);
    assert.equal(layer.evaluate({ action: "read", actor: "ok" }).allowed, true);
    assert.ok(layer.listPolicies().some(p => p.id === "custom"));
  });

  test("통계는 차단 건수를 실제 판정과 맞춘다", () => {
    const layer = new SecurityLayer();
    layer.evaluate({ action: "read", actor: "a", target: "ok.txt" });
    layer.evaluate({ action: "exec", actor: "a", content: "rm -rf /" });
    layer.evaluate({ action: "query", actor: "a", content: "'; DROP TABLE x" });
    const stats = layer.getStats() as any;
    assert.equal(stats.blockedActions, 2);
  });
});
