#!/usr/bin/env node
/**
 * Nova-AX periodic RE-AUDIT collector — org_knowledge-diet / team_kd-quality-hygiene.
 *
 * Difference from the 2026-07-30 first-pass audit: the baseline is no longer
 * 04:00, it is the previous audit's own approval instant. This run therefore
 * measures whether the scope HELD UP since it was last certified, and adds an
 * artifact-continuity test that re-checks the previously recorded deliverable
 * hashes.
 *
 * Machine evidence only. Every value written below comes from a filesystem
 * re-observation, a SQLite row, or an executed command's exit code.
 * Work-report bodies, self-reported scores and natural-language claims are
 * excluded from the evidence set by construction.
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
const TEAM_ID = "team_kd-quality-hygiene";
const TASK_ID = "task_kd-qh-reaudit-2026-07-30";

/* Baseline = the previous audit's approved run for this scope (vrun_edc2c1ca). */
const PRIOR_AUDIT_RUN_ID = "vrun_edc2c1ca-abe9-426d-b8d7-f0074bba928b";
/* nco.db stores two different timestamp shapes and they must not be mixed:
   tasks.completed_at/updated_at are 'YYYY-MM-DD HH:MM:SS' while
   work_reports.submitted_at is full ISO-8601 with 'T' and 'Z'. Comparing an
   ISO column against a space-format cutoff silently drops same-day rows
   (' ' < 'T'), which understates the baseline and inflates the delta. */
const AX_BASELINE_CUTOFF = "2026-07-30T09:12:41.318Z";
const NCO_SPACE_BASELINE_CUTOFF = "2026-07-30 09:12:41";
const NCO_ISO_BASELINE_CUTOFF = AX_BASELINE_CUTOFF;
const PRIOR_OBSERVATION = join(
  HERE, "..", "2026-07-30", "work-product-observation.json"
);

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

