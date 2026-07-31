#!/usr/bin/env node
/**
 * Independent machine collector — org_ui-inspection / team_ui-ax-design
 * Audited task: task_KpllPVFUyRYbrUfd
 *
 * Reads the team's ACTUAL delivered output straight out of NCO's SQLite
 * (read-only), then runs mechanical checks derived from the task's own
 * [검증기준]. No LLM judgement, no self-report, no work journal.
 *
 * Exit 0 only when every check passes AND the negative control detects
 * every injected defect (proves the suite is non-vacuous).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const DASHBOARD = "/Users/nova-ai/project/nco-dashboard";
const TASK_ID = "task_KpllPVFUyRYbrUfd";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const sql = (db, query) =>
  execFileSync("sqlite3", ["-readonly", db, query], { encoding: "utf8" }).trim();

mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------- raw inputs
const SEP = "|@|";
const row = sql(
  NCO_DB,
  `SELECT id || '${SEP}' || status || '${SEP}' || coalesce(assigned_to,'') || '${SEP}'
       || created_at || '${SEP}' || updated_at || '${SEP}' || team_id
     FROM tasks WHERE id='${TASK_ID}';`
).split(SEP);
const task = {
  id: row[0], status: row[1], assignedTo: row[2],
  createdAt: row[3], updatedAt: row[4], teamId: row[5],
};

const deliverable = execFileSync(
  "sqlite3",
  ["-readonly", NCO_DB, `SELECT response FROM tasks WHERE id='${TASK_ID}';`],
  { encoding: "utf8" }
);
const verifierJson = sql(
  NCO_DB,
  `SELECT coalesce(verifier_result_json,'') FROM tasks WHERE id='${TASK_ID}';`
);
const verifier = verifierJson ? JSON.parse(verifierJson) : null;

writeFileSync(join(OUT_DIR, "deliverable.txt"), deliverable);
const deliverableSha = sha256(deliverable);

// ------------------------------------------------- mechanical check battery
// Each check is a pure function of the deliverable text (+ filesystem facts),
// mirroring the [검증기준] the task itself declared.
const SECTION_RE = /###\s*([1-7])\./g;

function runChecks(text, fsFacts) {
  const checks = [];
  const add = (id, requirement, passed, observed) =>
    checks.push({ id, requirement, passed, observed });

  // C1 — all seven mandated sections present
  const sections = [...text.matchAll(SECTION_RE)].map((m) => Number(m[1]));
  const uniqueSections = [...new Set(sections)].sort((a, b) => a - b);
  add("C1_sections", "출력형식 7개 섹션 전부 존재", uniqueSections.length === 7,
    { sections: uniqueSections });

  // C2 — artifact spec must carry explicit file paths WITH extensions
  const paths = [...text.matchAll(/`([^`]*\.(?:json|md|ts|tsx|mjs))`/g)]
    .map((m) => m[1])
    .filter((p) => p.includes("/"));
  const uniquePaths = [...new Set(paths)];
  add("C2_artifact_paths", "산출물 명세에 경로+확장자 3건 이상",
    uniquePaths.length >= 3, { count: uniquePaths.length, paths: uniquePaths });

  // C3 — verification criteria must be numeric / binary, not prose
  const criteriaBlock = (text.split(/###\s*3\./)[1] || "").split(/###\s*4\./)[0];
  const criteriaLines = criteriaBlock
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("-") && line.length > 4);
  const quantified = criteriaLines.filter((line) =>
    /[0-9]/.test(line) || /===|>=|<=|==/.test(line)
  );
  add("C3_quantified_criteria",
    "검증 기준 각 항목에 숫자 임계값 또는 이진 판정식 (누락 0건, 최소 5항목)",
    criteriaLines.length >= 5 && quantified.length === criteriaLines.length,
    { total: criteriaLines.length, quantified: quantified.length });

  // C4 — at least 3 dissent/risk items, each with a mitigation
  const riskBlock = (text.split(/###\s*5\./)[1] || "").split(/###\s*6\./)[0];
  const riskItems = riskBlock
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("-") && line.length > 4);
  const mitigated = riskItems.filter((line) => /→|->|완화|게이트|필수화|금지/.test(line));
  add("C4_dissent_with_mitigation",
    "반대 의견·위험 3건 이상, 각각 완화책 포함",
    riskItems.length >= 3 && mitigated.length === riskItems.length,
    { items: riskItems.length, mitigated: mitigated.length });

  // C5 — peer review: exactly/at least 2 teams, each with a question
  const peerBlock = (text.split(/###\s*4\./)[1] || "").split(/###\s*5\./)[0];
  const peerItems = peerBlock
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("-") && line.length > 4);
  const withQuestion = peerItems.filter((line) => line.includes("?"));
  add("C5_peer_review",
    "상호 평가 대상 팀 2곳 이상 + 각 팀에 검증 질문",
    peerItems.length >= 2 && withQuestion.length === peerItems.length,
    { teams: peerItems.length, withQuestion: withQuestion.length });

  // C6 — unverified items must be explicitly marked (제약: 추측 금지)
  const unverifiedBlock = (text.split(/###\s*7\./)[1] || "");
  const unverifiedItems = unverifiedBlock
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("-") && line.length > 4);
  add("C6_unverified_declared",
    "[미확인] 목록 비어있지 않음",
    unverifiedItems.length >= 1 && /\[미확인\]/.test(text),
    { items: unverifiedItems.length });

  // C7 — Entry AND Exit criteria both stated
  const entryExit = (text.split(/###\s*6\./)[1] || "").split(/###\s*7\./)[0];
  add("C7_entry_exit",
    "Entry Criteria와 Exit Criteria 양쪽 모두 명시",
    /Entry\s*:/.test(entryExit) && /Exit\s*:/.test(entryExit),
    { hasEntry: /Entry\s*:/.test(entryExit), hasExit: /Exit\s*:/.test(entryExit) });

  // C8 — read-only constraint: none of the declared artifacts were created
  add("C8_declared_artifacts_absent",
    "선언한 산출물 경로가 저장소에 생성되지 않음 (파일 생성 0건)",
    fsFacts.declaredArtifactsCreated === 0,
    { createdCount: fsFacts.declaredArtifactsCreated, probed: fsFacts.declaredArtifacts });

  // C9 — read-only constraint: zero files mutated in the execution window
  add("C9_zero_fs_mutation_in_window",
    "실행 구간 동안 대상 저장소 파일 변경 0건",
    fsFacts.mutatedInWindow === 0,
    { mutatedInWindow: fsFacts.mutatedInWindow, window: fsFacts.window });

  // C10 — the machine verifier attached to the task actually passed
  add("C10_task_verifier_exit0",
    "태스크 검증기(npm run build) exitCode === 0",
    fsFacts.verifierExitCode === 0 && fsFacts.verifierPassed === true,
    { command: fsFacts.verifierCommand, exitCode: fsFacts.verifierExitCode });

  return checks;
}

// ------------------------------------------------------- filesystem probing
const toUtcWindow = (value) => `${value.replace(" ", "T")}Z`;
const localWindowArg = (utc) => {
  const d = new Date(toUtcWindow(utc));
  const pad = (n) => String(n).padStart(2, "0");
  // `find -newermt` parses in local time; convert explicitly.
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const declaredArtifacts = [
  "output/ui-inspection/ax-agent-experience/ax-flow-report.json",
  "output/ui-inspection/ax-agent-experience/evidence-manifest.json",
  "docs/ui-inspection/ax-agent-experience-findings.md",
];
let declaredArtifactsCreated = 0;
for (const rel of declaredArtifacts) {
  try {
    execFileSync("test", ["-e", join(DASHBOARD, rel)]);
    declaredArtifactsCreated += 1;
  } catch { /* absent — expected */ }
}

