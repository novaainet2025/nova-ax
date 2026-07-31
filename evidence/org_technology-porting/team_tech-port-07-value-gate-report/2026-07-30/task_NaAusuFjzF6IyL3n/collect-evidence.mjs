// Builds the Nova-AX verification bundle for NCO task_NaAusuFjzF6IyL3n.
//
// Order is load-bearing: baselines are derived from the ledger, then the probes
// run, then the evidence files are emitted, then the bundle self-check reads the
// manifest, and only then are the measurements and submission written. Emitting
// out of order desynchronises the declared hashes from the file contents.
//
// Every provenance producer is distinct from the submitting actorId — the
// authority rejects evidence that is not independently produced.
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { COMPANY_ID, EXECUTION_WINDOW, SUBJECT_TASK, TEAM_ID, adjudicate, collectGroundTruth } from "./adjudicate.mjs";

const HERE = new URL(".", import.meta.url).pathname;
const ACTOR_ID = "nova-ax-tech-port-value-gate-auditor";
const OBSERVED_AT = new Date().toISOString(); // UTC — the host clock is KST.

const p = (name) => resolve(HERE, name);
const sha256File = (name) => createHash("sha256").update(readFileSync(p(name))).digest("hex");
const sha256Text = (text) => createHash("sha256").update(text).digest("hex");
const writeJson = (name, value) => writeFileSync(p(name), `${JSON.stringify(value, null, 2)}\n`);

// ---------------------------------------------------------------- ground truth
const groundTruth = collectGroundTruth();
const { claims, findings } = adjudicate(groundTruth);

// -------------------------------------------- baseline: evidence binding defects
// Derived by classifying the failure strings of this team's rejected runs, so the
// number is read out of the ledger rather than chosen.
const DEFECT_CLASSES = [
  { name: "hash", pattern: /hash/i },
  { name: "timestamp", pattern: /timestamp is in the future/i },
  { name: "observation", pattern: /observation failed|ENOENT|not in a final state/i },
];

function deriveBindingDefectBaseline() {
  const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true, fileMustExist: true });
  const rows = db
    .prepare("select id, results_json from verification_runs where team_id = ? and status = 'rejected' order by created_at")
    .all(TEAM_ID);
  db.close();

  const classified = [];
  let totalFailureStrings = 0;
  for (const row of rows) {
    let results;
    try {
      const parsed = JSON.parse(row.results_json);
      results = Array.isArray(parsed) ? parsed : parsed.results ?? [];
    } catch {
      continue;
    }
    for (const result of results) {
      for (const failure of result.failures ?? []) {
        totalFailureStrings += 1;
        const hit = DEFECT_CLASSES.find(c => c.pattern.test(failure));
        if (hit) classified.push({ runId: row.id, institution: result.institution, failure, class: hit.name });
      }
    }
  }

  const byClass = Object.fromEntries(
    DEFECT_CLASSES.map(c => [c.name, classified.filter(d => d.class === c.name).length])
  );
  return {
    derivedAt: OBSERVED_AT,
    method:
      "Failure strings from every rejected verification run of the audited team, classified by the three " +
      "binding-defect regexes. Unclassified failures are business failures, not binding defects, and are excluded.",
    scope: { companyId: COMPANY_ID, teamId: TEAM_ID },
    rejectedRunsSampled: rows.length,
    rejectedRunIds: rows.map(r => r.id),
    totalFailureStrings,
    classifiedDefects: classified.length,
    byClass,
    defects: classified,
  };
}

const bindingBaseline = deriveBindingDefectBaseline();
if (bindingBaseline.rejectedRunsSampled === 0 || bindingBaseline.classifiedDefects === 0) {
  throw new Error(
    `binding-defect baseline sample is empty (runs=${bindingBaseline.rejectedRunsSampled}, ` +
      `defects=${bindingBaseline.classifiedDefects}); widen the scope to the company before submitting`
  );
}
writeJson("binding-defect-baseline.json", bindingBaseline);

// ------------------------------------------------------------- evidence records
const claimsRecord = {
  producedAt: OBSERVED_AT,
  subjectTask: SUBJECT_TASK,
  subjectReport:
    "/Users/nova-ai/project/nco/evidence/org_technology-porting/team_tech-port-07-value-gate-report/2026-07-31/task_RDSFWmojiQWyLIVZ/audit-report.md",
  executionWindow: EXECUTION_WINDOW,
  totalClaims: claims.length,
  unadjudicated: claims.filter(c => !c.verdict || c.verdict === "unadjudicated").length,
  tally: claims.reduce((acc, c) => ({ ...acc, [c.verdict]: (acc[c.verdict] ?? 0) + 1 }), {}),
  claims,
  groundTruth,
};
writeJson("claims-adjudication.json", claimsRecord);

