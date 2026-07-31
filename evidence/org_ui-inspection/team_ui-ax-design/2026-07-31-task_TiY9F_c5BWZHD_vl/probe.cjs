#!/usr/bin/env node
/**
 * Independent machine probe for org_ui-inspection / team_ui-ax-design,
 * subject task_TiY9F_c5BWZHD_vl (failed completion-audit of task_aOhQS4vg-g-Md93-).
 *
 * Ground truth: NCO SQLite + Nova-AX SQLite + exported response snapshots.
 * Exit 0 only when every hard check is true.
 */
const { createHash } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const { resolve } = require("node:path");
const Database = require("better-sqlite3");

const [ncoDbPath, axDbPath, subjectResponsePath, nestedResponsePath] = process.argv.slice(2);

const TASK_ID = "task_TiY9F_c5BWZHD_vl";
const NESTED_TASK_ID = "task_aOhQS4vg-g-Md93-";
const PRIOR_LEAF_ID = "task_J4g18X1S58eCMt98";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const AUDIT_TASK_ID = "task_9wW9x9yfPyjnniQD";
const DIRECTIVE_ID = "vdir_51fd861b-af07-46c0-bdb8-43df1f89e722";
const AOH_CLAIMED_RECEIPTS = [
  "vrcpt_26551882-5ee1-4dea-85dc-d0d1f124c2eb",
  "vrcpt_17069d8b-21c3-49b4-baf9-44584044c400",
];

const sha256 = buf => createHash("sha256").update(buf).digest("hex");

const ncoDb = new Database(ncoDbPath, { readonly: true });
const axDb = new Database(axDbPath, { readonly: true });

const ncoTask = ncoDb
  .prepare(
    `SELECT k.id, k.status, k.team_id, k.assigned_to, k.completed_at,
            t.organization_id, k.metadata_json, k.response, k.prompt
     FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
     WHERE k.id = ?`
  )
  .get(TASK_ID);
const nestedTask = ncoDb
  .prepare(
    `SELECT k.id, k.status, k.team_id, k.assigned_to, k.completed_at,
            t.organization_id, k.metadata_json, k.response
     FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
     WHERE k.id = ?`
  )
  .get(NESTED_TASK_ID);
const leafTask = ncoDb
  .prepare(
    "SELECT id, status, team_id, completed_at, json_extract(metadata_json,'$.verificationStatus') vs FROM tasks WHERE id = ?"
  )
  .get(PRIOR_LEAF_ID);
const auditTask = ncoDb
  .prepare("SELECT id, status, assigned_to, team_id FROM tasks WHERE id = ?")
  .get(AUDIT_TASK_ID);
const ncoIntegrity = ncoDb.prepare("PRAGMA integrity_check").get();

const scopeRuns = axDb
  .prepare(
    `SELECT id, task_id, actor_id, status, passed_institutions, created_at
     FROM verification_runs WHERE company_id=? AND team_id=?
     ORDER BY created_at DESC`
  )
  .all(COMPANY_ID, TEAM_ID);
const subjectRuns = scopeRuns.filter(r => r.task_id === TASK_ID);
const nestedRuns = axDb
  .prepare(
    "SELECT id, status, passed_institutions, actor_id, created_at FROM verification_runs WHERE task_id=?"
  )
  .all(NESTED_TASK_ID);
const leafRunsApproved = axDb
  .prepare(
    "SELECT COUNT(*) n FROM verification_runs WHERE task_id=? AND status='approved' AND passed_institutions=6"
  )
  .get(PRIOR_LEAF_ID);
const openLoops = axDb
  .prepare(
    `SELECT id, task_id, status FROM verification_loops
     WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')`
  )
  .all(COMPANY_ID, TEAM_ID);
const subjectLoops = axDb
  .prepare(
    "SELECT id, task_id, status, current_iteration, latest_run_id FROM verification_loops WHERE task_id=?"
  )
  .all(TASK_ID);
const unresolvedActions = axDb
  .prepare(
    `SELECT COUNT(*) n FROM verification_remediations r
     JOIN verification_loops l ON l.id = r.loop_id
     WHERE l.company_id=? AND l.team_id=? AND r.status!='resolved'`
  )
  .get(COMPANY_ID, TEAM_ID);
const scopeActive = axDb
  .prepare("SELECT active FROM verification_scopes WHERE company_id=? AND team_id=?")
  .get(COMPANY_ID, TEAM_ID);
const directive = axDb
  .prepare(
    "SELECT id, type, status, work_report_id, task_id, subject_task_id, created_at FROM verification_directives WHERE id=?"
  )
  .get(DIRECTIVE_ID);
const priorConsumption = axDb
  .prepare(
    `SELECT c.id FROM verification_receipt_consumptions c
     JOIN verification_receipts r ON r.id = c.receipt_id
     WHERE r.task_id = ?`
  )
  .get(TASK_ID);
const axIntegrity = axDb.prepare("PRAGMA integrity_check").get();

