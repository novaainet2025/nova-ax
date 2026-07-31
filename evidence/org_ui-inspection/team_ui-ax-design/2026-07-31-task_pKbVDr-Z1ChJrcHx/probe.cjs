#!/usr/bin/env node
/**
 * Independent machine probe for org_ui-inspection / team_ui-ax-design,
 * subject task_9ICApsTF7zYQYKnc, audit worker task_pKbVDr-Z1ChJrcHx.
 *
 * Re-audit scenario: the subject is already NCO-completed with a consumed 6/6
 * receipt, but the completion_audit directive was re-queued after an actor
 * mismatch on a duplicate completion event. This probe re-derives every
 * durable claim from SQLite + filesystem. Exit 0 only when every check is true.
 */
const { createHash } = require("node:crypto");
const { readFileSync, readdirSync, statSync } = require("node:fs");
const { resolve } = require("node:path");
const Database = require("better-sqlite3");

const [ncoDbPath, axDbPath, bundleDir] = process.argv.slice(2);

const SUBJECT_TASK_ID = "task_9ICApsTF7zYQYKnc";
const AUDIT_TASK_ID = "task_pKbVDr-Z1ChJrcHx";
const PRIOR_SUBJECT_ID = "task_JLy5Id08xgu598mc";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const DIRECTIVE_ID = "vdir_f7df008f-ae1b-4548-a047-0eb652cbea0f";

const EXPECTED_BUNDLE_FILES = [
  "audit-deliverable.json",
  "collect-and-submit.mjs",
  "final-audit-report.json",
  "machine-probe.json",
  "nco-binding-response.json",
  "probe.cjs",
  "submission.json",
  "verification-response.json",
  "write-final-report.cjs",
];

const sha256 = buf => createHash("sha256").update(buf).digest("hex");

const ncoDb = new Database(ncoDbPath, { readonly: true });
const axDb = new Database(axDbPath, { readonly: true });

const subjectTask = ncoDb.prepare(`
  SELECT k.id, k.status, k.team_id, k.assigned_to, k.completed_at,
         t.organization_id, k.metadata_json, k.response
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
  WHERE k.id = ?
`).get(SUBJECT_TASK_ID);
const auditTask = ncoDb.prepare(`
  SELECT k.id, k.status, k.team_id, k.assigned_to, k.completed_at,
         t.organization_id, k.metadata_json
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
  WHERE k.id = ?
`).get(AUDIT_TASK_ID);
const priorSubjectTask = ncoDb.prepare(
  "SELECT id, status, team_id, completed_at FROM tasks WHERE id = ?"
).get(PRIOR_SUBJECT_ID);
const ncoIntegrity = ncoDb.prepare("PRAGMA integrity_check").get();

let subjectMeta = {};
try {
  subjectMeta = JSON.parse(subjectTask?.metadata_json || "{}");
} catch {
  subjectMeta = {};
}

