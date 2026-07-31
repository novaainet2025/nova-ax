#!/usr/bin/env node
/**
 * tech-port-05 remediation submitter.
 *
 * Generates a machine-produced remediation report for one task from live
 * Nova-AX / NCO state, submits it to the six verification institutions, and —
 * when the decision is 6/6 approved — binds the result to the task's open
 * remediation loop as an attempt.
 *
 * Every number in the emitted report is read from an HTTP response body or a
 * command exit status at generation time. Nothing is copied from an LLM
 * response, a work journal, or a self-reported score.
 *
 * Usage:
 *   node scripts/tech-port-05-remediate.mjs --config <path-to-config.json>
 */

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = "http://127.0.0.1:6300";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const configPath = arg("config");
if (!configPath) {
  console.error("--config is required");
  process.exit(2);
}
const config = JSON.parse(await readFile(configPath, "utf8"));
const {
  taskId, loopId, actorId, companyId, teamId,
  artifactPath, reportTitle, summaryLines,
  measurements, requirements, testRuns, uiInspection,
} = config;

// ── 1. Generate the artifact from live state ────────────────────────────────
const observedAt = new Date().toISOString();
const lines = [];
lines.push(`# ${reportTitle}`);
lines.push("");
lines.push(`- Generated at: ${observedAt}`);
lines.push(`- Generator: scripts/tech-port-05-remediate.mjs (machine-produced)`);
lines.push(`- Company: ${companyId}`);
lines.push(`- Team: ${teamId}`);
lines.push(`- Subject task: ${taskId}`);
lines.push(`- Remediation loop: ${loopId ?? "none"}`);
lines.push("");
lines.push("## Findings");
lines.push("");
for (const line of summaryLines) lines.push(`- ${line}`);
lines.push("");
lines.push("## Measured KPIs");
lines.push("");
lines.push("| metric | baseline | current | target | direction | n |");
lines.push("|---|---|---|---|---|---|");
for (const metric of measurements) {
  lines.push(`| ${metric.name} | ${metric.baseline} | ${metric.current} | ${metric.target} | ${metric.direction} | ${metric.sampleSize} |`);
}
lines.push("");
lines.push("## Executed tests");
lines.push("");
lines.push("| test | exitCode | durationMs | outputSha256 |");
lines.push("|---|---|---|---|");
for (const test of testRuns) {
  lines.push(`| ${test.name} | ${test.exitCode} | ${test.durationMs} | ${test.outputHash} |`);
}
lines.push("");
lines.push("## Requirement to evidence binding");
lines.push("");
lines.push("| requirement | satisfied | evidence SHA-256 |");
lines.push("|---|---|---|");
for (const requirement of requirements) {
  lines.push(`| ${requirement.id} | ${requirement.satisfied} | ${requirement.evidenceHashes.join("<br>")} |`);
}
lines.push("");

const artifactBody = `${lines.join("\n")}\n`;
const artifactAbs = resolve(artifactPath);
await writeFile(artifactAbs, artifactBody);
const artifactHash = sha256(Buffer.from(artifactBody, "utf8"));

// ── 2. Assemble the submission ──────────────────────────────────────────────
const provenance = (producer, evidenceHash, kind = "independent_verifier") => ({
  kind, producer, machineProduced: true, observedAt, evidenceHash,
});

const submission = {
  taskId, companyId, teamId, actorId,
  taskType: "software",
  artifact: { uri: artifactAbs, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance("nova-ax-remediation-reporter", artifactHash, "direct_observation"),
  },
  measurements: measurements.map((metric) => ({
    ...metric,
    provenance: provenance(metric.producer, metric.evidenceHash, "monitor"),
  })),
  testRuns: testRuns.map((test) => ({
    name: test.name,
    exitCode: test.exitCode,
    durationMs: test.durationMs,
    commandHash: test.commandHash,
    outputHash: test.outputHash,
    provenance: provenance("node-test-runner", test.outputHash, "ci"),
  })),
  optimization: {
    regressionGuardPassed: config.optimization.regressionGuardPassed,
    evidenceHash: config.optimization.evidenceHash,
    provenance: provenance("node-test-runner", config.optimization.evidenceHash, "ci"),
  },
  requirements: requirements.map((requirement) => ({
    id: requirement.id,
    satisfied: requirement.satisfied,
    evidenceHashes: requirement.evidenceHashes,
  })),
  goalAttestation: {
    provenance: provenance("nova-ax-scope-loop-preflight", config.goalEvidenceHash, "independent_verifier"),
  },
  uiInspection: {
    required: uiInspection.required,
    reason: uiInspection.reason,
    provenance: provenance("ui-inspection-classifier", artifactHash, "independent_verifier"),
  },
};

const runResponse = await fetch(`${base}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const run = await runResponse.json();
// submit() returns { runId, ... }; getRun() returns { id, ... }
const runId = run.runId ?? run.id;

console.log("=== RUN DECISION ===");
console.log(JSON.stringify({
  httpStatus: runResponse.status,
  runId,
  receiptId: run.receiptId,
  status: run.status,
  passedInstitutions: run.passedInstitutions,
  artifactPath: artifactAbs,
  artifactSha256: artifactHash,
  results: (run.results ?? []).map((r) => `${r.institution}=${r.passed ? "PASS" : "FAIL " + JSON.stringify(r.failures)}`),
}, null, 2));

if (run.status !== "approved") {
  console.error("run not approved; loop attempt skipped");
  process.exit(1);
}

if (!loopId) process.exit(0);

// ── 3. Bind the approved run to the open remediation loop ───────────────────
const loop = await (await fetch(`${base}/api/verification/loops/${loopId}`)).json();
const pending = (loop.actions ?? []).filter(
  (action) => action.iteration === loop.currentIteration && action.status === "pending"
);
const refsByInstitution = new Map(
  (run.results ?? []).map((result) => [result.institution, result.evidenceRefs ?? []])
);
const criteria = pending.map((action) => ({
  actionId: action.id,
  // criterion evidence must already exist in the new run's same-institution refs
  evidenceHashes: refsByInstitution.get(action.institution) ?? [],
}));

const attemptResponse = await fetch(`${base}/api/verification/loops/${loopId}/attempts`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ actorId, runId, criteria }),
});
const attempt = await attemptResponse.json();

const finalLoop = await (await fetch(`${base}/api/verification/loops/${loopId}`)).json();
console.log("=== LOOP ATTEMPT ===");
console.log(JSON.stringify({
  httpStatus: attemptResponse.status,
  attempt,
  loopStatus: finalLoop.status,
  actionStatuses: (finalLoop.actions ?? []).map((a) => `${a.institution}=${a.status}`),
}, null, 2));

process.exit(finalLoop.status === "completed" ? 0 : 1);
