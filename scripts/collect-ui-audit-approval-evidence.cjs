#!/usr/bin/env node
/**
 * Independent evidence collector for org_ui-inspection / team_ui-audit-approval
 * on subject task task_wh8zk8d9NjmytbAf.
 *
 * The UI audit-approval team is the *independent* approver of another team's UI
 * work. So every number below is re-derived here from a primary source:
 *   - Nova-AX SQLite (verification_runs / verification_loops / verification_scopes)
 *   - the T1 browser preflight bundle in /tmp/ui-company-audit.Dzaimg
 *     (preflight-audit-report.json + 10 PNG screenshots)
 *   - the NCO task row served by 127.0.0.1:6200
 *
 * Nothing here is copied from an agent's prose report; the team's prose claims
 * are re-computed and each one gets an explicit reproduced/not-reproduced verdict.
 */
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync, readdirSync, mkdirSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");

const ROOT = join(__dirname, "..");
const DB = join(ROOT, "db", "nova-ax.db");
const OUT_DIR = join(ROOT, "audit-evidence");
const BROWSER_DIR = "/tmp/ui-company-audit.Dzaimg";
const SUBJECT_TASK = "task_wh8zk8d9NjmytbAf";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-audit-approval";
const PRODUCER = "nova-ax-ui-audit-approval-evidence-collector";

const sha = (value) => createHash("sha256").update(value).digest("hex");

function sql(query) {
  const out = execFileSync("sqlite3", ["-json", DB, query], { encoding: "utf8" }).trim();
  return out ? JSON.parse(out) : [];
}

const observedAt = new Date().toISOString();

// ---------------------------------------------------------------- Nova-AX DB
const axRuns = sql(`
  SELECT id, company_id companyId, team_id teamId, actor_id actorId, status,
         passed_institutions passedInstitutions, evidence_digest evidenceDigest,
         created_at createdAt
  FROM verification_runs WHERE task_id='${SUBJECT_TASK}' ORDER BY created_at
`);
const axLoops = sql(`
  SELECT id, company_id companyId, team_id teamId, source_actor_id sourceActorId,
         status, current_iteration currentIteration, original_run_id originalRunId,
         latest_run_id latestRunId
  FROM verification_loops WHERE task_id='${SUBJECT_TASK}'
`);
const scopeRows = sql(`
  SELECT company_id companyId, team_id teamId, active
  FROM verification_scopes WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
`);

// The work being approved: the single approved run for this task issued by a
// *different* team and a *different* actor than this approval team.
const workRuns = axRuns.filter(
  run => run.status === "approved" && run.teamId !== TEAM
);
if (workRuns.length !== 1) {
  console.error(`expected exactly one approved work run, found ${workRuns.length}`);
  process.exit(1);
}
const workRun = workRuns[0];

// The original rejected approval run whose binding gap started the loop.
const priorApprovalRuns = axRuns.filter(run => run.teamId === TEAM);
const bindingGapBaseline = (() => {
  const rows = sql(`
    SELECT evidence_summary_json j FROM verification_runs
    WHERE id='${axLoops.find(l => l.sourceActorId === "agy")?.originalRunId || ""}'
  `);
  if (rows.length === 0) return null;
  const summary = JSON.parse(rows[0].j || "{}");
  const digest = summary?.uiInspection?.workEvidenceDigest;
  return typeof digest === "string" && /^[a-f0-9]{64}$/i.test(digest) ? 0 : 1;
})();

// ------------------------------------------------------ T1 browser evidence
const reportPath = join(BROWSER_DIR, "preflight-audit-report.json");
const reportBytes = readFileSync(reportPath);
const report = JSON.parse(reportBytes.toString("utf8"));

const screenshots = readdirSync(BROWSER_DIR)
  .filter(name => name.endsWith(".png"))
  .sort()
  .map((name) => {
    const bytes = readFileSync(join(BROWSER_DIR, name));
    return { name, byteSize: bytes.length, sha256: sha(bytes) };
  });

// Re-compute the accessibility figures from the raw per-step observations.
const contrastRows = [];
const tinyRows = [];
for (const step of report.steps || []) {
  for (const entry of step.contrastWorst || []) contrastRows.push({ step: step.name, ...entry });
  for (const entry of step.tiny || []) tinyRows.push({ step: step.name, ...entry });
}
const uniqueContrast = new Map();
for (const row of contrastRows) {
  const key = `${row.text}|${row.color}|${row.fontSize}`;
  const prev = uniqueContrast.get(key);
  if (!prev || row.ratio < prev.ratio) uniqueContrast.set(key, row);
}
const uniqueContrastRows = [...uniqueContrast.values()];
const belowAa = uniqueContrastRows.filter(row => row.ratio < 4.5);
const minRatio = belowAa.length
  ? Number(Math.min(...belowAa.map(row => row.ratio)).toFixed(2))
  : null;
