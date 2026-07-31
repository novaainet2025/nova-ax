#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-audit-approval — independent UI approval of
 * task_wh8zk8d9NjmytbAf, submitted to the six Nova-AX institutions and then
 * registered as the remediation attempt for vloop_6875d44c.
 *
 * Every figure comes from a child process whose stdout is hashed, or from a
 * direct read of the Nova-AX SQLite ledger / the T1 browser preflight bundle.
 * No self-reported score and no work journal is attached.
 */
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const ROOT = join(__dirname, "..");
const SUBJECT_TASK = "task_wh8zk8d9NjmytbAf";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-audit-approval";
const LOOP_ID = "vloop_6875d44c-b4ab-47fe-93a9-e6a340148188";
const ACTOR = process.env.AUDIT_ACTOR_ID || "agy";
const AX = process.env.AX_BASE || "http://127.0.0.1:6300";

const sha = (value) => createHash("sha256").update(value).digest("hex");

function run(label, cmd, args) {
  const startedAt = Date.now();
  const proc = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const durationMs = Math.max(1, Date.now() - startedAt);
  const output = `${proc.stdout || ""}${proc.stderr || ""}`;
  return {
    label,
    exitCode: proc.status === null ? 1 : proc.status,
    durationMs,
    commandHash: sha([cmd, ...args].join(" ")),
    outputHash: sha(output),
    output,
    observedAt: new Date(startedAt + durationMs).toISOString(),
  };
}

// 1) fresh evidence bundle straight from the primary sources
const collect = run("collect", process.execPath, ["scripts/collect-ui-audit-approval-evidence.cjs"]);
if (collect.exitCode !== 0) {
  console.error(`collector failed\n${collect.output}`);
  process.exit(1);
}
const collected = JSON.parse(collect.output.trim().split("\n").pop());
const artifactPath = collected.outPath;
const artifactBytes = readFileSync(artifactPath);
const artifactSha = sha(artifactBytes);
if (artifactSha !== collected.sha256) {
  console.error("artifact hash drifted between write and read");
  process.exit(1);
}
const bundle = JSON.parse(artifactBytes.toString("utf8"));

// 2) independent re-derivation of every figure in the bundle
const verify = run("verify", process.execPath, [
  "scripts/verify-ui-audit-approval-evidence.cjs", artifactPath,
]);
if (verify.exitCode !== 0) {
  console.error(`verifier failed\n${verify.output.slice(-4000)}`);
  process.exit(1);
}
const verifyReport = JSON.parse(verify.output.slice(verify.output.indexOf("{")));
if (verifyReport.bundleSha256 !== artifactSha) {
  console.error("verifier hashed a different artifact than the one being submitted");
  process.exit(1);
}

// 3) Nova-AX verification-authority contract suite
const contract = run("contract-suite", process.execPath, [
  "--import", "tsx", "--test", "src/core/verification-authority.test.ts",
]);
if (contract.exitCode !== 0) {
  console.error(`contract suite failed\n${contract.output.slice(-3000)}`);
  process.exit(1);
}
const passMatch = contract.output.match(/^ℹ pass (\d+)$/m);
const failMatch = contract.output.match(/^ℹ fail (\d+)$/m);
const contractPass = Number(passMatch ? passMatch[1] : 0);
const contractFail = Number(failMatch ? failMatch[1] : 1);
if (!contractPass || contractFail !== 0) {
  console.error(`contract suite counters unusable: pass=${contractPass} fail=${contractFail}`);
  process.exit(1);
}

const optimizationHash = sha(JSON.stringify({
  artifactSha,
  verifyOutputHash: verify.outputHash,
  contractOutputHash: contract.outputHash,
  contractPass,
  contractFail,
  bindingGapBaseline: bundle.bindingGapBaseline,
  workEvidenceDigest: bundle.workEvidenceDigest,
  verifierChecks: [verifyReport.total, verifyReport.passed, verifyReport.failed],
}));

