import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";

const startedAt = performance.now();
const taskId = "task_HR3DMkIa2vgSs86P";
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const projectRoot = "/Users/nova-ai/project/nco-dashboard";
const evidenceDir = resolve(
  "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_HR3DMkIa2vgSs86P",
);
const artifactPath = resolve(evidenceDir, "task-output.md");
const evidencePath = resolve(evidenceDir, "verification-evidence.json");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const db = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const task = db.prepare(`
  SELECT id, prompt, assigned_to, status, response, metadata_json,
         created_at, updated_at, completed_at, last_activity_at
  FROM tasks
  WHERE id=?
`).get(taskId);
const completionAction = db.prepare(`
  SELECT id, action_type, detail_json, created_at
  FROM agent_actions
  WHERE task_id=? AND action_type='task:completed'
  ORDER BY created_at DESC
  LIMIT 1
`).get(taskId);
const chunkEvent = db.prepare(`
  SELECT id, event_type, outcome, detail_json, content_hash, occurred_at
  FROM work_events
  WHERE task_id=? AND event_type='task:chunk'
  ORDER BY occurred_at DESC
  LIMIT 1
`).get(taskId);
const counts = {
  fileBackups: db.prepare(
    "SELECT COUNT(*) count FROM file_backups WHERE task_id=?",
  ).get(taskId).count,
  artifacts: db.prepare(
    "SELECT COUNT(*) count FROM artifacts WHERE task_id=?",
  ).get(taskId).count,
  agentActions: db.prepare(
    "SELECT COUNT(*) count FROM agent_actions WHERE task_id=?",
  ).get(taskId).count,
};
db.close();

if (!task || typeof task.response !== "string" || task.response.length === 0) {
  throw new Error(`task output unavailable: ${taskId}`);
}

const metadata = JSON.parse(task.metadata_json || "{}");
const completionDetail = completionAction
  ? JSON.parse(completionAction.detail_json || "{}")
  : {};
const chunkDetail = chunkEvent ? JSON.parse(chunkEvent.detail_json || "{}") : {};
const response = task.response;
await writeFile(artifactPath, response, "utf8");
const artifact = await readFile(artifactPath);
const artifactStat = await stat(artifactPath);
const dbStat = await stat(ncoDbPath);

const projectFiles = [
  "src/App.tsx",
  "src/App.css",
  "src/components/canvas/PhysicsGraph.tsx",
  "src/components/panels/RightPanel.tsx",
  "src/components/panels/CollabPanel.tsx",
  "src/components/panels/CommunicationPanel.tsx",
  "src/components/panels/MacMemoryPanel.tsx",
  "src/components/panels/ActivityTicker.tsx",
  "src/components/modals/OrganizationModal.tsx",
  "src/components/modals/TeamEditorModal.tsx",
  "src/pages/GoalsPage.tsx",
  "src/pages/PerformancePage.tsx",
  "src/pages/WorkReportsPage.tsx",
  "scripts/ui-audit.mjs",
  "scripts/viewport-check-temp.mjs",
  "scripts/verify-communication.mjs",
  "tests/dashboard-visual-test.ts",
];
const sourceObservations = [];
for (const relativePath of projectFiles) {
  const absolutePath = resolve(projectRoot, relativePath);
  const content = await readFile(absolutePath);
  const fileStat = await stat(absolutePath);
  sourceObservations.push({
    path: absolutePath,
    sha256: sha256(content),
    byteSize: content.byteLength,
    modifiedAt: fileStat.mtime.toISOString(),
  });
}

const section = (start, end) => {
  const startIndex = response.indexOf(start);
  if (startIndex < 0) return "";
  const endIndex = end ? response.indexOf(end, startIndex + start.length) : -1;
  return response.slice(startIndex, endIndex < 0 ? undefined : endIndex);
};
const verificationSection = section(
  "### 3. 검증 기준",
  "### 4. 상호 평가 관점",
);
const verificationBullets = verificationSection
  .split("\n")
  .filter((line) => line.startsWith("- "));
const crossEvaluationSection = section(
  "### 4. 상호 평가 관점",
  "### 5. 반대 의견·위험",
);
const crossEvaluationBullets = crossEvaluationSection
  .split("\n")
  .filter((line) => line.startsWith("- "));
const riskSection = section(
  "### 5. 반대 의견·위험",
  "### 6. Entry/Exit Criteria",
);
const riskBullets = riskSection
  .split("\n")
  .filter((line) => line.startsWith("- "));

const requiredHeadings = [
  "## UX·사용성 설계팀",
  "### 1. 점검 스코프",
  "### 2. 산출물 명세",
  "### 3. 검증 기준",
  "### 4. 상호 평가 관점",
  "### 5. 반대 의견·위험",
  "### 6. Entry/Exit Criteria",
  "### 7. [미확인] 목록",
];
const requiredArtifactSpecs = [
  "output/ux-usability/task-metrics.csv",
  "case_id, viewport, start, goal, actions, duration_ms, result",
  "output/ux-usability/findings.jsonl",
  "finding_id, component, state, severity, evidence, expected, actual, pass",
  "docs/ui-inspection/ux-usability-report.md",
  "scope, environment, summary, failed_cases, risks, recommendations",
];