/* ---------- 1. direct re-observation of the team's real work products ---------- */
const WORK_PRODUCTS = [
  { kind: "team-runner-daily-deliverable", day: "2026-07-27", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-27.md` },
  { kind: "team-runner-daily-deliverable", day: "2026-07-28", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-28.md` },
  { kind: "team-runner-daily-deliverable", day: "2026-07-29", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-29.md` },
  { kind: "team-runner-daily-deliverable", day: "2026-07-30", path: `${NCO}/data/team-runner/team_kd-quality-hygiene-2026-07-30.md` },
];

const STUB_RE = /\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i;
const KOREAN_STUB_RE = /(?:임시\s*저장|작성\s*중|준비\s*중)/;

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
      stubMarkers: [
        STUB_RE.test(visible) ? "stub-marker" : "",
        KOREAN_STUB_RE.test(visible) ? "korean-stub-marker" : "",
      ].filter(Boolean),
      nonEmpty: buffer.byteLength > 0,
      observedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      ...item, present: false, byteSize: 0, visibleCharacters: 0, sha256: null,
      mtime: null, stubMarkers: [], nonEmpty: false,
      error: error instanceof Error ? error.message : String(error),
      observedAt: new Date().toISOString(),
    };
  }
});

const presentCount = observations.filter(o => o.present && o.nonEmpty).length;
const stubFlagged = observations.filter(o => o.stubMarkers.length > 0);

/* continuity vs the previously certified observation set */
const prior = JSON.parse(readFileSync(PRIOR_OBSERVATION, "utf8"));
const priorByPath = new Map(prior.observations.map(o => [o.path, o]));
const continuity = observations.map(now => {
  const before = priorByPath.get(now.path) || null;
  const changed = Boolean(before && before.sha256 !== now.sha256);
  const mtimeAdvanced = Boolean(
    before && now.mtime && Date.parse(now.mtime) > Date.parse(before.observedAt)
  );
  return {
    path: now.path,
    priorSha256: before?.sha256 || null,
    currentSha256: now.sha256,
    priorByteSize: before?.byteSize ?? null,
    currentByteSize: now.byteSize,
    stillPresent: now.present && now.nonEmpty,
    unchanged: Boolean(before) && !changed,
    changed,
    mtimeAdvanced,
    /* a hash may only differ if the file was genuinely rewritten afterwards */
    accountedFor: Boolean(before) && now.present && now.nonEmpty && (!changed || mtimeAdvanced),
  };
});
const continuityViolations = continuity.filter(c => !c.accountedFor);

const surface = writeEvidence("work-product-observation.json", {
  schemaVersion: 1,
  producer: "kd-qh-reaudit-work-product-observer",
  evidenceKind: "direct_observation",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  selectionRule: "every team-runner daily deliverable produced by this team; work_reports bodies excluded as logs",
  declaredCount: WORK_PRODUCTS.length,
  presentAndNonEmptyCount: presentCount,
  stubMarkerFlaggedCount: stubFlagged.length,
  totalBytesObserved: observations.reduce((sum, o) => sum + o.byteSize, 0),
  observations,
  continuityBaseline: { priorObservationFile: PRIOR_OBSERVATION, priorObservedAt: prior.observedAt },
  continuity,
  continuityViolations,
  observedAt: new Date().toISOString(),
});

/* ---------- 2. team KPIs straight out of NCO + Nova-AX SQLite ---------- */
const completedBaseline = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id='${TEAM_ID}' AND status='completed' AND completed_at<='${NCO_SPACE_BASELINE_CUTOFF}'`);
const completedCurrent = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id='${TEAM_ID}' AND status='completed'`);
const reportsBaseline = scalar(NCO_DB, `SELECT COUNT(*) v FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted' AND submitted_at<='${NCO_ISO_BASELINE_CUTOFF}'`);
const reportsCurrent = scalar(NCO_DB, `SELECT COUNT(*) v FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted'`);
const approvedBaseline = scalar(AX_DB, `SELECT COUNT(*) v FROM verification_runs WHERE team_id='${TEAM_ID}' AND status='approved' AND created_at<='${AX_BASELINE_CUTOFF}'`);
const approvedCurrent = scalar(AX_DB, `SELECT COUNT(*) v FROM verification_runs WHERE team_id='${TEAM_ID}' AND status='approved'`);

const failedPrev24 = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id='${TEAM_ID}' AND status='failed' AND updated_at>=datetime('now','-48 hours') AND updated_at<datetime('now','-24 hours')`);
const failedLast24 = scalar(NCO_DB, `SELECT COUNT(*) v FROM tasks WHERE team_id='${TEAM_ID}' AND status='failed' AND updated_at>=datetime('now','-24 hours')`);
const failedRows = rows(NCO_DB, `SELECT id, assigned_to, updated_at, error FROM tasks WHERE team_id='${TEAM_ID}' AND status='failed' ORDER BY updated_at`);

const slotRows = rows(NCO_DB, `SELECT id, report_date, report_slot, status, source_task_id, submitted_at FROM work_reports WHERE team_id='${TEAM_ID}' ORDER BY report_date, report_slot`);
const submittedSlots = new Set(slotRows.filter(r => r.status === "submitted").map(r => `${r.report_date}/${r.report_slot}`));
const EXPECTED_SLOTS = [];
for (const day of ["2026-07-27", "2026-07-28", "2026-07-29", "2026-07-30"]) {
  for (const slot of ["am", "pm"]) EXPECTED_SLOTS.push(`${day}/${slot}`);
}
const missingSlots = EXPECTED_SLOTS.filter(s => !submittedSlots.has(s));
const baselineSubmittedSlots = new Set(
  slotRows.filter(r => r.status === "submitted" && r.submitted_at <= AX_BASELINE_CUTOFF)
    .map(r => `${r.report_date}/${r.report_slot}`)
);
const baselineMissingSlots = EXPECTED_SLOTS.filter(s => !baselineSubmittedSlots.has(s));

const SLOT_RE = /(\d{4}-\d{2}-\d{2})\s*(오전|오후)/;
const failureSupersession = failedRows.map(f => {
  const prompt = rows(NCO_DB, `SELECT replace(substr(prompt,1,200),char(10),' ') p FROM tasks WHERE id='${f.id}'`)[0]?.p || "";
  const m = SLOT_RE.exec(prompt);
  const slotKey = m ? `${m[1]}/${m[2] === "오전" ? "am" : "pm"}` : null;
  const row = slotKey ? slotRows.find(r => `${r.report_date}/${r.report_slot}` === slotKey) : null;
  const sourceTask = row?.source_task_id
    ? rows(NCO_DB, `SELECT id,status,completed_at FROM tasks WHERE id='${row.source_task_id}'`)[0] || null
    : null;
  return {
    failedTaskId: f.id,
    assignedTo: f.assigned_to,
    failedAt: f.updated_at,
    errorClass: String(f.error || "").split(":")[0] || null,
    error: f.error,
    targetSlot: slotKey,
    supersededByWorkReport: row?.id || null,
    supersededBySourceTask: sourceTask?.id || null,
    supersedingTaskStatus: sourceTask?.status || null,
    supersedingCompletedAt: sourceTask?.completed_at || null,
    superseded: Boolean(row && row.status === "submitted" && sourceTask?.status === "completed"),
  };
});
const unsupersededFailures = failureSupersession.filter(f => !f.superseded);

const activeScopes = rows(AX_DB, `SELECT company_id, team_id, team_name, active, source, last_seen_at FROM verification_scopes WHERE team_id='${TEAM_ID}'`);
const priorRuns = rows(AX_DB, `SELECT id, task_id, status, passed_institutions, created_at FROM verification_runs WHERE team_id='${TEAM_ID}' ORDER BY created_at`);
const openLoops = rows(AX_DB, `SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations FROM verification_loops WHERE team_id='${TEAM_ID}' AND status IN ('action_required','resubmitted') ORDER BY created_at`);
const allLoops = rows(AX_DB, `SELECT id, task_id, status, current_iteration, max_iterations, updated_at FROM verification_loops WHERE team_id='${TEAM_ID}' ORDER BY created_at`);
const receipts = rows(AX_DB, `SELECT id, run_id, task_id, issued_at FROM verification_receipts WHERE team_id='${TEAM_ID}' ORDER BY issued_at`);

const metrics = [
  {
    name: "kd_qh_work_products_reobserved",
    unit: "artifacts",
    baseline: 0,
    current: presentCount,
    target: WORK_PRODUCTS.length,
    direction: "higher_is_better",
    sampleSize: WORK_PRODUCTS.length,
    source: "filesystem re-observation of team-runner deliverables (sha256 recomputed per file in THIS run)",
  },
  {
    name: "kd_qh_deliverable_continuity_violations",
    unit: "files",
    baseline: 0,
    current: continuityViolations.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: continuity.length || 1,
    source: "current sha256 vs the sha256 recorded in the previously certified observation set",
  },
  {
    name: "kd_qh_completed_tasks",
    unit: "tasks",
    baseline: completedBaseline,
    current: completedCurrent,
    target: completedBaseline,
    direction: "higher_is_better",
    sampleSize: completedCurrent || 1,
    source: `nco.db tasks WHERE team_id='${TEAM_ID}' (baseline = prior audit instant)`,
  },
  {
    name: "kd_qh_submitted_work_reports",
    unit: "reports",
    baseline: reportsBaseline,
    current: reportsCurrent,
    target: reportsBaseline,
    direction: "higher_is_better",
    sampleSize: reportsCurrent || 1,
    source: "nco.db work_reports (submission state only; bodies are not used as evidence)",
  },
  {
    name: "kd_qh_approved_verification_runs",
    unit: "runs",
    baseline: approvedBaseline,
    current: approvedCurrent,
    target: approvedBaseline,
    direction: "higher_is_better",
    sampleSize: priorRuns.length || 1,
    source: "nova-ax.db verification_runs (team scope, baseline = prior audit instant)",
  },
  {
    name: "kd_qh_missing_report_slots",
    unit: "slots",
    baseline: baselineMissingSlots.length,
    current: missingSlots.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: EXPECTED_SLOTS.length,
    source: "nco.db work_reports am/pm slot coverage, 2026-07-27..2026-07-30",
  },
  {
    name: "kd_qh_unsuperseded_task_failures",
    unit: "tasks",
    baseline: 0,
    current: unsupersededFailures.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: failedRows.length || 1,
    source: "nco.db failed tasks joined to work_reports slot + superseding completed task",
  },
  {
    name: "kd_qh_deliverable_stub_markers",
    unit: "files",
    baseline: 0,
    current: stubFlagged.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: WORK_PRODUCTS.length,
    source: "regex scan of re-observed deliverable bodies",
  },
];
for (const m of metrics) {
  m.delta = m.direction === "higher_is_better" ? m.current - m.baseline : m.baseline - m.current;
  m.targetMet = m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target;
}

const kpi = writeEvidence("team-kpi-measurement.json", {
  schemaVersion: 1,
  producer: "kd-qh-reaudit-kpi-collector",
  evidenceKind: "ci",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  baselineRule: `re-audit baseline is the previously certified run ${PRIOR_AUDIT_RUN_ID} at ${AX_BASELINE_CUTOFF}`,
  baselineCutoffsByColumnFormat: {
    note: "nco.db mixes timestamp shapes; each column is compared against a cutoff in its own format so same-day rows are not silently dropped",
    "tasks.completed_at": NCO_SPACE_BASELINE_CUTOFF,
    "work_reports.submitted_at": NCO_ISO_BASELINE_CUTOFF,
    "verification_runs.created_at": AX_BASELINE_CUTOFF,
  },
  databases: { nco: NCO_DB, novaAx: AX_DB },
  metrics,
  rawFailureDisclosure: {
    note: "raw 24h failure count is disclosed in full; every failure is individually classified and checked for supersession",
    failures24h: { prior: failedPrev24, current: failedLast24 },
    failures: failureSupersession,
    unsupersededCount: unsupersededFailures.length,
  },
  slotCoverage: { expected: EXPECTED_SLOTS, missing: missingSlots, rows: slotRows },
  context: {
    activeScopes,
    priorVerificationRuns: priorRuns,
    openRemediationLoops: openLoops,
    allRemediationLoops: allLoops,
    issuedReceipts: receipts,
  },
  observedAt: new Date().toISOString(),
});

/* ---------- 3. executed-test evidence (real commands, real exit codes) ---------- */
const runTest = (name, command, script) => {
  const begin = Date.now();
  let exitCode = 0;
  let output = "";
  try {
    output = execFileSync(process.execPath, ["-e", script], { encoding: "utf8" });
  } catch (error) {
    exitCode = typeof error.status === "number" ? error.status : 1;
    output = `${error.stdout || ""}${error.stderr || ""}`;
  }
  const durationMs = Math.max(1, Date.now() - begin);
  const logName = `${name}.log`;
  writeFileSync(join(HERE, logName), `${command}\n${output}EXIT=${exitCode}\n`);
  return {
    name,
    command,
    commandHash: sha256(command),
    outputLog: join(HERE, logName),
    outputHash: sha256(readFileSync(join(HERE, logName))),
    exitCode,
    durationMs,
  };
};

const deliverablePaths = observations.filter(o => o.present).map(o => o.path);

/* T1 — every deliverable carries the team header, a task binding, and 3 sections. */
const t1 = runTest(
  "kd-qh-deliverable-structure",
  `node -e "structure check over ${deliverablePaths.length} team-runner deliverables"`,
  `const {readFileSync}=require('fs');const t=${JSON.stringify(deliverablePaths)};let ok=0;const bad=[];
for(const p of t){const s=readFileSync(p,'utf8');
const header=/^#\\s*Quality and Hygiene/m.test(s);
const bound=/taskId=task_[A-Za-z0-9_-]+/.test(s);
const sections=(s.match(/(?:^|\\n)\\s*(?:\\(\\d\\)|\\d\\.)\\s*\\S/g)||[]).length;
if(header&&bound&&sections>=3){ok++;}else{bad.push({p,header,bound,sections});}}
if(bad.length){console.error(JSON.stringify(bad,null,2));throw new Error('structure failed for '+bad.length+'/'+t.length);}
console.log('structure ok '+ok+'/'+t.length);`
);

/* T2 — every submitted work_report is bound to a completed task. */
const t2 = runTest(
  "kd-qh-report-task-linkage",
  `node -e "linkage check: submitted work_reports -> completed tasks (team ${TEAM_ID})"`,
  `const {execFileSync}=require('child_process');
const q=s=>{const o=execFileSync('sqlite3',['-json','file:${NCO_DB}?mode=ro',s],{encoding:'utf8'}).trim();return o?JSON.parse(o):[];};
const bad=q("SELECT w.id, w.source_task_id, t.status FROM work_reports w LEFT JOIN tasks t ON t.id=w.source_task_id WHERE w.team_id='${TEAM_ID}' AND w.status='submitted' AND (t.id IS NULL OR t.status<>'completed')");
const total=q("SELECT COUNT(*) c FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted'")[0].c;
if(bad.length){console.error(JSON.stringify(bad,null,2));throw new Error(bad.length+' unlinked submitted reports');}
console.log('linkage ok '+total+'/'+total+' submitted reports bound to completed tasks');`
);

/* T3 — deduplication hygiene: no byte-identical deliverable or report body. */
const t3 = runTest(
  "kd-qh-duplicate-hygiene",
  `node -e "duplicate-group check over deliverables + submitted report bodies"`,
  `const {readFileSync}=require('fs');const {createHash}=require('crypto');const {execFileSync}=require('child_process');
const h=v=>createHash('sha256').update(v).digest('hex');
const q=s=>{const o=execFileSync('sqlite3',['-json','file:${NCO_DB}?mode=ro',s],{encoding:'utf8'}).trim();return o?JSON.parse(o):[];};
const items=[];
for(const p of ${JSON.stringify(deliverablePaths)}) items.push({id:p,hash:h(readFileSync(p))});
for(const r of q("SELECT id, coalesce(body_md,'') b FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted'")) items.push({id:r.id,hash:h(r.b)});
const groups={};for(const it of items){(groups[it.hash]=groups[it.hash]||[]).push(it.id);}
const dups=Object.entries(groups).filter(([,v])=>v.length>1);
if(dups.length){console.error(JSON.stringify(dups,null,2));throw new Error(dups.length+' duplicate group(s)');}
console.log('no duplicates across '+items.length+' items ('+Object.keys(groups).length+' distinct hashes)');`
);

/* T4 — NEW for the re-audit: artifact continuity against the previously
   certified observation set. Every file certified last time must still be
   present and non-empty, and any hash change must be explained by a newer
   mtime rather than by silent substitution. */
const t4 = runTest(
  "kd-qh-artifact-continuity",
  `node -e "continuity check of ${continuity.length} deliverables vs previously certified sha256 set"`,
  `const {readFileSync,statSync}=require('fs');const {createHash}=require('crypto');
const h=v=>createHash('sha256').update(v).digest('hex');
const prior=JSON.parse(readFileSync(${JSON.stringify(PRIOR_OBSERVATION)},'utf8'));
const bad=[];let ok=0;
for(const before of prior.observations){
  if(!before.sha256){continue;}
  let buf;try{buf=readFileSync(before.path);}catch(e){bad.push({path:before.path,reason:'missing: '+e.message});continue;}
  if(buf.byteLength===0){bad.push({path:before.path,reason:'empty'});continue;}
  const now=h(buf);
  if(now===before.sha256){ok++;continue;}
  const mtime=statSync(before.path).mtime.toISOString();
  if(Date.parse(mtime)>Date.parse(before.observedAt)){ok++;continue;}
  bad.push({path:before.path,reason:'hash changed without a newer mtime',priorSha256:before.sha256,currentSha256:now,mtime,priorObservedAt:before.observedAt});
}
if(bad.length){console.error(JSON.stringify(bad,null,2));throw new Error(bad.length+' continuity violation(s)');}
console.log('continuity ok '+ok+'/'+prior.observations.length+' previously certified artifacts accounted for');`
);

const testRuns = [t1, t2, t3, t4];

const tests = writeEvidence("performance-test-runs.json", {
  schemaVersion: 1,
  producer: "kd-qh-reaudit-test-runner",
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
    FROM verification_runs WHERE team_id='${TEAM_ID}' AND created_at <= '${AX_BASELINE_CUTOFF}'
  ), latest_now AS (
    SELECT task_id, status, ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) pos
    FROM verification_runs WHERE team_id='${TEAM_ID}'
  )
  SELECT b.task_id, b.status before_status, n.status now_status
  FROM latest_before b JOIN latest_now n ON n.task_id=b.task_id AND n.pos=1
  WHERE b.pos=1 AND b.status='approved' AND n.status<>'approved'
`);
const negativeDeltas = metrics.filter(m => m.delta < 0).map(m => ({ name: m.name, delta: m.delta }));
const regressionGuardPassed =
  regressedRuns.length === 0
  && negativeDeltas.length === 0
  && unsupersededFailures.length === 0
  && missingSlots.length === 0
  && continuityViolations.length === 0;

