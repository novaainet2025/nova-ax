#!/usr/bin/env node
/**
 * Nova-AX company-scope audit collector — org_knowledge-diet / company-scope.
 *
 * Machine evidence only. Every value written below comes from a filesystem
 * re-observation, a SQLite row, or an executed command's exit code.
 * Work reports, self-reported scores, and natural-language claims are excluded
 * from the evidence set by construction.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NCO = "/Users/nova-ai/project/nco";
const COMPANY_ID = "org_knowledge-diet";
const TEAM_ID = "company-scope";
const KD_TEAMS = ["team_hr-incubator-2026-w30", "team_kd-quality-hygiene"];
const KD_TEAM_SQL = `('${KD_TEAMS.join("','")}')`;
const BASELINE_CUTOFF = "2026-07-30 04:00:00";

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

/* ---------- 1. direct re-observation of the company's real work products ---------- */
/* Declared before any hash was computed. Team-runner daily deliverables, the
   improvement-cycle evidence set, the org-design source under test, and the
   company-wide charter checklist. NCO REPORTS/*.md and work_reports rows are
   deliberately excluded: they are work logs. */
const WORK_PRODUCTS = [
  { teamId: "team_hr-incubator-2026-w30", kind: "improvement-cycle-verification", path: `${NCO}/docs/self-improve/hr-incubator-2026-w30-cycle2-verification-2026-07-28.md` },
  { teamId: "team_hr-incubator-2026-w30", kind: "improvement-cycle-evidence", path: `${NCO}/docs/self-improve/hr-incubator-2026-w30-cycle2-evidence-2026-07-28.md` },
  { teamId: "team_hr-incubator-2026-w30", kind: "duplicate-error-audit-data", path: `${NCO}/08-IMPROVEMENTS/audit/hr-incubator-2026-w30-audit.json` },
  { teamId: "team_hr-incubator-2026-w30", kind: "duplicate-error-audit-report", path: `${NCO}/08-IMPROVEMENTS/audit/hr-incubator-2026-w30-dup-error-audit.md` },
  { teamId: "team_hr-incubator-2026-w30", kind: "live-scores-capture", path: `${NCO}/data/error-prevention/hr-incubator-2026-w30-live-scores-capture-2026-07-28.json` },
  { teamId: "team_hr-incubator-2026-w30", kind: "live-hr-object-capture", path: `${NCO}/data/error-prevention/hr-incubator-2026-w30-live-hr-object.json` },
  { teamId: "team_hr-incubator-2026-w30", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_hr-incubator-2026-w30-2026-07-30.md` },
  { teamId: "team_hr-incubator-2026-w30", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_hr-incubator-2026-w30-2026-07-29.md` },
  { teamId: "team_kd-quality-hygiene", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-30.md` },
  { teamId: "team_kd-quality-hygiene", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-29.md` },
  { teamId: "team_kd-quality-hygiene", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-28.md` },
  { teamId: "team_kd-quality-hygiene", kind: "team-runner-daily-deliverable", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-27.md` },
  { teamId: TEAM_ID, kind: "company-org-design-source", path: `${NCO}/src/core/organization-design-audit.ts` },
  { teamId: TEAM_ID, kind: "company-charter-coverage-checklist", path: `${NCO}/data/self-improve/checklist-2026-07-30.json` },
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
  producer: "kd-company-scope-work-product-observer",
  evidenceKind: "direct_observation",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  selectionRule: "team-runner daily deliverables + improvement-cycle evidence set + org-design source + company charter checklist; work logs excluded",
  declaredCount: WORK_PRODUCTS.length,
  presentAndNonEmptyCount: presentCount,
  draftFlaggedCount: draftFlagged.length,
  totalBytesObserved: observations.reduce((sum, o) => sum + o.byteSize, 0),
  observations,
  observedAt: new Date().toISOString(),
});