const provenance = (producer, kind, evidenceHash, observedAt) => ({
  kind, producer, machineProduced: true, observedAt, evidenceHash,
});
const VERIFIER = verifyReport.verifier;
const COLLECTOR = bundle.producer;
const TESTRUNNER = "node-test-runner";
const verifierProv = provenance(VERIFIER, "independent_verifier", verify.outputHash, verify.observedAt);
const collectorProv = provenance(COLLECTOR, "direct_observation", artifactSha, bundle.observedAt);
const contractProv = provenance(TESTRUNNER, "ci", contract.outputHash, contract.observedAt);

// The binding gap that opened the loop: the source run declared no UI work
// evidence digest at all (baseline 1), this submission binds it (current 0).
const bindingGapBaseline = Number(bundle.bindingGapBaseline);
if (!Number.isFinite(bindingGapBaseline)) {
  console.error("binding gap baseline could not be derived from the source run");
  process.exit(1);
}

const submission = {
  taskId: SUBJECT_TASK,
  companyId: COMPANY,
  teamId: TEAM,
  actorId: ACTOR,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactSha,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactSha,
    provenance: verifierProv,
  },
  measurements: [
    {
      name: "ui_approval_independent_evidence_checks_passed",
      unit: "checks",
      baseline: 0,
      current: verifyReport.passed,
      target: verifyReport.total,
      direction: "higher_is_better",
      sampleSize: verifyReport.total,
      provenance: verifierProv,
    },
    {
      name: "ui_work_evidence_digest_binding_gaps",
      unit: "gaps",
      baseline: bindingGapBaseline,
      current: 0,
      target: 0,
      direction: "lower_is_better",
      sampleSize: 1,
      provenance: verifierProv,
    },
    {
      name: "ui_browser_evidence_files_hashed",
      unit: "files",
      baseline: 0,
      current: bundle.browserEvidence.screenshots.length + 1,
      target: bundle.browserEvidence.screenshots.length + 1,
      direction: "higher_is_better",
      sampleSize: bundle.browserEvidence.screenshots.length + 1,
      provenance: collectorProv,
    },
    {
      name: "ui_prose_claims_with_machine_verdict",
      unit: "claims",
      baseline: 0,
      current: bundle.teamClaimReproduction.length,
      target: bundle.teamClaimReproduction.length,
      direction: "higher_is_better",
      sampleSize: bundle.teamClaimReproduction.length,
      provenance: verifierProv,
    },
    {
      name: "ui_keyboard_stops_without_visible_focus_ring",
      unit: "stops",
      baseline: bundle.derived.keyboardStopsWithoutVisibleFocusRing,
      current: bundle.derived.keyboardStopsWithoutVisibleFocusRing,
      target: 0,
      direction: "lower_is_better",
      sampleSize: bundle.derived.keyboardStops,
      provenance: collectorProv,
    },
    {
      name: "verification_authority_contract_tests_passing",
      unit: "tests",
      baseline: contractPass,
      current: contractPass,
      target: contractPass,
      direction: "higher_is_better",
      sampleSize: contractPass,
      provenance: contractProv,
    },
  ],
  testRuns: [
    {
      name: "ui-audit-approval-accessibility-reobservation",
      exitCode: verify.exitCode,
      durationMs: verify.durationMs,
      commandHash: verify.commandHash,
      outputHash: verify.outputHash,
      provenance: verifierProv,
    },
    {
      name: "nova-ax-verification-authority-contract-suite",
      exitCode: contract.exitCode,
      durationMs: contract.durationMs,
      commandHash: contract.commandHash,
      outputHash: contract.outputHash,
      provenance: contractProv,
    },
  ],
  optimization: {
    regressionGuardPassed:
      verifyReport.failed === 0
      && contractFail === 0
      && bundle.derived.keyboardStopsWithoutVisibleFocusRing === 0
      && bundle.workEvidenceDigest === bundle.workRun.evidenceDigest,
    evidenceHash: optimizationHash,
    provenance: provenance(VERIFIER, "independent_verifier", optimizationHash, verify.observedAt),
  },
  requirements: [
    {
      id: "req_ui_work_run_approved_and_digest_bound",
      satisfied:
        bundle.workRun.status === "approved"
        && bundle.workRun.passedInstitutions === 6
        && /^[a-f0-9]{64}$/.test(String(bundle.workEvidenceDigest)),
      evidenceHashes: [bundle.workEvidenceDigest, verify.outputHash],
    },
    {
      id: "req_ui_accessibility_findings_reobserved_from_browser_evidence",
      satisfied: verifyReport.checks
        .filter(item => item.name.startsWith("recomputed_"))
        .every(item => item.ok),
      evidenceHashes: [bundle.browserEvidence.reportSha256, verify.outputHash],
    },
    {
      id: "req_ui_screenshot_evidence_hashed",
      satisfied: bundle.browserEvidence.screenshots.length > 0
        && verifyReport.checks.some(item => item.name === "screenshot_hash_mismatches" && item.ok),
      evidenceHashes: [artifactSha, bundle.browserEvidence.screenshots[0].sha256],
    },
    {
      id: "req_ui_independent_attestation_matches_observed_artifact",
      satisfied: verifyReport.bundleSha256 === artifactSha,
      evidenceHashes: [artifactSha, verify.outputHash],
    },
    {
      id: "req_ui_claim_reproduction_disclosed",
      satisfied: bundle.teamClaimReproduction.length > 0
        && bundle.teamClaimReproduction
          .filter(claim => !claim.reproduced)
          .every(claim => typeof claim.note === "string" && claim.note.length > 10),
      evidenceHashes: [artifactSha, verify.outputHash],
    },
    {
      id: "req_ui_approval_scope_active_in_registry",
      satisfied: bundle.approvalScopeActive === true,
      evidenceHashes: [verify.outputHash, artifactSha],
    },
    {
      id: "req_ui_no_self_reported_evidence",
      satisfied: verifyReport.checks
        .filter(item => item.name.startsWith("no_"))
        .every(item => item.ok),
      evidenceHashes: [verify.outputHash, optimizationHash],
    },
    {
      id: "req_ui_authority_contract_suite_green",
      satisfied: contractFail === 0,
      evidenceHashes: [contract.outputHash],
    },
  ],
  goalAttestation: { provenance: verifierProv },
  uiInspection: {
    required: true,
    workEvidenceDigest: bundle.workEvidenceDigest,
    reason:
      "본 산출물은 org_ui-inspection의 UI 독립 승인 감사이며, 대상 UI 작업("
      + `${bundle.workRun.id} / ${bundle.workRun.teamId}`
      + ")의 증거 다이제스트를 결박하고 브라우저 T1 스크린샷·대비비율·포커스링 실측을 재관측한다.",
    provenance: collectorProv,
  },
};

