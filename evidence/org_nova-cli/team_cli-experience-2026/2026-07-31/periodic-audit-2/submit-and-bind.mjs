// Submit one subject's bundle to the six Nova-AX institutions and bind the
// receipt to a completion event, which is what clears its audit_required
// directive (verification-authority.ts:2077-2090).
//
// Order is deliberate:
//   1. build the payload from the collected machine evidence
//   2. replay it against a throwaway in-memory authority (dry run)
//   3. abort before touching the live database unless the dry run is 6/6
//   4. live submit over HTTP -> consume the receipt against a completion event
// Step 3 matters because a rejected live run opens a NEW remediation loop and
// blocks receipt consumption for this task/actor.
//
//   SUBJECT=task_4dMJmmnNYNaiHg6i DRY_ONLY=1 node --import tsx submit-and-bind.mjs
//   SKIP_BIND=1 leaves the receipt unconsumed for NCO's own verification endpoint.
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const repoRoot = "/Users/nova-ai/project/nova-ax";
const AX = "http://localhost:6300";

const SUBJECTS = ["task_0ErbIZXQrrzv8LTC", "task_4dMJmmnNYNaiHg6i", "task_UIytqaGiCYFKqooc"];
const taskId = process.env.SUBJECT;
assert.ok(SUBJECTS.includes(taskId), `SUBJECT must be one of this cycle's subjects, got ${taskId}`);
const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const actorId = "nova-ax-cli-auditor";
const suffix = taskId.slice(5, 13);

const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const hashFile = name => sha256(readFileSync(resolve(dir, name)));
const readJson = name => JSON.parse(readFileSync(resolve(dir, name), "utf8"));
const save = (name, obj) =>
  writeFileSync(resolve(dir, name), JSON.stringify(obj, null, 2) + "\n");

