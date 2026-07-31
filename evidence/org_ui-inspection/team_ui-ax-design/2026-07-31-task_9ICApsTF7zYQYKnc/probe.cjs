#!/usr/bin/env node
/**
 * Independent machine probe for org_ui-inspection / team_ui-ax-design,
 * subject task_9ICApsTF7zYQYKnc.
 *
 * Reads ground truth straight from the two operational SQLite databases and the
 * filesystem. Emits JSON on stdout. Exit code 0 only when every check is true.
 * No self-reported score, work journal, or LLM claim is consulted as a *source
 * of truth* — the subject's own report is read only so that every identifier it
 * asserts can be re-derived and cross-checked against a real database row.
 *
 * The subject task's work product is the periodic audit it performed on
 * task_JLy5Id08xgu598mc: a Nova-AX verification run, its receipt, the receipt
 * consumption that bound it, and the deliverable artifact left on disk.
 */
const { createHash } = require("node:crypto");
const { readFileSync, statSync, existsSync } = require("node:fs");
const Database = require("better-sqlite3");

const [ncoDbPath, axDbPath, deliverablePath] = process.argv.slice(2);

const TASK_ID = "task_9ICApsTF7zYQYKnc";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const PRIOR_SUBJECT_ID = "task_JLy5Id08xgu598mc";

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
const priorSubjectTask = ncoDb.prepare(
  "SELECT id, status, team_id, completed_at FROM tasks WHERE id = ?"
).get(PRIOR_SUBJECT_ID);
const ncoIntegrity = ncoDb.prepare("PRAGMA integrity_check").get();

