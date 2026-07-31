#!/usr/bin/env node
// Ground-truth probe E: replay the subject's own approving harness.
//
// The subject's harness (/Users/nova-ai/project/verify_tech_port_07.ts) POSTs to the
// LIVE ledger. Executing it verbatim would append a run to the ledger under audit and
// could open a remediation loop that locks receipt consumption. So the submission object
// it builds is reconstructed here byte-for-byte in shape and replayed against a throwaway
// in-memory authority: same adjudication code, zero ledger side effects.
//
// The one deviation from the harness is deliberate and recorded: the harness rewrites the
// artifact stub with writeFileSync at submit time. This replay does NOT write; it reads
// the stub already on disk. Its content is identical (same 47 bytes, same SHA-256), so
// the inspection/validation verdicts are unaffected.
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const STUB = "/Users/nova-ai/project/nova-ax/audit_tech_port_07.ts";
const HARNESS = "/Users/nova-ai/project/verify_tech_port_07.ts";

const stubBytes = readFileSync(STUB);
const stubSha = createHash("sha256").update(stubBytes).digest("hex");
const harnessSource = readFileSync(HARNESS, "utf8");

// The literal content the harness writes, per its own source.
const harnessDummy = "export const audit = 'org_technology-porting';\n";
const harnessDummySha = createHash("sha256").update(harnessDummy).digest("hex");

const isoTime = new Date().toISOString();
const evidenceHash = "f".repeat(64);
const evidenceHash2 = "a".repeat(64);
const evidenceHash3 = "b".repeat(64);
const evidenceHash4 = "c".repeat(64);

// Reconstructed verbatim from the harness source.
const submission = {
  taskId: "task_t8BnF0kFKYO6O07v",
  companyId: "org_technology-porting",
  teamId: "team_tech-port-07-value-gate-report",
  actorId: "agy",
  taskType: "software",
  artifact: { uri: `file://${STUB}`, expectedSha256: stubSha, status: "final" },
  integrityAttestation: {
    observedSha256: stubSha,
    provenance: { kind: "independent_verifier", producer: "ci-system", machineProduced: true, observedAt: isoTime, evidenceHash },
  },
  measurements: [{
    name: "coverage", unit: "percent", baseline: 80, current: 90, target: 85,
    direction: "higher_is_better", sampleSize: 1,
    provenance: { kind: "monitor", producer: "metrics-system", machineProduced: true, observedAt: isoTime, evidenceHash: evidenceHash2 },
  }],
  testRuns: [{
    name: "unit-tests", exitCode: 0, durationMs: 100,
    commandHash: evidenceHash3, outputHash: evidenceHash4,
    provenance: { kind: "ci", producer: "ci-system", machineProduced: true, observedAt: isoTime, evidenceHash: evidenceHash3 },
  }],
  optimization: {
    regressionGuardPassed: true, evidenceHash,
    provenance: { kind: "ci", producer: "ci-system", machineProduced: true, observedAt: isoTime, evidenceHash },
  },
  requirements: [{ id: "req-1", satisfied: true, evidenceHashes: [evidenceHash] }],
  goalAttestation: {
    provenance: { kind: "independent_verifier", producer: "qa-system", machineProduced: true, observedAt: isoTime, evidenceHash: evidenceHash4 },
  },
  uiInspection: {
    required: false, reason: "Backend CLI logic without UI components",
    provenance: { kind: "ci", producer: "ci-system", machineProduced: true, observedAt: isoTime, evidenceHash },
  },
};

const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "replay-sandbox-secret-not-live",
  allowedRoots: ["/Users/nova-ai/project/nova-ax", "/Users/nova-ai/project"],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const decision = await authority.submit(submission);

const out = [];
out.push(`replay_target_harness_sha256=${createHash("sha256").update(harnessSource).digest("hex")}`);
out.push(`stub_sha256_on_disk=${stubSha}`);
out.push(`stub_sha256_of_harness_literal=${harnessDummySha}`);
out.push(`stub_content_matches_harness_literal=${stubSha === harnessDummySha ? "yes" : "no"}`);
out.push(`stub_byte_size=${stubBytes.byteLength}`);
out.push(`replay_status=${decision.status}`);
out.push(`replay_passed_institutions=${decision.results.filter(r => r.passed).length}`);
for (const r of decision.results) out.push(`replay_institution_${r.institution}=${r.passed ? "passed" : "failed"}`);

// How much of that passing bundle was fabricated rather than observed?
const DEGENERATE = /^([0-9a-f])\1{63}$/i;
const declaredHashes = [
  submission.integrityAttestation.provenance.evidenceHash,
  submission.measurements[0].provenance.evidenceHash,
  submission.testRuns[0].commandHash,
  submission.testRuns[0].outputHash,
  submission.testRuns[0].provenance.evidenceHash,
  submission.optimization.evidenceHash,
  submission.optimization.provenance.evidenceHash,
  submission.requirements[0].evidenceHashes[0],
  submission.goalAttestation.provenance.evidenceHash,
  submission.uiInspection.provenance.evidenceHash,
];
out.push(`replay_declared_evidence_hashes=${declaredHashes.length}`);
out.push(`replay_degenerate_evidence_hashes=${declaredHashes.filter(h => DEGENERATE.test(h)).length}`);
out.push(`replay_artifact_written_by_verifier_at_submit=${/writeFileSync/.test(harnessSource) ? "yes" : "no"}`);
out.push(`replay_metrics_read_from_live_source=${/execSync|spawnSync|readFileSync|sqlite/.test(harnessSource) ? "yes" : "no"}`);

console.log(out.join("\n"));