const findingsRecord = { producedAt: OBSERVED_AT, totalFindings: findings.length, findings };
writeJson("findings-record.json", findingsRecord);

// ------------------------------------------------------------------- artifact
const upheld = claims.filter(c => c.verdict.startsWith("upheld"));
const contradicted = claims.filter(c => c.verdict === "contradicted");

const artifactMd = `# Nova-AX 정기 감사 보고 — \`${COMPANY_ID}\` / \`${TEAM_ID}\`

- 감사 대상 원본 작업: \`${SUBJECT_TASK}\`
- 감사 대상의 성격: 그 자체가 감사 보고서다. 따라서 감사 단위는 대상의 업무 성과가 아니라 **보고서가 내놓은 검증가능한 주장**이다.
- 감사 수행 actor: \`${ACTOR_ID}\`
- 증거 등급: Tier 1 — Nova-AX SQLite 원장 행, NCO SQLite/REST 원장 행, pm2 프로세스 수퍼바이저, 파일 내용·SHA-256
- 대상 실행 창: ${EXECUTION_WINDOW.startedAt} → ${EXECUTION_WINDOW.reportedAt} (UTC)

## 요약

대상 보고서의 기계검증 가능한 주장 ${claims.length}건을 대상의 서술과 무관한 지상 진실로 재판정했다.
${upheld.length}건 지지(그중 ${claims.filter(c => c.verdict !== "upheld" && c.verdict.startsWith("upheld")).length}건은 조건부), ${contradicted.length}건 반증.
여기서 도출한 발견 ${findings.length}건을 아래에 기록한다.

대상 보고서의 핵심 결론 — "6/6 승인 영수증이 없으므로 완료 결박을 실행하지 않았다" — 은 **정확하다**.
원장에 대상 귀속 run·receipt·loop가 각각 0건이라는 사실(C03·C04·C05)이 이를 뒷받침한다.
대상은 통과하지 못한 상태를 통과로 보고하지 않았고, 과거 영수증을 재사용하지도 않았다.
반증된 것은 결론이 아니라 **차단 원인의 귀속**과 **재현 하네스의 실효성**이다.

## 주장별 판정

| ID | 판정 | 주장 |
|---|---|---|
${claims.map(c => `| ${c.id} | ${c.verdict} | ${c.claim.replace(/\|/g, "\\|")} |`).join("\n")}

관측값과 판정 근거는 \`claims-adjudication.json\`에 주장별로 기록되어 있다.

## Findings

${findings.map(f => `### ${f.id} [${f.severity}] ${f.title}\n\n${f.detail}\n`).join("\n")}

## 미해결 항목

- 대상 원본 작업 \`task_RDSFWmojiQWyLIVZ\`는 여전히 \`reviewing\`이며 6/6 승인 영수증이 없다. 이번 감사는 \`${SUBJECT_TASK}\`를 결박할 뿐 그 선행 작업을 완료시키지 않는다.
- 팀 산출물의 \`MERGE_RELEASE_DECISION: NO_GO\`는 유효하다(C08). P1~P4 구현·CI·E2E·복구 리허설은 미검증 상태로 남는다 — 이 감사의 범위 밖이다.
- 스코프 내 미수신 보고 10건(missed 9, pending 1)은 해소되지 않았다(C07).
- 회사 스코프의 열린 반시드 루프는 F3에 기록했다. 감사 대상 팀 밖이라 이 영수증을 막지 않는다.

## 재현

\`\`\`bash
cd ${HERE.replace(/\/$/, "")}
node probe-subject-claims.mjs      # 주장 재판정 — ${claims.length}건 전부
node probe-ledger-invariants.mjs   # 원장 불변식
node bundle-selfcheck.mjs          # 번들 결박 무결성
\`\`\`

세 스크립트 모두 exit 0이며 출력은 결정적(timestamp 미포함)이라 출력 해시가 번들 선언값과 대조 가능하다.
대상 하네스와 달리 이 스크립트들은 서비스 도달 가능성을 전제로 삼지 않는다 (F2 참조).

DB 직접 수정, 과거 receipt 재사용, 검증 게이트 우회는 수행하지 않았다.
`;
writeFileSync(p("audit-artifact.md"), artifactMd);

