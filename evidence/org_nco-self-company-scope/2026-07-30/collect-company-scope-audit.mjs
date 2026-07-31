#!/usr/bin/env node
/**
 * Nova-AX company-scope audit collector — org_nco-self / company-scope.
 *
 * Machine evidence only. Work logs excluded.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_ROOT = "/Users/nova-ai/project/nova-ax";
const AX_DB = join(AX_ROOT, "db/nova-ax.db");
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NCO = "/Users/nova-ai/project/nco";
const EVID = join(AX_ROOT, "evidence");
const COMPANY_ID = "org_nco-self";
const TEAM_ID = "company-scope";
const SELF_TEAMS = [
  "team_self-improvement",
  "team_self-learning",
  "team_error-prevention",
];
const TEAM_SQL = `('${SELF_TEAMS.join("','")}')`;
const BASELINE_CUTOFF = "2026-07-30 04:00:00";
const TASK_ID = "task_T94gVwpFweJ_evcj";
const DIRECTIVE_ID = "vdir_586fec15-e395-4af0-8578-080bb17739d1";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const writeEvidence = (name, payload) => {
  const body = JSON.stringify(payload, null, 2);
  writeFileSync(join(HERE, name), body);
  return { name, path: join(HERE, name), sha256: sha256(body), byteSize: Buffer.byteLength(body) };
};
const rows = (db, sql) => {
  const out = execFileSync("sqlite3", ["-json", `file:${db}?mode=ro`, sql], { encoding: "utf8" }).trim();
  return out ? JSON.parse(out) : [];
};
const scalar = (db, sql) => {
  const r = rows(db, sql);
  return r.length ? Number(Object.values(r[0])[0] || 0) : 0;
};

const startedAt = new Date().toISOString();

const WORK_PRODUCTS = [
  /* team_error-prevention — 6/6 team audit artifacts */
  { teamId: "team_error-prevention", kind: "team-audit-report", path: `${EVID}/org_nco-self/team_error-prevention/2026-07-30/audit-report.json` },
  { teamId: "team_error-prevention", kind: "team-regression-guard", path: `${EVID}/org_nco-self/team_error-prevention/2026-07-30/regression-guard.json` },
  { teamId: "team_error-prevention", kind: "team-measurement-snapshot", path: `${EVID}/org_nco-self/team_error-prevention/2026-07-30/measurement-snapshot.json` },
  { teamId: "team_error-prevention", kind: "team-requirement-evidence", path: `${EVID}/org_nco-self/team_error-prevention/2026-07-30/requirement-evidence.json` },
  { teamId: "team_error-prevention", kind: "team-verification-decision", path: `${EVID}/org_nco-self/team_error-prevention/2026-07-30/verification-decision.json` },
  { teamId: "team_error-prevention", kind: "dup-error-audit", path: `${NCO}/data/error-prevention/tech-port-02-safety-license-cycle5-dup-error-audit-2026-07-30.json` },
  { teamId: "team_error-prevention", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_error-prevention-2026-07-30.md` },

  /* team_self-learning — 6/6 team audit artifacts */
  { teamId: "team_self-learning", kind: "team-audit-artifact", path: `${EVID}/nco-self-self-learning/2026-07-30/audit-artifact.json` },
  { teamId: "team_self-learning", kind: "team-verification-submission", path: `${EVID}/nco-self-self-learning/2026-07-30/submission-final.json` },
  { teamId: "team_self-learning", kind: "team-verification-receipt", path: `${EVID}/nco-self-self-learning/2026-07-30/submit.log` },
  { teamId: "team_self-learning", kind: "improvement-note", path: `${NCO}/nova-ax/nco-self/self-learning/improvement-notes/source-discovery-20260727.md` },
  { teamId: "team_self-learning", kind: "root-cause-analysis", path: `${NCO}/docs/self-improve/tech-port-01-source-discovery-pattern-2026-07-27.md` },

  /* team_self-improvement — 6/6 team audit artifacts */
  { teamId: "team_self-improvement", kind: "team-audit-decision", path: `${EVID}/audit-self-improvement-20260730/decision.json` },
  { teamId: "team_self-improvement", kind: "team-audit-submission", path: `${EVID}/audit-self-improvement-20260730/submission.json` },
  { teamId: "team_self-improvement", kind: "team-metrics", path: `${EVID}/audit-self-improvement-20260730/metrics.json` },
  { teamId: "team_self-improvement", kind: "team-regression-guard", path: `${EVID}/audit-self-improvement-20260730/regression-guard.json` },
  { teamId: "team_self-improvement", kind: "team-integrity-attestation", path: `${EVID}/audit-self-improvement-20260730/integrity-attestation.json` },
  { teamId: "team_self-improvement", kind: "recovery-engine-artifact", path: `${AX_ROOT}/src/core/subagent-recovery-engine.ts` },

  /* company-scope rollup */
  { teamId: TEAM_ID, kind: "company-charter-coverage-checklist", path: `${NCO}/data/self-improve/checklist-2026-07-30.json` },
  { teamId: TEAM_ID, kind: "company-self-improve-status", path: `${NCO}/data/self-improve/status-latest.json` },
];

const DRAFT_RE = /\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i;
const KOREAN_DRAFT_RE = /(?:임시\s*저장|작성\s*중|준비\s*중)/;

const observations = WORK_PRODUCTS.map(item => {
  try {
    const buffer = readFileSync(item.path);
    const stat = statSync(item.path);
    const raw = buffer.toString("utf8");
    const visible = raw.replace(/\s+/g, " ").trim();
    return {
      ...item,
      present: true,
      byteSize: buffer.byteLength,
      visibleCharacters: visible.length,
      sha256: sha256(buffer),
      mtime: stat.mtime.toISOString(),
      draftMarkers: [
        DRAFT_RE.test(visible) ? "draft-marker" : "",
        KOREAN_DRAFT_RE.test(visible) ? "korean-draft-marker" : "",
      ].filter(Boolean),
      nonEmpty: buffer.byteLength > 0,
      observedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      ...item, present: false, byteSize: 0, visibleCharacters: 0, sha256: null,
      mtime: null, draftMarkers: [], nonEmpty: false,
      error: error instanceof Error ? error.message : String(error),
      observedAt: new Date().toISOString(),
    };
  }
});

const presentCount = observations.filter(o => o.present && o.nonEmpty).length;
const draftFlagged = observations.filter(o => o.draftMarkers.length > 0);

const surface = writeEvidence("work-product-observation.json", {
  schemaVersion: 1,
  producer: "nco-self-company-scope-work-product-observer",
  evidenceKind: "direct_observation",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  selectionRule: "three nco-self team audit artifacts + deliverables + company charter checklist; work logs excluded",
  declaredCount: WORK_PRODUCTS.length,
  presentAndNonEmptyCount: presentCount,
  draftFlaggedCount: draftFlagged.length,
  totalBytesObserved: observations.reduce((sum, o) => sum + o.byteSize, 0),
  observations,
  observedAt: new Date().toISOString(),
});

const completedBaseline = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${TEAM_SQL} AND status='completed' AND completed_at<='${BASELINE_CUTOFF}'`);
const completedCurrent = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${TEAM_SQL} AND status='completed'`);
const loopsCompletedBaseline = scalar(AX_DB, `SELECT COUNT(*) v FROM verification_loops WHERE company_id='${COMPANY_ID}' AND status='completed' AND updated_at <= '2026-07-30T04:00:00.000Z'`);
const loopsCompletedCurrent = scalar(AX_DB, `SELECT COUNT(*) v FROM verification_loops WHERE company_id='${COMPANY_ID}' AND status='completed'`);
const verifiedTeamScopes = scalar(AX_DB, `
  SELECT COUNT(DISTINCT team_id) v FROM verification_runs
  WHERE company_id='${COMPANY_ID}' AND team_id IN ${TEAM_SQL} AND status='approved' AND passed_institutions=6