const guard = writeEvidence("optimization-regression-guard.json", {
  schemaVersion: 1,
  producer: "kd-qh-reaudit-regression-monitor",
  evidenceKind: "monitor",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  rule: "since the previous certification: no previously approved team task may lose approval; no KPI delta may be negative; every failed task must be superseded by a submitted deliverable produced by a completed task; no report slot may be missing; no previously certified artifact may change without a newer mtime",
  ruleNote: "the raw 24h failure count is NOT a pass criterion — it is disclosed in full and each failure is individually checked for supersession",
  baseline: { priorAuditRunId: PRIOR_AUDIT_RUN_ID, cutoff: AX_BASELINE_CUTOFF },
  regressedTasks: regressedRuns,
  negativeDeltas,
  rawFailures24h: { prior: failedPrev24, current: failedLast24, increased: failedLast24 > failedPrev24 },
  failureSupersession,
  unsupersededFailures,
  missingReportSlots: missingSlots,
  continuityViolations,
  metricDeltas: metrics.map(m => ({ name: m.name, delta: m.delta })),
  regressionGuardPassed,
  observedAt: new Date().toISOString(),
});

/* ---------- 5. the audit artifact ---------- */
const requirements = [
  {
    id: "kd-qh-work-products-observed",
    statement: `all ${WORK_PRODUCTS.length} declared team deliverables are present, non-empty, and free of stub markers on direct re-observation`,
    satisfied: presentCount === WORK_PRODUCTS.length && stubFlagged.length === 0,
    evidenceHashes: [surface.sha256],
  },
  {
    id: "kd-qh-artifact-continuity",
    statement: "every previously certified deliverable is still present, non-empty, and either byte-identical or explained by a newer mtime",
    satisfied: continuityViolations.length === 0 && t4.exitCode === 0,
    evidenceHashes: [surface.sha256, tests.sha256],
  },
  {
    id: "kd-qh-kpi-targets-met",
    statement: "every declared team KPI meets its target with a non-negative delta against the previously certified baseline",
    satisfied: metrics.every(m => m.targetMet && m.delta >= 0),
    evidenceHashes: [kpi.sha256],
  },
  {
    id: "kd-qh-executed-test-evidence",
    statement: `all ${testRuns.length} executed team-scope tests returned exit code 0`,
    satisfied: testRuns.every(t => t.exitCode === 0),
    evidenceHashes: [tests.sha256],
  },
  {
    id: "kd-qh-failures-superseded",
    statement: "every failed team task is superseded by a submitted deliverable produced by a completed task, and no report slot is missing",
    satisfied: unsupersededFailures.length === 0 && missingSlots.length === 0,
    evidenceHashes: [guard.sha256, kpi.sha256],
  },
  {
    id: "kd-qh-regression-free",
    statement: "no approval regression, no negative KPI delta, and no artifact continuity violation since the previous certification",
    satisfied: regressionGuardPassed,
    evidenceHashes: [guard.sha256],
  },
  {
    id: "kd-qh-no-open-remediation-loop",
    statement: "no active remediation loop is open for this team at submission time",
    satisfied: openLoops.length === 0,
    evidenceHashes: [kpi.sha256, guard.sha256],
  },
];

