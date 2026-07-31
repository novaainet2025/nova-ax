#!/usr/bin/env node
// Local replica of SupremeVerificationAuthority.submit()'s six institution checks.
// The live endpoint is never used as a probe: an unsuccessful POST writes a rejected run
// into the ledger, which is exactly the failure this scope is already stuck on.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const submission = JSON.parse(readFileSync(path.join(DIR, "submission.json"), "utf8"));

const SHA256_RE = /^[a-f0-9]{64}$/i;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/;
const UNTRUSTED = new Set(["self_report", "work_log", "llm_claim"]);
const FINAL_STATES = new Set(["final", "published", "deployed", "released", "verified"]);
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const filePath = submission.artifact.uri.replace(/^file:\/\//, "");
const body = readFileSync(filePath);
const raw = body.toString("utf8");
const visible = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const observation = {
  sha256: createHash("sha256").update(body).digest("hex"),
  byteSize: body.byteLength,
  visibleCharacters: visible.length,
  statusCode: 200,
  draftSignals: [
    /\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i.test(visible.slice(0, 240)) ? "draft-marker" : "",
    /(?:임시\s*저장|작성\s*중|준비\s*중)/i.test(visible.slice(0, 240)) ? "korean-draft-marker" : "",
  ].filter(Boolean),
};

const identity = [];
for (const field of ["taskId", "companyId", "teamId", "actorId"]) {
  if (!ID_RE.test(submission[field] || "")) identity.push(`${field} is invalid`);
}

const provenanceFailures = (provenance, label) => {
  const out = [];
  if (!provenance) return [`${label}: provenance is required`];
  if (UNTRUSTED.has(provenance.kind)) out.push(`${label}: untrusted provenance kind: ${provenance.kind}`);
  if (!provenance.machineProduced) out.push(`${label}: evidence is not machine-produced`);
  if (!provenance.producer || provenance.producer === submission.actorId) out.push(`${label}: evidence is not independently produced`);
  if (!SHA256_RE.test(provenance.evidenceHash || "")) out.push(`${label}: invalid evidence hash`);
  const observed = Date.parse(provenance.observedAt);
  if (!Number.isFinite(observed)) out.push(`${label}: invalid observedAt`);
  else {
    const age = Date.now() - observed;
    if (age > MAX_AGE_MS) out.push(`${label}: evidence is stale`);
    if (age < -5 * 60 * 1000) out.push(`${label}: evidence timestamp is in the future`);
  }
  return out;
};

const inspection = [...identity];
if (observation.byteSize <= 0) inspection.push("artifact is empty");
inspection.push(...observation.draftSignals);
if (submission.artifact.expectedSha256 !== observation.sha256) inspection.push("artifact hash mismatch");
if (!FINAL_STATES.has(String(submission.artifact.status).toLowerCase())) inspection.push("artifact is not in a final state");

const uiFailures = [];
const ui = submission.uiInspection;
if (!ui || typeof ui.required !== "boolean") uiFailures.push("mandatory UI inspection classification is missing");
else {
  if (typeof ui.reason !== "string" || ui.reason.trim().length < 4) uiFailures.push("UI inspection classification reason is required");
  uiFailures.push(...provenanceFailures(ui.provenance, "UI inspection classification"));
}
if (/\.html?(?:$|[?#])/i.test(submission.artifact.uri) && ui?.required !== true) {
  uiFailures.push("observed UI artifact cannot be classified as non-UI");
}
inspection.push(...uiFailures);

const validation = [...identity, ...provenanceFailures(submission.integrityAttestation?.provenance, "integrity"), ...uiFailures];
if (submission.integrityAttestation?.observedSha256 !== observation.sha256) {
  validation.push("independent attestation does not match the observed artifact");
}

const measurement = [...identity];
if (!Array.isArray(submission.measurements) || submission.measurements.length === 0) measurement.push("at least one measured KPI is required");
else {
  for (const metric of submission.measurements) {
    measurement.push(...provenanceFailures(metric.provenance, metric.name));
    if (![metric.baseline, metric.current, metric.target, metric.sampleSize].every(Number.isFinite)) measurement.push(`${metric.name}: non-finite measurement`);
    if (metric.sampleSize < 1) measurement.push(`${metric.name}: sampleSize must be positive`);
    const met = metric.direction === "higher_is_better" ? metric.current >= metric.target
      : metric.direction === "lower_is_better" ? metric.current <= metric.target : false;
    if (!met) measurement.push(`${metric.name}: target not met`);
  }
}

const performance = [...identity];
if (!Array.isArray(submission.testRuns) || submission.testRuns.length === 0) performance.push("at least one executed test is required");
else {
  for (const test of submission.testRuns) {
    performance.push(...provenanceFailures(test.provenance, test.name));
    if (test.exitCode !== 0) performance.push(`${test.name}: exitCode ${test.exitCode}`);
    if (!Number.isFinite(test.durationMs) || test.durationMs <= 0) performance.push(`${test.name}: invalid duration`);
    if (!SHA256_RE.test(test.commandHash || "")) performance.push(`${test.name}: invalid command hash`);
    if (!SHA256_RE.test(test.outputHash || "")) performance.push(`${test.name}: invalid output hash`);
  }
}

const optimization = [...identity, ...provenanceFailures(submission.optimization?.provenance, "optimization")];
if (!submission.optimization?.regressionGuardPassed) optimization.push("regression guard did not pass");
if (!SHA256_RE.test(submission.optimization?.evidenceHash || "")) optimization.push("invalid optimization evidence hash");
let improved = false;
for (const metric of submission.measurements || []) {
  const delta = metric.direction === "higher_is_better" ? metric.current - metric.baseline : metric.baseline - metric.current;
  if (delta < 0) optimization.push(`${metric.name}: regression detected`);
  if (delta > 0) improved = true;
}
if (!improved) optimization.push("no measured improvement over baseline");

const goal = [...identity, ...provenanceFailures(submission.goalAttestation?.provenance, "goal")];
if (!Array.isArray(submission.requirements) || submission.requirements.length === 0) goal.push("at least one requirement is required");
else {
  for (const requirement of submission.requirements) {
    if (!ID_RE.test(requirement.id || "")) goal.push("requirement id is invalid");
    if (!requirement.satisfied) goal.push(`${requirement.id}: not satisfied`);
    if (!Array.isArray(requirement.evidenceHashes) || requirement.evidenceHashes.length === 0) goal.push(`${requirement.id}: has no evidence`);
    else if (requirement.evidenceHashes.some(hash => !SHA256_RE.test(hash))) goal.push(`${requirement.id}: invalid evidence hash`);
  }
}

const results = [
  ["inspection", inspection], ["validation", validation], ["measurement", measurement],
  ["performance", performance], ["optimization", optimization], ["goal", goal],
].map(([institution, failures]) => ({ institution, passed: failures.length === 0, failures: [...new Set(failures)] }));

const passed = results.filter(item => item.passed).length;
const out = {
  dryRun: true,
  observedAt: new Date().toISOString(),
  observation,
  passedInstitutions: passed,
  results,
  safeToSubmitLive: passed === 6,
};
writeFileSync(path.join(DIR, "dry-run-result.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
process.exit(passed === 6 ? 0 : 1);
