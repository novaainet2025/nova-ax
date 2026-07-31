import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const artifact = JSON.parse(
  await readFile(join(evidenceDir, "probe-artifact.json"), "utf8")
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
assert.equal(artifact.artifactType, "nova-ax-remediation-probe");
assert.equal(artifact.taskId, "probe");
assert.equal(artifact.companyId, "org_sns-blog");
assert.equal(artifact.teamId, "team_content-strategy-2026");
assert.equal(
  artifact.loopId,
  "vloop_c6a30300-d78a-462c-825b-e5afd4fad9e5"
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

process.stdout.write(`${JSON.stringify({
  passed: true,
  assertions: 11,
  checkedControls: expectedInstitutions,
  artifactState: artifact.artifactState,
})}\n`);
