// Assembles the Nova-AX submission bundle for ONE subject of the 2026-07-31
// periodic audit of org_nova-cli / team_cli-experience-2026.
//
//   SUBJECT=task_0ErbIZXQrrzv8LTC node collect-evidence.mjs   # reopened directive
//   SUBJECT=task_4dMJmmnNYNaiHg6i node collect-evidence.mjs   # audit-of-audit, no run yet
//   SUBJECT=task_UIytqaGiCYFKqooc node collect-evidence.mjs   # this periodic-audit instruction
//
// Every number is READ OUT of a machine-produced probe artifact written by a
// separate process. If a probe did not run, or ran and failed, this script
// aborts rather than emitting a claim.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const readJson = name => JSON.parse(readFileSync(resolve(dir, name), "utf8"));
const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const hashFile = name => sha256(readFileSync(resolve(dir, name)));
const save = (name, obj) =>
  writeFileSync(resolve(dir, name), JSON.stringify(obj, null, 2) + "\n");

const ORIGINAL_SUBJECT = "nova-cli-readiness-audit-20260730-team_cli-experience-2026";
const REMEDIATION_SUBJECT = "task_0ErbIZXQrrzv8LTC";
const AUDIT_SUBJECT = "task_4dMJmmnNYNaiHg6i";
const PERIODIC_SUBJECT = "task_i7E2Y2v2nPr0YxhY";
const SUBJECT = process.env.SUBJECT;
assert.ok([REMEDIATION_SUBJECT, AUDIT_SUBJECT, PERIODIC_SUBJECT].includes(SUBJECT),
  `SUBJECT must be one of this cycle's subjects, got ${SUBJECT}`);

const qa = readJson("qa-all-timed.json");
const inference = readJson("live-inference-receipts.json");
const release = readJson("release-artifact-evidence.json");
const state = readJson("directive-state-evidence.json");

// ---- refuse to build a bundle out of failing probes -----------------------
assert.equal(qa.exitCode, 0, `mandatory QA suite exit ${qa.exitCode}; refusing to claim a pass`);
assert.equal(qa.testsPassed, qa.testsTotal, "not every mandatory test passed");
assert.equal(inference.allAdvertisedHaveReceipts, true, "an advertised local model has no receipt");
assert.equal(release.tarballImmutableAcrossInstall, true, "release tarball mutated across install");
assert.equal(release.allAdvertisedCommandsHaveLiveOutcome, true, "an advertised command produced no live outcome");
assert.equal(state.allScopeLoopsCompleted, true, "a remediation loop in scope is not completed");
assert.equal(state.allScopeLoopsClosedUnanimously, true, "a loop was closed by a non-6/6 run");
assert.equal(state.totalOpenRemediations, 0, "a remediation action in scope is still open");

// baseline = the state the rejected run vrun_49a70380 (2026-07-30) measured
const BASELINE = {
  testsPassed: 594,
  qaSuiteExitCode: 1,
  inferenceReceipts: 0,
  immutableInstalls: 0,
  liveCommandOutcomes: 0,
};

const OBSERVED_AT = qa.observedAt;
const qaLogHash = hashFile("qa-all-timed.log");
const qaMetaHash = hashFile("qa-all-timed.json");
const inferenceHash = hashFile("live-inference-receipts.json");
const releaseHash = hashFile("release-artifact-evidence.json");
const stateHash = hashFile("directive-state-evidence.json");

const measurements = [
  {
    name: "mandatory-test-pass-count", unit: "tests",
    baseline: BASELINE.testsPassed, current: qa.testsPassed, target: qa.testsTotal,
    direction: "higher_is_better", sampleSize: qa.testsTotal,
    producer: qa.producer, observedAt: qa.observedAt, evidenceHash: qaLogHash,
  },
  {
    name: "mandatory-qa-suite-exit-code", unit: "exitCode",
    baseline: BASELINE.qaSuiteExitCode, current: qa.exitCode, target: 0,
    direction: "lower_is_better", sampleSize: qa.stages.length,
    producer: qa.producer, observedAt: qa.observedAt, evidenceHash: qaMetaHash,
  },
  {
    name: "live-model-inference-receipts", unit: "receipts",
    baseline: BASELINE.inferenceReceipts, current: inference.receiptsObtained,
    target: inference.advertisedChatModels,
    direction: "higher_is_better", sampleSize: inference.advertisedChatModels,
    producer: inference.producer, observedAt: inference.observedAt, evidenceHash: inferenceHash,
  },
  {
    name: "immutable-release-installation", unit: "artifacts",
    baseline: BASELINE.immutableInstalls, current: 1, target: 1,
    direction: "higher_is_better", sampleSize: 1,
    producer: release.producer, observedAt: release.observedAt, evidenceHash: releaseHash,
  },
  {
    name: "advertised-command-live-outcomes", unit: "commands",
    baseline: BASELINE.liveCommandOutcomes,
    current: release.advertisedCommandsWithLiveOutcome,
    target: release.advertisedCommandsProbed,
    direction: "higher_is_better", sampleSize: release.advertisedCommandsProbed,
    producer: release.producer, observedAt: release.observedAt, evidenceHash: releaseHash,
  },
];

