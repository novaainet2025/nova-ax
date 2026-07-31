#!/usr/bin/env node
import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { SupremeVerificationAuthority } from "../../../../src/core/verification-authority.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../../..");
const DB_PATH = resolve(ROOT, "db/nova-ax.db");
const TASK_ID = "task_zK1hZox7FsRadm39";
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "team_tech-port-01-source-discovery";
const LOOP_ID = "vloop_8cbb3dd3-20c5-45fd-95f9-0a617aacb884";
const ACTOR_ID = "codex";
const TEST_COMMAND = "npm run test:verification";

const digest = value => createHash("sha256").update(value).digest("hex");
const readJson = name => JSON.parse(readFileSync(resolve(HERE, name), "utf8"));
const fileHash = name => digest(readFileSync(resolve(HERE, name)));
const writeJson = (name, value) => {
  writeFileSync(resolve(HERE, name), `${JSON.stringify(value, null, 2)}\n`);
};
const provenance = (kind, producer, observedAt, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const secret = process.env.AX_VERIFICATION_SECRET || process.env.AX_API_TOKEN;
if (!secret || secret.length < 16) {
  throw new Error("AX verification secret is unavailable or too short");
}

const manifest = readJson("evidence-manifest-authentic.json");
const integrity = readJson("integrity-attestation-authentic.json");
const measurement = readJson("measurement-authentic.json");
const regressionGuard = readJson("regression-guard-authentic.json");
const goal = readJson("goal-attestation-authentic.json");
const exitCode = Number(readFileSync(resolve(HERE, "verification-suite-authentic.exit"), "utf8").trim());
const durationMs = Number(readFileSync(resolve(HERE, "verification-suite-authentic.duration"), "utf8").trim());

if (exitCode !== 0) throw new Error(`verification suite exited ${exitCode}`);
if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("verification duration is invalid");
if (!integrity.matches) throw new Error("integrity attestation did not match");
if (measurement.metric.current < measurement.metric.target) throw new Error("measurement target not met");
if (measurement.metric.sampleSize !== 8) throw new Error("measurement sample is not the 8 loop actions");
if (!regressionGuard.regressionGuardPassed) throw new Error("regression guard did not pass");
if (goal.verdict !== "PASS" || goal.requirements.some(requirement => !requirement.satisfied)) {
  throw new Error("goal attestation did not pass");
}

const artifactPath = resolve(HERE, "audit-artifact-authentic.json");
const artifactHash = fileHash("audit-artifact-authentic.json");
if (artifactHash !== integrity.nodeSha256 || artifactHash !== integrity.shasumSha256) {
  throw new Error("artifact changed after independent integrity observation");
}

const observedAt = manifest.generatedAt;
const measurementHash = fileHash("measurement-authentic.json");
const suiteHash = fileHash("verification-suite-authentic.log");
const guardHash = fileHash("regression-guard-authentic.json");
const integrityHash = fileHash("integrity-attestation-authentic.json");
const goalHash = fileHash("goal-attestation-authentic.json");

const payload = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance(
      "independent_verifier",
      "system-shasum-256",
      observedAt,
      integrityHash,
    ),
  },
  measurements: [{
    ...measurement.metric,
    provenance: provenance(
      "ci",
      "node-remediation-action-coverage-collector",
      observedAt,
      measurementHash,
    ),
  }],
  testRuns: [{
    name: "nova-ax-verification-suite",
    exitCode,
    durationMs,
    commandHash: digest(TEST_COMMAND),
    outputHash: suiteHash,
    provenance: provenance(
      "ci",
      "npm-verification-suite-runner",
      observedAt,
      suiteHash,
    ),
  }],
  optimization: {
    regressionGuardPassed: regressionGuard.regressionGuardPassed,
    evidenceHash: guardHash,
    provenance: provenance(
      "monitor",
      "node-remediation-regression-guard",
      observedAt,
      guardHash,
    ),
  },
  requirements: goal.requirements.map(requirement => ({
    id: requirement.id,
    satisfied: requirement.satisfied,
    evidenceHashes: requirement.evidenceHashes,
  })),
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "node-remediation-goal-verifier",
      observedAt,
      goalHash,
    ),
  },
};
writeJson("verification-submission-authentic.json", payload);

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [ROOT],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});