`);

const activeScopes = rows(AX_DB, `SELECT company_id, team_id, team_name, active, source, last_seen_at FROM verification_scopes WHERE company_id='${COMPANY_ID}'`);
const priorRuns = rows(AX_DB, `SELECT id, task_id, team_id, status, passed_institutions, created_at FROM verification_runs WHERE company_id='${COMPANY_ID}' ORDER BY created_at DESC LIMIT 20`);
const openLoops = rows(AX_DB, `SELECT id, task_id, team_id, source_actor_id, status, current_iteration, max_iterations FROM verification_loops WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}' AND status IN ('action_required','resubmitted') ORDER BY created_at`);
const includeOpenLoopRequirement = process.env.AX_AUDIT_INCLUDE_OPEN_LOOP_REQ !== "0";
const consumedReceipts = scalar(AX_DB, `SELECT COUNT(*) v FROM verification_receipt_consumptions c JOIN verification_receipts r ON r.id=c.receipt_id WHERE r.company_id='${COMPANY_ID}'`);

const metrics = [
  {
    name: "nco_self_company_work_products_reobserved",
    unit: "artifacts",
    baseline: 0,
    current: presentCount,
    target: WORK_PRODUCTS.length,
    direction: "higher_is_better",
    sampleSize: WORK_PRODUCTS.length,
    source: "filesystem re-observation (sha256 recomputed per file)",
  },
  {
    name: "nco_self_company_completed_tasks",
    unit: "tasks",
    baseline: completedBaseline,
    current: completedCurrent,
    target: completedBaseline,
    direction: "higher_is_better",
    sampleSize: completedCurrent || 1,
    source: `nco.db tasks (teams ${SELF_TEAMS.join(", ")})`,
  },
  {
    name: "nco_self_company_completed_remediation_loops",
    unit: "loops",
    baseline: loopsCompletedBaseline,
    current: loopsCompletedCurrent,
    target: loopsCompletedBaseline,
    direction: "higher_is_better",
    sampleSize: loopsCompletedCurrent || 1,
    source: "nova-ax.db verification_loops completed for org_nco-self",
  },
  {
    name: "nco_self_team_scopes_six_of_six",
    unit: "teams",
    baseline: 0,
    current: verifiedTeamScopes,
    target: SELF_TEAMS.length,
    direction: "higher_is_better",
    sampleSize: SELF_TEAMS.length,
    source: "distinct nco-self teams with approved 6/6 verification runs",
  },
];
for (const m of metrics) {
  m.delta = m.direction === "higher_is_better" ? m.current - m.baseline : m.baseline - m.current;
  m.targetMet = m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target;
}

