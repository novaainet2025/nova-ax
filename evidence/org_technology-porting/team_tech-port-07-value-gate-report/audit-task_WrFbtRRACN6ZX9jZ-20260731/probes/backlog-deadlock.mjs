#!/usr/bin/env node
// Post-submission root-cause probe: why the scope's audit_required backlog never clears.
//
// NOT covered by receipt vrcpt_f4997f38 — this ran after that bundle was sealed.
// Reproducible standalone; touches nothing (read-only DB handle + in-memory authority).
//
// Mechanism under test (src/core/verification-authority.ts:1853-1875): on every approved
// run the authority closes the scope's queued/dispatched audit_required directives, but
// only when `unresolved_failures == 0`, computed over the LATEST run per task_id in the
// last 30 days. Three probe-induced runs carry task_id='' and group into one pseudo-task
// whose latest run is rejected — so the counter never reaches zero.
//
// The deadlock claim is that this pseudo-task can never be cleared by submitting, because
// clearing it would require an approved run with task_id='' and an empty taskId is
// rejected by the identity gate in all six institutions.
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const COMPANY = "org_technology-porting";
const TEAM = "team_tech-port-07-value-gate-report";
const ARTIFACT = "/Users/nova-ai/project/nova-ax/evidence/org_technology-porting/team_tech-port-07-value-gate-report/audit-task_WrFbtRRACN6ZX9jZ-20260731/audit-report.md";

const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });

const scopeState = db.prepare(`
  WITH task_latest AS (
    SELECT task_id, status,
      ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) AS position
    FROM verification_runs
    WHERE company_id=? AND team_id=? AND created_at > datetime('now','-30 days')
  )
  SELECT COUNT(*) verified_tasks, SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) unresolved_failures
  FROM task_latest WHERE position=1
`).get(COMPANY, TEAM);

const blockers = db.prepare(`
  WITH task_latest AS (
    SELECT task_id, status, id, actor_id, created_at,
      ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) AS position
    FROM verification_runs
    WHERE company_id=? AND team_id=? AND created_at > datetime('now','-30 days')
  )
  SELECT task_id, status, id, actor_id, created_at FROM task_latest
  WHERE position=1 AND status='rejected'
`).all(COMPANY, TEAM);

const emptyTaskRuns = db.prepare(`
  SELECT id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id=? AND team_id=? AND task_id='' ORDER BY created_at
`).all(COMPANY, TEAM);

const openDirectives = db.prepare(`
  SELECT COUNT(*) n FROM verification_directives
  WHERE company_id=? AND team_id=? AND type='audit_required' AND status IN ('queued','dispatched')
`).get(COMPANY, TEAM);

// Can the blocking pseudo-task ever be cleared by a submission? Try, in a sandbox.
const artifactBytes = readFileSync(ARTIFACT);
const artifactSha = createHash("sha256").update(artifactBytes).digest("hex");
const isoTime = new Date().toISOString();
const realHash = createHash("sha256").update("backlog-deadlock-probe").digest("hex");
const provenance = producer => ({ kind: "ci", producer, machineProduced: true, observedAt: isoTime, evidenceHash: realHash });

const repairAttempt = {
  taskId: "", // the only value that could clear the blocking bucket
  companyId: COMPANY,
  teamId: TEAM,
  actorId: "nova-ax-tech-port-07-scope-auditor",
  taskType: "operations",
  artifact: { uri: `file://${ARTIFACT}`, expectedSha256: artifactSha, status: "final" },
  integrityAttestation: { observedSha256: artifactSha, provenance: provenance("deadlock-probe") },
  measurements: [{
    name: "backlog-blocking-pseudo-tasks", unit: "tasks", baseline: 1, current: 0, target: 0,
    direction: "lower_is_better", sampleSize: 1, provenance: provenance("deadlock-probe"),
  }],
  testRuns: [{ name: "deadlock-probe", exitCode: 0, durationMs: 1, commandHash: realHash, outputHash: realHash, provenance: provenance("deadlock-probe") }],
  optimization: { regressionGuardPassed: true, evidenceHash: realHash, provenance: provenance("deadlock-probe") },
  requirements: [{ id: "req-backlog-unblocked", satisfied: true, evidenceHashes: [realHash] }],
  goalAttestation: { provenance: provenance("deadlock-probe") },
  uiInspection: { required: false, reason: "ledger repair probe has no UI surface", provenance: provenance("deadlock-probe") },
};

const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "deadlock-probe-secret-not-live",
  allowedRoots: ["/Users/nova-ai/project/nova-ax"],
  autoStartRemediation: false,
  requireActiveScope: false,
});
const decision = await authority.submit(repairAttempt);

const out = [];
out.push(`scope_verified_tasks=${scopeState.verified_tasks}`);
out.push(`scope_unresolved_failures=${scopeState.unresolved_failures}`);
out.push(`scope_open_audit_directives=${openDirectives.n}`);
out.push(`autoclose_condition_met=${Number(scopeState.unresolved_failures || 0) === 0 ? "yes" : "no"}`);
for (const b of blockers) out.push(`blocking_task=[${b.task_id}]|${b.id}|${b.actor_id}|${b.created_at}`);
out.push(`empty_task_id_runs=${emptyTaskRuns.length}`);
for (const r of emptyTaskRuns) out.push(`empty_task_id_run=${r.id}|${r.actor_id}|${r.status}|${r.passed_institutions}|${r.created_at}`);

// The deadlock: an empty taskId cannot produce an approved run, so the blocker is permanent.
out.push(`repair_attempt_status=${decision.status}`);
out.push(`repair_attempt_passed=${decision.results.filter(r => r.passed).length}`);
const identityFailures = decision.results.flatMap(r => r.failures.filter(f => /taskId is invalid/.test(f)));
out.push(`repair_attempt_identity_failures=${identityFailures.length}`);
out.push(`deadlock_confirmed=${decision.status === "rejected" && identityFailures.length === 6 ? "yes" : "no"}`);

console.log(out.join("\n"));
db.close();
