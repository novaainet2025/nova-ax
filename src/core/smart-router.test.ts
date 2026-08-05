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
