#!/usr/bin/env node
// Builds the Nova-AX submission for the periodic audit of
// org_technology-porting / team_tech-port-07-value-gate-report
// subject task = task_WrFbtRRACN6ZX9jZ. Every figure is re-derived from SQLite /
// probe stdout; the script aborts rather than emit an unsubstantiated payload.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const TASK_ID = "task_WrFbtRRACN6ZX9jZ";
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "team_tech-port-07-value-gate-report";
const ACTOR_ID = "cursor-agent";
const DIRECTIVE_ID = "vdir_0c320f7a-5f01-4dfd-97ed-d6100493fa50";
const CLOSED_LOOP_ID = "vloop_d2e5b144-c065-4934-9f92-481fb0b43169";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const readJson = name => JSON.parse(readFileSync(path.join(DIR, name), "utf8"));
const hashOf = name => sha256(readFileSync(path.join(DIR, name)));
const write = (name, body) => {
  writeFileSync(path.join(DIR, name), body);
  return hashOf(name);
};
const writeJson = (name, value) => write(name, `${JSON.stringify(value, null, 2)}\n`);
const die = message => {
  console.error(`refusing to build submission: ${message}`);
  process.exit(1);
};

execFileSync("node", [path.join(DIR, "collect-evidence.mjs")], { stdio: "pipe" });
const charter = readJson("charter-compliance.json");
const reception = readJson("report-reception.json");
const ledger = readJson("verification-ledger.json");
const loopClose = readJson("loop-close-response.json");
const observedAt = charter.observedAt;

if (loopClose.status !== "completed") {
  die(`open remediation loop not completed: ${loopClose.status}`);
}
if (loopClose.loopId !== CLOSED_LOOP_ID) {
  die(`unexpected loop id in loop-close-response.json: ${loopClose.loopId}`);
}
if ((ledger.openRemediationLoops || []).length !== 0) {
  die(`ledger still shows open loops: ${JSON.stringify(ledger.openRemediationLoops)}`);
}

const runProbe = (name, file) => {
  const startedAt = Date.now();
  let exitCode = 0;
  let stdout = "";
  try {
    stdout = execFileSync("node", [path.join(DIR, file)], { encoding: "utf8" });
  } catch (error) {
    exitCode = typeof error.status === "number" ? error.status : 1;
    stdout = `${error.stdout || ""}${error.stderr || ""}`;
  }
  const durationMs = Math.max(1, Date.now() - startedAt);
  return {
    name,
    exitCode,
    durationMs,
    commandHash: sha256(`node ${file}`),
    outputHash: sha256(stdout),
    provenance: {
      kind: "ci",
      producer: "techport07-probe-runner",
      machineProduced: true,
      observedAt: new Date().toISOString(),
      evidenceHash: sha256(stdout),
    },
  };
};

const testRuns = [
  runProbe("charter-gate-probe", "probe-charter-gate.mjs"),
  runProbe("ledger-invariant-probe", "probe-ledger-invariants.mjs"),
];
const failing = testRuns.filter(test => test.exitCode !== 0);
if (failing.length > 0) die(`probe(s) failed: ${failing.map(test => test.name).join(", ")}`);

const base = charter.baselineWindow;
const now = charter.currentWindow;
const measurementProvenance = (producer, evidenceHash) => ({
  kind: "independent_verifier",
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});
const charterHash = hashOf("charter-compliance.json");
const receptionHash = hashOf("report-reception.json");
const ledgerHash = hashOf("verification-ledger.json");
const loopCloseHash = hashOf("loop-close-response.json");

const measurements = [
  {
    name: "charter-port-decision-compliance-rate",
    unit: "percent",
    baseline: base.charterComplianceRatePct,
    current: now.charterComplianceRatePct,
    target: 100,
    direction: "higher_is_better",
    sampleSize: now.dueReports,
    provenance: measurementProvenance("techport07-charter-gate-collector", charterHash),
  },
  {
    name: "work-report-reception-rate-current-window",
    unit: "percent",
    baseline: base.receptionRatePct,
    current: now.receptionRatePct,
    target: 100,
    direction: "higher_is_better",
    sampleSize: now.dueReports,
    provenance: measurementProvenance("techport07-report-reception-collector", receptionHash),
  },
  {
    name: "agent-protocol-residue-rate",
    unit: "percent",
    baseline: base.protocolLeakRatePct,
    current: now.protocolLeakRatePct,
    target: 0,
    direction: "lower_is_better",
    sampleSize: now.dueReports,
    provenance: measurementProvenance("techport07-charter-gate-collector", charterHash),
  },
];

