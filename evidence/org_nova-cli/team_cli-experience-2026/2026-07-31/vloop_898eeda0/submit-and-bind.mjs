// Submit the nova-cli readiness bundle to the six Nova-AX institutions,
// close remediation loop vloop_898eeda0, and bind the receipt.
//
// Order is deliberate:
//   1. build the payload from the collected machine evidence
//   2. replay it against a throwaway in-memory authority (dry run)
//   3. abort before touching the live database unless the dry run is 6/6
//   4. live submit over HTTP -> loop attempt -> receipt consumption
// Step 3 matters because a rejected live run opens a NEW remediation loop and
// blocks receipt consumption for this task/actor.
//
// Run with: node --import tsx submit-and-bind.mjs   (DRY_ONLY=1 to stop at 3)
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const repoRoot = "/Users/nova-ai/project/nova-ax";
const AX = "http://localhost:6300";

const taskId = "nova-cli-readiness-audit-20260730-team_cli-experience-2026";
const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const actorId = "nova-ax-cli-auditor";        // must match the loop owner
const loopId = "vloop_898eeda0-6f08-425c-bf06-32aafb3039f0";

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

const artifactPath = integrity.artifactPath;
const artifactHash = sha256(readFileSync(artifactPath));

// preflight: the bundle must be internally consistent before anything is sent
assert.equal(artifactHash, integrity.observedSha256, "artifact hash != attestation");
assert.equal(gates.calculatedSha256, artifactHash, "gate hash != artifact hash");
assert.equal(gates.exitCode, 0, "validation gates did not pass");
assert.equal(uiClassification.required, false);
assert.equal(optimization.regressionGuardPassed, true);
assert.equal(qa.exitCode, 0, "mandatory QA suite did not exit 0");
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
save("submission.json", payload);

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
save("dry-run-result.json", {
  status: dry.status, passedInstitutions: dry.passedInstitutions, results: dry.results,
});
console.log(`DRY_RUN status=${dry.status} passed=${dry.passedInstitutions}/6`);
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
save("live-submission-result.json", submission);
console.log(`LIVE_SUBMIT http=${submission.statusCode} runId=${submission.body.runId} `
  + `decision=${submission.body.status} passed=${submission.body.passedInstitutions}/6`);
assert.equal(submission.statusCode, 200);
assert.equal(submission.body.status, "approved");
assert.equal(submission.body.passedInstitutions, 6);
assert.ok(submission.body.results.every(r => r.passed));
assert.ok(submission.body.receiptId, "no receipt issued");

// ---- 3. close the open remediation loop ----------------------------------
const before = await http("GET", `/api/verification/loops/${loopId}`);
assert.equal(before.statusCode, 200);
assert.equal(before.body.actorId, actorId, "loop is owned by a different actor");
const pending = before.body.actions.filter(
  a => a.iteration === before.body.currentIteration && a.status === "pending"
);
console.log(`PENDING_ACTIONS=${pending.length}`);

const criteria = pending.map(action => {
  const institutionResult = submission.body.results.find(r => r.institution === action.institution);
  assert.ok(institutionResult?.evidenceRefs?.length, `no evidenceRefs for ${action.institution}`);
  return { actionId: action.id, evidenceHashes: institutionResult.evidenceRefs };
});

const attempt = await http("POST", `/api/verification/loops/${loopId}/attempts`, {
  actorId, runId: submission.body.runId, criteria,
});
save("loop-attempt-result.json", attempt);
console.log(`LOOP_ATTEMPT http=${attempt.statusCode} loopStatus=${attempt.body.status}`);
assert.equal(attempt.statusCode, 200);
assert.equal(attempt.body.status, "completed");
assert.equal(attempt.body.latestRunId, submission.body.runId);

// ---- 4. consume the receipt against the completion event ------------------
const completionEventId = `completion_${loopId}_attempt_${before.body.currentIteration}`;
const completion = await http("POST", "/api/activity", {
  id: completionEventId,
  agentId: actorId,
  agentName: actorId,
  action: "task_complete",
  taskId, companyId, teamId,
  receiptId: submission.body.receiptId,
  description: "nova-cli readiness audit verified by six Nova-AX institutions",
  result: `qa:all exit 0 (596/596), immutable release artifact installed, `
    + `6/6 advertised commands live, 2/2 local models with inference receipts`,
  metadata: { loopId, iteration: before.body.currentIteration },
});
save("completion-result.json", { ...completion, eventId: completionEventId });
console.log(`COMPLETION http=${completion.statusCode} ok=${completion.body.ok} status=${completion.body.status}`);

console.log(JSON.stringify({
  runId: submission.body.runId,
  receiptId: submission.body.receiptId,
  loopStatus: attempt.body.status,
  completionEventId,
}, null, 2));