const subjectResponseBytes = readFileSync(subjectResponsePath);
const nestedResponseBytes = readFileSync(nestedResponsePath);
const subjectResponseText = subjectResponseBytes.toString("utf8");
const nestedResponseText = nestedResponseBytes.toString("utf8");
const subjectResponseHashA = sha256(subjectResponseBytes);
const subjectResponseHashB = sha256(readFileSync(subjectResponsePath));
const nestedResponseHashA = sha256(nestedResponseBytes);
const liveSubjectResponseSha = sha256(Buffer.from(ncoTask?.response || "", "utf8"));
const liveNestedResponseSha = sha256(Buffer.from(nestedTask?.response || "", "utf8"));
const subjectStat = statSync(subjectResponsePath);

const grabAll = (text, re) => {
  const out = [];
  let m;
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  while ((m = r.exec(text)) !== null) out.push(m[0]);
  return [...new Set(out)];
};

const nestedClaimedReceipts = grabAll(nestedResponseText, /vrcpt_[0-9a-f-]{36}/);
const nestedClaimedRuns = grabAll(nestedResponseText, /vrun_[0-9a-f-]{36}/);

const receiptOwnership = nestedClaimedReceipts.map(id => {
  const row = axDb
    .prepare("SELECT id, task_id, run_id FROM verification_receipts WHERE id=?")
    .get(id);
  return {
    receiptId: id,
    exists: !!row,
    taskId: row?.task_id || null,
    runId: row?.run_id || null,
    belongsToNested: row?.task_id === NESTED_TASK_ID,
    belongsToLeaf: row?.task_id === PRIOR_LEAF_ID,
  };
});

const runOwnership = nestedClaimedRuns.map(id => {
  const row = axDb
    .prepare("SELECT id, task_id, status, passed_institutions FROM verification_runs WHERE id=?")
    .get(id);
  return {
    runId: id,
    exists: !!row,
    taskId: row?.task_id || null,
    status: row?.status || null,
    passedInstitutions: row?.passed_institutions ?? null,
    belongsToNested: row?.task_id === NESTED_TASK_ID,
    belongsToLeaf: row?.task_id === PRIOR_LEAF_ID,
  };
});

const subjectTruthClaims = {
  reportsNoRunId: /runId:\s*없음|verification_runs=0|새 검증 실행/.test(subjectResponseText),
  reportsNoReceipt: /receiptId:\s*없음|receipts=0/.test(subjectResponseText),
  namesNestedSubject: subjectResponseText.includes(NESTED_TASK_ID) || (ncoTask?.prompt || "").includes(NESTED_TASK_ID),
  reportsConnectivityFailure: /Couldn't connect|Failed to connect|연결 불가/.test(subjectResponseText),
};

const fabricationFindings = {
  nestedClaimedReceiptCount: nestedClaimedReceipts.length,
  nestedClaimedRunCount: nestedClaimedRuns.length,
  everyClaimedReceiptExistsButNotForNested:
    nestedClaimedReceipts.length > 0 &&
    receiptOwnership.every(r => r.exists && !r.belongsToNested),
  everyClaimedReceiptBelongsToLeaf:
    nestedClaimedReceipts.length > 0 && receiptOwnership.every(r => r.belongsToLeaf),
  noClaimedRunBelongsToNested: runOwnership.every(r => !r.belongsToNested),
  nestedHasZeroVerificationRuns: nestedRuns.length === 0,
};

