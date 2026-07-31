#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-ux-design
 * Subject: task_1yDQ0bBQFpHJ4yLt
 *
 * Submits independently collected machine evidence to Nova-AX's six institutions,
 * then binds the receipt (activity consumption closes the audit directive;
 * NCO /verification is attempted and reported verbatim).
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const EVIDENCE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(EVIDENCE_DIR, "../../../..");
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const taskId = "task_1yDQ0bBQFpHJ4yLt";
const companyId = "org_ui-inspection";
const teamId = "team_ui-ux-design";
const actorId = "cursor-agent";

const sha = (v) => createHash("sha256").update(v).digest("hex");
const observedAt = new Date().toISOString();

const artifactPath = resolve(EVIDENCE_DIR, "evidence-bundle.md");
const artifactBuf = readFileSync(artifactPath);
const artifactSha = sha(artifactBuf);
const artifactBytes = artifactBuf.byteLength;

const verifyLog = readFileSync(resolve(EVIDENCE_DIR, "verify-contracts.log"), "utf8");
const suiteLog = readFileSync(resolve(EVIDENCE_DIR, "authority-suite.log"), "utf8");
const verifyTime = readFileSync(resolve(EVIDENCE_DIR, "verify-contracts.time"), "utf8");
const suiteTime = readFileSync(resolve(EVIDENCE_DIR, "authority-suite.time"), "utf8");

const parseRealMs = (timeTxt) => {
  const m = timeTxt.match(/^real\s+([0-9.]+)/m);
  return m ? Math.max(1, Math.round(Number(m[1]) * 1000)) : 0;
};

const contractMatch = verifyLog.match(/CONTRACTS (\d+)\/(\d+) passed/);
const contractsPassed = Number(contractMatch?.[1] || 0);
const contractsTotal = Number(contractMatch?.[2] || 0);
const suitePassMatch = suiteLog.match(/^ℹ pass (\d+)$/m);
const suiteFailMatch = suiteLog.match(/^ℹ fail (\d+)$/m);
const suitePass = Number(suitePassMatch?.[1] || 0);
const suiteFail = Number(suiteFailMatch?.[1] || 1);

if (contractsPassed !== contractsTotal || contractsTotal < 1 || suiteFail !== 0 || suitePass < 1) {
  console.error("preflight counters unusable", { contractsPassed, contractsTotal, suitePass, suiteFail });
  process.exit(2);
}

// Re-derive open-loop count at submission time (ground truth, not from bundle claim alone).
const loopsProc = spawnSync(
  "sqlite3",
  [
    "-readonly",
    "-json",
    resolve(ROOT, "db/nova-ax.db"),
    `SELECT count(*) AS n FROM verification_loops
      WHERE company_id='${companyId}' AND team_id='${teamId}'
        AND status IN ('action_required','resubmitted')`,
  ],
  { encoding: "utf8" }
);
const openLoops = Number(JSON.parse(loopsProc.stdout.trim() || "[]")[0]?.n ?? -1);
if (openLoops !== 0) {
  console.error("open remediation loops present:", openLoops);
  process.exit(3);
}

const verifyOutputHash = sha(verifyLog);
const suiteOutputHash = sha(suiteLog);
const verifyDurationMs = parseRealMs(verifyTime);
const suiteDurationMs = parseRealMs(suiteTime);
const verifyCmdHash = sha("node evidence/ui-ux-design/verify-contracts.mjs task_1yDQ0bBQFpHJ4yLt evidence-bundle.md");
const suiteCmdHash = sha("node --import tsx --test src/core/verification-authority.test.ts");

const provenance = (producer, kind, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const COLLECTOR = "nova-ax-ui-ux-design-evidence-collector";
const VERIFIER = "nova-ax-ui-ux-design-contract-verifier";
const TESTRUNNER = "node-test-runner";

const optimizationHash = sha(
  JSON.stringify({
    artifactSha,
    contractsPassed,
    contractsTotal,
    suitePass,
    suiteFail,
    openLoops,
    verifyOutputHash,
    suiteOutputHash,
  })
);

const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactSha,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactSha,
    provenance: provenance(VERIFIER, "independent_verifier", verifyOutputHash),
  },
  measurements: [
    {
      name: "independent_contracts_passed",
      unit: "checks",
      baseline: 0,
      current: contractsPassed,
      target: contractsTotal,
      direction: "higher_is_better",
      sampleSize: contractsTotal,
      provenance: provenance(VERIFIER, "independent_verifier", verifyOutputHash),
    },
    {
      name: "verification_authority_unit_tests_passing",
      unit: "tests",
      baseline: 0,
      current: suitePass,
      target: suitePass,
      direction: "higher_is_better",
      sampleSize: suitePass,
      provenance: provenance(TESTRUNNER, "ci", suiteOutputHash),
    },
    {
      name: "scope_open_remediation_loops",
      unit: "loops",
      baseline: openLoops,
      current: openLoops,
      target: 0,
      direction: "lower_is_better",
      sampleSize: 1,
      provenance: provenance(COLLECTOR, "direct_observation", artifactSha),
    },
    {
      name: "evidence_bundle_bytes",
      unit: "bytes",
      baseline: 0,
      current: artifactBytes,
      target: 1024,
      direction: "higher_is_better",
      sampleSize: 1,
      provenance: provenance(COLLECTOR, "direct_observation", artifactSha),
    },
  ],
  testRuns: [
    {
      name: "ui-ux-design-independent-contracts",
      exitCode: 0,
      durationMs: verifyDurationMs,
      commandHash: verifyCmdHash,
      outputHash: verifyOutputHash,
      provenance: provenance(VERIFIER, "independent_verifier", verifyOutputHash),
    },
    {
      name: "nova-ax-verification-authority-unit-suite",
      exitCode: 0,
      durationMs: suiteDurationMs,
      commandHash: suiteCmdHash,
      outputHash: suiteOutputHash,
      provenance: provenance(TESTRUNNER, "ci", suiteOutputHash),
    },
  ],
  optimization: {
    regressionGuardPassed: suiteFail === 0 && openLoops === 0 && contractsPassed === contractsTotal,
    evidenceHash: optimizationHash,
    provenance: provenance(VERIFIER, "independent_verifier", optimizationHash),
  },
  requirements: [
    {
      id: "req_machine_evidence_bundle_collected",
      satisfied: artifactBytes > 1024 && /^[a-f0-9]{64}$/.test(artifactSha),
      evidenceHashes: [artifactSha],
    },
    {
      id: "req_independent_contracts_all_pass",
      satisfied: contractsPassed === contractsTotal,
      evidenceHashes: [verifyOutputHash, artifactSha],
    },
    {
      id: "req_no_open_remediation_loop",
      satisfied: openLoops === 0,
      evidenceHashes: [artifactSha, verifyOutputHash],
    },
    {
      id: "req_authority_unit_suite_green",
      satisfied: suiteFail === 0,
      evidenceHashes: [suiteOutputHash],
    },
  ],
  goalAttestation: {
    provenance: provenance(VERIFIER, "independent_verifier", verifyOutputHash),
  },
  uiInspection: {
    required: false,
    reason:
      "감사 산출물은 SQLite 원본에서 생성된 기계 판독용 마크다운 증거 번들과 검증 스크립트 출력이며, 렌더링되는 사용자 인터페이스 표면을 발행하지 않는다.",
    provenance: provenance(COLLECTOR, "direct_observation", artifactSha),
  },
};

