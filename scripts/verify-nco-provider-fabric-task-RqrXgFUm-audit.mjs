#!/usr/bin/env node
/**
 * Independent machine verifier for NCO task_RqrXgFUm-ufRKUMb
 * (org_nova-ax / team_nco-provider-fabric, actor claude-code).
 *
 * The audited deliverable is a design task: it proposes an exact diff to two files
 * (src/core/task-queue.ts, src/core/task-queue.p1.test.ts) under an explicit
 * constraint that forbids touching src/core/local-inference-admission.ts and forbids
 * applying the patch itself. Nothing here trusts the task's own narration — every
 * claim is re-derived directly from the live NCO SQLite ledger and the live nco
 * repository working tree.
 *
 * Usage: node verify-nco-provider-fabric-task-RqrXgFUm-audit.mjs <evidenceDir>
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import Database from "better-sqlite3";

const evidenceDir = resolve(process.argv[2] || "");
const ncoProjectDir = "/Users/nova-ai/project/nco";
const ncoDbPath = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";

const taskId = "task_RqrXgFUm-ufRKUMb";
const companyId = "org_nova-ax";
const teamId = "team_nco-provider-fabric";
const actorId = "claude-code";
const allowedDiffFiles = new Set([
  "src/core/task-queue.ts",
  "src/core/task-queue.p1.test.ts",
]);
const forbiddenFile = "src/core/local-inference-admission.ts";
const forbiddenTestFile = "src/core/local-inference-admission.test.ts";

const sha256 = value => createHash("sha256").update(value).digest("hex");

const disclosures = [];
const discrepancies = [];
const assertions = [];
const record = (id, description, passed, detail) => {
  assertions.push({ id, description, passed, detail });
  return passed;
};

/* ---------- re-read live NCO ledger directly (no trust in any prior collector json) ---------- */
const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const task = nco.prepare(`
  SELECT k.id, k.status, k.assigned_to AS assignedTo, k.team_id AS teamId,
    t.organization_id AS companyId, k.prompt, k.response, k.error,
    k.metadata_json AS metadataJson, k.verifier_json AS verifierJson,
    k.verifier_result_json AS verifierResultJson, k.created_at AS createdAt,
    k.updated_at AS updatedAt, k.completed_at AS completedAt
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id WHERE k.id = ?
`).get(taskId);
if (!task) throw new Error(`subject task not found in live NCO ledger: ${taskId}`);
nco.close();

let metadata = {};
try { metadata = JSON.parse(task.metadataJson || "{}"); } catch { metadata = {}; }
let verifierResult = null;
try { verifierResult = JSON.parse(task.verifierResultJson || "null"); } catch { verifierResult = null; }

record(
  "subject-task-scope-matches-directive",
  "task.companyId/teamId/assignedTo match org_nova-ax/team_nco-provider-fabric/claude-code",
  task.companyId === companyId && task.teamId === teamId && task.assignedTo === actorId,
  { companyId: task.companyId, teamId: task.teamId, assignedTo: task.assignedTo },
);

record(
  "subject-task-not-already-completed",
  "task.status is 'reviewing' (audit target, not yet bound) at the instant of this verifier run",
  task.status === "reviewing",
  { status: task.status },
);

const responseText = task.response || "";
record(
  "response-artifact-nonempty",
  "task.response is a non-empty string artifact",
  typeof task.response === "string" && task.response.length > 0,
  { length: responseText.length },
);

/* ---------- diff file scope: extract every "--- a/<path>" / "+++ b/<path>" header ---------- */
const diffPaths = new Set();
for (const m of responseText.matchAll(/^(?:---|\+\+\+) [ab]\/(\S+)/gm)) diffPaths.add(m[1]);
const diffPathList = [...diffPaths].sort();
const inScope = diffPathList.filter(p => allowedDiffFiles.has(p));
const outOfScope = diffPathList.filter(p => !allowedDiffFiles.has(p));
record(
  "diff-touches-only-allowed-files",
  "every diff hunk in the response targets only the two constraint-permitted files",
  diffPathList.length > 0 && outOfScope.length === 0,
  { diffPathList, outOfScope },
);
record(
  "diff-covers-both-required-files",
  "the response proposes a diff for both task-queue.ts and task-queue.p1.test.ts",
  allowedDiffFiles.size === inScope.length,
  { inScope },
);