const winStart = localWindowArg(task.createdAt);
const winEnd = localWindowArg(task.updatedAt);
const mutated = execFileSync("bash", ["-c",
  `cd ${DASHBOARD} && find . -path ./node_modules -prune -o -path ./.git -prune ` +
  `-o -path ./dist -prune -o -type f -newermt "${winStart}" ! -newermt "${winEnd}" -print`
], { encoding: "utf8" }).trim();
const mutatedList = mutated ? mutated.split("\n") : [];

const fsFacts = {
  declaredArtifacts,
  declaredArtifactsCreated,
  mutatedInWindow: mutatedList.length,
  mutatedList,
  window: { startLocal: winStart, endLocal: winEnd, startUtc: task.createdAt, endUtc: task.updatedAt },
  verifierCommand: verifier?.command || null,
  verifierExitCode: verifier?.exitCode ?? null,
  verifierPassed: verifier?.passed ?? null,
};

// ------------------------------------------------------------------ execute
const checks = runChecks(deliverable, fsFacts);
const passed = checks.filter((c) => c.passed).length;

// ------------------------------------------------------- negative control
// Mutate the deliverable in ways that MUST trip specific checks. If any
// mutation goes undetected the suite is vacuous and the collector fails.
const mutations = [
  { id: "drop_section_7", expect: "C1_sections",
    apply: (t) => t.split(/###\s*7\./)[0] },
  { id: "strip_numbers_from_criteria", expect: "C3_quantified_criteria",
    apply: (t) => {
      const [head, rest] = t.split(/###\s*3\./);
      const [body, tail] = rest.split(/###\s*4\./);
      return `${head}### 3.${body.replace(/[0-9]/g, "").replace(/===|>=|<=|==/g, "")}### 4.${tail}`;
    } },
  { id: "drop_all_but_one_risk", expect: "C4_dissent_with_mitigation",
    apply: (t) => {
      const [head, rest] = t.split(/###\s*5\./);
      const [body, tail] = rest.split(/###\s*6\./);
      const lines = body.split("\n");
      const kept = [];
      let seen = 0;
      for (const line of lines) {
        if (line.trim().startsWith("-")) { seen += 1; if (seen > 1) continue; }
        kept.push(line);
      }
      return `${head}### 5.${kept.join("\n")}### 6.${tail}`;
    } },
  { id: "remove_artifact_paths", expect: "C2_artifact_paths",
    apply: (t) => t.replace(/`([^`]*\.(?:json|md|ts|tsx|mjs))`/g, "`산출물`") },
  { id: "pretend_artifacts_were_created", expect: "C8_declared_artifacts_absent",
    fs: { ...fsFacts, declaredArtifactsCreated: 3 } },
  { id: "pretend_files_were_mutated", expect: "C9_zero_fs_mutation_in_window",
    fs: { ...fsFacts, mutatedInWindow: 7 } },
  { id: "pretend_verifier_failed", expect: "C10_task_verifier_exit0",
    fs: { ...fsFacts, verifierExitCode: 1, verifierPassed: false } },
];

const negativeControl = mutations.map((mutation) => {
  const text = mutation.apply ? mutation.apply(deliverable) : deliverable;
  const facts = mutation.fs || fsFacts;
  const result = runChecks(text, facts).find((c) => c.id === mutation.expect);
  return { mutation: mutation.id, targetCheck: mutation.expect, detected: result?.passed === false };
});
const detections = negativeControl.filter((n) => n.detected).length;

// ------------------------------------------------------------------ outputs
const checksPath = join(OUT_DIR, "checks.json");
const negPath = join(OUT_DIR, "negative-control.json");
const fsPath = join(OUT_DIR, "filesystem-probe.json");

writeFileSync(checksPath, JSON.stringify({ taskId: TASK_ID, checks }, null, 2));
writeFileSync(negPath, JSON.stringify({ taskId: TASK_ID, negativeControl }, null, 2));
writeFileSync(fsPath, JSON.stringify(fsFacts, null, 2));

const report = {
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
  task: {
    ...task,
    deliverableBytes: Buffer.byteLength(deliverable),
    deliverableSha256: deliverableSha,
  },
  verifier,
  checks: { total: checks.length, passed, failed: checks.length - passed, detail: checks },
  negativeControl: { total: negativeControl.length, detected: detections, detail: negativeControl },
  filesystem: fsFacts,
  digests: {
    deliverable: deliverableSha,
    checks: sha256(JSON.stringify({ taskId: TASK_ID, checks }, null, 2)),
    negativeControl: sha256(JSON.stringify({ taskId: TASK_ID, negativeControl }, null, 2)),
    filesystemProbe: sha256(JSON.stringify(fsFacts, null, 2)),
  },
  status: passed === checks.length && detections === negativeControl.length ? "final" : "failed",
  collectedAt: new Date().toISOString(),
};
const reportPath = join(OUT_DIR, "final-audit-report.json");
const reportJson = JSON.stringify(report, null, 2);
writeFileSync(reportPath, reportJson);

console.log(JSON.stringify({
  reportPath,
  reportSha256: sha256(reportJson),
  checksPassed: `${passed}/${checks.length}`,
  negativeControl: `${detections}/${negativeControl.length}`,
  failedChecks: checks.filter((c) => !c.passed).map((c) => c.id),
  undetectedMutations: negativeControl.filter((n) => !n.detected).map((n) => n.mutation),
}, null, 2));

process.exit(report.status === "final" ? 0 : 1);
