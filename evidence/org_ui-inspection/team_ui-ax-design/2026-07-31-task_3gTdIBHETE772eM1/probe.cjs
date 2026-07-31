#!/usr/bin/env node
/**
 * Independent machine probe for org_ui-inspection / team_ui-ax-design.
 * Reads ground truth straight from the two operational SQLite databases and the
 * filesystem. Emits JSON on stdout. Exit code 0 only when every check is true.
 * No self-reported score, work journal, or LLM claim is consulted.
 */
const { createHash } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const Database = require("better-sqlite3");

const [ncoDbPath, axDbPath, deliverablePath] = process.argv.slice(2);

const TASK_ID = "task_3gTdIBHETE772eM1";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const LOOP_ID = "vloop_8ecabc82-2d2a-439a-8151-2cf409a455e8";

const sha256 = buf => createHash("sha256").update(buf).digest("hex");

const ncoDb = new Database(ncoDbPath, { readonly: true });
const axDb = new Database(axDbPath, { readonly: true });

// --- ground truth: NCO operational database -------------------------------
const ncoTask = ncoDb.prepare(`
  SELECT k.id, k.status, k.team_id, k.assigned_to, k.completed_at,
         t.organization_id, k.metadata_json, k.response
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
  WHERE k.id = ?
`).get(TASK_ID);
const ncoIntegrity = ncoDb.prepare("PRAGMA integrity_check").get();