/* ---------- 2. company KPIs straight out of NCO + Nova-AX SQLite ---------- */
const completedBaseline = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${KD_TEAM_SQL} AND status='completed' AND completed_at<='${BASELINE_CUTOFF}'`);
const completedCurrent = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${KD_TEAM_SQL} AND status='completed'`);
const failedPrev24 = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${KD_TEAM_SQL} AND status='failed' AND updated_at>=datetime('now','-48 hours') AND updated_at<datetime('now','-24 hours')`);
const failedLast24 = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${KD_TEAM_SQL} AND status='failed' AND updated_at>=datetime('now','-24 hours')`);
const failedAllTime = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id IN ${KD_TEAM_SQL} AND status='failed'`);
const failedWindow = rows(NCO_DB, `SELECT MIN(updated_at) first_failure, MAX(updated_at) last_failure FROM tasks WHERE team_id IN ${KD_TEAM_SQL} AND status='failed'`)[0] || {};
const reportsBaseline = scalar(NCO_DB, `SELECT COUNT(*) v FROM work_reports WHERE organization_id='${COMPANY_ID}' AND status='submitted' AND submitted_at<='${BASELINE_CUTOFF}'`);
const reportsCurrent = scalar(NCO_DB, `SELECT COUNT(*) v FROM work_reports WHERE organization_id='${COMPANY_ID}' AND status='submitted'`);

const activeScopes = rows(AX_DB, `SELECT company_id, team_id, team_name, active, source, last_seen_at FROM verification_scopes WHERE company_id='${COMPANY_ID}'`);
const priorRuns = rows(AX_DB, `SELECT id, task_id, team_id, status, passed_institutions, created_at FROM verification_runs WHERE company_id='${COMPANY_ID}' ORDER BY created_at DESC LIMIT 20`);
const openLoops = rows(AX_DB, `SELECT id, task_id, team_id, source_actor_id, status, current_iteration, max_iterations FROM verification_loops WHERE company_id='${COMPANY_ID}' AND status IN ('action_required','resubmitted') ORDER BY created_at`);
const consumedReceipts = scalar(AX_DB, `SELECT COUNT(*) v FROM verification_receipt_consumptions c JOIN verification_receipts r ON r.id=c.receipt_id WHERE r.company_id='${COMPANY_ID}'`);

const metrics = [
  {
    name: "kd_company_work_products_reobserved",
    unit: "artifacts",
    baseline: 0,
    current: presentCount,
    target: WORK_PRODUCTS.length,
    direction: "higher_is_better",
    sampleSize: WORK_PRODUCTS.length,
    source: "filesystem re-observation (sha256 recomputed per file)",
  },
  {
    name: "kd_company_completed_tasks",
    unit: "tasks",
    baseline: completedBaseline,
    current: completedCurrent,
    target: completedBaseline,
    direction: "higher_is_better",
    sampleSize: completedCurrent || 1,
    source: `nco.db tasks (teams ${KD_TEAMS.join(", ")})`,
  },
  {
    name: "kd_company_task_failures_24h",
    unit: "tasks",
    baseline: failedPrev24,
    current: failedLast24,
    target: failedPrev24,
    direction: "lower_is_better",
    sampleSize: failedAllTime || 1,
    source: "nco.db tasks, rolling 24h vs prior 24h window",
  },
  {
    name: "kd_company_submitted_work_reports",
    unit: "reports",
    baseline: reportsBaseline,
    current: reportsCurrent,
    target: reportsBaseline,
    direction: "higher_is_better",
    sampleSize: reportsCurrent || 1,
    source: "nco.db work_reports (submission state only, bodies not used as evidence)",
  },
];
for (const m of metrics) {
  m.delta = m.direction === "higher_is_better" ? m.current - m.baseline : m.baseline - m.current;
  m.targetMet = m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target;
}

const kpi = writeEvidence("company-kpi-measurement.json", {
  schemaVersion: 1,
  producer: "kd-company-scope-kpi-collector",
  evidenceKind: "ci",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  teams: KD_TEAMS,
  baselineCutoff: `${BASELINE_CUTOFF} (UTC, nco.db local time format)`,
  databases: { nco: NCO_DB, novaAx: AX_DB },
  metrics,
  context: {
    failedAllTime,
    failureWindow: failedWindow,
    consumedCompletionReceipts: consumedReceipts,
    priorVerificationRunCount: priorRuns.length,
    openRemediationLoopCount: openLoops.length,
    activeScopes,
  },
  observedAt: new Date().toISOString(),
});

/* ---------- 3. executed-test evidence ---------- */
const readLog = name => readFileSync(join(HERE, name));
const orgDesignLog = readLog("kd-org-design-audit-test.log");
const orgDesignExit = /EXIT=(\d+)/.exec(orgDesignLog.toString("utf8"));
const orgDesignCommand = "npx vitest run src/core/organization-design-audit.test.ts --reporter=verbose";

/* JSON-integrity test executed here, exit code captured from the process. */
const jsonTargets = observations.filter(o => o.present && o.path.endsWith(".json")).map(o => o.path);
const jsonCommand = `node --input-type=module -e "JSON.parse each of ${jsonTargets.length} KD json work products"`;
const jsonBegin = Date.now();
let jsonExit = 0;
let jsonOutput = "";
try {
  jsonOutput = execFileSync(process.execPath, [
    "-e",
    `const {readFileSync}=require('fs');const t=${JSON.stringify(jsonTargets)};let n=0;for(const p of t){const d=JSON.parse(readFileSync(p,'utf8'));n+=Object.keys(d).length===0?0:1;}if(n!==t.length)throw new Error('parsed '+n+'/'+t.length);console.log('parsed '+n+'/'+t.length+' KD json work products');`,
  ], { encoding: "utf8" });
} catch (error) {
  jsonExit = typeof error.status === "number" ? error.status : 1;
  jsonOutput = `${error.stdout || ""}${error.stderr || ""}`;
}
const jsonDuration = Date.now() - jsonBegin;
writeFileSync(join(HERE, "kd-json-integrity-test.log"), `${jsonCommand}\n${jsonOutput}EXIT=${jsonExit}\n`);
const jsonLog = readLog("kd-json-integrity-test.log");

const testRuns = [
  {
    name: "kd-org-design-audit-suite",
    command: orgDesignCommand,
    commandHash: sha256(orgDesignCommand),
    outputLog: join(HERE, "kd-org-design-audit-test.log"),
    outputHash: sha256(orgDesignLog),
    exitCode: orgDesignExit ? Number(orgDesignExit[1]) : -1,
    startedAt: readFileSync(join(HERE, "test-start.txt"), "utf8").trim(),
    endedAt: readFileSync(join(HERE, "test-end.txt"), "utf8").trim(),
    testsPassed: /Tests\s+(\d+) passed/.exec(orgDesignLog.toString("utf8"))?.[1] || null,
  },
  {
    name: "kd-json-work-product-integrity",
    command: jsonCommand,
    commandHash: sha256(jsonCommand),
    outputLog: join(HERE, "kd-json-integrity-test.log"),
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
  producer: "kd-company-scope-test-runner",
  evidenceKind: "ci",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  testRuns,
  allPassed: testRuns.every(t => t.exitCode === 0),
  observedAt: new Date().toISOString(),
});

/* ---------- 4. regression guard ---------- */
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
const regressionGuardPassed = regressedRuns.length === 0 && negativeDeltas.length === 0 && failedLast24 <= failedPrev24;

const guard = writeEvidence("optimization-regression-guard.json", {
  schemaVersion: 1,
  producer: "kd-company-scope-regression-monitor",
  evidenceKind: "monitor",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  rule: "no previously approved company task may lose approval, no KPI delta may be negative, and 24h failures may not exceed the prior 24h window",
  regressedTasks: regressedRuns,
  negativeDeltas,
  failures24h: { prior: failedPrev24, current: failedLast24 },
  metricDeltas: metrics.map(m => ({ name: m.name, delta: m.delta })),
  regressionGuardPassed,
  observedAt: new Date().toISOString(),
});

/* ---------- 5. the audit artifact ---------- */
const requirements = [
  {
    id: "kd-company-scope-work-products-observed",
    statement: `all ${WORK_PRODUCTS.length} declared company work products are present, non-empty, and free of draft markers on direct re-observation`,
    satisfied: presentCount === WORK_PRODUCTS.length && draftFlagged.length === 0,
    evidenceHashes: [surface.sha256],
  },
  {
    id: "kd-company-scope-kpi-targets-met",
    statement: "every declared company KPI meets its target with a non-negative delta",
    satisfied: metrics.every(m => m.targetMet && m.delta >= 0),
    evidenceHashes: [kpi.sha256],
  },
  {
    id: "kd-company-scope-executed-test-evidence",
    statement: "both executed company-scope tests returned exit code 0",
    satisfied: testRuns.every(t => t.exitCode === 0),
    evidenceHashes: [tests.sha256],
  },
  {
    id: "kd-company-scope-regression-free",
    statement: "no approval regression, no negative KPI delta, no 24h failure increase",
    satisfied: regressionGuardPassed,
    evidenceHashes: [guard.sha256],
  },
  {
    id: "kd-company-scope-no-open-remediation-loop",
    statement: "no active remediation loop is open for this company at submission time",
    satisfied: openLoops.length === 0,
    evidenceHashes: [kpi.sha256, guard.sha256],
  },
];

const auditReport = {
  schemaVersion: 1,
  auditType: "nova-ax-company-scope-six-institution-audit",
  status: "final",
  commander: "Supreme Verification Commander",
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, scopeType: "company", teams: KD_TEAMS },
  directive: { taskId: "task_I1wS2tVB0I1pTytl", directiveId: "vdir_32bdf6e8-6908-403a-88fe-f5e3f0fbbbdb" },
  startedAt,
  completedAt: new Date().toISOString(),
  evidencePolicy: "machine evidence only; work reports, self-reported scores, and natural-language claims are excluded from the evidence set",
  workProductSurface: {
    declaredCount: WORK_PRODUCTS.length,
    presentAndNonEmptyCount: presentCount,
    draftFlaggedCount: draftFlagged.length,
    byTeam: KD_TEAMS.concat([TEAM_ID]).map(team => ({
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

writeFileSync(join(HERE, "collector-manifest.json"), JSON.stringify({
  artifact,
  evidence: { surface, kpi, tests, guard },
  metrics,
  requirements,
  testRuns,
  regressionGuardPassed,
  openLoops,
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID },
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
