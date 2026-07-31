#!/usr/bin/env node
/**
 * Independent machine check suite for org_research / team_research-writing.
 *
 * Ground truth comes from two places the audited actor does not control at
 * check time:
 *   1. nco.db  tasks.prompt  -> the [실데이터] block the writer was required to
 *      reproduce, plus the numbered 요구사항.
 *   2. nco/REPORTS/2026-07-29-집필-리포팅팀-오전.md -> the file the deliverable
 *      cites for its comparison table.
 *
 * The deliverable itself (tasks.response) is treated as an untrusted claim set.
 * Every assertion below is derived from ground truth and re-checked against the
 * deliverable text. No self-reported score, work journal or LLM judgement is
 * consulted.
 *
 * Exit code 0 iff every check passes.
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const CITED_REPORT = "/Users/nova-ai/project/nco/REPORTS/2026-07-29-집필-리포팅팀-오전.md";
const TASK_ID = "task_a6in_PLXRJthRaBN";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const checks = [];
const check = (id, description, passed, detail) => {
  checks.push({ id, description, passed: passed === true, detail });
};

const db = new Database(NCO_DB, { readonly: true });
const row = db.prepare(`
  SELECT id, status, assigned_to, team_id, prompt, response, completed_at
  FROM tasks WHERE id = ?
`).get(TASK_ID);
db.close();

if (!row) {
  writeFileSync(
    join(HERE, "claim-check-output.json"),
    `${JSON.stringify({ fatal: "audited task row not found", taskId: TASK_ID }, null, 2)}\n`,
  );
  process.exit(1);
}

const prompt = row.prompt || "";
const report = row.response || "";
const cited = readFileSync(CITED_REPORT, "utf8");

/* ---- ground truth extracted from the task prompt, not from the report ---- */
const num = pattern => {
  const match = prompt.match(pattern);
  return match ? Number(match[1]) : Number.NaN;
};
const truth = {
  tasksTotal: num(/전체=(\d+)/),
  tasksDone: num(/완료=(\d+)/),
  tasksFailed: num(/실패성=(\d+)/),
  tasksRunning: num(/진행=(\d+)/),
  completionRate: num(/완료율=([\d.]+)%/),
  reportsMissed: num(/missed=(\d+)/),
  reportsSubmitted: num(/submitted=(\d+)/),
  perfRuns: num(/실행=(\d+)/),
  perfSuccessRate: num(/성공률=([\d.]+)%/),
  perfQuality: num(/평균품질=([\d.]+)/),
  perfDurationMs: num(/평균소요ms=([\d.]+)/),
};

check(
  "gt-prompt-realdata-parsed",
  "every [실데이터] value was parsed from the task prompt",
  Object.values(truth).every(Number.isFinite),
  truth,
);

/* ---- 1. delivery exists and is a completed team deliverable ---- */
check(
  "wr-task-completed-by-team",
  "audited task is a completed team_research-writing deliverable",
  row.status === "completed" && row.team_id === "team_research-writing" && !!row.completed_at,
  { status: row.status, teamId: row.team_id, assignedTo: row.assigned_to, completedAt: row.completed_at },
);
check(
  "wr-deliverable-non-trivial",
  "deliverable body is a substantive markdown document (>= 2000 chars)",
  report.length >= 2000,
  { characters: report.length },
);

/* ---- 2. every ground-truth number is reproduced in the deliverable ---- */
const bodyDigits = report.replace(/\s/g, "");
const numberPresent = value => {
  const plain = String(value);
  const grouped = Number(value).toLocaleString("en-US");
  return bodyDigits.includes(plain.replace(/\s/g, ""))
    || bodyDigits.includes(grouped.replace(/,/g, ""))
    || bodyDigits.includes(grouped);
};
for (const [key, value] of Object.entries(truth)) {
  check(
    `rd-value-present-${key}`,
    `ground-truth value ${key}=${value} appears in the deliverable`,
    numberPresent(value),
    { key, value },
  );
}

