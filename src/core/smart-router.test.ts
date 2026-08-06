import assert from "node:assert/strict";
import test from "node:test";

import Database from "better-sqlite3";

import { SmartRouter } from "./smart-router.js";

function createRouter(): { db: Database.Database; router: SmartRouter } {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE agents (
      id TEXT PRIMARY KEY,
      capabilities TEXT NOT NULL,
      score INTEGER NOT NULL,
      success_rate REAL NOT NULL,
      status TEXT NOT NULL,
      current_task TEXT,
      total_tasks INTEGER NOT NULL,
      layer TEXT,
      department TEXT
    );
    CREATE TABLE activity_log (agent_id TEXT, timestamp TEXT);
    CREATE TABLE audit_trail (
      id TEXT PRIMARY KEY,
      actor TEXT,
      action TEXT,
      resource TEXT,
      result TEXT,
      metadata_json TEXT,
      created_at TEXT
    );
  `);

  const insert = db.prepare(`
    INSERT INTO agents (
      id, capabilities, score, success_rate, status, current_task,
      total_tasks, layer, department
    ) VALUES (?, ?, ?, ?, ?, NULL, 0, 'execution', ?)
  `);
  insert.run("ollama", JSON.stringify(["local-inference", "summarization", "text-classification"]), 70, 0.75, "idle", null);
  insert.run("nvidia", JSON.stringify(["reasoning", "text-classification"]), 99, 0.99, "idle", "engineering");
  insert.run("cfo", JSON.stringify(["reporting", "financial-planning"]), 95, 0.98, "idle", "finance");

  return { db, router: new SmartRouter(db) };
}

test("routes eligible routine text work to Ollama ahead of a higher-weight agent", t => {
  const { db, router } = createRouter();
  t.after(() => db.close());

  const selected = router.selectByTaskKeywords("고객 의견 500건을 일괄 분류하고 태그 정리", ["text-classification"]);

  assert.equal(selected.agent.id, "ollama");
  assert.equal(selected.routingPolicy.eligible, true);
  assert.equal(selected.routingPolicy.preferenceApplied, true);
  assert.match(selected.reasoning, /local-first routine policy/);
});

test("keeps finance summaries on the specialist path", t => {
  const { db, router } = createRouter();
  t.after(() => db.close());

  const selected = router.selectByTaskKeywords("재무 보고서를 간단히 요약하고 승인", ["reporting"]);

  assert.equal(selected.agent.id, "cfo");
  assert.equal(selected.inferredDepartment, "finance");
  assert.equal(selected.routingPolicy.eligible, false);
  assert.equal(selected.routingPolicy.preferenceApplied, false);
});

test("falls back to weighted routing when Ollama is offline", t => {
  const { db, router } = createRouter();
  t.after(() => db.close());
  db.prepare("UPDATE agents SET status='offline' WHERE id='ollama'").run();

  const selected = router.selectByTaskKeywords("텍스트를 반복 분류", ["text-classification"]);

  assert.equal(selected.agent.id, "nvidia");
  assert.equal(selected.routingPolicy.eligible, true);
  assert.equal(selected.routingPolicy.preferenceApplied, false);
  assert.match(selected.reasoning, /preferred ollama unavailable/);
});

/**
 * 피드백 루프는 라우터가 스스로 실행자 순위를 바꾸는 경로다. 여기가 틀리면
 * 실패한 실행자가 계속 뽑히거나, 반대로 한 번 실패한 실행자가 영영 회복하지
 * 못한다. 곡선의 방향·경계·기록을 함께 고정한다.
 */
test("penalize 는 성공률이 낮을수록 더 강하게 깎는다", () => {
  const { db, router } = createRouter();
  try {
    db.prepare("UPDATE agents SET success_rate=? WHERE id=?").run(1.0, "ollama");
    db.prepare("UPDATE agents SET success_rate=? WHERE id=?").run(0.2, "nvidia");
    const high = router.penalize("ollama", "timeout");
    const low = router.penalize("nvidia", "timeout");

    const dropHigh = 1.0 - high.newRate!;
    const dropLow = 0.2 - low.newRate!;
    // 비례가 아니라 비율이 관건이다 — 낮은 쪽이 더 큰 비율로 깎여야 한다.
    assert.ok(dropLow / 0.2 > dropHigh / 1.0, "low performers must be penalized harder in relative terms");
  } finally { db.close(); }
});

test("penalize 는 0.1 아래로 내려가지 않는다", () => {
  const { db, router } = createRouter();
  try {
    db.prepare("UPDATE agents SET success_rate=? WHERE id=?").run(0.1, "ollama");
    for (let i = 0; i < 20; i++) router.penalize("ollama", "repeated failure");
    const rate = (db.prepare("SELECT success_rate FROM agents WHERE id=?").get("ollama") as any).success_rate;
    // 바닥이 없으면 한 번 미끄러진 실행자가 영원히 후보에서 빠진다.
    assert.ok(rate >= 0.1, `floor must hold, got ${rate}`);
  } finally { db.close(); }
});

test("reward 는 이미 높은 성공률에 적게 보상하고 1.0 을 넘지 않는다", () => {
  const { db, router } = createRouter();
  try {
    db.prepare("UPDATE agents SET success_rate=? WHERE id=?").run(0.5, "ollama");
    db.prepare("UPDATE agents SET success_rate=? WHERE id=?").run(0.9, "nvidia");
    const lowGain = router.reward("ollama").newRate! - 0.5;
    const highGain = router.reward("nvidia").newRate! - 0.9;
    assert.ok(lowGain > highGain, "reward must saturate as success rate approaches 1");

    db.prepare("UPDATE agents SET success_rate=? WHERE id=?").run(1.0, "nvidia");
    for (let i = 0; i < 10; i++) router.reward("nvidia");
    const rate = (db.prepare("SELECT success_rate FROM agents WHERE id=?").get("nvidia") as any).success_rate;
    assert.ok(rate <= 1.0, `ceiling must hold, got ${rate}`);
  } finally { db.close(); }
});

test("없는 에이전트에 대한 피드백은 아무것도 바꾸지 않는다", () => {
  const { db, router } = createRouter();
  try {
    assert.deepEqual(router.penalize("ghost", "n/a"), { changes: 0 });
    assert.deepEqual(router.reward("ghost"), { changes: 0 });
  } finally { db.close(); }
});

test("penalize 는 감사 기록과 incident 를 남긴다", () => {
  const { db, router } = createRouter();
  db.exec(`CREATE TABLE incidents (
    id TEXT PRIMARY KEY, service TEXT, severity TEXT, description TEXT,
    started_at TEXT, root_cause TEXT, status TEXT
  )`);
  try {
    router.penalize("ollama", "verifier failed");
    const audit = db.prepare(
      "SELECT COUNT(*) c FROM audit_trail WHERE actor='smart-router' AND action='penalize'",
    ).get() as any;
    assert.equal(audit.c, 1);
    const incident = db.prepare("SELECT service, status, root_cause FROM incidents").get() as any;
    // 사유가 안 남으면 왜 순위가 내려갔는지 사후에 알 수 없다.
    assert.equal(incident.service, "ollama");
    assert.equal(incident.status, "open");
    assert.match(incident.root_cause, /verifier failed/);
  } finally { db.close(); }
});

test("incidents 테이블이 없어도 penalize 는 실패하지 않는다", () => {
  // 스키마가 앞서가거나 뒤처져도 라우팅 피드백이 멈추면 안 된다.
  const { db, router } = createRouter();
  try {
    const result = router.penalize("ollama", "no incidents table");
    assert.ok(result.changes > 0);
  } finally { db.close(); }
});

test("getStats 는 선택·페널티 횟수와 상위 실행자를 집계한다", () => {
  const { db, router } = createRouter();
  try {
    const empty = router.getStats();
    assert.deepEqual(empty, { totalRoutes: 0, topAgents: [], totalPenalties: 0 });

    router.select({ capabilities: ["summarization"] });
    router.select({ capabilities: ["summarization"] });
    router.penalize("ollama", "x");

    const stats = router.getStats();
    assert.equal(stats.totalRoutes, 2);
    assert.equal(stats.totalPenalties, 1);
    assert.ok(stats.topAgents.length > 0);
    assert.equal(stats.topAgents[0].c, 2);
  } finally { db.close(); }
});