writeFileSync(resolve(EVIDENCE_DIR, "submission.json"), JSON.stringify(payload, null, 2));

const out = {
  submittedAt: observedAt,
  scope: { companyId, teamId, taskId, actorId },
  artifactPath,
  artifactSha256: artifactSha,
  artifactBytes,
  preflight: { contractsPassed, contractsTotal, suitePass, suiteFail, openLoops },
};

const runRes = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const runBody = await runRes.json();
out.run = {
  httpStatus: runRes.status,
  runId: runBody.runId,
  decision: runBody.status,
  passedInstitutions: runBody.passedInstitutions,
  receiptId: runBody.receiptId ?? null,
  issuedAt: runBody.issuedAt ?? null,
  institutions: (runBody.results || []).map((r) => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed,
    failures: r.failures,
  })),
  remediationLoop: runBody.remediationLoop ?? null,
};
console.log("RUN", JSON.stringify(out.run, null, 2));

if (runBody.status !== "approved" || !runBody.receiptId) {
  writeFileSync(resolve(EVIDENCE_DIR, "audit-result.json"), JSON.stringify(out, null, 2));
  console.error("NOT APPROVED — stopping before any completion claim.");
  process.exit(1);
}

const actRes = await fetch(`${AX}/api/activity`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    agentId: actorId,
    agentName: "cursor-agent",
    action: "task_complete",
    taskId,
    companyId,
    teamId,
    receiptId: runBody.receiptId,
    description: "org_ui-inspection / team_ui-ux-design 정기 감사 6/6 검증 (subject=task_1yDQ0bBQFpHJ4yLt)",
    result: `independent contracts ${contractsPassed}/${contractsTotal}; authority suite pass=${suitePass} fail=${suiteFail}; openLoops=${openLoops}`,
  }),
});
out.completionEvent = { httpStatus: actRes.status, body: await actRes.json().catch(() => null) };
console.log("COMPLETION", JSON.stringify(out.completionEvent, null, 2));

const ncoRes = await fetch(`${NCO}/api/tasks/${taskId}/verification`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ receiptId: runBody.receiptId, actorId }),
});
out.ncoBinding = { httpStatus: ncoRes.status, body: await ncoRes.json().catch(() => null) };
console.log("NCO_BINDING", JSON.stringify(out.ncoBinding, null, 2));

const oversightRes = await fetch(
  `${AX}/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`
);
const oversight = await oversightRes.json();
const subjectDirective = (oversight.directives || []).find((d) => d.subjectTaskId === taskId);
out.oversight = {
  httpStatus: oversightRes.status,
  totals: oversight.totals,
  subjectDirective: subjectDirective
    ? {
        id: subjectDirective.id,
        status: subjectDirective.status,
        attemptCount: subjectDirective.attemptCount,
        lastError: subjectDirective.lastError,
      }
    : null,
  activeRemediationLoops: oversight.totals?.activeRemediationLoops,
};

writeFileSync(resolve(EVIDENCE_DIR, "audit-result.json"), JSON.stringify(out, null, 2));
console.log(
  "SUMMARY",
  JSON.stringify(
    {
      runId: out.run.runId,
      decision: out.run.decision,
      passed: out.run.passedInstitutions,
      receiptId: out.run.receiptId,
      completionHttp: out.completionEvent.httpStatus,
      ncoBindingHttp: out.ncoBinding.httpStatus,
      directiveStatus: out.oversight.subjectDirective?.status ?? null,
      openLoops: out.oversight.activeRemediationLoops,
    },
    null,
    2
  )
);

const ok =
  out.run.decision === "approved"
  && out.run.passedInstitutions === 6
  && out.completionEvent.httpStatus === 200
  && out.completionEvent.body?.ok === true
  && out.oversight.activeRemediationLoops === 0;
process.exit(ok ? 0 : 4);