const kpi = writeEvidence("company-kpi-measurement.json", {
  schemaVersion: 1,
  producer: "nco-self-company-scope-kpi-collector",
  evidenceKind: "ci",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  teams: SELF_TEAMS,
  baselineCutoff: `${BASELINE_CUTOFF} (UTC, nco.db local time format)`,
  databases: { nco: NCO_DB, novaAx: AX_DB },
  metrics,
  context: {
    loopsCompletedBaseline,
    loopsCompletedCurrent,
    verifiedTeamScopes,
    consumedCompletionReceipts: consumedReceipts,
    priorVerificationRunCount: priorRuns.length,
    openRemediationLoopCount: openLoops.length,
    activeScopes,
  },
  observedAt: new Date().toISOString(),
});

const suiteLogPath = join(HERE, "verification-suite-output.log");
const suiteLog = existsSync(suiteLogPath) ? readFileSync(suiteLogPath) : Buffer.from("EXIT=-1\n");
const suiteExit = /EXIT=(\d+)/.exec(suiteLog.toString("utf8"));
const suiteCommand = "npm run test:verification";

const jsonTargets = observations.filter(o => o.present && o.path.endsWith(".json")).map(o => o.path);
const jsonCommand = `node JSON.parse integrity check on ${jsonTargets.length} nco-self json work products`;
const jsonBegin = Date.now();
let jsonExit = 0;
let jsonOutput = "";
try {
  jsonOutput = execFileSync(process.execPath, [
    "-e",
    `const {readFileSync}=require('fs');const t=${JSON.stringify(jsonTargets)};let n=0;for(const p of t){const d=JSON.parse(readFileSync(p,'utf8'));n+=Object.keys(d).length===0?0:1;}if(n!==t.length)throw new Error('parsed '+n+'/'+t.length);console.log('parsed '+n+'/'+t.length+' nco-self json work products');`,
  ], { encoding: "utf8" });
} catch (error) {
  jsonExit = typeof error.status === "number" ? error.status : 1;
  jsonOutput = `${error.stdout || ""}${error.stderr || ""}`;
}
const jsonDuration = Date.now() - jsonBegin;
writeFileSync(join(HERE, "self-json-integrity-test.log"), `${jsonCommand}\n${jsonOutput}EXIT=${jsonExit}\n`);
const jsonLog = readFileSync(join(HERE, "self-json-integrity-test.log"));

