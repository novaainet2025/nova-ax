import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const artifact = JSON.parse(
  await readFile(join(evidenceDir, "hash-probe-artifact.json"), "utf8")
);
const expectedInstitutions = [
  "inspection",
  "validation",
  "measurement",
  "performance",
  "optimization",
  "goal",
];

assert.equal(artifact.schemaVersion, 1);
assert.equal(artifact.artifactType, "nova-ax-remediation-hash-probe");
assert.equal(artifact.taskId, "hash-probe");
assert.equal(artifact.companyId, "org_sns-blog");
assert.equal(artifact.teamId, "team_content-strategy-2026");
assert.equal(
  artifact.loopId,
  "vloop_6078fe87-8d96-4cac-8a1b-4f37775dfda0"
);
assert.equal(artifact.attempt, 1);
assert.equal(artifact.artifactState, "final");
assert.equal(artifact.remediationControls.length, 6);
assert.deepEqual(
  artifact.remediationControls.map((control) => control.institution).sort(),
  [...expectedInstitutions].sort()
);
assert.ok(
  artifact.remediationControls.every(
    (control) =>
      typeof control.evidenceIntent === "string"
      && control.evidenceIntent.length > 10
  )
);
assert.ok(
  typeof artifact.hashProbeBinding === "string"
  && artifact.hashProbeBinding.length > 10
);

process.stdout.write(`${JSON.stringify({
  passed: true,
  assertions: 12,
  checkedControls: expectedInstitutions,
  artifactState: artifact.artifactState,
})}\n`);
