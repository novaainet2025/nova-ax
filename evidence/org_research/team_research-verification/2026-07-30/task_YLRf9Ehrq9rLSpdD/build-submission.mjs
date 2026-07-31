#!/usr/bin/env node
/**
 * Builds the six-institution submission bundle from the collector outputs.
 * Shared by dry-run.mjs (throwaway in-memory authority) and submit-and-bind.mjs
 * (live 6300 server) so the two paths can never drift apart.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const TASK_ID = "task_YLRf9Ehrq9rLSpdD";
export const COMPANY_ID = "org_research";
export const TEAM_ID = "team_research-verification";
export const ACTOR_ID = "claude-code";

const bytes = name => readFileSync(join(HERE, name));
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const sha256 = value => createHash("sha256").update(value).digest("hex");

export function buildSubmission({ satisfiedOverride } = {}) {
  const artifact = load("audit-artifact.json");
  const measurement = load("machine-measurement.json");
  const performance = load("performance-test-run.json");
  const guard = load("regression-guard.json");
  const integrity = load("independent-integrity-attestation.json");
  const goal = load("goal-attestation.json");
  const ui = load("ui-classification.json");
  const manifest = load("collector-manifest.json");

  const hashes = {
    artifact: sha256(bytes("audit-artifact.json")),
    adjudication: sha256(bytes("claim-adjudication.json")),
    binding: sha256(bytes("binding-3stage.json")),
    measurement: sha256(bytes("machine-measurement.json")),
    performance: sha256(bytes("performance-test-run.json")),
    testOutput: sha256(bytes("reverify-output.json")),
    guard: sha256(bytes("regression-guard.json")),
    guardOutput: sha256(bytes("tsc-output.txt")),
    integrity: sha256(bytes("independent-integrity-attestation.json")),
    goal: sha256(bytes("goal-attestation.json")),
    ui: sha256(bytes("ui-classification.json")),
    manifest: sha256(bytes("collector-manifest.json")),
  };

  if (hashes.artifact !== integrity.observedSha256) {
    throw new Error("independent integrity attestation does not match the audit artifact bytes");
  }
  if (performance.exitCode !== 0) throw new Error("reverification harness did not exit 0");
  if (guard.regressionGuardPassed !== true) throw new Error("regression guard did not pass");

  const provenance = (kind, producer, observedAt, evidenceHash) => ({
    kind,
    producer,
    machineProduced: true,
    observedAt,
    evidenceHash,
  });

  // Requirement booleans are read from the collector's derived attestation, never
  // asserted here. Each one is additionally bound to a KPI that the measurement
  // institution checks arithmetically.
  const req = goal.requirements;
  const satisfied = id => (satisfiedOverride === undefined ? req[id] === true : satisfiedOverride);

  return {
    hashes,
    manifest,
    goal,
    measurement,
    submission: {
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      actorId: ACTOR_ID,
      taskType: "audit",
      artifact: {
        uri: join(HERE, "audit-artifact.json"),
        expectedSha256: hashes.artifact,
        status: "final",
      },
      integrityAttestation: {
        observedSha256: hashes.artifact,
        provenance: provenance(
          "independent_verifier",
          integrity.producer,
          integrity.observedAt,
          hashes.integrity
        ),
      },
      measurements: measurement.measurements.map(metric => ({
        ...metric,
        provenance: provenance(
          "direct_observation",
          measurement.producer,
          measurement.observedAt,
          hashes.measurement
        ),
      })),
      testRuns: [
        {
          name: performance.name,
          exitCode: performance.exitCode,
          durationMs: performance.durationMs,
          commandHash: sha256(performance.command),
          outputHash: hashes.testOutput,
          provenance: provenance(
            "ci",
            performance.producer,
            performance.observedAt,
            hashes.performance
          ),
        },
        {
          name: "typescript-noemit-regression-guard",
          exitCode: guard.exitCode,
          durationMs: guard.durationMs,
          commandHash: sha256(guard.command),
          outputHash: hashes.guardOutput,
          provenance: provenance("ci", guard.producer, guard.observedAt, hashes.guard),
        },
      ],
      optimization: {
        regressionGuardPassed: guard.regressionGuardPassed,
        evidenceHash: hashes.guard,
        provenance: provenance("ci", guard.producer, guard.observedAt, hashes.guard),
      },
      requirements: [
        {
          id: "req-audited-report-claims-machine-adjudicated",
          satisfied: satisfied("reportClaimsMachineAdjudicated"),
          evidenceHashes: [hashes.adjudication, hashes.measurement],
        },
        {
          id: "req-unsubstantiated-claims-enumerated-with-counter-evidence",
          satisfied: satisfied("unsubstantiatedClaimsEnumeratedWithCounterEvidence"),
          evidenceHashes: [hashes.adjudication, hashes.artifact],
        },
        {
          id: "req-audited-task-completion-binding-confirmed",
          satisfied: satisfied("auditedTaskCompletionBindingConfirmed"),
          evidenceHashes: [hashes.binding, hashes.testOutput],
        },
        {
          id: "req-no-open-remediation-loop-in-scope",
          satisfied: satisfied("noOpenRemediationLoopInScope"),
          evidenceHashes: [hashes.measurement, hashes.testOutput],
        },
        {
          id: "req-evidence-bundle-defect-classes-eliminated",
          satisfied: satisfied("bundleDefectClassesEliminated"),
          evidenceHashes: [hashes.measurement, hashes.binding],
        },
        {
          id: "req-independent-reverification-harness-passed",
          satisfied: satisfiedOverride === undefined ? performance.exitCode === 0 : satisfiedOverride,
          evidenceHashes: [hashes.testOutput, hashes.performance],
        },
        {
          id: "req-no-type-regression",
          satisfied: satisfiedOverride === undefined ? guard.regressionGuardPassed === true : satisfiedOverride,
          evidenceHashes: [hashes.guard, hashes.guardOutput],
        },
      ],
      goalAttestation: {
        provenance: provenance(
          "independent_verifier",
          goal.producer,
          goal.observedAt,
          hashes.goal
        ),
      },
      uiInspection: {
        required: ui.required,
        reason: ui.reason,
        provenance: provenance("independent_verifier", ui.producer, ui.observedAt, hashes.ui),
      },
    },
  };
}