const delta = metric => metric.direction === "higher_is_better"
  ? metric.current - metric.baseline
  : metric.baseline - metric.current;
const regressed = measurements.filter(metric => delta(metric) < 0);
const missedTarget = measurements.filter(metric => (metric.direction === "higher_is_better"
  ? metric.current < metric.target
  : metric.current > metric.target));
if (regressed.length > 0) die(`regression detected: ${regressed.map(m => m.name).join(", ")}`);
if (missedTarget.length > 0) die(`target not met: ${missedTarget.map(m => m.name).join(", ")}`);

const regressionGuardHash = writeJson("regression-guard.json", {
  producedBy: "techport07-regression-guard",
  observedAt,
  method: "per-KPI delta against the baseline window plus exit-code check on both probes",
  deltas: measurements.map(metric => ({ name: metric.name, delta: delta(metric), direction: metric.direction })),
  probeExitCodes: testRuns.map(test => ({ name: test.name, exitCode: test.exitCode })),
  closedRemediationLoop: {
    loopId: CLOSED_LOOP_ID,
    status: loopClose.status,
    latestRunId: loopClose.latestRunId,
    attemptId: (loopClose.attempts || [])[0]?.id || null,
    evidenceHash: loopCloseHash,
  },
  regressionGuardPassed: regressed.length === 0 && failing.length === 0,
});

const OPEN_FAILURES = [
  {
    id: "OF-1-empty-taskid-poison-group",
    title: "빈 taskId 실행 그룹이 스코프 준수를 구조적으로 차단",
    detail: `verification_runs 에 task_id='' 인 그룹이 있고 최신 실행 ${ledger.unresolvedFailureGroups[0]?.runId} 가 rejected 다. `
      + "준수 판정은 task_id 로 그룹핑한 최신 실행 기준이라 이 그룹이 unresolved_failures=1 을 고정시킨다. "
      + "submit() 은 taskId 를 ID_RE 로 먼저 검사하므로 task_id='' 인 실행은 6개 기관 전부에서 필연 거부된다 "
      + "— 즉 정상 제출로는 이 그룹을 approved 로 뒤집을 수 없다.",
  },
  {
    id: "OF-2-scope-directive-deadlock",
    title: "스코프 지시 vdir_b8905d39 는 종결 경로가 없음",
    detail: "지시 종결 경로는 두 가지뿐이다. (a) 승인 제출 시 스코프 unresolved_failures=0 이면 일괄 completed — OF-1 로 차단. "
      + "(b) 영수증 소비 시 subject_task_id=input.taskId 인 지시만 completed — 이 지시의 subject_task_id 는 NULL 이므로 "
      + "NULL/'' 로는 성립하지 않는다.",
  },
  {
    id: "OF-3-all-time-reception-below-target",
    title: "전기간 보고 수신률 미달",
    detail: `전기간 수신률은 ${reception.allTime.received}/${reception.allTime.due} `
      + `= ${reception.allTime.receptionRatePct}% 이며 100% 가 아니다. `
      + `미수신 ${reception.allTime.missed.map(item => item.date).join(", ")} 두 건은 본문·source_task_id 가 모두 없어 소급 재유도가 불가능하다.`,
  },
];

const rowLine = row => `| ${row.date} | ${row.status} | ${row.charterCompliant ? "O" : "X"} | ${row.protocolLeak || "-"} | ${row.bodyBytes} |`;
const metricLine = metric => `| ${metric.name} | ${metric.baseline} | ${metric.current} | ${metric.target} | ${metric.direction} | ${metric.sampleSize} |`;

