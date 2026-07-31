#!/usr/bin/env node
/**
 * Submit org_nco-triad-ultra / company-scope evidence bundle to six Nova-AX institutions.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "http://127.0.0.1:6300";
const TASK_ID = "task_wizYO7_5W_d8W6Gs";
const COMPANY_ID = "org_nco-triad-ultra";
const TEAM_ID = "company-scope";
const ACTOR_ID = "cursor-agent";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const bytes = name => readFileSync(join(HERE, name));

const manifest = load("collector-manifest.json");
const integrity = load("independent-integrity-attestation.json");
const uiInspection = load("ui-inspection-classification.json");
const goal = load("goal-attestation.json");

const integrityHash = sha256(bytes("independent-integrity-attestation.json"));
const uiInspectionHash = sha256(bytes("ui-inspection-classification.json"));
const goalHash = sha256(bytes("goal-attestation.json"));
const kpiHash = sha256(bytes("company-kpi-measurement.json"));
const testsHash = sha256(bytes("performance-test-runs.json"));
const guardHash = sha256(bytes("optimization-regression-guard.json"));
const surfaceHash = sha256(bytes("work-product-observation.json"));
const artifactHash = sha256(bytes("company-scope-audit-report.json"));

const provenance = (kind, producer, observedAt, evidenceHash) =>
  ({ kind, producer, machineProduced: true, observedAt, evidenceHash });

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: join(HERE, "company-scope-audit-report.json"),
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: integrity.observedSha256,
    provenance: provenance("independent_verifier", integrity.producer, integrity.observedAt, integrityHash),
  },
  uiInspection: {
    required: uiInspection.required,
    reason: uiInspection.reason,
    provenance: provenance(
      "independent_verifier",
      uiInspection.producer,
      uiInspection.observedAt,
      uiInspectionHash,
    ),
  },
  measurements: manifest.metrics.map(m => ({
    name: m.name,
    unit: m.unit,
    baseline: m.baseline,
    current: m.current,
    target: m.target,
    direction: m.direction,
    sampleSize: m.sampleSize,
    provenance: provenance("ci", "triad-company-scope-kpi-collector", load("company-kpi-measurement.json").observedAt, kpiHash),
  })),
  testRuns: manifest.testRuns.map(t => ({
    name: t.name,
    exitCode: t.exitCode,
    durationMs: t.durationMs,
    commandHash: t.commandHash,
    outputHash: t.outputHash,
    provenance: provenance("ci", "triad-company-scope-test-runner", load("performance-test-runs.json").observedAt, testsHash),
  })),
  optimization: {
    regressionGuardPassed: load("optimization-regression-guard.json").regressionGuardPassed,
    evidenceHash: guardHash,
    provenance: provenance("monitor", "triad-company-scope-regression-monitor", load("optimization-regression-guard.json").observedAt, guardHash),
  },
  requirements: manifest.requirements.map(r => ({
    id: r.id,
    satisfied: r.satisfied && goal.derived[r.id] === true,
    evidenceHashes: r.evidenceHashes,
  })),
  goalAttestation: {
    provenance: provenance("independent_verifier", goal.producer, goal.observedAt, goalHash),
  },
};

writeFileSync(join(HERE, "verification-submission.json"), JSON.stringify(submission, null, 2));

const response = await fetch(`${BASE}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await response.json();
writeFileSync(join(HERE, "verification-decision.json"), JSON.stringify({
  httpStatus: response.status,
  submittedAt: new Date().toISOString(),
  evidenceHashes: {
    artifactHash,
    integrityHash,
    uiInspectionHash,
    goalHash,
    kpiHash,
    testsHash,
    guardHash,
    surfaceHash,
  },
  decision,
}, null, 2));

console.log(JSON.stringify({
  httpStatus: response.status,
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId || null,
  institutions: (decision.results || []).map(r => `${r.institution}: ${r.passed ? "PASS" : `FAIL ${JSON.stringify(r.failures)}`}`),
  remediationLoop: decision.remediationLoop ? { id: decision.remediationLoop.id, status: decision.remediationLoop.status } : null,
}, null, 2));