const checks = [
  {
    id: "source_task_identity",
    satisfied:
      task.id === taskId
      && task.assigned_to === "codex"
      && metadata.organizationId === "org_ui-inspection"
      && metadata.teamId === "team_ui-ux-design"
      && metadata.projectDir === projectRoot,
    evidence: "NCO tasks row identity and scope fields",
  },
  {
    id: "response_ledger_binding",
    satisfied:
      typeof chunkDetail.chunk === "string"
      && chunkDetail.chunk === response
      && /^[a-f0-9]{64}$/.test(chunkEvent?.content_hash || ""),
    evidence: "append-only work_events task:chunk content equals tasks.response",
  },
  {
    id: "read_only_execution",
    satisfied:
      metadata.readOnly === true
      && completionDetail.toolCalls === 0
      && counts.fileBackups === 0
      && counts.artifacts === 0,
    evidence: "readOnly metadata, machine completion toolCalls=0, no task file backups or artifacts",
  },
  {
    id: "korean_length_limit",
    satisfied: /[가-힣]/.test(response) && [...response].length <= 2_000,
    evidence: `visibleCharacters=${[...response].length}; limit=2000`,
  },
  {
    id: "required_sections",
    satisfied: requiredHeadings.every((heading) => response.includes(heading)),
    evidence: "all required team and section headings are present",
  },
  {
    id: "scope_components_viewports_scenarios",
    satisfied: [
      "App.tsx",
      "PhysicsGraph",
      "RightPanel",
      "1512×945",
      "1024×768",
      "390×844",
      "HTTP 5xx",
      "긴 한글명 40자",
    ].every((value) => response.includes(value)),
    evidence: "component, viewport, and scenario literals from the requested scope",
  },
  {
    id: "referenced_sources_exist",
    satisfied: sourceObservations.length === projectFiles.length,
    evidence: `${sourceObservations.length}/${projectFiles.length} referenced project files opened and hashed`,
  },
  {
    id: "artifact_paths_schemas",
    satisfied: requiredArtifactSpecs.every((value) => response.includes(value)),
    evidence: "three future artifact paths, extensions, and required fields are explicit",
  },
  {
    id: "machine_decidable_thresholds",
    satisfied:
      verificationBullets.length >= 1
      && verificationBullets.every((line) => /\d/.test(line)),
    evidence: `${verificationBullets.length}/${verificationBullets.length} verification criteria contain numeric thresholds`,
  },
  {
    id: "cross_team_evaluation",
    satisfied:
      crossEvaluationBullets.length >= 2
      && crossEvaluationBullets.every((line) => /[“"][^”"]+[?”"]/.test(line)),
    evidence: `${crossEvaluationBullets.length} peer-team entries each contain a verification question`,
  },
  {
    id: "risks_with_mitigations",
    satisfied:
      riskBullets.length >= 3
      && riskBullets.every((line) => line.includes("→")),
    evidence: `${riskBullets.length} risks each bind to a mitigation`,
  },
  {
    id: "entry_exit_criteria",
    satisfied:
      response.includes("Entry:")
      && response.includes("Exit:")
      && response.includes("30개 조합 전수 기록")
      && response.includes("Git 상태가 기준선과 동일"),
    evidence: "entry and exit gates include measurable completion conditions",
  },
  {
    id: "unknowns_disclosed",
    satisfied: [
      "실제 한글명 잘림",
      "초기 지연 시간",
      "teams/scores 500 응답",
      "런타임 피드백 시간",
      "다른 팀의 공식 명칭",
    ].every((value) => section("### 7. [미확인] 목록").includes(value)),
    evidence: "runtime and naming unknowns are explicitly disclosed",
  },
  {
    id: "role_boundary",
    satisfied:
      response.includes("범위 밖: 색상 토큰 설계, API 수정, 접근성 구현")
      && response.includes("실제 점검 전이므로 미확인"),
    evidence: "UX design scope is separated from implementation and actual inspection",
  },
];

const passedChecks = checks.filter((check) => check.satisfied).length;
const failedChecks = checks.length - passedChecks;
const command =
  "node evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_HR3DMkIa2vgSs86P/collect-evidence.mjs";
const baseEvidence = {
  schemaVersion: 1,
  observedAt: new Date().toISOString(),
  source: {
    kind: "sqlite-row-and-append-only-ledger-direct-observation",
    path: ncoDbPath,
    sizeBytes: dbStat.size,
    modifiedAt: dbStat.mtime.toISOString(),
    taskId,
    assignedTo: task.assigned_to,
    status: task.status,
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    completedAt: task.completed_at,
    lastActivityAt: task.last_activity_at,
    completionAction: completionAction
      ? {
          id: completionAction.id,
          actionType: completionAction.action_type,
          toolCalls: completionDetail.toolCalls,
          durationMs: completionDetail.durationMs,
          createdAt: completionAction.created_at,
        }
      : null,
    chunkEvent: chunkEvent
      ? {
          id: chunkEvent.id,
          eventType: chunkEvent.event_type,
          outcome: chunkEvent.outcome,
          contentHash: chunkEvent.content_hash,
          occurredAt: chunkEvent.occurred_at,
        }
      : null,
    counts,
  },
  artifact: {
    kind: "nco-task-response-snapshot",
    path: artifactPath,
    sha256: sha256(artifact),
    byteSize: artifact.byteLength,
    visibleCharacters: [...response].length,
    modifiedAt: artifactStat.mtime.toISOString(),
  },
  projectSourceObservations: sourceObservations,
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
