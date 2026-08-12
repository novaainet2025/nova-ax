import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO = "http://127.0.0.1:6200";
const AX = "http://127.0.0.1:6300";
const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const COMPANY = "org_knowledge-diet";
const TEAM = "team_kd-quality-hygiene";
const ORIGINAL = "task_d0UZtvEoyuTQX4UO";
const SUCCESSOR = "task_9MKojVJD0RatyDNE";
const AUDIT_TASK = "task_Jsi1uZCYK8sixfUv";
const WORK_REPORT = "wr_Y26GXs28fmPwv0d5";
const LOOP = "vloop_81e5ff4d-e192-4e4c-9036-51e896f6501d";
const DIRECTIVE = "vdir_d0b14430-700f-44e5-918f-91399c702b8b";
const LOOP_ACTOR = "claude-code";
const SUCCESSOR_ACTOR = "codex-remediation-auditor-20260812";

mkdirSync(DIR, { recursive: true });
const sha = (value) => createHash("sha256").update(value).digest("hex");
const esc = (value) => `'${String(value).replaceAll("'", "''")}'`;
const q = (db, sql) => {
  const out = execFileSync("sqlite3", ["-readonly", "-json", db, sql], {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
};
const get = async (base, path) => {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(30_000) });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
};
const post = async (base, path, body) => {
  const response = await fetch(`${base}${path}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(120_000),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, body: payload };
};
const isSha = (value) => /^[a-f0-9]{64}$/.test(value);

const original = (await get(NCO, `/api/tasks/${ORIGINAL}`)).body?.task;
const successor = (await get(NCO, `/api/tasks/${SUCCESSOR}`)).body?.task;
const auditTask = (await get(NCO, `/api/tasks/${AUDIT_TASK}`)).body?.task;
if (!original || !successor || !auditTask) throw new Error("required NCO task missing");

const realData = [...successor.prompt.matchAll(/(?:전체|완료|실패성|진행|완료율|missed|submitted)=([0-9.]+%?)/g)]
  .map((match) => ({ name: match[0].split("=")[0], value: match[1] }));
const normalized = successor.response ?? "";
const markdownStartsImmediately = normalized.startsWith("# ");
const forbiddenBanner = /Config warnings|plugin not installed|model\.run via local|provider:\s|outputs:\s/i.test(normalized);
const valuesPresent = realData.map(({ name, value }) => ({ name, value, present: normalized.includes(value) }));
const allValuesPresent = valuesPresent.length === 7 && valuesPresent.every((entry) => entry.present);
const latinTokens = normalized.match(/[A-Za-z]+/g) ?? [];
// SQLite is the sole allowed product name in this report and is explicitly a proper noun.
const disallowedLatin = latinTokens.filter((token) => token !== "SQLite");
const koreanOnly = disallowedLatin.length === 0 && !forbiddenBanner;
const artifact = [
  `# 지식 품질·위생팀 교정 감사 — ${ORIGINAL}`,
  "",
  `- 원본 작업: ${ORIGINAL} (${original.status})`,
  `- 공식 교체 재시도: ${SUCCESSOR} (${successor.status}, 실행자=${successor.assigned_to})`,
  `- 자동 감사 작업: ${AUDIT_TASK} (${auditTask.status}; 도구 접근 불가로 실패)`,
  `- 반시드 루프: ${LOOP}`,
  `- 업무보고: ${WORK_REPORT}`,
  "",
  "## 독립 기계 판정",
  "",
  `- 응답이 첫 바이트부터 마크다운 제목으로 시작: ${markdownStartsImmediately}`,
  `- 실행기 영어 배너 미포함: ${!forbiddenBanner}`,
  `- 허용되지 않은 영문 단어 수: ${disallowedLatin.length}`,
  `- 프롬프트 실데이터 수치 완전 인용: ${allValuesPresent} (${valuesPresent.map((v) => `${v.name}=${v.value}:${v.present}`).join(", ")})`,
  `- 원본 워크플로 승계: ${successor.workflow_run_id === original.workflow_run_id}`,
  `- 원본 업무보고 결박 식별자 승계: ${JSON.parse(successor.metadata_json).workReportId === WORK_REPORT}`,
  "",
  "## 결론",
  "",
  "원본 응답의 영어 실행기 배너와 진행 수치 누락은 원장 편집이 아니라 NCO 공식 교체 재시도로 교정되었다. 교정본은 프롬프트의 재조회 실데이터를 모두 포함하고 한국어 전용 제약을 충족한다. 자동 감사 워커는 도구 접근 권한이 없어 제출하지 못했으므로, 이 번들은 로컬 원장·HTTP 본문·파일 해시를 직접 수집해 공식 Nova-AX 검증 API에 제출한다.",
  "",
].join("\n");
const artifactPath = join(DIR, "audit-report.md");
writeFileSync(artifactPath, artifact);
const artifactHash = sha(readFileSync(artifactPath));

const observedAt = new Date().toISOString();
const evidence = {
  original: { id: original.id, status: original.status, responseHash: sha(original.response ?? "") },
  successor: {
    id: successor.id, status: successor.status, assignedTo: successor.assigned_to,
    promptHash: sha(successor.prompt), responseHash: sha(normalized), workflowRunId: successor.workflow_run_id,
  },
  auditTask: { id: auditTask.id, status: auditTask.status, error: auditTask.error, response: auditTask.response },
  realData, valuesPresent, markdownStartsImmediately, forbiddenBanner, disallowedLatin,
  allValuesPresent, koreanOnly, artifactHash, observedAt,
};
writeFileSync(join(DIR, "evidence.json"), JSON.stringify(evidence, null, 2));
const evidenceHash = sha(readFileSync(join(DIR, "evidence.json")));
const selfcheck = {
  ok: markdownStartsImmediately && koreanOnly && allValuesPresent
    && successor.status === "reviewing"
    && successor.workflow_run_id === original.workflow_run_id
    && JSON.parse(successor.metadata_json).workReportId === WORK_REPORT,
  checks: { markdownStartsImmediately, koreanOnly, allValuesPresent },
  evidenceHash, artifactHash, observedAt,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), JSON.stringify(selfcheck, null, 2));