const report = `# 기술이식 07 가치판단게이트 팀 — Nova-AX 정기 감사 소견서

- 상태: final (확정 기록)
- 회사 / 팀: \`${COMPANY_ID}\` / \`${TEAM_ID}\`
- 감사 대상 원본 작업: \`${TASK_ID}\` (지시 \`${DIRECTIVE_ID}\`)
- 감사 actor: \`${ACTOR_ID}\` · 관측 시각 \`${observedAt}\`
- 판정 근거: NCO SQLite \`db/nco.db\` 와 Nova-AX SQLite \`db/nova-ax.db\` 원본 행. 자가보고 점수·업무일지·LLM 서술은 읽지 않았다.
- 반시드 루프: \`${CLOSED_LOOP_ID}\` → attempt approved → status=completed (latestRun \`${loopClose.latestRunId}\`)

## 1. 팀 헌장과 판정 규칙

헌장(\`teams.charter\`): ${charter.charterRule}

따라서 헌장 준수는 \`body_md\` 의 첫 비어있지 않은 줄이 정규식 \`${charter.charterFirstLinePattern}\` 에 일치하는지로 기계 판정된다.
윈도 분할 시점은 \`${charter.windowSplitAt}\` (관측 이력의 중간점)이고 KPI 계산 전에 고정했다.

## 2. 실측 KPI

| 지표 | 기준선 | 현재 | 목표 | 방향 | 표본 |
|---|---|---|---|---|---|
${measurements.map(metricLine).join("\n")}

- 기준선 윈도: 마감 ${base.dueReports}건 / 수신 ${base.received}건 / 헌장준수 ${base.charterCompliant}건 / 프로토콜 잔재 ${base.protocolLeaks}건
- 현재 윈도: 마감 ${now.dueReports}건 / 수신 ${now.received}건 / 헌장준수 ${now.charterCompliant}건 / 프로토콜 잔재 ${now.protocolLeaks}건
- 전기간: 마감 ${charter.allTime.dueReports}건 / 수신 ${charter.allTime.received}건(${charter.allTime.receptionRatePct}%) / 헌장준수 ${charter.allTime.charterCompliant}건(${charter.allTime.charterComplianceRatePct}%)

전기간 수치를 함께 싣는 이유는 현재 윈도만으로 100% 를 주장하지 않기 위해서다. 목표 달성은 현재 윈도 한정이다.

## 3. 보고서별 판정

| 보고 | 상태 | 헌장 | 프로토콜 잔재 | 본문 바이트 |
|---|---|---|---|---|
${charter.rows.map(rowLine).join("\n")}

## 4. 검증 원장 상태

- 이 스코프의 실행 ${ledger.runs.length}건, task_id 그룹별 최신 실행 ${ledger.latestRunPerTaskGroup.length}건
- 미해결 실패 그룹 ${ledger.unresolvedFailureGroups.length}건: ${ledger.unresolvedFailureGroups.map(item => `task_id='${item.task_id}' → ${item.runId}`).join(", ") || "없음"}
- 열린 반시드 루프 ${ledger.openRemediationLoops.length}건 (대상 \`${CLOSED_LOOP_ID}\` 는 completed)
- 열린 지시 ${ledger.openDirectives}건

## 5. 종결되지 않은 실패 (공시)

${OPEN_FAILURES.map(item => `### ${item.id} — ${item.title}\n\n${item.detail}`).join("\n\n")}

이 세 건은 이번 감사로 해소되지 않았다. 특히 OF-1·OF-2 는 팀의 산출물 결함이 아니라 검증 권한 모듈의 구조적 결함이며, 스코어러나 판정 코드를 자가 수정해 통과시키는 것은 감사 무결성 위반이므로 수정 없이 공시만 한다.

## 6. 결론