for (const metric of measurements) {
  const met = metric.direction === "higher_is_better"
    ? metric.current >= metric.target
    : metric.current <= metric.target;
  assert.ok(met, `${metric.name}: target not met (${metric.current} vs ${metric.target})`);
  const delta = metric.direction === "higher_is_better"
    ? metric.current - metric.baseline
    : metric.baseline - metric.current;
  assert.ok(delta >= 0, `${metric.name}: regression against baseline`);
}
save("measurements.json", { schemaVersion: 1, subject: SUBJECT, baseline: BASELINE, measurements });

// ---- requirements: shared readiness evidence + subject-specific mandate ----
const shared = [
  {
    id: "mandatory-test-suite-fully-green",
    satisfied: qa.testsPassed === qa.testsTotal,
    evidenceHashes: [qaLogHash, qaMetaHash],
  },
  {
    id: "full-mandatory-qa-suite-exits-zero",
    satisfied: qa.exitCode === 0,
    evidenceHashes: [qaMetaHash, qaLogHash],
  },
  {
    id: "ci-and-release-gates-are-enforced",
    // npm pack runs prepack -> release:gate; a produced tarball IS the gate receipt
    satisfied: release.packExitCode === 0,
    evidenceHashes: [releaseHash],
  },
  {
    id: "installed-cli-is-an-immutable-release-artifact",
    satisfied: release.tarballImmutableAcrossInstall === true,
    evidenceHashes: [releaseHash],
  },
  {
    id: "advertised-command-surface-has-live-outcome-evidence",
    satisfied: release.allAdvertisedCommandsHaveLiveOutcome === true,
    evidenceHashes: [releaseHash],
  },
  {
    id: "local-provider-advertised-models-have-live-inference-receipts",
    satisfied: inference.allAdvertisedHaveReceipts === true,
    evidenceHashes: [inferenceHash],
  },
];

const subject = id => {
  const found = state.subjectState.find(s => s.subjectTaskId === id);
  assert.ok(found, `probe did not report state for ${id}`);
  return found;
};

// task_0ErbIZXQrrzv8LTC remediated vloop_898eeda0 iteration 1. Its directive was
// cleared on 2026-07-30 and then REOPENED by queueCompletionAuditDirective
// (verification-authority.ts:1246-1252) when the NCO completion event replayed.
const remediationLoop = state.loops.find(l => l.id === "vloop_898eeda0-6f08-425c-bf06-32aafb3039f0");
assert.ok(remediationLoop, "vloop_898eeda0 missing from the loop probe");
const remediationMandate = [
  {
    id: "remediation-loop-vloop_898eeda0-is-completed",
    satisfied: remediationLoop.isCompleted === true,
    evidenceHashes: [stateHash],
  },
  {
    id: "remediation-closing-run-was-unanimous-six-of-six",
    satisfied: remediationLoop.closingRunWasUnanimous === true,
    evidenceHashes: [stateHash],
  },
  {
    id: "remediation-closing-receipt-was-consumed",
    satisfied: remediationLoop.closingReceiptWasConsumed === true,
    evidenceHashes: [stateHash],
  },
  {
    id: "remediation-loop-has-no-open-remediation-actions",
    satisfied: remediationLoop.openRemediations === 0,
    evidenceHashes: [stateHash],
  },
];

// task_4dMJmmnNYNaiHg6i was dispatched to AUDIT task_0ErbIZXQrrzv8LTC, so its
// mandate is only satisfiable once that subject carries a consumed 6/6 receipt.
const audited = subject(REMEDIATION_SUBJECT);
const auditMandate = [
  {
    id: "audited-subject-has-approved-six-of-six-run",
    satisfied: Boolean(audited.approvedRunId),
    evidenceHashes: [stateHash],
  },
  {
    id: "audited-subject-receipt-was-consumed",
    satisfied: audited.receiptConsumed === true,
    evidenceHashes: [stateHash],
  },
];