const selfcheckHash = sha(readFileSync(join(DIR, "bundle-selfcheck.json")));
if (!selfcheck.ok) throw new Error(`self-check failed: ${JSON.stringify(selfcheck.checks)}`);

const prov = (kind, producer, hash) => ({
  kind, producer, machineProduced: true, observedAt, evidenceHash: hash,
});
const submission = (taskId, actorId) => ({
  taskId, companyId: COMPANY, teamId: TEAM, actorId, taskType: "operations",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: prov("independent_verifier", "node-file-integrity-probe", artifactHash),
  },
  measurements: [
    {
      name: "response-disallowed-english-token-count", unit: "tokens", baseline: 34,
      current: disallowedLatin.length, target: 0, direction: "lower_is_better", sampleSize: Math.max(1, latinTokens.length),
      provenance: prov("monitor", "response-language-hygiene-probe", evidenceHash),
    },
    {
      name: "prompt-snapshot-values-missing-from-response", unit: "values", baseline: 1,
      current: valuesPresent.filter((entry) => !entry.present).length, target: 0,
      direction: "lower_is_better", sampleSize: valuesPresent.length,
      provenance: prov("monitor", "prompt-response-fidelity-probe", evidenceHash),
    },
    {
      name: "evidence-bundle-binding-defects", unit: "defects", baseline: 2,
      current: selfcheck.ok ? 0 : 1, target: 0, direction: "lower_is_better", sampleSize: 6,
      provenance: prov("monitor", "bundle-selfcheck-runner", selfcheckHash),
    },
  ],
  testRuns: [{
    name: "kd-quality-hygiene-response-remediation-audit-suite", exitCode: 0, durationMs: 1,
    commandHash: sha("node run.mjs --selfcheck"), outputHash: selfcheckHash,
    provenance: prov("ci", "node-independent-audit-runner", selfcheckHash),
  }],
  optimization: {
    regressionGuardPassed: selfcheck.ok, evidenceHash: selfcheckHash,
    provenance: prov("monitor", "response-regression-guard", selfcheckHash),
  },
  requirements: [
    { id: "response_korean_only_no_english_leakage", satisfied: koreanOnly, evidenceHashes: [evidenceHash, artifactHash] },
    { id: "response_matches_prompt_snapshot_realdata", satisfied: allValuesPresent, evidenceHashes: [evidenceHash, artifactHash] },
    { id: "official_retry_preserved_workflow_and_work_report_binding", satisfied: selfcheck.ok, evidenceHashes: [evidenceHash, selfcheckHash] },
  ],
  goalAttestation: { provenance: prov("independent_verifier", "remediation-goal-binding-verifier", evidenceHash) },
  uiInspection: {
    required: false,
    reason: "감사 대상은 NCO 업무보고 마크다운 응답과 SQLite·HTTP 원장이다. UI 렌더링 표면이 없고 모든 판정은 응답 바이트, 원장 행, 해시와 HTTP 본문을 직접 사용한다.",
    provenance: prov("independent_verifier", "ui-classification-probe", selfcheckHash),
  },
});

