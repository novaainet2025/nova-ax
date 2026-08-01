import type Database from "better-sqlite3";
import type { ProviderRosterChange } from "./provider-roster.js";

/** Atomic SQLite boundary for one committed Provider Registry revision. */
export class ProviderRosterStore {
  readonly persist: (changes: ProviderRosterChange[]) => void;

  constructor(db: Database.Database) {
    const upsertProvider = db.prepare(`
      INSERT INTO agents (
        id,name,role,type,model,score,layer,capabilities,status,current_task,
        success_rate,total_tasks,department
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        role=excluded.role,
        type=excluded.type,
        model=excluded.model,
        score=excluded.score,
        layer=excluded.layer,
        capabilities=excluded.capabilities,
        status=excluded.status,
        current_task=excluded.current_task,
        success_rate=excluded.success_rate,
        total_tasks=excluded.total_tasks,
        department=COALESCE(excluded.department, agents.department),
        updated_at=datetime('now')
      WHERE agents.type IN ('native','orchestrated','api','local','nco-provider')
    `);
    const deleteProvider = db.prepare(`
      DELETE FROM agents
      WHERE id=? AND type IN ('native','orchestrated','api','local','nco-provider')
    `);

    this.persist = db.transaction((changes: ProviderRosterChange[]) => {
      for (const change of changes) {
        if (change.type === "removed") {
          deleteProvider.run(change.agent.id);
          continue;
        }
        const agent = change.agent;
        const result = upsertProvider.run(
          agent.id,
          agent.name,
          agent.role,
          agent.type,
          agent.model,
          agent.score,
          agent.layer,
          JSON.stringify(agent.capabilities),
          agent.status,
          agent.currentTask,
          agent.successRate,
          agent.totalTasks,
          agent.department ?? null,
        );
        if (result.changes !== 1) {
          throw new Error(`provider roster conflict: ${agent.id}`);
        }
      }
    });
  }
}
