import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { reconcileProviderRoster, type ProviderRosterAgent } from "./provider-roster.js";
import { ProviderRosterStore } from "./provider-roster-store.js";

function agent(overrides: Partial<ProviderRosterAgent> = {}): ProviderRosterAgent {
  return {
    id: "provider",
    name: "Provider",
    role: "worker",
    type: "nco-provider",
    model: "model",
    score: 1,
    layer: "execution",
    capabilities: [],
    status: "unknown",
    currentTask: null,
    successRate: 0,
    totalTasks: 0,
    ...overrides,
  };
}

test("provider roster DB transaction persists selected and preserved departments", () => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE agents (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, type TEXT NOT NULL,
      model TEXT NOT NULL, score INTEGER, layer TEXT NOT NULL, capabilities TEXT NOT NULL,
      status TEXT, current_task TEXT, success_rate REAL, total_tasks INTEGER,
      department TEXT, updated_at TEXT
    )
  `);
  const insert = db.prepare(`
    INSERT INTO agents
      (id,name,role,type,model,score,layer,capabilities,status,current_task,success_rate,total_tasks,department)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  for (const row of [
    agent({ id: "preserved", department: "research" }),
    agent({ id: "removed", department: "legacy" }),
    agent({ id: "protected", type: "virtual", department: "governance" }),
  ]) {
    insert.run(row.id, row.name, row.role, row.type, row.model, row.score, row.layer,
      JSON.stringify(row.capabilities), row.status, row.currentTask, row.successRate,
      row.totalTasks, row.department ?? null);
  }

  const current = db.prepare("SELECT * FROM agents ORDER BY id").all().map((row: any) => agent({
    id: row.id,
    name: row.name,
    role: row.role,
    type: row.type,
    model: row.model,
    score: row.score,
    layer: row.layer,
    capabilities: JSON.parse(row.capabilities),
    status: row.status,
    currentTask: row.current_task,
    successRate: row.success_rate,
    totalTasks: row.total_tasks,
    department: row.department ?? undefined,
  }));
  const reconciliation = reconcileProviderRoster(current, [
    { id: "preserved", departments: ["quality", "research"] },
    { id: "new-provider", departments: ["engineering"] },
  ]);
  new ProviderRosterStore(db).persist(reconciliation.changes);

  const rows = db.prepare("SELECT id,type,department FROM agents ORDER BY id").all();
  assert.deepEqual(rows, [
    { id: "new-provider", type: "nco-provider", department: "engineering" },
    { id: "preserved", type: "nco-provider", department: "research" },
    { id: "protected", type: "virtual", department: "governance" },
  ]);
  db.close();
});

test("a protected ID conflict rolls back every provider write", () => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE agents (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, type TEXT NOT NULL,
      model TEXT NOT NULL, score INTEGER, layer TEXT NOT NULL, capabilities TEXT NOT NULL,
      status TEXT, current_task TEXT, success_rate REAL, total_tasks INTEGER,
      department TEXT, updated_at TEXT
    );
    INSERT INTO agents VALUES
      ('protected','Protected','internal','virtual','internal',1,'quality','[]','idle',NULL,0,0,'governance',NULL)
  `);
  const store = new ProviderRosterStore(db);
  assert.throws(() => store.persist([
    { type: "added", agent: agent({ id: "first", department: "engineering" }) },
    { type: "added", agent: agent({ id: "protected", department: "quality" }) },
  ]), /provider roster conflict: protected/);
  assert.deepEqual(db.prepare("SELECT id,type,department FROM agents").all(), [
    { id: "protected", type: "virtual", department: "governance" },
  ]);
  db.close();
});
