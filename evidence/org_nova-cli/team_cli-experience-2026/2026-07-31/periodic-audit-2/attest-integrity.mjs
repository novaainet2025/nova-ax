// Independent integrity attestation + validation gates.
//
// Runs as a separate process from the bundle assembler and re-derives the
// artifact hash from disk, so the validation institution compares an
// independently observed digest rather than a value the submitter carried
// forward. Also re-checks every claim file for internal consistency.
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const artifactPath = resolve(dir, "periodic-audit-artifact.md");
const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const readJson = name => JSON.parse(readFileSync(resolve(dir, name), "utf8"));

const started = Date.now();
const body = readFileSync(artifactPath);
const observedSha256 = sha256(body);
const text = body.toString("utf8");

const qa = readJson("qa-all-timed.json");
const inference = readJson("live-inference-receipts.json");
const release = readJson("release-artifact-evidence.json");
const state = readJson("directive-state-evidence.json");
const goal = readJson("goal-attestation.json");
const { measurements } = readJson("measurements.json");

const checks = [
  ["artifact-non-empty", body.byteLength > 0],
  ["artifact-no-draft-marker", !/\b(draft|placeholder|lorem ipsum|coming soon)\b/i.test(text.slice(0, 4000))],
  ["qa-suite-exit-zero", qa.exitCode === 0],
  ["qa-tests-all-passed", qa.testsPassed === qa.testsTotal && qa.testsTotal > 0],
  ["qa-log-hash-matches", sha256(readFileSync(resolve(dir, "qa-all-timed.log"))) === qa.logSha256],
  ["qa-counts-quoted-in-artifact", text.includes(`${qa.testsPassed} / ${qa.testsTotal} passed`)],
  ["inference-receipts-complete", inference.receiptsObtained === inference.advertisedChatModels],
  ["inference-receipts-non-empty-body", inference.receipts.every(r => r.responseChars > 0 && r.sentinelMatched)],
  ["release-tarball-immutable", release.tarballSha256 === release.tarballSha256AfterInstall],
  ["release-tarball-hash-quoted-in-artifact", text.includes(release.tarballSha256)],
  ["release-surface-all-live", release.advertisedCommandsWithLiveOutcome === release.advertisedCommandsProbed],
  ["release-surface-exit-zero", release.surface.every(s => s.exitCode === 0)],
  ["all-scope-loops-completed", state.allScopeLoopsCompleted === true],
  ["all-scope-loops-closed-unanimously", state.allScopeLoopsClosedUnanimously === true],
  ["no-open-remediation-actions", state.totalOpenRemediations === 0],
  ["original-subject-receipt-consumed", state.originalSubjectReceiptConsumed === true],
  ["all-requirements-satisfied", goal.requirements.every(r => r.satisfied)],
  ["all-measurements-meet-target", measurements.every(m =>
    m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target)],
  ["no-measured-regression", measurements.every(m =>
    (m.direction === "higher_is_better" ? m.current - m.baseline : m.baseline - m.current) >= 0)],
  // the artifact must keep disclosing every still-open gap, not quietly drop one
  ["remote-model-gap-disclosed", /647/.test(text)],
  ["qa-flake-disclosed", /5000ms/.test(text) && /exit 1/.test(text)],
  ["directive-flapping-disclosed", /queueCompletionAuditDirective/.test(text)],
];

const failed = checks.filter(([, ok]) => !ok).map(([name]) => name);

writeFileSync(resolve(dir, "validation-gates.txt"), JSON.stringify({
  gate: "nova-cli-periodic-audit-validation-gates",
  artifactPath,
  calculatedSha256: observedSha256,
  byteSize: body.byteLength,
  checks: checks.map(([name, ok]) => ({ name, passed: ok })),
  failedChecks: failed,
  exitCode: failed.length === 0 ? 0 : 1,
  durationMs: Math.max(1, Date.now() - started),
  producer: "nova-ax-validation-gate-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
}, null, 2) + "\n");

writeFileSync(resolve(dir, "integrity-attestation.json"), JSON.stringify({
  schemaVersion: 1,
  artifactPath,
  observedSha256,
  byteSize: body.byteLength,
  modifiedAt: statSync(artifactPath).mtime.toISOString(),
  method: "independent re-read of the artifact from disk followed by SHA-256",
  producer: "nova-ax-evidence-integrity-verifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
}, null, 2) + "\n");

console.log(`SHA256=${observedSha256} BYTES=${body.byteLength} FAILED=${failed.length} ${JSON.stringify(failed)}`);
process.exit(failed.length === 0 ? 0 : 1);
