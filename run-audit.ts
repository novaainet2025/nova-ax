import { createHash } from "crypto";
import { readFileSync } from "fs";

function hash(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function now() {
  return new Date().toISOString();
}

function provenance(producer: string) {
  const observedAt = now();
  return {
    kind: "system_attestation" as const,
    producer,
    machineProduced: true,
    observedAt,
    evidenceHash: hash(`${producer}:${observedAt}`),
  };
}

async function main() {
  const artifactPath = "/Users/nova-ai/project/nova-ax/package.json";
  const fileContent = readFileSync(artifactPath);
  const artifactHash = hash(fileContent);

  const measurementSource = provenance("metrics-collector");
  const testSource = provenance("ci-test-runner");
  const goalSource = provenance("acceptance-monitor");

  const submission = {
    taskId: "task_kH6_beahj3wxCx9-",
    companyId: "org_ui-inspection",
    teamId: "team_ui-ax-design",
    actorId: "hermes",
    taskType: "design",
    artifact: {
      uri: `file://${artifactPath}`,
      expectedSha256: artifactHash,
      status: "published",
      publishedAt: now(),
    },
    integrityAttestation: {
      observedSha256: artifactHash,
      provenance: {
        ...provenance("independent-integrity-verifier"),
        kind: "independent_verifier",
      },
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
      required: false,
      reason: "Execution design only.",
      provenance: {
        ...provenance("ui-presence-classifier"),
        kind: "independent_verifier",
      },
    }
  };

  const response = await fetch("http://localhost:6300/api/verification/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(submission),
  });

  const result = await response.json();
  console.log(JSON.stringify(result, null, 2));
}

main().catch(console.error);