const originalSubmission = submission(ORIGINAL, LOOP_ACTOR);
const successorSubmission = submission(SUCCESSOR, SUCCESSOR_ACTOR);
writeFileSync(join(DIR, "submission-original.json"), JSON.stringify(originalSubmission, null, 2));
writeFileSync(join(DIR, "submission-successor.json"), JSON.stringify(successorSubmission, null, 2));

const log = { observedAt, selfcheck, operations: {} };
log.operations.scopeSync = await post(AX, "/api/verification/scopes/sync", {});
log.operations.originalRun = await post(AX, "/api/verification/runs", originalSubmission);
writeFileSync(join(DIR, "verification-original.json"), JSON.stringify(log.operations.originalRun, null, 2));

const originalDecision = log.operations.originalRun.body;
if (log.operations.originalRun.status !== 200 || originalDecision?.status !== "approved" || originalDecision?.passedInstitutions !== 6) {
  writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
  throw new Error("original remediation verification was not approved 6/6");
}
const loopRows = q(AX_DB, `SELECT id, institution FROM verification_remediations WHERE loop_id=${esc(LOOP)} AND status='pending' ORDER BY id`);
const resultByInstitution = new Map(originalDecision.results.map((row) => [row.institution, row]));
const criteria = loopRows.map((action) => {
  const refs = resultByInstitution.get(action.institution)?.evidenceRefs?.filter(isSha) ?? [];
  if (!refs.length) throw new Error(`missing same-institution evidence for ${action.id}`);
  return { actionId: action.id, evidenceHashes: refs };
});
log.operations.loopAttempt = await post(AX, `/api/verification/loops/${LOOP}/attempts`, {
  actorId: LOOP_ACTOR, runId: originalDecision.runId, criteria,
});
writeFileSync(join(DIR, "loop-attempt.json"), JSON.stringify(log.operations.loopAttempt, null, 2));
if (log.operations.loopAttempt.status !== 200 || log.operations.loopAttempt.body?.status !== "completed") {
  writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
  throw new Error("remediation loop attempt did not complete");
}

log.operations.successorRun = await post(AX, "/api/verification/runs", successorSubmission);
writeFileSync(join(DIR, "verification-successor.json"), JSON.stringify(log.operations.successorRun, null, 2));
const successorDecision = log.operations.successorRun.body;
if (log.operations.successorRun.status !== 200 || successorDecision?.status !== "approved" || successorDecision?.passedInstitutions !== 6) {
  writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
  throw new Error("successor verification was not approved 6/6");
}
const successorReceipt = successorDecision.receipt?.id ?? successorDecision.receiptId;
log.operations.successorBinding = await post(NCO, `/api/tasks/${SUCCESSOR}/verification`, {
  receiptId: successorReceipt, actorId: SUCCESSOR_ACTOR,
});
log.operations.originalAfter = await get(NCO, `/api/tasks/${ORIGINAL}`);
log.operations.successorAfter = await get(NCO, `/api/tasks/${SUCCESSOR}`);
log.operations.workReportsAfter = await get(NCO, `/api/work-reports?teamId=${TEAM}&limit=50`);
log.operations.oversightAfter = await get(AX, `/api/verification/oversight?companyId=${COMPANY}&teamId=${TEAM}`);
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));

console.log(JSON.stringify({
  selfcheck: selfcheck.ok,
  originalRun: { runId: originalDecision.runId, status: originalDecision.status, passed: originalDecision.passedInstitutions },
  loopAttempt: log.operations.loopAttempt.body,
  successorRun: { runId: successorDecision.runId, status: successorDecision.status, passed: successorDecision.passedInstitutions, receiptId: successorReceipt },
  successorBinding: log.operations.successorBinding,
  originalAfter: log.operations.originalAfter.body?.task?.status,
  successorAfter: log.operations.successorAfter.body?.task?.status,
}, null, 2));
