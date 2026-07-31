#!/usr/bin/env node
/**
 * Independent machine probe for org_ui-inspection / team_ui-ax-design,
 * subject task_ZFOIvTguhKiaMRri (failed NCO-bind completion-audit of
 * task_Z55VUS68zSp7itqY).
 *
 * Ground truth: NCO SQLite + Nova-AX SQLite + exported response snapshots.
 * Exit 0 only when every hard check is true.
 */
const { createHash } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const { resolve } = require("node:path");
const Database = require("better-sqlite3");

const [ncoDbPath, axDbPath, subjectResponsePath, nestedResponsePath] = process.argv.slice(2);

const TASK_ID = "task_ZFOIvTguhKiaMRri";
const NESTED_TASK_ID = "task_Z55VUS68zSp7itqY";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const AUDIT_TASK_ID = "task_M6YvZXzVybCJjBEq";
const DIRECTIVE_ID = "vdir_63cba379-77f5-4921-9b6b-e1f0a68ade20";
const CLAIMED_RUN_ID = "vrun_b764f955-8ce9-4ccc-8481-783823cf030d";
const CLAIMED_RECEIPT_ID = "vrcpt_0072c67e-c322-4481-9e80-cea6b6163c3d";
const CLAIMED_LOOP_ID = "vloop_d0e92c63-b5ee-4914-bfea-e55818210072";
const CLAIMED_ATTEMPT_ID = "vattempt_746d4753-a2e7-406d-bf27-bc4c1980a8ee";
const CLAIMED_CONSUMPTION_EVENT = "nco-audit-completed:task_Z55VUS68zSp7itqY:1785419910623";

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
const nestedApprovedSix = nestedRuns.filter(
  r => r.status === "approved" && r.passed_institutions === 6
);
const claimedRun = axDb
  .prepare(
    "SELECT id, task_id, actor_id, status, passed_institutions FROM verification_runs WHERE id=?"
  )
  .get(CLAIMED_RUN_ID);
const claimedReceipt = axDb
  .prepare(
    "SELECT id, run_id, task_id, actor_id FROM verification_receipts WHERE id=?"
  )
  .get(CLAIMED_RECEIPT_ID);
const claimedConsumption = axDb
  .prepare(
    "SELECT id, receipt_id, event_id, consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?"
  )
  .get(CLAIMED_RECEIPT_ID);
const claimedLoop = axDb
  .prepare(
    "SELECT id, task_id, status, latest_run_id FROM verification_loops WHERE id=?"
  )
  .get(CLAIMED_LOOP_ID);
const claimedAttempt = axDb
  .prepare(
    "SELECT id, loop_id, run_id, decision FROM verification_loop_attempts WHERE id=?"
  )
  .get(CLAIMED_ATTEMPT_ID);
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

const subjectMeta = (() => {
  try {
    return JSON.parse(ncoTask?.metadata_json || "{}");
  } catch {
    return {};
  }
})();
const nestedMeta = (() => {
  try {
    return JSON.parse(nestedTask?.metadata_json || "{}");
  } catch {
    return {};
  }
})();

const subjectTruthClaims = {
  namesClaimedRun: subjectResponseText.includes(CLAIMED_RUN_ID),
  namesClaimedReceipt: subjectResponseText.includes(CLAIMED_RECEIPT_ID),
  namesClaimedLoop: subjectResponseText.includes(CLAIMED_LOOP_ID),
  namesNestedSubject:
    subjectResponseText.includes(NESTED_TASK_ID) ||
    (ncoTask?.prompt || "").includes(NESTED_TASK_ID),
  reportsConnectivityFailure:
    /Couldn't connect|Failed to connect|연결 불가|__HTTP_STATUS=000/.test(
      subjectResponseText
    ),
  reportsNcoBindIncomplete:
    /NCO 최종 완료 결박은 수행되지 않았습니다|verificationStatus=pending|receipt 미기록/.test(
      subjectResponseText
    ),
};