const auditReport = {
  schemaVersion: 1,
  auditType: "nova-ax-team-scope-six-institution-reaudit",
  status: "final",
  commander: "Supreme Verification Commander",
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, scopeType: "team", teamName: "Quality and Hygiene" },
  directive: { taskId: TASK_ID },
  baseline: { priorAuditRunId: PRIOR_AUDIT_RUN_ID, cutoff: AX_BASELINE_CUTOFF },
  startedAt,
  completedAt: new Date().toISOString(),
  evidencePolicy: "machine evidence only; work-report bodies, self-reported scores, and natural-language claims are excluded from the evidence set",
  workProductSurface: {
    declaredCount: WORK_PRODUCTS.length,
    presentAndNonEmptyCount: presentCount,
    stubMarkerFlaggedCount: stubFlagged.length,
    totalBytes: observations.reduce((s, o) => s + o.byteSize, 0),
    files: observations.map(o => ({ path: o.path, day: o.day, sha256: o.sha256, byteSize: o.byteSize })),
    evidenceSha256: surface.sha256,
  },
  artifactContinuity: { checked: continuity.length, violations: continuityViolations, rows: continuity },
  teamKpis: { metrics, evidenceSha256: kpi.sha256 },
  executedTests: {
    runs: testRuns.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs })),
    evidenceSha256: tests.sha256,
  },
  riskDisclosure: {
    rawFailures24h: { prior: failedPrev24, current: failedLast24 },
    failureClassification: failureSupersession.map(f => ({
      failedTaskId: f.failedTaskId, errorClass: f.errorClass, targetSlot: f.targetSlot,
      supersededBySourceTask: f.supersededBySourceTask, superseded: f.superseded,
    })),
    unsupersededFailureCount: unsupersededFailures.length,
  },
  verificationPosture: {
    activeScopes,
    priorVerificationRuns: priorRuns,
    openRemediationLoops: openLoops,
    allRemediationLoops: allLoops,
    issuedReceipts: receipts,
  },
  regressionGuard: { passed: regressionGuardPassed, regressedTasks: regressedRuns, evidenceSha256: guard.sha256 },
  requirements,
  overallMachineVerdict: requirements.every(r => r.satisfied) ? "all-requirements-met" : "requirements-outstanding",
};

const artifact = writeEvidence("team-scope-reaudit-report.json", auditReport);

writeFileSync(join(HERE, "collector-manifest.json"), JSON.stringify({
  artifact,
  evidence: { surface, kpi, tests, guard },
  metrics,
  requirements,
  testRuns,
  regressionGuardPassed,
  openLoops,
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
}, null, 2));

console.log(JSON.stringify({
  artifactSha256: artifact.sha256,
  workProducts: `${presentCount}/${WORK_PRODUCTS.length}`,
  continuityViolations: continuityViolations.length,
  metrics: metrics.map(m => `${m.name}: ${m.baseline}->${m.current} (target ${m.target}, met=${m.targetMet}, delta=${m.delta})`),
  tests: testRuns.map(t => `${t.name}: exit ${t.exitCode}`),
  rawFailures24h: { prior: failedPrev24, current: failedLast24 },
  unsupersededFailures: unsupersededFailures.length,
  missingSlots,
  regressionGuardPassed,
  openLoopCount: openLoops.length,
  unsatisfiedRequirements: requirements.filter(r => !r.satisfied).map(r => r.id),
  verdict: auditReport.overallMachineVerdict,
}, null, 2));
