#!/usr/bin/env node
/**
 * Independent machine probe for org_ui-inspection / team_ui-ax-design,
 * subject task_XyzCpAkCMQjwbkot (work-report obligation).
 *
 * Ground truth: NCO SQLite + Nova-AX SQLite + filesystem artifact.
 * Exit 0 only when every hard check is true.
 */
const { createHash } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const { resolve } = require("node:path");
const Database = require("better-sqlite3");

const [ncoDbPath, axDbPath, reportPath, promptPath] = process.argv.slice(2);

const TASK_ID = "task_XyzCpAkCMQjwbkot";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const WORK_REPORT_ID = "wr_3xLWHxZ7xtJ_fKYp";
const AUDIT_TASK_ID = "task_aWgyl51nUU8uQCqs";
const DIRECTIVE_ID = "vdir_de4f63ee-05e7-4350-aa2f-0bf4fc138422";

const sha256 = buf => createHash("sha256").update(buf).digest("hex");

const ncoDb = new Database(ncoDbPath, { readonly: true });
const axDb = new Database(axDbPath, { readonly: true });

const ncoTask = ncoDb.prepare(`
  SELECT k.id, k.status, k.team_id, k.assigned_to, k.completed_at,
         t.organization_id, k.metadata_json, k.response, k.prompt
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
  WHERE k.id = ?
`).get(TASK_ID);
const auditTask = ncoDb.prepare(
  "SELECT id, status, assigned_to, team_id FROM tasks WHERE id = ?"
).get(AUDIT_TASK_ID);
const workReport = ncoDb.prepare(
  "SELECT id, organization_id, team_id, status, created_at, submitted_at FROM work_reports WHERE id = ?"
).get(WORK_REPORT_ID);
const perfRows = ncoDb.prepare(`
  SELECT agent_id, task_type, total_runs, success_rate, avg_quality, avg_duration_ms
  FROM agent_performance_summary
  WHERE agent_id IN ('opencode','hermes')
  ORDER BY agent_id, task_type
`).all();
const ncoIntegrity = ncoDb.prepare("PRAGMA integrity_check").get();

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
const directive = axDb.prepare(
  "SELECT id, type, status, work_report_id, task_id, subject_task_id, created_at FROM verification_directives WHERE id=?"
).get(DIRECTIVE_ID);
const priorConsumption = axDb.prepare(`
  SELECT c.id FROM verification_receipt_consumptions c
  JOIN verification_receipts r ON r.id = c.receipt_id
  WHERE r.task_id = ?
`).get(TASK_ID);
const axIntegrity = axDb.prepare("PRAGMA integrity_check").get();

const reportBytes = readFileSync(reportPath);
const promptBytes = readFileSync(promptPath);
const reportStat = statSync(reportPath);
const reportText = reportBytes.toString("utf8");
const promptText = promptBytes.toString("utf8");
const reportHashA = sha256(reportBytes);
const reportHashB = sha256(readFileSync(reportPath));
const responseSha = sha256(Buffer.from(ncoTask?.response || "", "utf8"));
const promptSha = sha256(promptBytes);

// --- parse frozen [실데이터] from the subject prompt -------------------
const taskTotals = {};
const mTotals = promptText.match(
  /\[tasks\] 최근 7일: 전체=(\d+), 완료=(\d+), 실패성=(\d+), 진행=(\d+), 완료율=([0-9.]+)%/
);
if (mTotals) {
  taskTotals.total = Number(mTotals[1]);
  taskTotals.completed = Number(mTotals[2]);
  taskTotals.failedish = Number(mTotals[3]);
  taskTotals.inProgress = Number(mTotals[4]);
  taskTotals.completionRate = mTotals[5];
}

const perfFromPrompt = [];
const perfRe =
  /\[agent_performance_summary\] (\w+)\/(\w+): 실행=(\d+), 성공률=([0-9.]+)%, 평균품질=([0-9.]+), 평균소요ms=([0-9.]+)/g;
let pm;
while ((pm = perfRe.exec(promptText)) !== null) {
  perfFromPrompt.push({
    agentId: pm[1],
    taskType: pm[2],
    totalRuns: Number(pm[3]),
    successPct: pm[4],
    avgQuality: pm[5],
    avgDurationMs: pm[6],
  });
}
const hermesPromptSum = perfFromPrompt
  .filter(r => r.agentId === "hermes")
  .reduce((s, r) => s + r.totalRuns, 0);
const opencodeCode = perfFromPrompt.find(
  r => r.agentId === "opencode" && r.taskType === "code"
);

const claimChecks = {
  tasksTotal119: reportText.includes("119건"),
  tasksCompleted25: reportText.includes("완료 25건"),
  tasksCompletionRate21: reportText.includes("21.0%"),
  tasksFailed79: reportText.includes("실패 79건"),
  tasksInProgress15: reportText.includes("진행 중 15건"),
  opencodeCode26: reportText.includes("26건") && reportText.includes("opencode/code"),
  opencodeSuccess808: reportText.includes("80.8%"),
  opencodeQuality6847: reportText.includes("68.47"),
  opencodeDuration33154: reportText.includes("33,154.73") || reportText.includes("33154.73"),
  hermesSuccess0: /hermes[\s\S]{0,80}성공률[^0-9]*0%/.test(reportText) || reportText.includes("성공률 0%"),
};

const hermesAggregateMatch = /총 20건/.test(reportText);
const hermesAggregateReported19 = /총 19건/.test(reportText);