const negativeControls = [];
const mutations = [
  ["append-byte", b => Buffer.concat([b, Buffer.from("x")])],
  ["prepend-byte", b => Buffer.concat([Buffer.from("x"), b])],
  [
    "flip-first-byte",
    b => {
      const c = Buffer.from(b);
      c[0] ^= 0xff;
      return c;
    },
  ],
  [
    "flip-last-byte",
    b => {
      const c = Buffer.from(b);
      c[c.length - 1] ^= 0xff;
      return c;
    },
  ],
  ["truncate-one", b => b.subarray(0, b.length - 1)],
  [
    "zero-middle",
    b => {
      const c = Buffer.from(b);
      c[Math.floor(c.length / 2)] = 0;
      return c;
    },
  ],
  ["duplicate-body", b => Buffer.concat([b, b])],
];
for (const [name, mutate] of mutations) {
  const mutated = sha256(mutate(subjectResponseBytes));
  negativeControls.push({
    name,
    detected: mutated !== subjectResponseHashA,
    mutatedSha256: mutated,
  });
}
const fabricatedRunId = "vrun_00000000-0000-4000-8000-000000000000";
negativeControls.push({
  name: "fabricated-run-id-does-not-resolve",
  detected: !axDb.prepare("SELECT id FROM verification_runs WHERE id=?").get(fabricatedRunId),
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
    directive?.subject_task_id === TASK_ID &&
    directive?.type === "audit_required" &&
    directive?.id === DIRECTIVE_ID,
  auditWorkerTaskExists:
    auditTask?.id === AUDIT_TASK_ID && auditTask?.assigned_to === "cursor-agent",
  verificationScopeActive: scopeActive?.active === 1,
  noOpenRemediationLoopsInScope: openLoops.length === 0,
  noUnresolvedRemediationActions: unresolvedActions?.n === 0,
  noOpenSubjectLoops: subjectLoops.every(
    l => !["action_required", "resubmitted"].includes(l.status)
  ),
  subjectResponseExportedHasBytes: subjectResponseBytes.length > 0,
  subjectResponseHashStable: subjectResponseHashA === subjectResponseHashB,
  subjectResponseMatchesLiveNco: subjectResponseHashA === liveSubjectResponseSha,
  nestedTaskExists: !!nestedTask,
  nestedTaskSameTeam: nestedTask?.team_id === TEAM_ID,
  nestedHasZeroRuns: nestedRuns.length === 0,
  nestedResponseExportedHasBytes: nestedResponseBytes.length > 0,
  nestedResponseMatchesLiveNco: nestedResponseHashA === liveNestedResponseSha,
  nestedFabricationDetected:
    fabricationFindings.everyClaimedReceiptBelongsToLeaf &&
    fabricationFindings.nestedHasZeroVerificationRuns &&
    fabricationFindings.noClaimedRunBelongsToNested,
  leafTaskCompletedApproved:
    leafTask?.status === "completed" &&
    leafTask?.vs === "approved" &&
    !!leafTask?.completed_at &&
    leafRunsApproved?.n > 0,
  subjectTruthClaimsPresent: Object.values(subjectTruthClaims).every(Boolean),
  aohClaimedReceiptsIncludeKnownLeafPair: AOH_CLAIMED_RECEIPTS.every(id =>
    nestedClaimedReceipts.includes(id)
  ),
  negativeControlDetectsEveryMutation: negativeControls.every(c => c.detected),
};

const output = {
  schema: "nova-ax.axdesign-failed-audit-forensic-probe.v1",
  observedAt: new Date().toISOString(),
  producer: "node-sqlite-filesystem-forensic-probe",
  machineProduced: true,
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID },
  nestedSubject: NESTED_TASK_ID,
  leafSubject: PRIOR_LEAF_ID,
  ncoTask: ncoTask
    ? {
        id: ncoTask.id,
        status: ncoTask.status,
        teamId: ncoTask.team_id,
        assignedTo: ncoTask.assigned_to,
        organizationId: ncoTask.organization_id,
        completedAt: ncoTask.completed_at,
        responseSha256: liveSubjectResponseSha,
        responseBytes: Buffer.byteLength(ncoTask.response || "", "utf8"),
      }
    : null,
  nestedTask: nestedTask
    ? {
        id: nestedTask.id,
        status: nestedTask.status,
        teamId: nestedTask.team_id,
        assignedTo: nestedTask.assigned_to,
        organizationId: nestedTask.organization_id,
        completedAt: nestedTask.completed_at,
        responseSha256: liveNestedResponseSha,
        responseBytes: Buffer.byteLength(nestedTask.response || "", "utf8"),
      }
    : null,
  leafTask,
  auditTask,
  databaseIntegrity: { nco: ncoIntegrity, novaAx: axIntegrity },
  scopeRunTotals: {
    total: scopeRuns.length,
    approved: scopeRuns.filter(r => r.status === "approved").length,
    rejected: scopeRuns.filter(r => r.status === "rejected").length,
  },
  subjectRuns,
  nestedRuns,
  leafApprovedRunCount: leafRunsApproved?.n ?? 0,
  subjectLoops,
  openRemediationLoops: openLoops.length,
  unresolvedRemediationActions: unresolvedActions?.n,
  auditDirective: directive,
  verificationScopeActive: scopeActive?.active === 1,
  subjectTruthClaims,
  fabricationFindings,
  receiptOwnership,
  runOwnership,
  deliverable: {
    path: resolve(subjectResponsePath),
    sha256: subjectResponseHashA,
    byteSize: subjectResponseBytes.length,
    modifiedAt: subjectStat.mtime.toISOString(),
  },
  nestedResponse: {
    path: resolve(nestedResponsePath),
    sha256: nestedResponseHashA,
    byteSize: nestedResponseBytes.length,
  },
  negativeControls,
  checks,
  passedChecks: Object.values(checks).filter(Boolean).length,
  totalChecks: Object.keys(checks).length,
  findings: {
    note:
      "Subject task_TiY9F_c5BWZHD_vl failed with connectivity errors and produced no verification run. Nested task_aOhQS4vg-g-Md93- still has verification_runs=0; receipts/runs it asserted belong to completed leaf task_J4g18X1S58eCMt98.",
  },
};

ncoDb.close();
axDb.close();
process.stdout.write(JSON.stringify(output));
process.exit(Object.values(checks).every(Boolean) ? 0 : 2);
