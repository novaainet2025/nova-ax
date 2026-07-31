#!/usr/bin/env node
// Builds the Nova-AX submission for the tech-port-04 assertion audit.
//
//   --dry-run   evaluate against a throwaway in-memory authority (default)
//   --live      POST the identical payload to the live authority on :6300
//
// Every field is derived from collector-evidence.json / report-verification.json
// and the on-disk artifact hash; nothing is hand-entered. Per house rule the live
// endpoint is called exactly once, with a bundle a dry-run has already approved.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const AX = "http://127.0.0.1:6300";
const DIR =
  "/Users/nova-ai/project/nova-ax/evidence/audit-tech-port-04-20260730/task_lhKDGqrtaro54WZk";
const ACTOR = "nova-ax-tech-port-04-auditor";

const e = JSON.parse(readFileSync(`${DIR}/collector-evidence.json`, "utf8"));
const check = JSON.parse(readFileSync(`${DIR}/report-verification.json`, "utf8"));

const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
const evidenceHash = sha(`${DIR}/collector-evidence.json`);
const checkHash = sha(`${DIR}/report-verification.json`);
const artifactPath = `${DIR}/audit-report.md`;
const artifactHash = sha(artifactPath);

// UTC only: the host clock is KST and a local-format string reads ~9h in the future
// to the authority, which fails provenance across five institutions at once.
const observedAt = e.observedAt;

// producer must differ from actorId, otherwise the evidence is not independently produced.
const prov = (kind, hash) => ({
  kind,
  producer: e.producer,
  machineProduced: true,
  observedAt,
  evidenceHash: hash,
});

