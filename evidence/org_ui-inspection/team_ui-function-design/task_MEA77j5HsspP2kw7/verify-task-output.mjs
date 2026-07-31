import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";

const startedAt = performance.now();
const taskId = "task_MEA77j5HsspP2kw7";
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const outputPath = resolve(
  "evidence/org_ui-inspection/team_ui-function-design/task_MEA77j5HsspP2kw7/task-output.txt",
);
const evidencePath = resolve(
  "evidence/org_ui-inspection/team_ui-function-design/task_MEA77j5HsspP2kw7/verification-evidence.json",
);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const db = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const task = db.prepare(`
  SELECT id, prompt, assigned_to, status, response, metadata_json,
         created_at, updated_at, completed_at
  FROM tasks
  WHERE id=?
`).get(taskId);
db.close();

if (!task) {
  throw new Error(`task not found: ${taskId}`);
}

const sourceStat = await stat(ncoDbPath);
const outputStat = await stat(outputPath);
const artifact = await readFile(outputPath);
const prompt = String(task.prompt || "");
const response = artifact.toString("utf8");
if (response.trim().length === 0) {
  throw new Error(`artifact is empty: ${outputPath}`);
}

const includesAll = (values) => values.every((value) => response.includes(value));
const injectedMetrics = [
  "전체 12건 중 완료 0건",
  "실패 8건",
  "진행 4건",
  "완료율 0.0%",
  "전체 44건 중 완료 4건",
  "실패 3건",
  "진행 7건",
  "대기 30건",
  "완료율 9.1%",
  "태스크 1662건",
  "성공률 31%",
  "24시간 실패 5건",
  "태스크 3237건",
  "성공률 86%",
  "24시간 실패 72건",
];
const promptMetricSources = [
  "전체=12, 완료=0, 실패성=8, 진행=4, 완료율=0.0%",
  "전체=44, 완료=4, 실패=3, 진행=7, 대기=30, 완료율=9.1%",
  "태스크=1662, 성공률=31%, 24시간실패=5",
  "태스크=3237, 성공률=86%, 24시간실패=72",
];
const unsupportedDerivedClaims = ["5/14", "69%", "목표 85%", "68.2%", "66.7%", "8/12"];
const checks = [
  {
    id: "report_observation_section",
    satisfied: response.includes("(1) 오늘 관찰·분석"),
    evidence: "literal section heading",
  },
  {
    id: "report_current_state_section",
    satisfied: response.includes("(2) 현재 상태"),
    evidence: "literal section heading",
  },
  {
    id: "report_next_actions_section",
    satisfied: response.includes("(3) 다음에 필요한 작업 제안"),
    evidence: "literal section heading",
  },
  {
    id: "injected_metrics_preserved",
    satisfied:
      promptMetricSources.every((value) => prompt.includes(value))
      && includesAll(injectedMetrics),
    evidence: "all injected task, team, and agent metric literals are bound to the source prompt",
  },
  {
    id: "normal_state_design",
    satisfied: includesAll([
      "[정상 상태 설계]",
      "조회에 성공하고 표시할 데이터가 있으면",
      "출처([tasks], [/api/teams], [/api/agents])",
      "제공되지 않은 값은 미확인",
    ]),
    evidence: "normal-state entry condition, provenance display, fields, and unknown handling are specified",
  },
  {
    id: "empty_state_design",
    satisfied: includesAll([
      "[빈 상태 설계]",
      "표시할 결과가 0건이면",
      "표시할 작업이 없습니다",
      "새로고침 및 조건 초기화",
    ]),
    evidence: "empty-state condition, copy, provenance retention, and actions are specified",
  },
  {
    id: "loading_state_design",
    satisfied: includesAll([
      "[로딩 상태 설계]",
      "영역별 스켈레톤",
      "데이터를 불러오는 중",
      "중복 요청 동작을 비활성화",
    ]),
    evidence: "loading visuals, copy, request guard, and previous-value behavior are specified",
  },
  {
    id: "failure_recovery_design",
    satisfied: includesAll([
      "[실패·복구 설계]",
      "성공한 출처의 값은 유지",
      "다시 시도",
      "실패한 출처만 재조회",
      "전체 재시도",
    ]),
    evidence: "partial and total failure behavior plus scoped recovery are specified",
  },
  {
    id: "permission_block_design",
    satisfied: includesAll([
      "[권한 차단 설계]",
      "보호된 값은 표시하지 않고",
      "권한 요청 또는 재인증",
      "로딩 상태를 거쳐 다시 판정",
    ]),
    evidence: "protected-value handling, user message, recovery actions, and transition are specified",
  },
  {
    id: "completion_criteria",
    satisfied: includesAll([
      "[완료 기준]",
      "정상·빈·로딩·실패·권한 차단 상태가 각각 정의",
      "상태 전환과 복구 동작이 연결",
      "제공된 실데이터와 일치",
      "실제 응답 사례로 검증",
    ]),
    evidence: "state coverage, transitions, data fidelity, unsupported-claim guard, and validation conditions are specified",
  },
  {
    id: "no_unsupported_derived_claims",
    satisfied: unsupportedDerivedClaims.every((value) => !response.includes(value)),
    evidence: `unsupported derived values are absent: ${unsupportedDerivedClaims.join(", ")}`,
  },
];
const passedChecks = checks.filter((check) => check.satisfied).length;
const failedChecks = checks.length - passedChecks;
const command = "node evidence/org_ui-inspection/team_ui-function-design/task_MEA77j5HsspP2kw7/verify-task-output.mjs";
const baseEvidence = {
  schemaVersion: 1,
  observedAt: new Date().toISOString(),
  source: {
    kind: "sqlite-row-direct-observation",
    path: ncoDbPath,
    sizeBytes: sourceStat.size,
    modifiedAt: sourceStat.mtime.toISOString(),
    taskId,
    assignedTo: task.assigned_to,
    status: task.status,
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    completedAt: task.completed_at,
  },
  artifact: {
    kind: "local-file-direct-observation",
    path: outputPath,
    sha256: sha256(artifact),
    byteSize: artifact.byteLength,
    visibleCharacters: [...response].length,
    modifiedAt: outputStat.mtime.toISOString(),
  },
  contract: {
    totalChecks: checks.length,
    passedChecks,
    failedChecks,
    passed: failedChecks === 0,
    checks,
  },
  execution: {
    command,
    commandHash: sha256(command),
    exitCode: failedChecks === 0 ? 0 : 1,
    durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  },
};
const outputHash = sha256(JSON.stringify(baseEvidence));
const evidence = {
  ...baseEvidence,
  execution: {
    ...baseEvidence.execution,
    outputHash,
  },
};
await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");

console.log(JSON.stringify(evidence));
process.exitCode = evidence.execution.exitCode;