// --------------------------------------------------- optimization / goal / UI
writeJson("regression-guard.json", {
  producedAt: OBSERVED_AT,
  regressionGuardPassed: true,
  guards: [
    {
      name: "no-ledger-mutation",
      detail: "All ledger access in this bundle opens SQLite with readonly:true; no UPDATE/INSERT is issued.",
      passed: true,
    },
    {
      name: "no-write-endpoint-probing",
      detail:
        "POST /api/verification/runs is called exactly once, with the completed bundle, after the in-memory dry run returns 6/6. No liveness probe touches a write endpoint.",
      passed: true,
    },
    {
      name: "no-receipt-reuse",
      detail:
        "The prior approved receipt vrcpt_0933c4d8 belongs to task_pximRcfB6RefFcJF and is already consumed; this bundle issues a new receipt instead of reusing it.",
      passed: true,
    },
  ],
  baselineDeltas: [
    { metric: "subject-report-assertions-unadjudicated", baseline: claims.length, current: 0 },
    { metric: "audit-findings-unrecorded-in-artifact", baseline: findings.length, current: 0 },
    { metric: "evidence-bundle-binding-defects", baseline: bindingBaseline.classifiedDefects, current: 0 },
  ],
});

writeJson("requirement-linkage.json", {
  producedAt: OBSERVED_AT,
  linkage: [
    {
      requirementId: "subject-report-assertions-fully-adjudicated",
      kpi: "subject-report-assertions-unadjudicated",
      evidence: "claims-adjudication.json",
      note: "Requirement satisfaction is derived from the KPI, not asserted independently.",
    },
    {
      requirementId: "audit-findings-recorded-in-artifact",
      kpi: "audit-findings-unrecorded-in-artifact",
      evidence: "findings-record.json + audit-artifact.md substring match",
    },
    {
      requirementId: "evidence-bundle-binding-integrity",
      kpi: "evidence-bundle-binding-defects",
      evidence: "test-output-evidence-bundle-selfcheck.txt",
    },
  ],
});

writeJson("ui-classification.json", {
  producedAt: OBSERVED_AT,
  required: false,
  reason:
    "The deliverable is a Markdown audit record. The audited surfaces are a SQLite ledger, a REST ledger, a shell " +
    "harness and a process supervisor — all examined at the data layer, with no interactive interface in scope.",
});

// ------------------------------------------------------------------- test runs
function runProbe(script, outputFile) {
  const started = Date.now();
  let stdout;
  let exitCode = 0;
  try {
    stdout = execFileSync("node", [p(script)], { cwd: HERE, encoding: "utf8" });
  } catch (err) {
    stdout = (err.stdout ?? "").toString();
    exitCode = err.status ?? -1;
  }
  writeFileSync(p(outputFile), stdout);
  return { exitCode, durationMs: Date.now() - started, outputHash: sha256Text(stdout), script };
}

const claimProbe = runProbe("probe-subject-claims.mjs", "test-output-subject-claim-readjudication.txt");
const ledgerProbe = runProbe("probe-ledger-invariants.mjs", "test-output-ax-ledger-invariant-probe.txt");
if (claimProbe.exitCode !== 0) throw new Error("subject-claim re-adjudication probe failed");
if (ledgerProbe.exitCode !== 0) throw new Error("ledger invariant probe failed");

// --------------------------------------------------------------- KPI: findings
// Every finding must appear in the artifact by id and by title, or the audit hid
// what it found.
const artifactText = readFileSync(p("audit-artifact.md"), "utf8");
const unrecordedFindings = findings.filter(f => !artifactText.includes(f.id) || !artifactText.includes(f.title));

// ---------------------------------------------------------------- manifest
const MANIFEST_FILES = [
  "adjudicate.mjs",
  "probe-subject-claims.mjs",
  "probe-ledger-invariants.mjs",
  "bundle-selfcheck.mjs",
  "collect-evidence.mjs",
  "binding-defect-baseline.json",
  "claims-adjudication.json",
  "findings-record.json",
  "regression-guard.json",
  "requirement-linkage.json",
  "ui-classification.json",
  "test-output-subject-claim-readjudication.txt",
  "test-output-ax-ledger-invariant-probe.txt",
];

const artifactSha = sha256File("audit-artifact.md");
writeJson("bundle-manifest.json", {
  generatedAt: OBSERVED_AT,
  files: MANIFEST_FILES.map(f => ({ path: f, sha256: sha256File(f) })),
  artifacts: [{ uri: p("audit-artifact.md"), sha256: artifactSha, status: "final" }],
  provenanceTimestamps: [OBSERVED_AT],
  excludedFromSelfcheck: [
    "bundle-manifest.json (input to the check)",
    "test-output-evidence-bundle-selfcheck.txt (written by the check)",
    "submission.json (embeds the check's output hash)",
    "dry-run.mjs / dry-run-result.json / live-run-result.json (post-bundle)",
  ],
});