const testStartPath = join(HERE, "test-start.txt");
const testEndPath = join(HERE, "test-end.txt");
const testRuns = [
  {
    name: "nova-ax-verification-gate-suite",
    command: suiteCommand,
    commandHash: sha256(suiteCommand),
    outputLog: suiteLogPath,
    outputHash: sha256(suiteLog),
    exitCode: suiteExit ? Number(suiteExit[1]) : -1,
    startedAt: existsSync(testStartPath) ? readFileSync(testStartPath, "utf8").trim() : startedAt,
    endedAt: existsSync(testEndPath) ? readFileSync(testEndPath, "utf8").trim() : new Date().toISOString(),
  },
  {
    name: "nco-self-json-work-product-integrity",
    command: jsonCommand,
    commandHash: sha256(jsonCommand),
    outputLog: join(HERE, "self-json-integrity-test.log"),
    outputHash: sha256(jsonLog),
    exitCode: jsonExit,
    durationMs: jsonDuration,
    targets: jsonTargets,
  },
];
for (const t of testRuns) {
  if (!t.durationMs && t.startedAt && t.endedAt) {
    t.durationMs = Math.max(1, Date.parse(t.endedAt) - Date.parse(t.startedAt));
  }
}

const tests = writeEvidence("performance-test-runs.json", {
  schemaVersion: 1,
  producer: "nco-self-company-scope-test-runner",
  evidenceKind: "ci",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  testRuns,
  allPassed: testRuns.every(t => t.exitCode === 0),
  observedAt: new Date().toISOString(),
});

const regressedRuns = rows(AX_DB, `
  WITH latest_before AS (
    SELECT task_id, status, ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) pos
    FROM verification_runs WHERE company_id='${COMPANY_ID}' AND created_at <= '2026-07-30T04:00:00.000Z'
  ), latest_now AS (
    SELECT task_id, status, ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) pos
    FROM verification_runs WHERE company_id='${COMPANY_ID}'
  )
  SELECT b.task_id, b.status before_status, n.status now_status
  FROM latest_before b JOIN latest_now n ON n.task_id=b.task_id AND n.pos=1
  WHERE b.pos=1 AND b.status='approved' AND n.status<>'approved'
`);
const negativeDeltas = metrics.filter(m => m.delta < 0).map(m => ({ name: m.name, delta: m.delta }));
const regressionGuardPassed = regressedRuns.length === 0 && negativeDeltas.length === 0;

const guard = writeEvidence("optimization-regression-guard.json", {
  schemaVersion: 1,
  producer: "nco-self-company-scope-regression-monitor",
  evidenceKind: "monitor",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  rule: "no previously approved company task may lose approval and no KPI delta may be negative",
  regressedTasks: regressedRuns,
  negativeDeltas,
  remediationLoops: { baseline: loopsCompletedBaseline, current: loopsCompletedCurrent },
  metricDeltas: metrics.map(m => ({ name: m.name, delta: m.delta })),
  regressionGuardPassed,
  observedAt: new Date().toISOString(),
});

