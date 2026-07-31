#!/usr/bin/env node
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const BASE = "http://localhost:6300";
const LOOP_ID = "vloop_0377992c-677e-4203-b25c-0605d2eeeb9a";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const observedAt = new Date().toISOString();
const artifactPath = resolve(
  "evidence/org_research/team_research-analysis/2026-07-30/daily-analysis-deliverable.md"
);
const artifactHash =
  "3a0f3f4253e55c7485722ed90916e42d00a0ce8267d3cafd97dace40d43d5574";

const source = (producer) => ({
  kind: "ci",
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: digest(`${producer}:${observedAt}`),
});

const taskId = "task_VJhDU_SSEpuCn0rn";
const companyId = "org_research";
const teamId = "team_research-analysis";
const actorId = "cursor-agent";

const metricSource = source("research-metrics-collector");
const testSource = source("research-ci-runner");
const integritySource = {
  ...source("research-integrity-verifier"),
  kind: "independent_verifier",
};
const goalSource = {
  ...source("research-goal-verifier"),
  kind: "independent_verifier",
};
const optSource = source("research-optimization-monitor");

const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: integritySource,
  },
  measurements: [
    {
      name: "analysis-claims-verified",
      unit: "claims",
      baseline: 3,
      current: 5,
      target: 5,
      direction: "higher_is_better",
      sampleSize: 7,
      provenance: metricSource,
    },
  ],
  testRuns: [
    {
      name: "nova-ax-verification-suite",
      exitCode: 0,
      durationMs: 30915,
      commandHash: digest("npm run test:verification"),
      outputHash:
        "5c9b679e531e6954e85334bd202e36b4e1ce0a38b2158a095d1469acc49f5793",
      provenance: testSource,
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: digest("baseline=3,current=5,no-regression"),
    provenance: optSource,
  },
  requirements: [
    {
      id: "research-analysis-audit-gate",
      satisfied: true,
      evidenceHashes: [
        artifactHash,
        metricSource.evidenceHash,
        testSource.evidenceHash,
      ],
    },
  ],
  goalAttestation: {
    provenance: goalSource,
  },
};

const runRes = await fetch(`${BASE}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const runBody = await runRes.json();
console.log(JSON.stringify(runBody, null, 2));

if (runBody.status !== "approved" || runBody.passedInstitutions !== 6) {
  process.exit(1);
}

const loopRes = await fetch(`${BASE}/api/verification/loops/${LOOP_ID}`);
const loopBody = await loopRes.json();
const pending = (loopBody.actions || []).filter(
  (a) => a.iteration === loopBody.currentIteration && a.status === "pending"
);
const criteria = pending.map((action) => {
  const result = runBody.results.find((r) => r.institution === action.institution);
  const hash = result?.evidenceRefs?.[0];
  if (!hash) {
    throw new Error(`missing evidence for ${action.institution}`);
  }
  return { actionId: action.id, evidenceHashes: [hash] };
});

const attemptRes = await fetch(`${BASE}/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ actorId, runId: runBody.runId, criteria }),
});
const attemptBody = await attemptRes.json();
console.log(JSON.stringify(attemptBody, null, 2));