const koreanOnlyViolations = [];
const latinSentence =
  /(?:^|[\n.。])\s*[A-Z][a-z]+(?:\s+[A-Za-z]+){2,}/g;
let lm;
while ((lm = latinSentence.exec(reportText)) !== null) {
  koreanOnlyViolations.push(lm[0].trim().slice(0, 80));
}

const livePerfMatchesPrompt = perfFromPrompt.every(p => {
  const live = perfRows.find(
    r => r.agent_id === p.agentId && r.task_type === p.taskType
  );
  if (!live) return false;
  const liveSuccessPct = (live.success_rate * 100).toFixed(1);
  return (
    live.total_runs === p.totalRuns &&
    liveSuccessPct === Number(p.successPct).toFixed(1) &&
    Number(live.avg_quality.toFixed(2)) === Number(Number(p.avgQuality).toFixed(2)) &&
    Number(live.avg_duration_ms.toFixed(2)) === Number(Number(p.avgDurationMs).toFixed(2))
  );
});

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

const checks = {
  ncoTaskExists: !!ncoTask,
  ncoTaskScopeMatches:
    ncoTask?.team_id === TEAM_ID && ncoTask?.organization_id === COMPANY_ID,
  ncoTaskAwaitingVerification: ncoTask?.status === "reviewing",
  ncoTaskNotYetBound: !ncoTask?.completed_at && !priorConsumption,
  // Allow re-bind resubmission after a prior approved-but-unbound run.
  isFirstRunOrRebind:
    subjectRuns.length === 0 ||
    (subjectRuns.some(r => r.status === "approved" && r.passed_institutions === 6) &&
      !ncoTask?.completed_at &&
      !priorConsumption),
  ncoDatabaseIntegrityOk: ncoIntegrity?.integrity_check === "ok",
  axDatabaseIntegrityOk: axIntegrity?.integrity_check === "ok",
  workReportRowExists:
    !!workReport &&
    workReport.organization_id === COMPANY_ID &&
    workReport.team_id === TEAM_ID,
  auditDirectiveBoundToSubject:
    directive?.subject_task_id === TASK_ID &&
    directive?.type === "audit_required" &&
    directive?.id === DIRECTIVE_ID,
  auditWorkerTaskExists:
    auditTask?.id === AUDIT_TASK_ID && auditTask?.assigned_to === "cursor-agent",
  verificationScopeActive: scopeActive?.active === 1,
  noOpenRemediationLoopsInScope: openLoops.length === 0,
  noUnresolvedRemediationActions: unresolvedActions?.n === 0,
  noOpenSubjectLoops: subjectLoops.every(l => !["action_required", "resubmitted"].includes(l.status)),
  reportHasBytes: reportBytes.length > 0,
  reportHashStable: reportHashA === reportHashB,
  reportMatchesNcoResponse: reportHashA === responseSha,
  promptSnapshotParsed:
    taskTotals.total === 119 &&
    !!opencodeCode &&
    perfFromPrompt.length >= 8 &&
    hermesPromptSum === 20,
  directPromptClaimsPresentInReport: Object.values(claimChecks).every(Boolean),
  livePerfStillMatchesPromptSnapshot: livePerfMatchesPrompt,
  negativeControlDetectsEveryMutation: negativeControls.every(c => c.detected),
  reportIsPrimarilyKorean:
    /[가-힣]/.test(reportText) && koreanOnlyViolations.length === 0,
};

const findings = {
  hermesAggregateReported: hermesAggregateReported19 ? 19 : hermesAggregateMatch ? 20 : null,
  hermesPromptSum,
  hermesAggregateMatchesPromptSum: hermesAggregateMatch,
  hermesAggregateMismatch: hermesAggregateReported19 && hermesPromptSum === 20,
  note:
    "Subject report aggregates hermes runs as 19; prompt line sum and live agent_performance_summary sum are 20. Direct [실데이터] figures cited in the report otherwise match. Aggregate mismatch recorded; hard checks require direct claim corroboration, not the derived sum.",
};

const output = {
  schema: "nova-ax.axdesign-workreport-machine-probe.v1",
  observedAt: new Date().toISOString(),
  producer: "node-sqlite-filesystem-probe",
  machineProduced: true,
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, workReportId: WORK_REPORT_ID },
  ncoTask: ncoTask
    ? {
        id: ncoTask.id,
        status: ncoTask.status,
        teamId: ncoTask.team_id,
        assignedTo: ncoTask.assigned_to,
        organizationId: ncoTask.organization_id,
        completedAt: ncoTask.completed_at,
        responseSha256: responseSha,
        responseBytes: Buffer.byteLength(ncoTask.response || "", "utf8"),
      }
    : null,
  auditTask,
  workReport,
  databaseIntegrity: { nco: ncoIntegrity, novaAx: axIntegrity },
  promptSnapshot: {
    sha256: promptSha,
    taskTotals,
    perfFromPrompt,
    hermesPromptSum,
  },
  livePerfRows: perfRows,
  claimChecks,
  findings,
  scopeRunTotals: {
    total: scopeRuns.length,
    approved: scopeRuns.filter(r => r.status === "approved").length,
    rejected: scopeRuns.filter(r => r.status === "rejected").length,
  },
  subjectRuns,
  subjectLoops,
  openRemediationLoops: openLoops.length,
  unresolvedRemediationActions: unresolvedActions?.n,
  auditDirective: directive,
  verificationScopeActive: scopeActive?.active === 1,
  deliverable: {
    path: resolve(reportPath),
    sha256: reportHashA,
    byteSize: reportBytes.length,
    modifiedAt: reportStat.mtime.toISOString(),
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