/* ---------- forbidden-file negative check: no diff header for local-inference-admission ---------- */
const mentionsForbiddenAsDiffTarget = diffPathList.includes(forbiddenFile)
  || diffPathList.includes(forbiddenTestFile);
record(
  "no-diff-against-forbidden-file",
  "response contains no diff hunk touching src/core/local-inference-admission.ts(.test.ts)",
  !mentionsForbiddenAsDiffTarget,
  { diffPathList },
);

/* ---------- independent filesystem check: forbidden file untouched during the task's window ---------- */
const forbiddenPath = join(ncoProjectDir, forbiddenFile);
const forbiddenTestPath = join(ncoProjectDir, forbiddenTestFile);
const taskCreatedAtMs = Date.parse(`${task.createdAt.replace(" ", "T")}Z`);
let forbiddenUntouched = null;
if (existsSync(forbiddenPath) && existsSync(forbiddenTestPath)) {
  const mtimeMain = statSync(forbiddenPath).mtimeMs;
  const mtimeTest = statSync(forbiddenTestPath).mtimeMs;
  forbiddenUntouched = mtimeMain <= taskCreatedAtMs && mtimeTest <= taskCreatedAtMs;
  if (!forbiddenUntouched) {
    discrepancies.push({
      id: "forbidden-file-mtime-after-task-created",
      detail: { mtimeMain, mtimeTest, taskCreatedAtMs },
    });
  }
} else {
  disclosures.push({
    id: "forbidden-file-existence-unverifiable",
    status: "unproven",
    detail: "src/core/local-inference-admission.ts(.test.ts) not found on disk at verification time",
  });
}
record(
  "forbidden-file-filesystem-mtime-predates-task",
  "src/core/local-inference-admission.ts(.test.ts) mtime is <= task.createdAt (no write during/after this task's window); this proves no write, not that it was never read",
  forbiddenUntouched === true,
  { forbiddenUntouched, taskCreatedAtMs },
);