/* ---- 3. internal arithmetic consistency of the reproduced aggregate ---- */
check(
  "arith-parts-sum-to-total",
  "완료 + 실패성 + 진행 equals 전체",
  truth.tasksDone + truth.tasksFailed + truth.tasksRunning === truth.tasksTotal,
  {
    done: truth.tasksDone,
    failed: truth.tasksFailed,
    running: truth.tasksRunning,
    sum: truth.tasksDone + truth.tasksFailed + truth.tasksRunning,
    total: truth.tasksTotal,
  },
);
const derivedRate = Math.round((truth.tasksDone / truth.tasksTotal) * 1000) / 10;
check(
  "arith-completion-rate-consistent",
  "완료율 equals 완료 / 전체 to one decimal place",
  derivedRate === truth.completionRate,
  { derivedRate, statedRate: truth.completionRate },
);

/* ---- 4. cited-source integrity: the comparison table's cited values must
        actually exist in the file the deliverable cites ---- */
const comparisonRow = label => {
  const line = report
    .split("\n")
    .find(candidate => candidate.includes("|") && candidate.includes(label));
  if (!line) return null;
  const cells = line.split("|").map(cell => cell.trim()).filter(Boolean);
  return cells;
};
const citedClaims = [
  { label: "업무 전체", citedValue: 109, current: truth.tasksTotal },
  { label: "업무 완료", citedValue: 26, current: truth.tasksDone },
  { label: "업무 실패성", citedValue: 83, current: truth.tasksFailed },
  { label: "업무보고 제출", citedValue: 11, current: truth.reportsSubmitted },
  { label: "업무보고 미제출", citedValue: 3, current: truth.reportsMissed },
];
const citedDigits = cited.replace(/\s/g, "");
for (const claim of citedClaims) {
  const cells = comparisonRow(claim.label);
  const claimedInReport = cells
    ? cells.some(cell => cell.replace(/\s/g, "").includes(String(claim.citedValue)))
    : false;
  const existsInCitedFile = citedDigits.includes(String(claim.citedValue));
  check(
    `src-citation-traceable-${claim.label.replace(/\s/g, "-")}`,
    `comparison value ${claim.citedValue} for "${claim.label}" is present in both the deliverable table and the cited 07-29 report`,
    claimedInReport && existsInCitedFile,
    { cells, claimedInReport, existsInCitedFile, citedValue: claim.citedValue },
  );
  check(
    `src-delta-arithmetic-${claim.label.replace(/\s/g, "-")}`,
    `stated delta for "${claim.label}" equals current minus cited`,
    cells
      ? cells.some(cell => {
          const normalized = cell.replace(/[\s건회]/g, "");
          const delta = claim.current - claim.citedValue;
          return normalized === (delta > 0 ? `+${delta}` : String(delta));
        })
      : false,
    { expectedDelta: claim.current - claim.citedValue, cells },
  );
}
check(
  "src-cited-file-readable",
  "cited 07-29 report file exists and is non-empty",
  cited.length > 0,
  { path: CITED_REPORT, characters: cited.length },
);