const loopBefore = authority.getLoop(LOOP_ID);
if (!loopBefore) throw new Error(`verification loop not found: ${LOOP_ID}`);
if (loopBefore.status !== "completed") {
  throw new Error(`verification loop is not completed before fresh submission: ${loopBefore.status}`);
}

const decision = await authority.submit(payload);
let consumption = null;
let consumptionRow = null;
if (decision.status === "approved" && decision.receiptId) {
  const eventId = `completion_${randomUUID()}`;
  consumption = authority.consumeReceipt({
    receiptId: decision.receiptId,
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    eventId,
  });
  consumptionRow = db.prepare(`
    SELECT id,receipt_id,event_id,consumed_at
    FROM verification_receipt_consumptions
    WHERE receipt_id=?
  `).get(decision.receiptId) || null;
}
const storedRun = authority.getRun(decision.runId);
const loopAfter = authority.getLoop(LOOP_ID);
const receipt = decision.receiptId
  ? db.prepare(`
      SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at,signature
      FROM verification_receipts
      WHERE id=?
    `).get(decision.receiptId) || null
  : null;
const completionAudit = decision.receiptId
  ? db.prepare(`
      SELECT id,event_type,run_id,receipt_id,task_id,company_id,team_id,actor_id,details_json,created_at
      FROM verification_audit
      WHERE run_id=? AND receipt_id=? AND event_type='completion_accepted'
      ORDER BY created_at DESC
      LIMIT 1
    `).get(decision.runId, decision.receiptId) || null
  : null;

const remainingFailures = [
  ...decision.results
    .filter(result => !result.passed)
    .map(result => ({ institution: result.institution, failures: result.failures })),
  ...(loopAfter?.status === "completed" ? [] : [{ institution: "remediation-loop", failures: [`status=${loopAfter?.status || "missing"}`] }]),
  ...(consumption?.accepted ? [] : [{ institution: "completion-binding", failures: [consumption?.reason || "receipt was not consumed"] }]),
];
const report = {
  schema: "nova-ax.source-discovery-audit-report.v1",
  verifiedAt: new Date().toISOString(),
  scope: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID },
  verification: {
    runId: decision.runId,
    decision: decision.status,
    passedInstitutions: decision.passedInstitutions,
    requiredInstitutions: decision.requiredInstitutions,
    evidenceDigest: decision.evidenceDigest,
    receiptId: decision.receiptId || null,
    issuedAt: decision.issuedAt || null,
    institutions: decision.results,
  },
  remediationLoop: {
    loopId: LOOP_ID,
    statusBefore: loopBefore.status,
    statusAfter: loopAfter?.status || null,
    currentIteration: loopAfter?.currentIteration || null,
    attempts: loopAfter?.attempts || [],
  },
  completionBinding: {
    accepted: consumption?.accepted === true,
    runId: consumption?.runId || null,
    receipt,
    consumption: consumptionRow,
    audit: completionAudit
      ? { ...completionAudit, details: JSON.parse(completionAudit.details_json) }
      : null,
  },
  storedRun,
  evidence: {
    artifact: { path: artifactPath, sha256: artifactHash },
    integrity: { path: resolve(HERE, "integrity-attestation-authentic.json"), sha256: integrityHash },
    measurement: { path: resolve(HERE, "measurement-authentic.json"), sha256: measurementHash },
    performance: { path: resolve(HERE, "verification-suite-authentic.log"), sha256: suiteHash, exitCode, durationMs },
    optimization: { path: resolve(HERE, "regression-guard-authentic.json"), sha256: guardHash },
    goal: { path: resolve(HERE, "goal-attestation-authentic.json"), sha256: goalHash },
    submission: {
      path: resolve(HERE, "verification-submission-authentic.json"),
      sha256: fileHash("verification-submission-authentic.json"),
    },
    manifest: {
      path: resolve(HERE, "evidence-manifest-authentic.json"),
      sha256: fileHash("evidence-manifest-authentic.json"),
    },
  },
  remainingFailures,
};
writeJson("audit-report-authentic.json", report);
db.close();

console.log(JSON.stringify(report, null, 2));
if (
  decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || !decision.receiptId
  || loopAfter?.status !== "completed"
  || !consumption?.accepted
  || remainingFailures.length > 0
) {
  process.exit(1);
}