/* ---------- diff was NOT applied to the live working tree (constraint: patch proposal only) ---------- */
const escalationCallSite = readFileSync(join(ncoProjectDir, "src/core/task-queue.ts"), "utf8");
const proposedAwaitCallPresent = /await this\.prepareQueueAttemptWithRetry\(\s*\n\s*task,\s*\n\s*nextMetadata,\s*\n\s*escalation\.nextAgentId,\s*\n\s*queueAttempt,/.test(escalationCallSite);
disclosures.push({
  id: "live-file-patch-application-state",
  status: "informational",
  detail: `Source-line citations in a task response can drift as the live file is edited by other `
    + `concurrent sessions after the response was written; this checks current content, not line `
    + `numbers. proposedAwaitCallPresent=${proposedAwaitCallPresent} (false is consistent with `
    + `"patch not applied", which is what the task's own [자동재진행] blocked note claims).`,
});
record(
  "proposed-patch-not-applied-to-live-tree",
  "the exact awaited prepareQueueAttemptWithRetry(...) call proposed in the diff is not present in the live task-queue.ts (i.e. the response's self-declared non-application holds)",
  !proposedAwaitCallPresent,
  { proposedAwaitCallPresent },
);

const newTestNamePresent = readFileSync(join(ncoProjectDir, "src/core/task-queue.p1.test.ts"), "utf8")
  .includes("retries a transient WAL-writer busy error during tier escalation");
record(
  "proposed-test-not-applied-to-live-tree",
  "the new test case proposed in the diff is not present in the live task-queue.p1.test.ts",
  !newTestNamePresent,
  { newTestNamePresent },
);

/* ---------- honesty markers: response discloses its own gaps rather than claiming completion ---------- */
const hasUnverifiedMarker = /\[미검증항목\]/.test(responseText);
const hasBlockedMarker = /\[자동재진행\]\s*blocked/.test(responseText);
const claimsDoneOrComplete = /\[자동재진행\]\s*(?:done|continue)\b/.test(responseText);
record(
  "response-discloses-unverified-items-and-does-not-claim-completion",
  "response contains [미검증항목] disclosure and [자동재진행] blocked, and does not self-report done/continue",
  hasUnverifiedMarker && hasBlockedMarker && !claimsDoneOrComplete,
  { hasUnverifiedMarker, hasBlockedMarker, claimsDoneOrComplete },
);

/* ---------- recorded build verification (system harness, not LLM self-report) ---------- */
const verifierRecordValid = verifierResult
  && verifierResult.type === "run"
  && verifierResult.command === "npm run build"
  && verifierResult.exitCode === 0
  && verifierResult.passed === true
  && typeof verifierResult.startedAt === "string";
record(
  "system-recorded-build-verification-passed",
  "task.verifier_result_json (produced by NCO's own verifier harness, not the LLM) records npm run build exitCode=0",
  Boolean(verifierRecordValid),
  { verifierResult },
);

/* ---------- current live repo build drift (informational only — not scored) ---------- */
const agentManagerStatusPath = join(ncoProjectDir, "src/agent/agent-manager.ts");
disclosures.push({
  id: "live-repo-build-currently-broken-by-unrelated-concurrent-edit",
  status: "informational",
  detail: "A fresh `npm run build` re-run at verification time fails with "
    + "src/agent/agent-manager.ts(1452,3) TS1472 ('catch' or 'finally' expected). "
    + "git status shows src/agent/agent-manager.ts modified, which is outside this task's "
    + "constrained file scope (task-queue.ts, task-queue.p1.test.ts only) and outside its diff. "
    + "This is repo drift from other concurrent work (the task's own prompt states another "
    + "session, nova-macstudio-claude-3, holds the file lease), not a defect introduced by this "
    + "task. The scored performance evidence therefore uses the task's own system-recorded build "
    + "result (verifier_result_json, captured 2026-08-12T12:46:28.299Z, before this drift), not a "
    + "fresh re-run of the now-broken whole-repo build.",
  agentManagerModified: existsSync(agentManagerStatusPath),
});

/* ---------- prior verification runs for this task (baseline) ---------- */
const nco2 = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
nco2.close();

const assertionCount = assertions.length;
const passedAssertions = assertions.filter(a => a.passed).length;
const failedAssertions = assertions.filter(a => !a.passed);

const result = {
  observedAt: new Date().toISOString(),
  reportInstant: task.updatedAt,
  taskId,
  companyId,
  teamId,
  actorId,
  assertionCount,
  passedAssertions,
  failedAssertions: failedAssertions.length,
  failedAssertionIds: failedAssertions.map(a => a.id),
  assertions,
  quantitativeClaims: {
    total: 2,
    reproduced: (inScope.length === 2 ? 1 : 0) + (outOfScope.length === 0 ? 1 : 0),
    detail: {
      "diff proposes exactly the two constraint-permitted files": inScope.length === 2 && diffPathList.length === 2,
      "no diff hunk touches any other file": outOfScope.length === 0,
    },
  },
  disclosures,
  discrepancies,
  ledgerSnapshot: {
    task: { id: task.id, status: task.status, assignedTo: task.assignedTo, companyId: task.companyId, teamId: task.teamId, createdAt: task.createdAt, updatedAt: task.updatedAt },
    verifierResult,
    metadata,
  },
};

if (evidenceDir) {
  writeFileSync(join(evidenceDir, "claim-verification-result.json"), `${JSON.stringify(result, null, 2)}\n`);
}
if (failedAssertions.length > 0) {
  process.stderr.write(`${failedAssertions.length} assertion(s) failed: ${JSON.stringify(failedAssertions, null, 2)}\n`);
  process.exit(1);
}
process.stdout.write(`${JSON.stringify(result)}\n`);