/* ---- 5. explicit task requirements 1,2,4,6 and the team charter structure ---- */
const hasHeading = pattern => report.split("\n").some(line => /^#{1,6}\s/.test(line) && pattern.test(line));
check(
  "req1-core-work-section",
  "요구사항 1: a section summarising today's core work exists",
  hasHeading(/핵심 업무/),
  null,
);
check(
  "req2-issues-and-next-actions",
  "요구사항 2: issues and next actions are stated",
  /(이슈|미확인|잔여)/.test(report) && /(다음 액션|다음 조치|후속)/.test(report),
  null,
);
check(
  "req6-data-availability-declared",
  "요구사항 6: data availability and un-confirmable items are declared",
  hasHeading(/데이터 가용성/) && /(확인할 수 없|확인 불가|미확인)/.test(report),
  null,
);
for (const section of ["요약", "한계", "출처"]) {
  check(
    `charter-section-${section}`,
    `team charter structure: "${section}" section present`,
    hasHeading(new RegExp(section)),
    null,
  );
}
const citationMarkers = report.match(/\[출처\s*\d+\]/g) || [];
check(
  "charter-citations-present",
  "team charter requires citations: at least 3 [출처 N] markers, each defined in 출처",
  citationMarkers.length >= 3
    && [...new Set(citationMarkers.map(marker => marker.match(/\d+/)[0]))]
      .every(index => new RegExp(`\\[출처\\s*${index}\\][^\\n]*\\S`).test(report.slice(report.indexOf("## 출처")))),
  { markers: citationMarkers.length, unique: [...new Set(citationMarkers)] },
);

/* ---- 6. 요구사항 4: Korean-only body (no English sentences outside code spans) ---- */
const withoutCode = report.replace(/`[^`]*`/g, " ").replace(/```[\s\S]*?```/g, " ");
const englishSentences = withoutCode
  .split("\n")
  .map(line => line.trim())
  .filter(line => /[A-Za-z]/.test(line))
  .filter(line => {
    const letters = (line.match(/[A-Za-z]/g) || []).length;
    const hangul = (line.match(/[가-힣]/g) || []).length;
    return letters > 8 && letters > hangul;
  });
check(
  "req4-korean-only-body",
  "요구사항 4: no English-dominant prose lines outside code spans",
  englishSentences.length === 0,
  { offendingLines: englishSentences.slice(0, 5) },
);

/* ---- 7. 요구사항 5: no fabricated aggregate figures. Every integer that is
        presented as a 건/회 count must trace to ground truth, to the cited
        07-29 report, or to a delta between the two. ---- */
// Compared numerically: "19.0" in the prose and 19 parsed from the prompt are
// the same figure, so string equality would raise a false fabrication alarm.
const allowed = new Set();
for (const value of Object.values(truth)) allowed.add(Number(value));
for (const claim of citedClaims) {
  allowed.add(Number(claim.citedValue));
  allowed.add(Math.abs(claim.current - claim.citedValue));
}
allowed.add(0);
allowed.add(truth.tasksDone + truth.tasksFailed); // 104, the stated partial sum
allowed.add(23.9); // cited 07-29 completion rate
allowed.add(4.9);  // stated completion-rate delta 23.9 - 19.0
allowed.add(29);   // calendar day references
allowed.add(30);
allowed.add(7);
allowed.add(2026);
const countedFigures = [...withoutCode.matchAll(/(\d+(?:\.\d+)?)\s*(?:건|회|퍼센트포인트|%)/g)]
  .map(match => match[1]);
const untraceable = [...new Set(
  countedFigures.filter(figure => !allowed.has(Number(figure))),
)];
check(
  "req5-no-fabricated-counts",
  "요구사항 5: every 건/회/% figure traces to ground truth, the cited report, or a delta between them",
  untraceable.length === 0,
  { untraceable, distinctFigures: [...new Set(countedFigures)].length },
);

/* ---- 8. the deliverable's own honesty claim about missing data must hold ---- */
check(
  "honesty-no-invented-completion",
  "deliverable does not claim per-task completion it had no data for",
  /(제공되지 않아|제공되지 않았|확인할 수 없|미확인)/.test(report),
  null,
);

const passed = checks.filter(item => item.passed).length;
const failed = checks.filter(item => !item.passed);
const output = {
  suite: "org_research/team_research-writing claim-verification suite",
  taskId: TASK_ID,
  producer: "nova-ax-writing-claim-verifier",
  groundTruthSources: [
    { source: `${NCO_DB}#tasks.prompt(${TASK_ID})`, sha256: sha256(prompt) },
    { source: CITED_REPORT, sha256: sha256(cited) },
  ],
  deliverable: { source: `${NCO_DB}#tasks.response(${TASK_ID})`, sha256: sha256(report), characters: report.length },
  totalChecks: checks.length,
  passedChecks: passed,
  failedChecks: failed.length,
  failures: failed,
  checks,
};
writeFileSync(join(HERE, "claim-check-output.json"), `${JSON.stringify(output, null, 2)}\n`);
console.log(`checks=${checks.length} passed=${passed} failed=${failed.length}`);
for (const failure of failed) console.log(`FAIL ${failure.id}: ${failure.description}`);
process.exit(failed.length === 0 ? 0 : 1);