// --- ground truth: Nova-AX operational database ---------------------------
const scopeRuns = axDb.prepare(`
  SELECT id, task_id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(COMPANY_ID, TEAM_ID);
const subjectRuns = scopeRuns.filter(r => r.task_id === TASK_ID);
const openLoops = axDb.prepare(`
  SELECT id, task_id, status FROM verification_loops
  WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
`).all(COMPANY_ID, TEAM_ID);
const subjectLoops = axDb.prepare(
  "SELECT id, task_id, status, current_iteration, latest_run_id FROM verification_loops WHERE task_id=?"
).all(TASK_ID);
const unresolvedActions = axDb.prepare(`
  SELECT COUNT(*) n FROM verification_remediations r
  JOIN verification_loops l ON l.id = r.loop_id
  WHERE l.company_id=? AND l.team_id=? AND r.status!='resolved'
`).get(COMPANY_ID, TEAM_ID);
const scopeActive = axDb.prepare(
  "SELECT active FROM verification_scopes WHERE company_id=? AND team_id=?"
).get(COMPANY_ID, TEAM_ID);
const directive = axDb.prepare(`
  SELECT id, type, status, work_report_id, task_id, subject_task_id, created_at
  FROM verification_directives WHERE subject_task_id=? ORDER BY created_at DESC LIMIT 1
`).get(TASK_ID);
const priorConsumption = axDb.prepare(`
  SELECT c.id FROM verification_receipt_consumptions c
  JOIN verification_receipts r ON r.id = c.receipt_id
  WHERE r.task_id = ?
`).get(TASK_ID);
const axIntegrity = axDb.prepare("PRAGMA integrity_check").get();

// --- the subject task's work product --------------------------------------
// (a) the deliverable artifact it left on disk
const deliverableExists = existsSync(deliverablePath);
const deliverableBytes = deliverableExists ? readFileSync(deliverablePath) : Buffer.alloc(0);
const deliverableStat = deliverableExists ? statSync(deliverablePath) : null;
const deliverableHashA = sha256(deliverableBytes);
const deliverableHashB = deliverableExists ? sha256(readFileSync(deliverablePath)) : deliverableHashA;

// (b) the audit report it filed, hashed twice to prove read stability
const reportText = ncoTask?.response || "";
const reportBytes = Buffer.from(reportText, "utf8");
const reportHashA = sha256(reportBytes);
const reportHashB = sha256(Buffer.from(ncoDb.prepare("SELECT response FROM tasks WHERE id=?").get(TASK_ID)?.response || "", "utf8"));

// --- anti-fabrication: every id the report asserts must exist in the DB ----
// Identifiers are re-derived from the raw report text, not taken on trust.
const grab = re => (reportText.match(re) || [])[0] || null;
const assertedRunId = grab(/vrun_[0-9a-f-]{36}/);
const assertedReceiptId = grab(/vrcpt_[0-9a-f-]{36}/);
const assertedSubjectId = grab(/task_JLy5Id08xgu598mc/);

const dbRunRow = assertedRunId
  ? axDb.prepare(
      "SELECT id, task_id, company_id, team_id, actor_id, status, passed_institutions, evidence_digest, results_json, created_at FROM verification_runs WHERE id=?"
    ).get(assertedRunId)
  : null;
const dbRun = dbRunRow
  ? {
      id: dbRunRow.id,
      task_id: dbRunRow.task_id,
      company_id: dbRunRow.company_id,
      team_id: dbRunRow.team_id,
      actor_id: dbRunRow.actor_id,
      status: dbRunRow.status,
      passed_institutions: dbRunRow.passed_institutions,
      evidence_digest: dbRunRow.evidence_digest,
      created_at: dbRunRow.created_at,
    }
  : null;
const dbReceipt = assertedReceiptId
  ? axDb.prepare(
      "SELECT id, run_id, task_id, company_id, team_id, actor_id, evidence_digest FROM verification_receipts WHERE id=?"
    ).get(assertedReceiptId)
  : null;
const dbConsumption = assertedReceiptId
  ? axDb.prepare(
      "SELECT id, receipt_id, event_id, consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?"
    ).get(assertedReceiptId)
  : null;
// Per-institution verdicts for the run the report claims — parsed from the
// persisted run row, not from the report's prose summary.
let dbInstitutionResults = [];
try {
  dbInstitutionResults = dbRunRow
    ? JSON.parse(dbRunRow.results_json).map(r => ({
        institution: r.institution,
        name: r.name,
        passed: r.passed === true,
        failures: r.failures ?? [],
      }))
    : [];
} catch {
  dbInstitutionResults = [];
}

const reportClaimsVerified = {
  reportAssertsRunId: !!assertedRunId,
  reportAssertsReceiptId: !!assertedReceiptId,
  reportAssertsPriorSubject: assertedSubjectId === PRIOR_SUBJECT_ID,
  runRowExists: !!dbRun,
  runIsApprovedSixOfSix: dbRun?.status === "approved" && dbRun?.passed_institutions === 6,
  runScopeMatches:
    dbRun?.company_id === COMPANY_ID
    && dbRun?.team_id === TEAM_ID
    && dbRun?.task_id === PRIOR_SUBJECT_ID,
  receiptRowExists: !!dbReceipt,
  receiptChainsToRun: dbReceipt?.run_id === assertedRunId,
  receiptScopeMatches: dbReceipt?.task_id === PRIOR_SUBJECT_ID,
  consumptionRowExists: !!dbConsumption,
  consumptionChainsToReceipt: dbConsumption?.receipt_id === assertedReceiptId,
  consumptionBindsPriorSubject:
    typeof dbConsumption?.event_id === "string"
    && dbConsumption.event_id.includes(PRIOR_SUBJECT_ID),
  priorSubjectTaskCompleted:
    priorSubjectTask?.status === "completed" && !!priorSubjectTask?.completed_at,
  priorSubjectInSameTeam: priorSubjectTask?.team_id === TEAM_ID,
};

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
  const mutated = sha256(mutate(reportBytes));
  negativeControls.push({ name, detected: mutated !== reportHashA, mutatedSha256: mutated });
}
// A fabricated identifier must not resolve to a database row.
const fabricatedRunId = "vrun_00000000-0000-4000-8000-000000000000";
const fabricatedResolves = !!axDb
  .prepare("SELECT id FROM verification_runs WHERE id=?")
  .get(fabricatedRunId);
negativeControls.push({
  name: "fabricated-run-id-does-not-resolve",
  detected: !fabricatedResolves,
  mutatedSha256: sha256(Buffer.from(fabricatedRunId, "utf8")),
});

const checks = {
  ncoTaskExists: !!ncoTask,
  ncoTaskScopeMatches:
    ncoTask?.team_id === TEAM_ID && ncoTask?.organization_id === COMPANY_ID,
  ncoTaskAwaitingVerification: ncoTask?.status === "reviewing",
  ncoTaskNotYetBound: !ncoTask?.completed_at && !priorConsumption,
  isFirstRunForSubject: subjectRuns.length === 0,
  ncoDatabaseIntegrityOk: ncoIntegrity?.integrity_check === "ok",
  axDatabaseIntegrityOk: axIntegrity?.integrity_check === "ok",
  auditDirectiveBoundToSubject:
    directive?.subject_task_id === TASK_ID && directive?.type === "audit_required",
  verificationScopeActive: scopeActive?.active === 1,
  noOpenRemediationLoopsInScope: openLoops.length === 0,
  noUnresolvedRemediationActions: unresolvedActions?.n === 0,
  workProductReportHasBytes: reportBytes.length > 0,
  workProductReportHashStable: reportHashA === reportHashB,
  deliverableArtifactExists: deliverableExists,
  deliverableArtifactNonEmpty: deliverableBytes.length > 0,
  deliverableHashStable: deliverableHashA === deliverableHashB,
  institutionResultsAllPassed:
    dbInstitutionResults.length === 6
    && dbInstitutionResults.every(r => r.passed && r.failures.length === 0),
  reportClaimsMatchDatabase: Object.values(reportClaimsVerified).every(Boolean),
  negativeControlDetectsEveryMutation: negativeControls.every(c => c.detected),
};

const output = {
  schema: "nova-ax.axdesign-completion-machine-probe.v3",
  observedAt: new Date().toISOString(),
  producer: "node-sqlite-filesystem-probe",
  machineProduced: true,
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID },
  auditedPriorSubject: PRIOR_SUBJECT_ID,
  ncoTask: ncoTask
    ? {
        id: ncoTask.id,
        status: ncoTask.status,
        teamId: ncoTask.team_id,
        assignedTo: ncoTask.assigned_to,
        organizationId: ncoTask.organization_id,
        completedAt: ncoTask.completed_at,
        responseSha256: reportHashA,
        responseByteSize: reportBytes.length,
      }
    : null,
  databaseIntegrity: { nco: ncoIntegrity, novaAx: axIntegrity },
  scopeRunTotals: {
    total: scopeRuns.length,
    approved: scopeRuns.filter(r => r.status === "approved").length,
    rejected: scopeRuns.filter(r => r.status === "rejected").length,
  },
  subjectRuns,
  openRemediationLoops: openLoops.length,
  openRemediationLoopIds: openLoops.map(l => l.id),
  subjectLoops,
  unresolvedRemediationActions: unresolvedActions?.n,
  auditDirective: directive,
  verificationScopeActive: scopeActive?.active === 1,
  workProduct: {
    auditReport: {
      source: `nco:tasks.response(${TASK_ID})`,
      sha256: reportHashA,
      byteSize: reportBytes.length,
    },
    deliverableArtifact: {
      path: deliverablePath,
      exists: deliverableExists,
      sha256: deliverableHashA,
      byteSize: deliverableBytes.length,
      modifiedAt: deliverableStat ? deliverableStat.mtime.toISOString() : null,
    },
  },
  reportClaims: {
    assertedRunId,
    assertedReceiptId,
    assertedSubjectId,
    dbRun,
    dbReceipt,
    dbConsumption,
    dbInstitutionResults,
    priorSubjectTask,
    verified: reportClaimsVerified,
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