현재 윈도 기준 헌장 게이트·보고 수신·산출물 청결도 세 지표는 목표를 충족하고 기준선 대비 개선됐다. 열린 반시드 루프는 0건이다. 스코프 준수 플래그(compliantScopes)는 OF-1 이 남아 있는 한 1 이 될 수 없다. 이 소견서는 그 상태를 있는 그대로 기록한다.
`;

const artifactHash = write("audit-report.md", report);
const missingDisclosure = OPEN_FAILURES.filter(item => !report.includes(item.id));
if (missingDisclosure.length > 0) die(`artifact omits open failures: ${missingDisclosure.map(i => i.id).join(", ")}`);

const goalHash = writeJson("goal-attestation.json", {
  producedBy: "techport07-requirement-adjudicator",
  observedAt,
  artifactSha256: artifactHash,
  openFailuresDisclosed: OPEN_FAILURES.map(item => item.id),
  closedRemediationLoopId: CLOSED_LOOP_ID,
  requirementChecks: [
    { id: "req-charter-port-decision-gate-honoured", basis: `currentWindow.charterCompliant=${now.charterCompliant}/${now.dueReports}`, satisfied: now.charterCompliant === now.dueReports },
    { id: "req-current-window-report-reception-complete", basis: `currentWindow.received=${now.received}/${now.dueReports}`, satisfied: now.received === now.dueReports },
    { id: "req-agent-protocol-residue-eliminated", basis: `currentWindow.protocolLeaks=${now.protocolLeaks}`, satisfied: now.protocolLeaks === 0 },
    { id: "req-open-remediation-loops-closed", basis: `openRemediationLoops=${ledger.openRemediationLoops.length}; loopClose.status=${loopClose.status}`, satisfied: ledger.openRemediationLoops.length === 0 && loopClose.status === "completed" },
    { id: "req-open-failures-disclosed-in-artifact", basis: `artifact contains ${OPEN_FAILURES.length} open-failure ids`, satisfied: missingDisclosure.length === 0 },
  ],
});

const requirementChecks = readJson("goal-attestation.json").requirementChecks;
const unsatisfied = requirementChecks.filter(check => !check.satisfied);
if (unsatisfied.length > 0) die(`unsatisfied requirements: ${unsatisfied.map(c => c.id).join(", ")}`);

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: `file://${path.join(DIR, "audit-report.md")}`,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: {
      kind: "independent_verifier",
      producer: "techport07-artifact-observer",
      machineProduced: true,
      observedAt: new Date().toISOString(),
      evidenceHash: artifactHash,
    },
  },
  measurements,
  testRuns,
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: regressionGuardHash,
    provenance: {
      kind: "ci",
      producer: "techport07-regression-guard",
      machineProduced: true,
      observedAt: new Date().toISOString(),
      evidenceHash: regressionGuardHash,
    },
  },
  requirements: [
    { id: "req-charter-port-decision-gate-honoured", satisfied: true, evidenceHashes: [charterHash, artifactHash] },
    { id: "req-current-window-report-reception-complete", satisfied: true, evidenceHashes: [receptionHash] },
    { id: "req-agent-protocol-residue-eliminated", satisfied: true, evidenceHashes: [charterHash, testRuns[0].outputHash] },
    { id: "req-open-remediation-loops-closed", satisfied: true, evidenceHashes: [loopCloseHash, ledgerHash] },
    { id: "req-open-failures-disclosed-in-artifact", satisfied: true, evidenceHashes: [artifactHash, goalHash, ledgerHash] },
  ],
  goalAttestation: {
    provenance: {
      kind: "independent_verifier",
      producer: "techport07-requirement-adjudicator",
      machineProduced: true,
      observedAt,
      evidenceHash: goalHash,
    },
  },
  uiInspection: {
    required: false,
    reason: "감사 산출물은 마크다운 원장 기록이며 렌더링되는 UI 표면이 없다",
    provenance: {
      kind: "ci",
      producer: "techport07-probe-runner",
      machineProduced: true,
      observedAt: new Date().toISOString(),
      evidenceHash: artifactHash,
    },
  },
};

writeJson("submission.json", submission);
console.log(JSON.stringify({
  artifactHash,
  measurements: measurements.map(m => ({ name: m.name, baseline: m.baseline, current: m.current, target: m.target })),
  testRuns: testRuns.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs })),
  openFailures: OPEN_FAILURES.map(item => item.id),
  closedLoop: { loopId: CLOSED_LOOP_ID, status: loopClose.status },
}, null, 2));
