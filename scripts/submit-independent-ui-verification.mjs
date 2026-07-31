#!/usr/bin/env node

import "dotenv/config";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";
import { SupremeVerificationAuthority } from "../dist/core/verification-authority.js";

const [
  taskId,
  primaryReceiptId,
  artifactArgument,
  baselineArgument,
  finalArgument,
  commandEvidenceArgument,
  testEvidenceArgument,
  outputArgument,
] = process.argv.slice(2);

if (!outputArgument) {
  process.stderr.write(
    "Usage: node scripts/submit-independent-ui-verification.mjs "
    + "<taskId> <primaryReceiptId> <artifact> <baseline.json> <final.json> "
    + "<accessibility-command.json> <verification-test-command.json> <output.json>\n"
  );
  process.exit(2);
}

const projectRoot = process.cwd();
const artifactPath = resolve(artifactArgument);
const baselinePath = resolve(baselineArgument);
const finalPath = resolve(finalArgument);
const commandEvidencePath = resolve(commandEvidenceArgument);
const testEvidencePath = resolve(testEvidenceArgument);
const outputPath = resolve(outputArgument);
const sha256 = value => createHash("sha256").update(value).digest("hex");
const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const fileHash = path => sha256(readFileSync(path));

const baseline = readJson(baselinePath);
const final = readJson(finalPath);
const commandEvidence = readJson(commandEvidencePath);
const testEvidence = readJson(testEvidencePath);
const artifactHash = fileHash(artifactPath);
const finalEvidenceHash = fileHash(finalPath);
const commandEvidenceHash = fileHash(commandEvidencePath);
const testEvidenceHash = fileHash(testEvidencePath);
const baselineEvidenceHash = fileHash(baselinePath);

const invalidEvidence = [
  final.failed !== 0 ? "final audit has failures" : "",
  final.score !== 100 ? "final audit score is not 100" : "",
  final.sampleSize < 1 ? "final audit sample is empty" : "",
  final.artifactSha256 !== artifactHash ? "final audit artifact hash mismatch" : "",
  baseline.score >= final.score ? "accessibility score did not improve" : "",
  commandEvidence.exitCode !== 0 ? "accessibility command failed" : "",
  commandEvidence.outputHash !== finalEvidenceHash ? "accessibility output hash mismatch" : "",
  testEvidence.exitCode !== 0 ? "verification test command failed" : "",
].filter(Boolean);
if (invalidEvidence.length > 0) {
  process.stderr.write(`${JSON.stringify({ error: "invalid evidence bundle", failures: invalidEvidence })}\n`);
  process.exit(1);
}

const db = new Database(resolve("db/nova-ax.db"));
db.pragma("journal_mode = WAL");
const primary = db.prepare(`
  SELECT r.*, v.status AS run_status
  FROM verification_receipts r
  JOIN verification_runs v ON v.id=r.run_id
  WHERE r.id=?
`).get(primaryReceiptId);
if (!primary || primary.task_id !== taskId || primary.run_status !== "approved") {
  process.stderr.write(`${JSON.stringify({ error: "approved primary receipt not found" })}\n`);
  process.exit(1);
}
const activeLoop = db.prepare(`
  SELECT id,status FROM verification_loops
  WHERE task_id=? AND company_id=? AND team_id=? AND source_actor_id=?
    AND status IN ('action_required','resubmitted')
`).get(taskId, primary.company_id, primary.team_id, primary.actor_id);
if (activeLoop) {
  process.stderr.write(`${JSON.stringify({ error: "primary receipt still has an active loop", activeLoop })}\n`);
  process.exit(1);
}

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN
  || "";
const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [projectRoot],
  autoStartRemediation: false,
  requireActiveScope: true,
});
const actorId = "codex-independent-ui-auditor";
const auditProvenance = {
  kind: "independent_verifier",
  producer: final.producer,
  machineProduced: true,
  observedAt: final.observedAt,
  evidenceHash: finalEvidenceHash,
};
const decision = await authority.submit({
  taskId,
  companyId: "org_ui-inspection",
  teamId: "team_ui-audit-approval",
  actorId,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "verified",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: auditProvenance,
  },
  measurements: [{
    name: "accessibility_score",
    unit: "percent",
    baseline: baseline.score,
    current: final.score,
    target: final.target,
    direction: "higher_is_better",
    sampleSize: final.sampleSize,
    provenance: auditProvenance,
  }],
  testRuns: [{
    name: "accessibility_static_audit",
    exitCode: commandEvidence.exitCode,
    durationMs: commandEvidence.durationMs,
    commandHash: commandEvidence.commandHash,
    outputHash: commandEvidence.outputHash,
    provenance: {
      kind: "ci",
      producer: commandEvidence.producer,
      machineProduced: commandEvidence.machineProduced,
      observedAt: commandEvidence.completedAt,
      evidenceHash: commandEvidenceHash,
    },
  }],
  optimization: {
    regressionGuardPassed: baseline.score < final.score && final.failed === 0,
    evidenceHash: finalEvidenceHash,
    provenance: auditProvenance,
  },
  requirements: [
    {
      id: "ui-accessibility-artifact",
      satisfied: final.artifactSha256 === artifactHash,
      evidenceHashes: [artifactHash, finalEvidenceHash],
    },
    {
      id: "ui-accessibility-keyboard-and-labels",
      satisfied: final.failed === 0,
      evidenceHashes: [finalEvidenceHash, commandEvidenceHash],
    },
    {
      id: "ui-accessibility-regression",
      satisfied: baseline.score < final.score,
      evidenceHashes: [baselineEvidenceHash, finalEvidenceHash],
    },
    {
      id: "ui-work-evidence-binding",
      satisfied: true,
      evidenceHashes: [primary.evidence_digest, testEvidenceHash],
    },
  ],
  goalAttestation: {
    provenance: {
      kind: "ci",
      producer: testEvidence.producer,
      machineProduced: testEvidence.machineProduced,
      observedAt: testEvidence.completedAt,
      evidenceHash: testEvidenceHash,
    },
  },
  uiInspection: {
    required: true,
    reason:
      "Independent machine audit verified keyboard access, labels, landmarks, "
      + "focus visibility, tab semantics, and regression improvement.",
    provenance: auditProvenance,
    workEvidenceDigest: primary.evidence_digest,
  },
});

writeFileSync(outputPath, `${JSON.stringify({
  ...decision,
  actorId,
  artifactPath,
  artifactHash,
  evidence: {
    baselinePath,
    baselineEvidenceHash,
    finalPath,
    finalEvidenceHash,
    commandEvidencePath,
    commandEvidenceHash,
    testEvidencePath,
    testEvidenceHash,
  },
}, null, 2)}\n`, "utf8");
process.stdout.write(`${JSON.stringify(decision)}\n`);
db.close();
process.exit(decision.status === "approved" ? 0 : 1);
