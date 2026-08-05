import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

const tempDirectory = mkdtempSync(join(tmpdir(), "nova-ax-agent-migration-"));
const databasePath = join(tempDirectory, "legacy.db");

try {
  const legacy = new Database(databasePath);
  legacy.exec(`
    CREATE TABLE agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      type TEXT NOT NULL,
      model TEXT NOT NULL,
      score INTEGER DEFAULT 80,
      layer TEXT NOT NULL,
      capabilities TEXT NOT NULL DEFAULT '[]',
      status TEXT DEFAULT 'idle',
      current_task TEXT,
      success_rate REAL DEFAULT 0,
      total_tasks INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    INSERT INTO agents (
      id, name, role, type, model, score, layer, capabilities,
      status, current_task, success_rate, total_tasks
    ) VALUES (
      'cfo', 'Legacy CFO', 'cfo', 'virtual', 'internal', 88,
      'management', '["budgeting"]', 'idle', NULL, 0.5, 1
    );
  `);
  legacy.close();

  process.env.NODE_ENV = "test";
  process.env.AX_API_TOKEN = "agent-schema-migration-token";
  process.env.AX_VERIFICATION_SECRET = "agent-schema-migration-secret-32-bytes";
  process.env.AX_DB_PATH = databasePath;
  process.env.AX_NO_LISTEN = "1";
  process.env.AX_REMEDIATION_AUTO_START = "0";

  const { app } = await import("./index.js");
  const migrated = new Database(databasePath, { readonly: true });
  const columns = migrated.prepare("PRAGMA table_info(agents)").all() as Array<{ name: string }>;
  assert.ok(columns.some(column => column.name === "department"));
  const cfo = migrated.prepare("SELECT department FROM agents WHERE id='cfo'").get() as { department: string };
  assert.equal(cfo.department, "finance");
  migrated.close();
  await app.close();

  console.log("agent-schema-migration: legacy column addition and CFO department backfill passed");
} finally {
  rmSync(tempDirectory, { recursive: true, force: true });
}