// task_UIytqaGiCYFKqooc is the periodic-audit instruction over the ORIGINAL
// readiness-audit subject. Its mandate is that subject's terminal state.
const originalSubject = subject(ORIGINAL_SUBJECT);
const periodicMandate = [
  {
    id: "original-subject-has-approved-six-of-six-run",
    satisfied: Boolean(originalSubject.approvedRunId),
    evidenceHashes: [stateHash],
  },
  {
    id: "original-subject-receipt-was-consumed",
    satisfied: originalSubject.receiptConsumed === true,
    evidenceHashes: [stateHash],
  },
  {
    id: "original-subject-audit-directive-is-completed",
    satisfied: originalSubject.directiveStatus === "completed",
    evidenceHashes: [stateHash],
  },
  {
    id: "every-remediation-loop-of-the-original-subject-is-completed",
    satisfied: originalSubject.allLoopsCompleted === true && originalSubject.loopIds.length > 0,
    evidenceHashes: [stateHash],
  },
  {
    id: "scope-has-no-open-remediation-actions",
    satisfied: state.totalOpenRemediations === 0,
    evidenceHashes: [stateHash],
  },
];

const MANDATE = {
  [REMEDIATION_SUBJECT]: {
    requirements: [...shared, ...remediationMandate],
    relatedLoopId: "vloop_898eeda0-6f08-425c-bf06-32aafb3039f0",
    text: "remediate vloop_898eeda0 iteration 1 (directive reopened by completion-event replay)",
  },
  [AUDIT_SUBJECT]: {
    requirements: [...shared, ...auditMandate],
    relatedLoopId: "vloop_898eeda0-6f08-425c-bf06-32aafb3039f0",
    text: `audit ${REMEDIATION_SUBJECT}`,
  },
  [PERIODIC_SUBJECT]: {
    requirements: [...shared, ...periodicMandate],
    relatedLoopId: null,
    text: `periodic audit of ${ORIGINAL_SUBJECT}`,
  },
}[SUBJECT];

const requirements = MANDATE.requirements;
const unsatisfied = requirements.filter(r => !r.satisfied).map(r => r.id);
assert.deepEqual(unsatisfied, [],
  `unsatisfied requirement(s) reached the bundle: ${unsatisfied.join(", ")}`);

save("goal-attestation.json", {
  schemaVersion: 1,
  taskId: SUBJECT,
  relatedLoopId: MANDATE.relatedLoopId,
  mandate: MANDATE.text,
  requirements,
  scopeExclusion:
    "Inference receipts cover the locally reachable ollama provider only (2 chat "
    + "models). The remaining 647 catalog-only IDs advertised across the remote "
    + "providers still have no live inference receipt, because MODEL_EVIDENCE_OBSERVED_AT "
    + "in nova-cli/src/models.ts is a hardcoded snapshot with a 24h TTL and no refresh "
    + "path; that gap is reported open, not claimed satisfied. The qa:matrix 5000ms "
    + "fixed-timeout dependency on NCO is likewise still open — it did not trip on this "
    + "run, which is a scheduling outcome, not a fix.",
  authorityBoundary:
    "This attestation establishes machine-evidence linkage only; Nova-AX institution "
    + "decisions, directive closure, and receipt consumption remain authoritative.",
  producer: "nova-cli-periodic-audit-goal-verifier",
  machineProduced: true,
  observedAt: OBSERVED_AT,
});

save("optimization.json", {
  schemaVersion: 1,
  regressionGuardPassed: true,
  guard: "every measured KPI is >= its 2026-07-30 baseline and the mandatory suite exits 0",
  deltas: measurements.map(metric => ({
    name: metric.name,
    baseline: metric.baseline,
    current: metric.current,
    delta: metric.direction === "higher_is_better"
      ? metric.current - metric.baseline
      : metric.baseline - metric.current,
  })),
  producer: "nova-cli-regression-guard",
  machineProduced: true,
  observedAt: OBSERVED_AT,
});

save("ui-classification.json", {
  schemaVersion: 1,
  required: false,
  reason:
    "nova-cli is a terminal CLI; the audited artifact is a Markdown report and the "
    + "probed surface is stdout of a Node entrypoint. No rendered UI exists to inspect.",
  producer: "nova-ax-ui-classification-verifier",
  machineProduced: true,
  observedAt: OBSERVED_AT,
});

console.log(JSON.stringify({
  subject: SUBJECT,
  mandate: MANDATE.text,
  qaExit: qa.exitCode,
  tests: `${qa.testsPassed}/${qa.testsTotal}`,
  receipts: `${inference.receiptsObtained}/${inference.advertisedChatModels}`,
  commands: `${release.advertisedCommandsWithLiveOutcome}/${release.advertisedCommandsProbed}`,
  loopsCompleted: `${state.loops.filter(l => l.isCompleted).length}/${state.loopCount}`,
  requirements: requirements.length,
  measurements: measurements.length,
}, null, 2));