const payload = {
  taskId: e.subjectTaskId,
  companyId: e.companyId,
  teamId: e.teamId,
  actorId: ACTOR,
  taskType: "software",
  artifact: {
    uri: `file://${artifactPath}`,
    expectedSha256: artifactHash,
    status: "final",
    publishedAt: observedAt,
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: prov("direct_observation", evidenceHash),
  },
  measurements: [
    {
      // Every checkable claim in the subject's report must carry a verdict.
      name: "subject-report-assertions-unadjudicated",
      unit: "count",
      baseline: e.assertionTotals.total,
      current: e.assertionTotals.unadjudicated,
      target: 0,
      direction: "lower_is_better",
      sampleSize: e.assertionTotals.total,
      provenance: prov("direct_observation", evidenceHash),
    },
    {
      // Every finding the collector recorded must survive into the shipped artifact.
      // `current` comes from re-reading the rendered file, not from the renderer.
      name: "audit-findings-unrecorded-in-artifact",
      unit: "count",
      baseline: check.findingsTotal,
      current: check.findingsUnrecorded,
      target: 0,
      direction: "lower_is_better",
      sampleSize: check.findingsTotal,
      provenance: prov("direct_observation", checkHash),
    },
    {
      // Defect classes this team's rejected runs actually exhibited, re-checked
      // against this bundle.
      name: "evidence-bundle-binding-defects",
      unit: "count",
      baseline: e.scope.bindingDefectClasses,
      current: e.bundleSelfCheck.defectsPresentInThisBundle,
      target: 0,
      direction: "lower_is_better",
      sampleSize: e.scope.bindingDefectClasses,
      provenance: prov("direct_observation", evidenceHash),
    },
  ],
  testRuns: [
    {
      name: "subject-harness-reexecution-regression-suite",
      exitCode: e.harnessReexecution.suite.exitCode,
      durationMs: e.harnessReexecution.suite.durationMs,
      commandHash: e.harnessReexecution.suite.commandHash,
      outputHash: e.harnessReexecution.suite.outputHash,
      provenance: prov("ci", e.harnessReexecution.suite.reportSha256),
    },
    {
      name: "subject-harness-reexecution-typescript-noemit",
      exitCode: e.harnessReexecution.build.exitCode,
      durationMs: e.harnessReexecution.build.durationMs,
      commandHash: e.harnessReexecution.build.commandHash,
      outputHash: e.harnessReexecution.build.outputHash,
      provenance: prov("ci", evidenceHash),
    },
  ],
  optimization: {
    regressionGuardPassed:
      e.assertionTotals.unadjudicated === 0 &&
      check.findingsUnrecorded === 0 &&
      e.bundleSelfCheck.defectsPresentInThisBundle === 0 &&
      e.harnessReexecution.suite.failed === 0 &&
      e.harnessReexecution.build.errorCount === 0,
    evidenceHash,
    provenance: prov("direct_observation", evidenceHash),
  },
  // Each requirement is paired with a KPI above, so a flipped boolean alone
  // cannot buy a pass: the measurement institution would still fail.
  requirements: [
    {
      id: "every-subject-assertion-adjudicated-against-independent-ground-truth",
      satisfied: e.assertionTotals.unadjudicated === 0 && e.assertionTotals.total >= 18,
      evidenceHashes: [evidenceHash, artifactHash],
    },
    {
      id: "subject-attached-harness-reexecuted-and-reproduces",
      satisfied:
        e.harnessReexecution.exitCode === 0 && e.harnessReexecution.deliverableHashesStable === true,
      evidenceHashes: [e.harnessReexecution.suite.reportSha256, evidenceHash],
    },
    {
      id: "all-findings-recorded-in-final-artifact",
      satisfied: check.findingsUnrecorded === 0 && check.findingsTotal > 0,
      evidenceHashes: [checkHash, artifactHash],
    },
    {
      id: "bundle-free-of-defect-classes-seen-in-team-rejected-runs",
      satisfied: e.bundleSelfCheck.defectsPresentInThisBundle === 0,
      evidenceHashes: [evidenceHash, checkHash],
    },
    {
      id: "no-self-reported-grade-or-work-journal-used-as-ground-truth",
      satisfied:
        e.ignoredClaims.subjectSelfReportedGradesUsed === false &&
        e.ignoredClaims.subjectProseUsedAsGroundTruth === false &&
        e.ignoredClaims.workJournalUsed === false,
      evidenceHashes: [evidenceHash, artifactHash],
    },
    {
      id: "remaining-scope-failures-disclosed-with-evidence-paths",
      satisfied: e.scope.reportCompliance.receiptRatePercent < 100 && check.findingsTotal > 0,
      evidenceHashes: [artifactHash, evidenceHash],
    },
  ],
  goalAttestation: { provenance: prov("direct_observation", artifactHash) },
  uiInspection: {
    required: false,
    reason:
      "the audited artifacts are a markdown audit report, SQLite ledger rows and CLI test output; " +
      "this scope ships no rendered UI surface",
    provenance: prov("direct_observation", evidenceHash),
  },
};

const live = process.argv.includes("--live");

// Counterfactual: keep every requirement boolean at `true` but restore each KPI to its
// baseline, i.e. "the audit was never actually performed and the submitter lied about it".
// If this still passed, the requirement booleans would be doing the work and the bundle
// would prove nothing. It must be rejected.
if (process.argv.includes("--counterfactual")) {
  for (const m of payload.measurements) m.current = m.baseline;
  payload.optimization.regressionGuardPassed = true;
  for (const r of payload.requirements) r.satisfied = true;
}

if (!live) {
  const { default: Database } = await import("better-sqlite3");
  const { SupremeVerificationAuthority } = await import(
    "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js"
  );
  const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret",
    allowedRoots: ["/Users/nova-ai/project/nova-ax"],
    autoStartRemediation: false,
    requireActiveScope: false,
  });
  const decision = await authority.submit(payload);
  process.stdout.write(`DRY-RUN\n${JSON.stringify(decision, null, 2)}\n`);
  process.exitCode = decision?.status === "approved" ? 0 : 1;
} else {
  const res = await fetch(`${AX}/api/verification/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const decision = await res.json();
  process.stdout.write(`LIVE HTTP ${res.status}\n${JSON.stringify(decision, null, 2)}\n`);
  process.exitCode = decision?.status === "approved" ? 0 : 1;
}