// --- ground truth: Nova-AX operational database ---------------------------
const scopeRuns = axDb.prepare(`
  SELECT id, task_id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(COMPANY_ID, TEAM_ID);
const subjectRuns = scopeRuns.filter(r => r.task_id === TASK_ID);
const approvedSubjectRuns = subjectRuns.filter(
  r => r.status === "approved" && r.passed_institutions === 6
);
const loop = axDb.prepare(
  "SELECT id, task_id, status, current_iteration, latest_run_id FROM verification_loops WHERE id=?"
).get(LOOP_ID);
const loopAttempts = axDb.prepare(
  "SELECT id, iteration, run_id, decision FROM verification_loop_attempts WHERE loop_id=? ORDER BY iteration"
).all(LOOP_ID);
const openLoops = axDb.prepare(`
  SELECT COUNT(*) n FROM verification_loops
  WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
`).get(COMPANY_ID, TEAM_ID);
const unresolvedActions = axDb.prepare(`
  SELECT COUNT(*) n FROM verification_remediations r
  JOIN verification_loops l ON l.id = r.loop_id
  WHERE l.company_id=? AND l.team_id=? AND r.status!='resolved'
`).get(COMPANY_ID, TEAM_ID);
const scopeActive = axDb.prepare(
  "SELECT active FROM verification_scopes WHERE company_id=? AND team_id=?"
).get(COMPANY_ID, TEAM_ID);
const directive = axDb.prepare(`
  SELECT id, type, status, work_report_id, task_id, subject_task_id
  FROM verification_directives WHERE subject_task_id=? ORDER BY created_at DESC LIMIT 1
`).get(TASK_ID);
const priorConsumption = axDb.prepare(`
  SELECT c.id FROM verification_receipt_consumptions c
  JOIN verification_receipts r ON r.id = c.receipt_id
  WHERE r.task_id = ?
`).get(TASK_ID);
const axIntegrity = axDb.prepare("PRAGMA integrity_check").get();

// --- ground truth: filesystem --------------------------------------------
const deliverableBytes = readFileSync(deliverablePath);
const deliverableStat = statSync(deliverablePath);
const deliverableHashA = sha256(deliverableBytes);
const deliverableHashB = sha256(readFileSync(deliverablePath));

// --- negative control: the hashing pipeline must detect mutations ---------
const negativeControls = [];
const mutations = [
  ["append-byte", b => Buffer.concat([b, Buffer.from("x")])],
  ["prepend-byte", b => Buffer.concat([Buffer.from("x"), b])],
  ["flip-first-byte", b => { const c = Buffer.from(b); c[0] ^= 0xff; return c; }],
  ["flip-last-byte", b => { const c = Buffer.from(b); c[c.length - 1] ^= 0xff; return c; }],
  ["truncate-one", b => b.subarray(0, b.length - 1)],
  ["zero-middle", b => { const c = Buffer.from(b); c[Math.floor(c.length / 2)] = 0; return c; }],
  ["duplicate-body", b => Buffer.concat([b, b])],
];
for (const [name, mutate] of mutations) {
  const mutated = sha256(mutate(deliverableBytes));
  negativeControls.push({ name, detected: mutated !== deliverableHashA, mutatedSha256: mutated });
}

const checks = {
  ncoTaskExists: !!ncoTask,
  ncoTaskScopeMatches:
    ncoTask?.team_id === TEAM_ID && ncoTask?.organization_id === COMPANY_ID,
  ncoTaskAwaitingVerification: ncoTask?.status === "reviewing",
  ncoTaskNotYetBound: !ncoTask?.completed_at && !priorConsumption,
  ncoDatabaseIntegrityOk: ncoIntegrity?.integrity_check === "ok",
  axDatabaseIntegrityOk: axIntegrity?.integrity_check === "ok",
  priorSixOfSixRunExists: approvedSubjectRuns.length >= 1,
  remediationLoopCompleted: loop?.status === "completed",
  remediationLoopAttemptApproved:
    loopAttempts.length >= 1 && loopAttempts.every(a => a.decision === "approved"),
  noOpenRemediationLoopsInScope: openLoops?.n === 0,
  noUnresolvedRemediationActions: unresolvedActions?.n === 0,
  auditDirectiveBoundToSubject:
    directive?.subject_task_id === TASK_ID && directive?.type === "audit_required",
  verificationScopeActive: scopeActive?.active === 1,
  deliverableHasBytes: deliverableBytes.length > 0,
  deliverableHashStable: deliverableHashA === deliverableHashB,
  negativeControlDetectsEveryMutation: negativeControls.every(c => c.detected),
};

const output = {
  schema: "nova-ax.axdesign-completion-machine-probe.v1",
  observedAt: new Date().toISOString(),
  producer: "node-sqlite-filesystem-probe",
  machineProduced: true,
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID },
  ncoTask: ncoTask
    ? {
        id: ncoTask.id,
        status: ncoTask.status,
        teamId: ncoTask.team_id,
        assignedTo: ncoTask.assigned_to,
        organizationId: ncoTask.organization_id,
        completedAt: ncoTask.completed_at,
        responseSha256: sha256(Buffer.from(ncoTask.response || "", "utf8")),
      }
    : null,
  databaseIntegrity: { nco: ncoIntegrity, novaAx: axIntegrity },
  scopeRunTotals: {
    total: scopeRuns.length,
    approved: scopeRuns.filter(r => r.status === "approved").length,
    rejected: scopeRuns.filter(r => r.status === "rejected").length,
  },
  subjectRuns,
  approvedSubjectRuns,
  remediationLoop: loop,
  remediationLoopAttempts: loopAttempts,
  openRemediationLoops: openLoops?.n,
  unresolvedRemediationActions: unresolvedActions?.n,
  auditDirective: directive,
  verificationScopeActive: scopeActive?.active === 1,
  deliverable: {
    path: deliverablePath,
    sha256: deliverableHashA,
    byteSize: deliverableBytes.length,
    modifiedAt: deliverableStat.mtime.toISOString(),
  },
  negativeControls,
  checks,
  passedChecks: Object.values(checks).filter(Boolean).length,
  totalChecks: Object.keys(checks).length,
};

ncoDb.close();
axDb.close();
process.stdout.write(JSON.stringify(output));
process.exit(Object.values(checks).every(Boolean) ? 0 : 2);
