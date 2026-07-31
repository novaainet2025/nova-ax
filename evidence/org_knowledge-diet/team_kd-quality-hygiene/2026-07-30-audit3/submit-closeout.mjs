#!/usr/bin/env node
/**
 * Submit the round-3 periodic audit bundle to the six Nova-AX institutions.
 * Nothing is asserted in this file: every number comes out of the collector
 * manifest or an evidence file, and a requirement is submitted as satisfied
 * only when the collector AND the independent attestor both derived it true.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "http://127.0.0.1:6300";
const TASK_ID = "task_kd-qh-audit3-closeout-2026-07-30";
const COMPANY_ID = "org_knowledge-diet";
const TEAM_ID = "team_kd-quality-hygiene";
const ACTOR_ID = "claude-code";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const bytes = name => readFileSync(join(HERE, name));
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));

const manifest = load("closeout-manifest.json");
const integrity = load("closeout-integrity-attestation.json");
const goal = load("closeout-goal-attestation.json");
const kpiFile = load("closeout-kpi-measurement.json");
const testsFile = load("closeout-test-runs.json");
const guardFile = load("closeout-regression-guard.json");
const surfaceFile = load("closeout-surface-classification.json");

/* hashed off disk right now, so the submitted hash is the artifact's current state */
const artifactHash = sha256(bytes("closeout-report.json"));
const integrityHash = sha256(bytes("closeout-integrity-attestation.json"));
const goalHash = sha256(bytes("closeout-goal-attestation.json"));
const kpiHash = sha256(bytes("closeout-kpi-measurement.json"));
const testsHash = sha256(bytes("closeout-test-runs.json"));
const guardHash = sha256(bytes("closeout-regression-guard.json"));
const surfaceHash = sha256(bytes("closeout-surface-classification.json"));

const provenance = (kind, producer, evidenceHash) =>
  ({ kind, producer, machineProduced: true, observedAt: new Date().toISOString(), evidenceHash });

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: join(HERE, "closeout-report.json"),
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: integrity.observedSha256,
    provenance: provenance("independent_verifier", integrity.producer, integrityHash),
  },
  measurements: manifest.metrics.map(m => ({
    name: m.name,
    unit: m.unit,
    baseline: m.baseline,
    current: m.current,
    target: m.target,
    direction: m.direction,
    sampleSize: m.sampleSize,
    provenance: provenance("ci", kpiFile.producer, kpiHash),
  })),
  testRuns: manifest.testRuns.map(t => ({
    name: t.name,
    exitCode: t.exitCode,
    durationMs: t.durationMs,
    commandHash: t.commandHash,
    outputHash: t.outputHash,
    provenance: provenance("ci", testsFile.producer, testsHash),
  })),
  optimization: {
    regressionGuardPassed: guardFile.regressionGuardPassed,
    evidenceHash: guardHash,
    provenance: provenance("monitor", guardFile.producer, guardHash),
  },
  requirements: manifest.requirements.map(r => ({
    id: r.id,
    satisfied: r.satisfied === true && goal.derived[r.id] === true,
    evidenceHashes: r.evidenceHashes,
  })),
  goalAttestation: {
    provenance: provenance("independent_verifier", goal.producer, goalHash),
  },
  uiInspection: {
    required: false,
    reason: "The closeout deliverable is a machine-generated JSON enforcement-verification report with no markup and no rendered user interface surface.",
    provenance: provenance("independent_verifier", surfaceFile.producer, surfaceHash),
  },
};

writeFileSync(join(HERE, "closeout-submission.json"), JSON.stringify(submission, null, 2) + "\n");

const response = await fetch(`${BASE}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await response.json();
writeFileSync(join(HERE, "closeout-decision.json"), JSON.stringify({
  httpStatus: response.status,
  submittedAt: new Date().toISOString(),
  evidenceHashes: { artifactHash, integrityHash, goalHash, kpiHash, testsHash, guardHash, surfaceHash },
  decision,
}, null, 2) + "\n");

console.log(JSON.stringify({
  httpStatus: response.status,
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId || null,
  institutions: (decision.results || []).map(r => `${r.institution}: ${r.passed ? "PASS" : `FAIL ${JSON.stringify(r.failures)}`}`),
  remediationLoop: decision.remediationLoop ? { id: decision.remediationLoop.id, status: decision.remediationLoop.status } : null,
}, null, 2));
process.exit(decision.status === "approved" ? 0 : 1);
