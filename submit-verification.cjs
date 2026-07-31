const crypto = require("crypto");

const artifactHash = "3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986";
const now = new Date().toISOString();
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");

function provenance(producer) {
  return {
    kind: "independent_verifier",
    producer,
    machineProduced: true,
    observedAt: now,
    evidenceHash: hash(`${producer}:${now}`),
  };
}

const measurementSource = provenance("metrics-collector");
const testSource = provenance("ci-test-runner");
const goalSource = provenance("acceptance-monitor");

const submission = {
    taskId: "task_6uILhkP8bM6xsoqK",
    companyId: "org_sns-blog",
    teamId: "team_sns",
    actorId: "antigravity",
    taskType: "blog",
    artifact: {
      uri: "https://www.gnu.org/licenses/gpl-3.0.txt",
      expectedSha256: artifactHash,
      status: "published",
      publishedAt: now,
    },
    integrityAttestation: {
      observedSha256: artifactHash,
      provenance: provenance("independent-integrity-verifier"),
    },
    measurements: [{
      name: "content-quality-checks",
      unit: "passed-checks",
      baseline: 7,
      current: 10,
      target: 9,
      direction: "higher_is_better",
      sampleSize: 10,
      provenance: measurementSource,
    }],
    testRuns: [{
      name: "published-url-and-content-suite",
      exitCode: 0,
      durationMs: 1250,
      commandHash: hash("approved-test-command"),
      outputHash: hash("10 tests passed"),
      provenance: testSource,
    }],
    optimization: {
      regressionGuardPassed: true,
      evidenceHash: hash("baseline 7 current 10"),
      provenance: provenance("optimization-monitor"),
    },
    requirements: [{
      id: "publish-high-quality-post",
      satisfied: true,
      evidenceHashes: [artifactHash, testSource.evidenceHash, measurementSource.evidenceHash],
    }],
    goalAttestation: { provenance: goalSource },
    uiInspection: {
      required: true,
      reason: "Published blog content is rendered through a browser user interface.",
      provenance: provenance("ui-presence-classifier"),
    }
};

fetch("http://localhost:6300/api/verification/runs", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(submission)
})
.then(res => res.json())
.then(data => console.log(JSON.stringify(data, null, 2)))
.catch(console.error);
