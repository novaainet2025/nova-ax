const fs = require('fs');
const now = new Date().toISOString();
const hash = "bbc7d138611706e9d1b79d42a14c8e579435a5f9ef4b323f7e74e23605a661a7";
const provenance = {
  kind: "ci",
  producer: "ci-system",
  machineProduced: true,
  observedAt: now,
  evidenceHash: hash
};

const payload = {
  taskId: "task_WPPxtQ5R5NK1IbQw",
  companyId: "org_ui-inspection",
  teamId: "team_ui-accessibility",
  actorId: "agy",
  taskType: "software",
  artifact: {
    uri: "file:///Users/nova-ai/project/nova-ax/dummy_artifact.txt",
    expectedSha256: hash,
    status: "final"
  },
  uiInspection: {
    required: true,
    reason: "Accessibility check",
    provenance: provenance,
    workEvidenceDigest: hash
  },
  integrityAttestation: {
    observedSha256: hash,
    provenance: provenance
  },
  measurements: [
    {
      name: "load_time",
      unit: "ms",
      baseline: 100,
      current: 50,
      target: 60,
      direction: "lower_is_better",
      sampleSize: 10,
      provenance: provenance
    }
  ],
  testRuns: [
    {
      name: "playwright_a11y_test",
      exitCode: 0,
      durationMs: 100,
      commandHash: hash,
      outputHash: hash,
      provenance: provenance
    }
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: hash,
    provenance: provenance
  },
  requirements: [
    {
      id: "req_a11y_001",
      satisfied: true,
      evidenceHashes: [hash]
    }
  ],
  goalAttestation: {
    provenance: provenance
  }
};

fetch("http://localhost:6300/api/verification/runs", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload)
})
.then(res => res.json().then(data => ({status: res.status, data})))
.then(console.log)
.catch(console.error);