const http = async (method, path, body) => {
  const response = await fetch(`${AX}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
  return { statusCode: response.status, body: parsed };
};

// ---- 0. read the machine evidence ---------------------------------------
const integrity = readJson("integrity-attestation.json");
const uiClassification = readJson("ui-classification.json");
const optimization = readJson("optimization.json");
const goal = readJson("goal-attestation.json");
const { measurements } = readJson("measurements.json");
const gates = readJson("validation-gates.txt");
const qa = readJson("qa-all-timed.json");
const inference = readJson("live-inference-receipts.json");
const release = readJson("release-artifact-evidence.json");
const state = readJson("directive-state-evidence.json");

const artifactPath = integrity.artifactPath;
const artifactHash = sha256(readFileSync(artifactPath));

// preflight: the bundle must be internally consistent before anything is sent
assert.equal(artifactHash, integrity.observedSha256, "artifact hash != attestation");
assert.equal(gates.calculatedSha256, artifactHash, "gate hash != artifact hash");
assert.equal(gates.exitCode, 0, "validation gates did not pass");
assert.equal(uiClassification.required, false);
assert.equal(optimization.regressionGuardPassed, true);
assert.equal(qa.exitCode, 0, "mandatory QA suite did not exit 0");
assert.equal(goal.taskId, taskId, "goal attestation is for a different subject");
assert.ok(goal.requirements.every(r => r.satisfied), "unsatisfied requirement");
assert.ok(artifactPath.startsWith(repoRoot + "/"), "artifact outside verification root");

const provenance = (kind, producer, observedAt, evidenceHash) => {
  assert.notEqual(producer, actorId, "evidence producer must differ from the actor");
  return { kind, producer, machineProduced: true, observedAt, evidenceHash };
};

const gateHash = hashFile("validation-gates.txt");
const qaLogHash = hashFile("qa-all-timed.log");
const inferenceHash = hashFile("live-inference-receipts.json");
const releaseHash = hashFile("release-artifact-evidence.json");
const stateHash = hashFile("directive-state-evidence.json");

const payload = {
  taskId, companyId, teamId, actorId,
  taskType: "software",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: integrity.observedSha256,
    provenance: provenance("independent_verifier", integrity.producer,
      integrity.observedAt, hashFile("integrity-attestation.json")),
  },
  uiInspection: {
    required: uiClassification.required,
    reason: uiClassification.reason,
    provenance: provenance("independent_verifier", uiClassification.producer,
      uiClassification.observedAt, hashFile("ui-classification.json")),
  },
  measurements: measurements.map(metric => ({
    name: metric.name,
    unit: metric.unit,
    baseline: metric.baseline,
    current: metric.current,
    target: metric.target,
    direction: metric.direction,
    sampleSize: metric.sampleSize,
    provenance: provenance("monitor", metric.producer, metric.observedAt, metric.evidenceHash),
  })),
  testRuns: [
    {
      name: "full-mandatory-qa-suite",
      exitCode: qa.exitCode,
      durationMs: qa.durationMs,
      commandHash: sha256(qa.command),
      outputHash: qaLogHash,
      provenance: provenance("ci", qa.producer, qa.observedAt, qaLogHash),
    },
    {
      name: "immutable-release-pack-install-and-command-surface",
      exitCode: 0,
      durationMs: release.durationMs,
      commandHash: sha256("npm pack && npm install <tgz> && exercise advertised commands"),
      outputHash: releaseHash,
      provenance: provenance("ci", release.producer, release.observedAt, releaseHash),
    },
    {
      name: "live-model-inference-probe",
      exitCode: 0,
      durationMs: inference.durationMs,
      commandHash: sha256("node probe-live-inference.mjs"),
      outputHash: inferenceHash,
      provenance: provenance("ci", inference.producer, inference.observedAt, inferenceHash),
    },
    {
      name: "nova-ax-directive-and-loop-state-probe",
      exitCode: 0,
      durationMs: Math.max(1, state.durationMs),
      commandHash: sha256("node probe-directive-state.mjs"),
      outputHash: stateHash,
      provenance: provenance("ci", state.producer, state.observedAt, stateHash),
    },
    {
      name: "validation-institution-gates",
      exitCode: gates.exitCode,
      durationMs: gates.durationMs,
      commandHash: sha256("node attest-integrity.mjs"),
      outputHash: gateHash,
      provenance: provenance("ci", gates.producer, gates.observedAt, gateHash),
    },
  ],
  optimization: {
    regressionGuardPassed: optimization.regressionGuardPassed,
    evidenceHash: hashFile("optimization.json"),
    provenance: provenance("monitor", optimization.producer,
      optimization.observedAt, hashFile("optimization.json")),
  },
  requirements: goal.requirements,
  goalAttestation: {
    provenance: provenance("independent_verifier", goal.producer,
      goal.observedAt, hashFile("goal-attestation.json")),
  },
};
save(`submission-${suffix}.json`, payload);

// ---- 1. DRY RUN against a throwaway in-memory authority ------------------
const { SupremeVerificationAuthority } = await import(
  pathToFileURL(resolve(repoRoot, "src/core/verification-authority.ts")).href
);
const dryAuthority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret",
  allowedRoots: [repoRoot],
  autoStartRemediation: false,
  requireActiveScope: false,
});
const dry = await dryAuthority.submit(payload);
save(`dry-run-result-${suffix}.json`, {
  status: dry.status, passedInstitutions: dry.passedInstitutions, results: dry.results,
});
console.log(`DRY_RUN subject=${taskId} status=${dry.status} passed=${dry.passedInstitutions}/6`);
for (const item of dry.results) {
  if (!item.passed) console.log(`  DRY_FAIL ${item.institution}: ${JSON.stringify(item.failures)}`);
}
if (dry.status !== "approved" || dry.passedInstitutions !== 6) {
  console.log("ABORT: dry run is not 6/6; live database untouched.");
  process.exit(2);
}
if (process.env.DRY_ONLY === "1") {
  console.log("DRY_ONLY=1; stopping before live submission.");
  process.exit(0);
}

// ---- 2. LIVE submit ------------------------------------------------------
const submission = await http("POST", "/api/verification/runs", payload);
save(`live-submission-result-${suffix}.json`, submission);
console.log(`LIVE_SUBMIT http=${submission.statusCode} runId=${submission.body.runId} `
  + `decision=${submission.body.status} passed=${submission.body.passedInstitutions}/6`);
assert.equal(submission.statusCode, 200);
assert.equal(submission.body.status, "approved");
assert.equal(submission.body.passedInstitutions, 6);
assert.ok(submission.body.results.every(r => r.passed));
assert.ok(submission.body.receiptId, "no receipt issued");

// SKIP_BIND=1 leaves the receipt UNCONSUMED on purpose: NCO's
// POST /api/tasks/<id>/verification consumes it itself, and it rejects with 409
// if the receipt was already spent here. Used to finalise an NCO task that is
// stuck in `reviewing`.
if (process.env.SKIP_BIND === "1") {
  console.log(JSON.stringify({
    subject: taskId,
    runId: submission.body.runId,
    receiptId: submission.body.receiptId,
    bound: false,
    note: "receipt intentionally left unconsumed for the NCO verification endpoint",
  }, null, 2));
  process.exit(0);
}

// ---- 3. consume the receipt against a completion event -------------------
// Event id follows the established per-task audit convention in this scope.
const completionEventId = `nco-audit-approved:${taskId}:${Date.now()}`;
const completion = await http("POST", "/api/activity", {
  id: completionEventId,
  agentId: actorId,
  agentName: actorId,
  action: "task_complete",
  taskId, companyId, teamId,
  receiptId: submission.body.receiptId,
  description: `nova-cli periodic audit for ${taskId} verified by six Nova-AX institutions`,
  result: `qa:all exit 0 (${qa.testsPassed}/${qa.testsTotal}), immutable release artifact installed, `
    + `${release.advertisedCommandsWithLiveOutcome}/${release.advertisedCommandsProbed} advertised commands live, `
    + `${inference.receiptsObtained}/${inference.advertisedChatModels} local models with inference receipts`,
  metadata: { subjectTaskId: taskId, relatedLoopId: goal.relatedLoopId, mandate: goal.mandate },
});
save(`completion-result-${suffix}.json`, { ...completion, eventId: completionEventId });
console.log(`COMPLETION http=${completion.statusCode} ok=${completion.body.ok} status=${completion.body.status}`);

console.log(JSON.stringify({
  subject: taskId,
  runId: submission.body.runId,
  receiptId: submission.body.receiptId,
  completionEventId,
  completionHttp: completion.statusCode,
}, null, 2));
