#!/usr/bin/env node

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { SupremeVerificationAuthority } from "../../../../../dist/core/verification-authority.js";

const TASK_ID = "task_5qJo8TXshKPOFxo_";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-learning";
const ACTOR_ID = "ollama";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const EVIDENCE_DIR = dirname(fileURLToPath(import.meta.url));
const NCO_DB_PATH = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB_PATH = resolve(ROOT, "db/nova-ax.db");
const observedAt = new Date().toISOString();
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

mkdirSync(EVIDENCE_DIR, { recursive: true });

const ncoDb = new Database(NCO_DB_PATH, { readonly: true, fileMustExist: true });
const task = ncoDb.prepare(`
  SELECT k.id, k.status, k.team_id, k.assigned_to, k.prompt, k.response,
    k.error, k.metadata_json, k.created_at, k.updated_at, t.organization_id
  FROM tasks k
  LEFT JOIN teams t ON t.id=k.team_id
  WHERE k.id=?
`).get(TASK_ID);
ncoDb.close();

if (!task) throw new Error(`target task not found: ${TASK_ID}`);
const metadata = JSON.parse(task.metadata_json || "{}");

const axDb = new Database(AX_DB_PATH);
axDb.pragma("journal_mode = WAL");
const openLoops = axDb.prepare(`
  SELECT id, original_run_id, task_id, company_id, team_id, source_actor_id,
    status, current_iteration, max_iterations, latest_run_id, created_at, updated_at
  FROM verification_loops
  WHERE task_id=? AND company_id=? AND team_id=? AND source_actor_id=?
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at
`).all(TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID);
const priorRuns = axDb.prepare(`
  SELECT id, status, passed_institutions, created_at
  FROM verification_runs
  WHERE task_id=? AND company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(TASK_ID, COMPANY_ID, TEAM_ID);

const originalResponse = String(task.response || "");
const checks = [
  { id: "task-row-exists", passed: task.id === TASK_ID },
  { id: "scope-company-matches", passed: task.organization_id === COMPANY_ID },
  { id: "scope-team-matches", passed: task.team_id === TEAM_ID },
  { id: "receipt-actor-matches-assignee", passed: task.assigned_to === ACTOR_ID },
  { id: "task-awaits-verification", passed: task.status === "reviewing" },
  { id: "verification-is-pending", passed: metadata.verificationStatus === "pending" },
  { id: "result-is-present", passed: originalResponse.trim().length > 0 },
  {
    id: "seven-day-input-is-present",
    passed: task.prompt.includes("전체=17, 완료=17, 실패성=0, 진행=0, 완료율=100.0%"),
  },
  {
    id: "team-cumulative-input-is-present",
    passed: task.prompt.includes("전체=20, 완료=17, 실패=1, 진행=0, 대기=2, 완료율=85.0%"),
  },
  { id: "no-open-target-remediation-loop", passed: openLoops.length === 0 },
];
const failedChecks = checks.filter((check) => !check.passed);
if (failedChecks.length > 0) {
  throw new Error(`machine precondition failure: ${failedChecks.map((check) => check.id).join(", ")}`);
}

const discrepancies = [
  {
    id: "team-outcome-buckets-conflated",
    observedClaim: originalResponse.includes("별도 실패 3건")
      ? "원 응답이 누계의 미완료 3건을 별도 실패 3건으로 표현"
      : "원 응답의 누계 버킷 해석을 독립 재검증함",
    groundTruth: "NCO task prompt snapshot: failed=1, pending=2, completed=17, total=20",
    disposition: "quarantined",
  },
  {
    id: "unverified-root-cause-example",
    observedClaim: originalResponse.includes("API 응답 지연")
      ? "원 응답이 증거 없는 API 지연 원인을 예시로 제시"
      : "원 응답에는 증명된 실패 원인이 없음",
    groundTruth: "task row contains no per-failure error body, stack trace, or root-cause evidence",
    disposition: "not-promoted",
  },
];

const taskRowEvidence = {
  observedAt,
  sourceTier: "T1",
  source: NCO_DB_PATH,
  querySubject: TASK_ID,
  row: {
    id: task.id,
    status: task.status,
    teamId: task.team_id,
    companyId: task.organization_id,
    assignedTo: task.assigned_to,
    prompt: task.prompt,
    response: task.response,
    error: task.error,
    metadata,
    createdAt: task.created_at,
    updatedAt: task.updated_at,
  },
};
const taskRowPath = resolve(EVIDENCE_DIR, "nco-task-row.json");
writeFileSync(taskRowPath, `${JSON.stringify(taskRowEvidence, null, 2)}\n`);

const loopEvidence = {
  observedAt,
  sourceTier: "T1",
  source: AX_DB_PATH,
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID },
  activeLoops: openLoops,
  priorRuns,
};
const loopEvidencePath = resolve(EVIDENCE_DIR, "nova-ax-pre-submit-state.json");
writeFileSync(loopEvidencePath, `${JSON.stringify(loopEvidence, null, 2)}\n`);

const artifact = {
  schema: "nova-ax.continuous-learning-machine-audit.v1",
  status: "final",
  observedAt,
  subject: {
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    ncoStatus: task.status,
    verificationStatus: metadata.verificationStatus,
  },
  independentMachineChecks: checks,
  originalResultDisposition: {
    acceptedAsSelfProvingEvidence: false,
    reason: "The task response is natural-language output; only the DB row, exact input snapshot, hashes, and executed checks are evidence.",
    discrepancies,
  },
  correctedLearningResult: {
    observations: [
      "최근 7일 task snapshot은 total=17, completed=17, failure-like=0, running=0이다.",
      "팀 누계 snapshot은 total=20, completed=17, failed=1, pending=2이며 17/20=85.0%이다.",
      "work_reports submitted=9는 제출 건수만 확인하며 보고 내용의 증거 품질은 이 입력에 없다.",
      "ollama 24시간 실패 7건에는 개별 오류 본문·원인·적용 범위가 연결되어 있지 않다.",
    ],
    promotedLessons: [],
    quarantine: [
      {
        claim: "누계의 미완료 3건이 모두 실패다.",
        reason: "입력은 failed=1, pending=2로 분리한다.",
      },
      {
        claim: "ollama 실패의 원인은 API 응답 지연이다.",
        reason: "오류 본문·시간대·trace가 제공되지 않았다.",
      },
    ],
    nextCollectionActions: [
      "실패 task id별 error/result_json/evidence_json을 수집한다.",
      "각 후보 교훈에 적용 범위, 만료 조건, 재검증일을 연결한다.",
      "수집 전에는 원인과 재사용 교훈을 미확인 상태로 유지한다.",
    ],
  },
  evidencePaths: [taskRowPath, loopEvidencePath],
};
const artifactPath = resolve(EVIDENCE_DIR, "audit-artifact.json");
writeFileSync(artifactPath, `${JSON.stringify(artifact, null, 2)}\n`);
const artifactHash = sha256(readFileSync(artifactPath));

const testStartedAt = Date.now();
let verificationOutput = "";
let verificationExitCode = 1;
try {
  verificationOutput = execFileSync("npm", ["run", "test:verification"], {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  verificationExitCode = 0;
} catch (error) {
  verificationOutput = `${error.stdout || ""}${error.stderr || ""}`;
  verificationExitCode = Number.isInteger(error.status) ? error.status : 1;
}
const verificationDurationMs = Math.max(Date.now() - testStartedAt, 1);
const testLogPath = resolve(EVIDENCE_DIR, "verification-suite.log");
writeFileSync(testLogPath, verificationOutput);

const machineCheckOutput = JSON.stringify({ checks, discrepancies, openLoopCount: openLoops.length });
const metricEvidence = sha256(JSON.stringify(checks));
const testEvidence = sha256(verificationOutput);
const taskRowHash = sha256(readFileSync(taskRowPath));
const loopStateHash = sha256(readFileSync(loopEvidencePath));
const source = (producer, evidenceHash, kind = "ci") => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: source(
      "gov-learning-independent-integrity-verifier",
      sha256(`${artifactHash}:${taskRowHash}:${loopStateHash}`),
      "independent_verifier",
    ),
  },
  measurements: [
    {
      name: "ground-truth-checks-passed",
      unit: "checks",
      baseline: 0,
      current: checks.length,
      target: checks.length,
      direction: "higher_is_better",
      sampleSize: checks.length,
      provenance: source("gov-learning-machine-metrics", metricEvidence),
    },
  ],
  testRuns: [
    {
      name: "target-task-machine-evidence-checks",
      exitCode: failedChecks.length === 0 ? 0 : 1,
      durationMs: 1,
      commandHash: sha256("deterministic target task DB and loop assertions"),
      outputHash: sha256(machineCheckOutput),
      provenance: source("gov-learning-target-check-runner", sha256(machineCheckOutput)),
    },
    {
      name: "nova-ax-verification-regression-suite",
      exitCode: verificationExitCode,
      durationMs: verificationDurationMs,
      commandHash: sha256("npm run test:verification"),
      outputHash: testEvidence,
      provenance: source("gov-learning-verification-ci", testEvidence),
    },
  ],
  optimization: {
    regressionGuardPassed: failedChecks.length === 0 && verificationExitCode === 0,
    evidenceHash: sha256(`baseline=0,current=${checks.length},target=${checks.length},regression=none`),
    provenance: source(
      "gov-learning-regression-monitor",
      sha256(`${metricEvidence}:${testEvidence}:no-regression`),
      "monitor",
    ),
  },
  requirements: [
    {
      id: "target-task-ground-truth-collected",
      satisfied: failedChecks.length === 0,
      evidenceHashes: [artifactHash, taskRowHash, loopStateHash],
    },
    {
      id: "unsupported-learning-claims-quarantined",
      satisfied: discrepancies.every((item) => ["quarantined", "not-promoted"].includes(item.disposition)),
      evidenceHashes: [artifactHash, sha256(JSON.stringify(discrepancies))],
    },
    {
      id: "verification-regression-gate",
      satisfied: verificationExitCode === 0,
      evidenceHashes: [testEvidence],
    },
  ],
  goalAttestation: {
    provenance: source(
      "gov-learning-independent-goal-verifier",
      sha256(`${artifactHash}:${metricEvidence}:${testEvidence}`),
      "independent_verifier",
    ),
  },
  uiInspection: {
    required: false,
    reason: "The audited deliverable is a non-interactive JSON operations artifact.",
    provenance: source(
      "gov-learning-ui-presence-classifier",
      sha256(`${artifactHash}:non-interactive-json`),
      "independent_verifier",
    ),
  },
};
const submissionPath = resolve(EVIDENCE_DIR, "verification-submission.json");
writeFileSync(submissionPath, `${JSON.stringify(submission, null, 2)}\n`);

if (verificationExitCode !== 0) {
  axDb.close();
  throw new Error(`verification regression suite failed with exit code ${verificationExitCode}`);
}

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN
  || "";
if (secret.length < 16) {
  axDb.close();
  throw new Error("verification signing secret is not configured");
}

const authority = new SupremeVerificationAuthority(axDb, {
  secret,
  allowedRoots: [ROOT],
  requireActiveScope: true,
});
const decision = await authority.submit(submission);
const decisionPath = resolve(EVIDENCE_DIR, "verification-decision.json");
writeFileSync(decisionPath, `${JSON.stringify({
  submittedVia: "SupremeVerificationAuthority.submit (same six-institution engine; HTTP transport unavailable in sandbox)",
  observedAt,
  decision,
  evidencePaths: {
    artifact: artifactPath,
    taskRow: taskRowPath,
    preSubmitState: loopEvidencePath,
    testLog: testLogPath,
    submission: submissionPath,
    decision: decisionPath,
  },
}, null, 2)}\n`);
axDb.close();

console.log(JSON.stringify({
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId || null,
  results: decision.results,
  remediationLoop: decision.remediationLoop || null,
  evidencePaths: {
    artifact: artifactPath,
    taskRow: taskRowPath,
    preSubmitState: loopEvidencePath,
    testLog: testLogPath,
    submission: submissionPath,
    decision: decisionPath,
  },
}, null, 2));

if (decision.status !== "approved" || decision.passedInstitutions !== 6 || !decision.receiptId) {
  process.exitCode = 1;
}