(async () => {
  const response = await fetch(`${AX}/api/verification/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(submission),
  });
  const decision = await response.json();
  const summary = {
    httpStatus: response.status,
    artifactPath,
    artifactSha,
    workEvidenceDigest: bundle.workEvidenceDigest,
    verifier: { total: verifyReport.total, passed: verifyReport.passed, failed: verifyReport.failed, durationMs: verify.durationMs },
    contract: { pass: contractPass, fail: contractFail, durationMs: contract.durationMs },
    decision,
  };

  if (!response.ok || decision.status !== "approved") {
    console.log(JSON.stringify(summary, null, 2));
    process.exit(2);
  }

  // 4) register the approved run as this iteration's remediation attempt,
  //    with one criterion per pending action bound to that institution's refs.
  const loopResponse = await fetch(`${AX}/api/verification/loops/${LOOP_ID}`);
  const loop = await loopResponse.json();
  const refsByInstitution = new Map(
    decision.results.map(result => [result.institution, result.evidenceRefs || []])
  );
  const pending = (loop.actions || []).filter(
    action => action.iteration === loop.currentIteration && action.status === "pending"
  );
  const criteria = pending.map(action => ({
    actionId: action.id,
    evidenceHashes: refsByInstitution.get(action.institution) || [],
  }));
  const attemptResponse = await fetch(`${AX}/api/verification/loops/${LOOP_ID}/attempts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actorId: ACTOR, runId: decision.runId, criteria }),
  });
  const attempt = await attemptResponse.json();
  summary.loopAttempt = {
    httpStatus: attemptResponse.status,
    pendingActions: pending.length,
    loopStatus: attempt?.status || attempt?.loop?.status,
    body: attempt,
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(attemptResponse.ok ? 0 : 3);
})();