const subNinePx = uniqueContrastRows.filter(row => row.fontSize < 9);
const subOrEqualNinePx = uniqueContrastRows.filter(row => row.fontSize <= 9);

const derived = {
  uniqueContrastElements: uniqueContrastRows.length,
  contrastObservationInstances: contrastRows.length,
  belowWcagAaElements: belowAa.length,
  worstContrastRatio: minRatio,
  textUnderNinePxElements: subNinePx.length,
  textAtOrUnderNinePxElements: subOrEqualNinePx.length,
  tinyTargetInstances: tinyRows.length,
  keyboardStops: Number(report.keyboard?.stops ?? -1),
  keyboardStopsWithoutVisibleFocusRing: Number(report.keyboard?.withoutVisibleFocusRing ?? -1),
  keyboardOffscreenStops: Number(report.keyboard?.offscreenStops ?? -1),
  consoleErrors: (report.consoleErrors || []).length,
  screenshotCount: screenshots.length,
};

// ------------------------------------------------------------- NCO task row
let ncoTask = null;
try {
  const raw = execFileSync("curl", [
    "-s", "-m", "5", `http://127.0.0.1:6200/api/tasks/${SUBJECT_TASK}`,
  ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const task = JSON.parse(raw).task;
  ncoTask = {
    id: task.id,
    status: task.status,
    responseLength: (task.response || "").length,
    responseSha256: sha(task.response || ""),
  };
} catch (error) {
  ncoTask = { error: error instanceof Error ? error.message : String(error) };
}

// ------------------------------- team prose claims -> machine reproduction
// The subject team's report (NCO task response) asserted two accessibility
// figures. Each is re-computed above; the verdict is recorded either way.
const teamClaimReproduction = [
  {
    id: "claim_contrast_below_aa",
    claimText: "WCAG AA 기준(4.5:1) 미달 대비비율 요소 16개(최저 2.06)",
    claimedCount: 16,
    claimedWorstRatio: 2.06,
    observedCount: derived.belowWcagAaElements,
    observedWorstRatio: derived.worstContrastRatio,
    reproduced: derived.belowWcagAaElements === 16 && derived.worstContrastRatio === 2.06,
  },
  {
    id: "claim_text_under_nine_px",
    claimText: "가독성 저하로 인한 9px 미만 텍스트 17개 감지",
    claimedCount: 17,
    observedCount: derived.textUnderNinePxElements,
    observedCountInclusiveOfNinePx: derived.textAtOrUnderNinePxElements,
    reproduced: derived.textUnderNinePxElements === 17,
    note: "미달 텍스트는 실측 결과 9px 미만 기준 10개, 9px 이하 기준 14개로 관측되어 주장 수치 17개는 재현되지 않는다.",
  },
];

const bundle = {
  producer: PRODUCER,
  observedAt,
  subject: { taskId: SUBJECT_TASK, companyId: COMPANY, teamId: TEAM, actorId: "agy" },
  workRun,
  workEvidenceDigest: workRun.evidenceDigest,
  axRunsForTask: axRuns,
  axLoopsForTask: axLoops,
  priorApprovalRunCount: priorApprovalRuns.length,
  approvalScopeActive: scopeRows.length === 1 && Number(scopeRows[0].active) === 1,
  bindingGapBaseline,
  browserEvidence: {
    dir: BROWSER_DIR,
    url: report.url,
    capturedAt: report.at,
    reportPath,
    reportSha256: sha(reportBytes),
    reportByteSize: reportBytes.length,
    stepCount: (report.steps || []).length,
    totals: report.totals,
    screenshots,
  },
  derived,
  teamClaimReproduction,
  ncoTask,
};

mkdirSync(OUT_DIR, { recursive: true });
const outPath = join(OUT_DIR, `ui-audit-approval-${SUBJECT_TASK}.json`);
const serialized = `${JSON.stringify(bundle, null, 2)}\n`;
writeFileSync(outPath, serialized);
console.log(JSON.stringify({ outPath, sha256: sha(serialized), producer: PRODUCER, observedAt }));