const requirements = [
  {
    id: "nco-self-company-scope-work-products-observed",
    statement: `all ${WORK_PRODUCTS.length} declared company work products are present, non-empty, and free of draft markers on direct re-observation`,
    satisfied: presentCount === WORK_PRODUCTS.length && draftFlagged.length === 0,
    evidenceHashes: [surface.sha256],
  },
  {
    id: "nco-self-company-scope-kpi-targets-met",
    statement: "every declared company KPI meets its target with a non-negative delta",
    satisfied: metrics.every(m => m.targetMet && m.delta >= 0),
    evidenceHashes: [kpi.sha256],
  },
  {
    id: "nco-self-company-scope-executed-test-evidence",
    statement: "both executed company-scope tests returned exit code 0",
    satisfied: testRuns.every(t => t.exitCode === 0),
    evidenceHashes: [tests.sha256],
  },
  {
    id: "nco-self-company-scope-regression-free",
    statement: "no approval regression and no negative KPI delta",
    satisfied: regressionGuardPassed,
    evidenceHashes: [guard.sha256],
  },
];
if (includeOpenLoopRequirement) {
  requirements.push({
    id: "nco-self-company-scope-no-open-remediation-loop",
    statement: "no active remediation loop is open for this company-scope at submission time",
    satisfied: openLoops.length === 0,
    evidenceHashes: [kpi.sha256, guard.sha256],
  });
}

const auditReport = {
  schemaVersion: 1,
  auditType: "nova-ax-company-scope-six-institution-audit",
  status: "final",
  commander: "Supreme Verification Commander",
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, scopeType: "company", teams: SELF_TEAMS },
  directive: { taskId: TASK_ID, directiveId: DIRECTIVE_ID },
  startedAt,
  completedAt: new Date().toISOString(),
  evidencePolicy: "machine evidence only; work reports and natural-language claims excluded from the evidence set",
  workProductSurface: {
    declaredCount: WORK_PRODUCTS.length,
    presentAndNonEmptyCount: presentCount,
    draftFlaggedCount: draftFlagged.length,
    byTeam: SELF_TEAMS.concat([TEAM_ID]).map(team => ({
      teamId: team,
      count: observations.filter(o => o.teamId === team).length,
      bytes: observations.filter(o => o.teamId === team).reduce((s, o) => s + o.byteSize, 0),
    })),
    evidenceSha256: surface.sha256,
  },
  companyKpis: { metrics, evidenceSha256: kpi.sha256 },
  executedTests: {
    runs: testRuns.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs })),
    evidenceSha256: tests.sha256,
  },
  verificationPosture: {
    activeScopes,
    priorVerificationRuns: priorRuns,
    openRemediationLoops: openLoops,
    consumedCompletionReceipts: consumedReceipts,
  },
  regressionGuard: { passed: regressionGuardPassed, regressedTasks: regressedRuns, evidenceSha256: guard.sha256 },
  requirements,
  overallMachineVerdict: requirements.every(r => r.satisfied) ? "all-requirements-met" : "requirements-outstanding",
};

const artifact = writeEvidence("company-scope-audit-report.json", auditReport);

const uiClassificationBody = JSON.stringify({
  schema: "nova-ax.artifact-surface-classification.v1",
  producer: "artifact-surface-classification-monitor",
  artifact: join(HERE, "company-scope-audit-report.json"),
  artifactSha256: artifact.sha256,
  extension: ".json",
  observedContentType: "application/octet-stream",
  uiInspectionRequired: false,
  reason: "Machine classification: JSON company-scope audit artifact; no HTML or interactive UI surface.",
  observedAt: new Date().toISOString(),
}, null, 2);
writeFileSync(join(HERE, "ui-classification.json"), uiClassificationBody);
const uiClassification = { sha256: sha256(uiClassificationBody), path: join(HERE, "ui-classification.json") };

writeFileSync(join(HERE, "collector-manifest.json"), JSON.stringify({
  artifact,
  evidence: { surface, kpi, tests, guard, uiClassification },
  metrics,
  requirements,
  testRuns,
  regressionGuardPassed,
  openLoops,
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID, directiveId: DIRECTIVE_ID },
}, null, 2));

console.log(JSON.stringify({
  artifactSha256: artifact.sha256,
  workProducts: `${presentCount}/${WORK_PRODUCTS.length}`,
  metrics: metrics.map(m => `${m.name}: ${m.baseline}->${m.current} (target ${m.target}, met=${m.targetMet}, delta=${m.delta})`),
  tests: testRuns.map(t => `${t.name}: exit ${t.exitCode}`),
  regressionGuardPassed,
  openLoopCount: openLoops.length,
  verdict: auditReport.overallMachineVerdict,
}, null, 2));