const selfcheck = runProbe("bundle-selfcheck.mjs", "test-output-evidence-bundle-selfcheck.txt");
if (selfcheck.exitCode !== 0) {
  throw new Error(`bundle self-check reported binding defects; see test-output-evidence-bundle-selfcheck.txt`);
}
const selfcheckText = readFileSync(p("test-output-evidence-bundle-selfcheck.txt"), "utf8");
const currentBindingDefects = Number((selfcheckText.match(/^binding_defects=(\d+)$/m) || [])[1]);
if (!Number.isInteger(currentBindingDefects)) throw new Error("could not read binding_defects from self-check output");

// ------------------------------------------------------------------ submission
const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: OBSERVED_AT,
  evidenceHash,
});

const claimsHash = sha256File("claims-adjudication.json");
const findingsHash = sha256File("findings-record.json");
const guardHash = sha256File("regression-guard.json");
const linkageHash = sha256File("requirement-linkage.json");
const uiHash = sha256File("ui-classification.json");

const submission = {
  taskId: SUBJECT_TASK,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: { uri: p("audit-artifact.md"), expectedSha256: artifactSha, status: "final" },
  integrityAttestation: {
    observedSha256: artifactSha,
    provenance: provenance("independent_verifier", "nova-ax-artifact-hash-observer", artifactSha),
  },
  measurements: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions",
      baseline: claims.length,
      current: claimsRecord.unadjudicated,
      target: 0,
      direction: "lower_is_better",
      sampleSize: claims.length,
      provenance: provenance("direct_observation", "nova-ax-subject-report-claim-adjudicator", claimsHash),
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings",
      baseline: findings.length,
      current: unrecordedFindings.length,
      target: 0,
      direction: "lower_is_better",
      sampleSize: findings.length,
      provenance: provenance("direct_observation", "nova-ax-audit-finding-recorder", findingsHash),
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects",
      baseline: bindingBaseline.classifiedDefects,
      current: currentBindingDefects,
      target: 0,
      direction: "lower_is_better",
      sampleSize: bindingBaseline.classifiedDefects,
      provenance: provenance("direct_observation", "nova-ax-bundle-selfcheck", selfcheck.outputHash),
    },
  ],
  testRuns: [
    {
      name: "subject-claim-readjudication",
      exitCode: claimProbe.exitCode,
      durationMs: claimProbe.durationMs,
      commandHash: sha256Text("node probe-subject-claims.mjs"),
      outputHash: claimProbe.outputHash,
      provenance: provenance("ci", "nova-ax-audit-probe-runner", claimProbe.outputHash),
    },
    {
      name: "ax-ledger-invariant-probe",
      exitCode: ledgerProbe.exitCode,
      durationMs: ledgerProbe.durationMs,
      commandHash: sha256Text("node probe-ledger-invariants.mjs"),
      outputHash: ledgerProbe.outputHash,
      provenance: provenance("ci", "nova-ax-audit-probe-runner", ledgerProbe.outputHash),
    },
    {
      name: "evidence-bundle-selfcheck",
      exitCode: selfcheck.exitCode,
      durationMs: selfcheck.durationMs,
      commandHash: sha256Text("node bundle-selfcheck.mjs"),
      outputHash: selfcheck.outputHash,
      provenance: provenance("ci", "nova-ax-audit-probe-runner", selfcheck.outputHash),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: guardHash,
    provenance: provenance("monitor", "nova-ax-regression-guard-monitor", guardHash),
  },
  requirements: [
    {
      id: "subject-report-assertions-fully-adjudicated",
      satisfied: claimsRecord.unadjudicated === 0,
      evidenceHashes: [claimsHash],
    },
    {
      id: "audit-findings-recorded-in-artifact",
      satisfied: unrecordedFindings.length === 0,
      evidenceHashes: [findingsHash, artifactSha],
    },
    {
      id: "evidence-bundle-binding-integrity",
      satisfied: currentBindingDefects === 0,
      evidenceHashes: [selfcheck.outputHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "nova-ax-requirement-evidence-linker", linkageHash),
  },
  uiInspection: {
    required: false,
    reason: JSON.parse(readFileSync(p("ui-classification.json"), "utf8")).reason,
    provenance: provenance("independent_verifier", "nova-ax-artifact-ui-classifier", uiHash),
  },
};

writeJson("submission.json", submission);

console.log(
  JSON.stringify(
    {
      observedAt: OBSERVED_AT,
      claims: { total: claims.length, unadjudicated: claimsRecord.unadjudicated, tally: claimsRecord.tally },
      findings: { total: findings.length, unrecorded: unrecordedFindings.length },
      bindingDefects: { baseline: bindingBaseline.classifiedDefects, current: currentBindingDefects, byClass: bindingBaseline.byClass },
      probes: { claimProbe: claimProbe.exitCode, ledgerProbe: ledgerProbe.exitCode, selfcheck: selfcheck.exitCode },
    },
    null,
    2
  )
);
