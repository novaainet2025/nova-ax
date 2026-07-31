import Database from "better-sqlite3";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dbPath = join(dirname(fileURLToPath(import.meta.url)), "db/nova-ax.db");
const db = new Database(dbPath, { readonly: true });
const row = db.prepare(`
  SELECT id, passed_institutions, evidence_summary_json
  FROM verification_runs
  WHERE id=?
`).get("vrun_fd65fa94-336e-4851-9902-fb486e5e9cfb");
const loop = db.prepare(`
  SELECT id, status, current_iteration, actions_json
  FROM verification_loops
  WHERE id=?
`).get("vloop_6078fe87-8d96-4cac-8a1b-4f37775dfda0");
console.log(JSON.stringify({ row, loop }, null, 2));
db.close();