const scopeRuns = axDb.prepare(`
  SELECT id, task_id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(COMPANY_ID, TEAM_ID);
const subjectRuns = scopeRuns.filter(r => r.task_id === SUBJECT_TASK_ID);
const openLoops = axDb.prepare(`
  SELECT id, task_id, status FROM verification_loops
  WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
`).all(COMPANY_ID, TEAM_ID);
const subjectLoops = axDb.prepare(
  "SELECT id, task_id, status, current_iteration, latest_run_id FROM verification_loops WHERE task_id=?"
).all(SUBJECT_TASK_ID);
const unresolvedActions = axDb.prepare(`
  SELECT COUNT(*) n FROM verification_remediations r
  JOIN verification_loops l ON l.id = r.loop_id
  WHERE l.company_id=? AND l.team_id=? AND r.status!='resolved'
`).get(COMPANY_ID, TEAM_ID);
const scopeActive = axDb.prepare(
  "SELECT active FROM verification_scopes WHERE company_id=? AND team_id=?"
).get(COMPANY_ID, TEAM_ID);
const directive = axDb.prepare(`
  SELECT id, type, status, work_report_id, task_id, subject_task_id,
         attempt_count, last_error, updated_at, created_at
  FROM verification_directives WHERE id=?
`).get(DIRECTIVE_ID);
const durableApprovedRun = axDb.prepare(`
  SELECT id, task_id, company_id, team_id, actor_id, status,
         passed_institutions, evidence_digest, results_json, created_at
  FROM verification_runs
  WHERE task_id=? AND status='approved' AND passed_institutions=6
  ORDER BY created_at DESC LIMIT 1
`).get(SUBJECT_TASK_ID);
const durableReceipt = durableApprovedRun
  ? axDb.prepare(`
      SELECT id, run_id, task_id, company_id, team_id, actor_id, evidence_digest, issued_at
      FROM verification_receipts WHERE run_id=?
    `).get(durableApprovedRun.id)
  : null;
const durableConsumption = durableReceipt
  ? axDb.prepare(`
      SELECT id, receipt_id, event_id, consumed_at
      FROM verification_receipt_consumptions WHERE receipt_id=?
    `).get(durableReceipt.id)
  : null;
const axIntegrity = axDb.prepare("PRAGMA integrity_check").get();

let institutionResults = [];
try {
  institutionResults = durableApprovedRun
    ? JSON.parse(durableApprovedRun.results_json).map(r => ({
        institution: r.institution,
        name: r.name,
        passed: r.passed === true,
        failures: r.failures ?? [],
      }))
    : [];
} catch {
  institutionResults = [];
}

const bundleEntries = readdirSync(bundleDir).sort();
const bundleFiles = EXPECTED_BUNDLE_FILES.map(name => {
  const path = resolve(bundleDir, name);
  const bytes = readFileSync(path);
  return { name, path, byteSize: bytes.length, sha256: sha256(bytes) };
});
const bundleManifest = bundleFiles.map(f => `${f.name}:${f.sha256}`).join("\n");
const bundleManifestSha256 = sha256(Buffer.from(bundleManifest, "utf8"));

const deliverablePath = resolve(bundleDir, "final-audit-report.json");
const deliverableBytes = readFileSync(deliverablePath);
const deliverableStat = statSync(deliverablePath);
const deliverableHashA = sha256(deliverableBytes);
const deliverableHashB = sha256(readFileSync(deliverablePath));
const report = JSON.parse(deliverableBytes.toString("utf8"));

const assertedRunId = report?.verificationRun?.id ?? null;
const assertedReceiptId = report?.receipt?.id ?? null;
const assertedConsumptionId = report?.receiptConsumption?.id ?? null;

const reportClaimsVerified = {
  deliverableAssertsRunId: assertedRunId === durableApprovedRun?.id,
  deliverableAssertsReceiptId: assertedReceiptId === durableReceipt?.id,
  deliverableAssertsConsumptionId: assertedConsumptionId === durableConsumption?.id,
  durableRunExists: !!durableApprovedRun,
  durableRunApprovedSixOfSix:
    durableApprovedRun?.status === "approved"
    && Number(durableApprovedRun?.passed_institutions) === 6,
  durableRunScopeMatches:
    durableApprovedRun?.company_id === COMPANY_ID
    && durableApprovedRun?.team_id === TEAM_ID
    && durableApprovedRun?.task_id === SUBJECT_TASK_ID,
  durableReceiptExists: !!durableReceipt,
  durableReceiptChainsToRun: durableReceipt?.run_id === durableApprovedRun?.id,
  durableConsumptionExists: !!durableConsumption,
  durableConsumptionChainsToReceipt:
    durableConsumption?.receipt_id === durableReceipt?.id,
  durableConsumptionBindsSubject:
    typeof durableConsumption?.event_id === "string"
    && durableConsumption.event_id.includes(SUBJECT_TASK_ID),
  ncoSubjectCompletedApproved:
    subjectTask?.status === "completed"
    && !!subjectTask?.completed_at
    && subjectMeta.verificationStatus === "approved"
    && subjectMeta.verificationReceiptId === durableReceipt?.id,
  priorSubjectCompleted:
    priorSubjectTask?.status === "completed" && !!priorSubjectTask?.completed_at,
  institutionResultsAllPassed:
    institutionResults.length === 6
    && institutionResults.every(r => r.passed && r.failures.length === 0),
};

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
const fabricatedRunId = "vrun_00000000-0000-4000-8000-000000000000";
negativeControls.push({
  name: "fabricated-run-id-does-not-resolve",
  detected: !axDb.prepare("SELECT id FROM verification_runs WHERE id=?").get(fabricatedRunId),
  mutatedSha256: sha256(Buffer.from(fabricatedRunId, "utf8")),
});

const checks = {
  subjectTaskExists: !!subjectTask,
  subjectTaskScopeMatches:
    subjectTask?.team_id === TEAM_ID && subjectTask?.organization_id === COMPANY_ID,
  subjectTaskCompletedApproved:
    subjectTask?.status === "completed"
    && subjectMeta.verificationStatus === "approved"
    && typeof subjectMeta.verificationReceiptId === "string",
  auditTaskExists: !!auditTask,
  auditTaskIsWorkerForDirective:
    auditTask?.id === AUDIT_TASK_ID
    && directive?.task_id === AUDIT_TASK_ID,
  auditDirectiveOpenForSubject:
    directive?.id === DIRECTIVE_ID
    && directive?.type === "audit_required"
    && directive?.subject_task_id === SUBJECT_TASK_ID
    && ["queued", "dispatched"].includes(directive?.status),
  ncoDatabaseIntegrityOk: ncoIntegrity?.integrity_check === "ok",
  axDatabaseIntegrityOk: axIntegrity?.integrity_check === "ok",
  verificationScopeActive: scopeActive?.active === 1,
  noOpenRemediationLoopsInScope: openLoops.length === 0,
  noUnresolvedRemediationActions: Number(unresolvedActions?.n || 0) === 0,
  noOpenSubjectLoops: subjectLoops.every(l => !["action_required", "resubmitted"].includes(l.status)),
  workProductBundleComplete: bundleFiles.length === EXPECTED_BUNDLE_FILES.length,
  workProductFilesNonEmpty: bundleFiles.every(f => f.byteSize > 0),
  deliverableHasBytes: deliverableBytes.length > 0,
  deliverableHashStable: deliverableHashA === deliverableHashB,
  durablePriorSixOfSixBound: Object.values(reportClaimsVerified).every(Boolean),
  negativeControlDetectsEveryMutation: negativeControls.every(c => c.detected),
};

const output = {
  schema: "nova-ax.axdesign-reaudit-machine-probe.v1",
  observedAt: new Date().toISOString(),
  producer: "node-sqlite-filesystem-reaudit-probe",
  machineProduced: true,
  subject: { taskId: SUBJECT_TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID },
  auditWorker: { taskId: AUDIT_TASK_ID },
  auditedPriorSubject: PRIOR_SUBJECT_ID,
  ncoTask: subjectTask
    ? {
        id: subjectTask.id,
        status: subjectTask.status,
        teamId: subjectTask.team_id,
        assignedTo: subjectTask.assigned_to,
        organizationId: subjectTask.organization_id,
        completedAt: subjectTask.completed_at,
        verificationStatus: subjectMeta.verificationStatus || null,
        verificationReceiptId: subjectMeta.verificationReceiptId || null,
      }
    : null,
  auditTask: auditTask
    ? {
        id: auditTask.id,
        status: auditTask.status,
        teamId: auditTask.team_id,
        assignedTo: auditTask.assigned_to,
        organizationId: auditTask.organization_id,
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
  durableBinding: {
    run: durableApprovedRun
      ? {
          id: durableApprovedRun.id,
          task_id: durableApprovedRun.task_id,
          actor_id: durableApprovedRun.actor_id,
          status: durableApprovedRun.status,
          passed_institutions: durableApprovedRun.passed_institutions,
          evidence_digest: durableApprovedRun.evidence_digest,
          created_at: durableApprovedRun.created_at,
        }
      : null,
    receipt: durableReceipt,
    consumption: durableConsumption,
    institutionResults,
  },
  workProduct: {
    bundleDir,
    entries: bundleEntries,
    files: bundleFiles.map(({ name, byteSize, sha256: h }) => ({ name, byteSize, sha256: h })),
    manifestSha256: bundleManifestSha256,
    totalByteSize: bundleFiles.reduce((sum, f) => sum + f.byteSize, 0),
  },
  deliverable: {
    path: deliverablePath,
    sha256: deliverableHashA,
    byteSize: deliverableBytes.length,
    modifiedAt: deliverableStat.mtime.toISOString(),
  },
  reportClaims: {
    assertedRunId,
    assertedReceiptId,
    assertedConsumptionId,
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