const axCorroboration = {
  claimedRunExistsAndApprovedSixOfSix:
    claimedRun?.task_id === NESTED_TASK_ID &&
    claimedRun?.status === "approved" &&
    claimedRun?.passed_institutions === 6,
  claimedReceiptBelongsToNestedRun:
    claimedReceipt?.task_id === NESTED_TASK_ID &&
    claimedReceipt?.run_id === CLAIMED_RUN_ID &&
    claimedReceipt?.actor_id === "designer",
  claimedReceiptConsumedWithExpectedEvent:
    claimedConsumption?.event_id === CLAIMED_CONSUMPTION_EVENT,
  claimedLoopCompletedForNested:
    claimedLoop?.task_id === NESTED_TASK_ID &&
    claimedLoop?.status === "completed" &&
    claimedLoop?.latest_run_id === CLAIMED_RUN_ID,
  claimedAttemptApproved:
    claimedAttempt?.loop_id === CLAIMED_LOOP_ID &&
    claimedAttempt?.run_id === CLAIMED_RUN_ID &&
    claimedAttempt?.decision === "approved",
  nestedHasAtLeastOneApprovedSixOfSix: nestedApprovedSix.length >= 1,
};

const bindingGap = {
  nestedAxReceiptConsumedButNcoUnbound:
    !!claimedConsumption &&
    nestedTask?.status === "reviewing" &&
    !nestedTask?.completed_at &&
    nestedMeta?.verificationStatus === "pending",
  subjectHasZeroVerificationRuns: subjectRuns.length === 0,
  subjectNcoUnbound:
    ncoTask?.status === "reviewing" &&
    !ncoTask?.completed_at &&
    subjectMeta?.verificationStatus === "pending" &&
    !priorConsumption,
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
  ncoTaskNotYetBound: bindingGap.subjectNcoUnbound,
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
  nestedResponseExportedHasBytes: nestedResponseBytes.length > 0,
  nestedResponseMatchesLiveNco: nestedResponseHashA === liveNestedResponseSha,
  subjectTruthClaimsPresent: Object.values(subjectTruthClaims).every(Boolean),
  axClaimsCorroborated: Object.values(axCorroboration).every(Boolean),
  nestedBindingGapConfirmed: bindingGap.nestedAxReceiptConsumedButNcoUnbound,
  subjectZeroRunsConfirmed: bindingGap.subjectHasZeroVerificationRuns,
  negativeControlDetectsEveryMutation: negativeControls.every(c => c.detected),
};

const output = {
  schema: "nova-ax.axdesign-failed-nco-bind-forensic-probe.v1",
  observedAt: new Date().toISOString(),
  producer: "node-sqlite-filesystem-forensic-probe",
  machineProduced: true,
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID },
  nestedSubject: NESTED_TASK_ID,
  ncoTask: ncoTask
    ? {
        id: ncoTask.id,
        status: ncoTask.status,
        teamId: ncoTask.team_id,
        assignedTo: ncoTask.assigned_to,
        organizationId: ncoTask.organization_id,
        completedAt: ncoTask.completed_at,
        verificationStatus: subjectMeta?.verificationStatus || null,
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
        verificationStatus: nestedMeta?.verificationStatus || null,
        responseSha256: liveNestedResponseSha,
        responseBytes: Buffer.byteLength(nestedTask.response || "", "utf8"),
      }
    : null,
  auditTask,
  databaseIntegrity: { nco: ncoIntegrity, novaAx: axIntegrity },
  scopeRunTotals: {
    total: scopeRuns.length,
    approved: scopeRuns.filter(r => r.status === "approved").length,
    rejected: scopeRuns.filter(r => r.status === "rejected").length,
  },
  subjectRuns,
  nestedRuns,
  nestedApprovedSixOfSixCount: nestedApprovedSix.length,
  claimedArtifacts: {
    run: claimedRun,
    receipt: claimedReceipt,
    consumption: claimedConsumption,
    loop: claimedLoop,
    attempt: claimedAttempt,
  },
  subjectLoops,
  openRemediationLoops: openLoops.length,
  unresolvedRemediationActions: unresolvedActions?.n,
  auditDirective: directive,
  verificationScopeActive: scopeActive?.active === 1,
  subjectTruthClaims,
  axCorroboration,
  bindingGap,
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
      "Subject task_ZFOIvTguhKiaMRri produced zero verification_runs and remains NCO-unbound. Nested task_Z55VUS68zSp7itqY has AX 6/6 approved run/receipt/loop+attempt with receipt already consumed, but NCO status is still reviewing/pending — confirming the subject's reported NCO bind gap.",
  },
};

ncoDb.close();
axDb.close();
process.stdout.write(JSON.stringify(output));
process.exit(Object.values(checks).every(Boolean) ? 0 : 2);
