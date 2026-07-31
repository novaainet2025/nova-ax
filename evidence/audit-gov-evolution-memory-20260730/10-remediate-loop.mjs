/**
 * Resolves the open remediation loop for this scope. The engine requires the new run to
 * carry the loop's own taskId and actorId, so those two fields differ from the primary
 * audit run; the evidence bundle underneath is the identical machine-produced one.
 */
import { createHash } from "crypto";
import { readFileSync, writeFileSync } from "fs";

const here = n => new URL(`./${n}`, import.meta.url).pathname;
const hashFile = n => createHash("sha256").update(readFileSync(here(n))).digest("hex");
const hashText = t => createHash("sha256").update(t).digest("hex");
const readJson = n => JSON.parse(readFileSync(here(n), "utf8"));
const readNum = n => Number(readFileSync(here(n), "utf8").trim());

const AX = "http://localhost:6300";
const LOOP = "vloop_bfefc37f-5a0e-4245-aa55-b7f1180722b6";
const ACTOR = "agy";

const integrity = readJson("integrity-attestation.json");
const metrics = readJson("metrics.json");
const claim = readJson("claim-verification.json");
const negative = readJson("negative-control.json");
const regression = readJson("regression-guard.json");
const goal = readJson("goal-attestation.json");

const artifactSha = hashFile("work-report.md");
const H = {
  integrity: hashFile("integrity-attestation.json"), metrics: hashFile("metrics.json"),
  claim: hashFile("claim-verification.json"), negative: hashFile("negative-control.json"),
  regression: hashFile("regression-guard.json"), goal: hashFile("goal-attestation.json"),
};
if (integrity.observedSha256 !== artifactSha) { console.error("artifact digest drifted"); process.exit(1); }

const prov = (kind, producer, observedAt, evidenceHash) => ({ kind, producer, machineProduced: true, observedAt, evidenceHash });
const submission = {
  taskId: "task_gov_evolution_memory",
  companyId: "org_nco-evolution",
  teamId: "team_gov-evolution-memory",
  actorId: ACTOR,
  taskType: "operations",
  artifact: { uri: `file://${here("work-report.md")}`, expectedSha256: artifactSha,
    status: "final", publishedAt: integrity.artifactModifiedAt },
  integrityAttestation: { observedSha256: integrity.observedSha256,
    prov: undefined,
    provenance: prov("independent_verifier", "shasum-openssl-cross-attestor", integrity.observedAt, H.integrity) },
  measurements: metrics.metrics.map(m => ({ name: m.name, unit: m.unit, baseline: m.baseline, current: m.current,
    target: m.target, direction: m.direction, sampleSize: m.sampleSize,
    provenance: prov("ci", "nova-ax-knowledge-store-metrics-collector", metrics.observedAt, H.metrics) })),
  testRuns: [
    { name: "work-report-claim-verification-vs-source-databases", exitCode: readNum("claim-verification.exit"),
      durationMs: readNum("claim-verification.duration"), commandHash: hashText("node claim-verifier.mjs"),
      outputHash: H.claim, provenance: prov("ci", "ci-test-runner", claim.observedAt, H.claim) },
    { name: "claim-verifier-mutation-negative-control", exitCode: readNum("negative-control.exit"),
      durationMs: readNum("negative-control.duration"), commandHash: hashText("node negative-control.mjs"),
      outputHash: H.negative, provenance: prov("ci", "ci-test-runner", negative.observedAt, H.negative) },
  ],
  optimization: { regressionGuardPassed: regression.regressionGuardPassed, evidenceHash: H.regression,
    provenance: prov("monitor", "optimization-regression-monitor", regression.observedAt, H.regression) },
  requirements: goal.requirements.map(r => ({ id: r.id, satisfied: r.satisfied && r.allEvidenceReproducible,
    evidenceHashes: r.evidenceHashes })),
  goalAttestation: { provenance: prov("monitor", "acceptance-monitor", goal.observedAt, H.goal) },
};

const runRes = await fetch(`${AX}/api/verification/runs`, { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify(submission) });
const decision = await runRes.json();
writeFileSync(here("loop-run-decision.json"), JSON.stringify(decision, null, 2) + "\n");
console.log(`run HTTP ${runRes.status} -> ${decision.status} ${decision.passedInstitutions}/6  ${decision.runId}`);
if (decision.status !== "approved") {
  console.error(JSON.stringify(decision.results?.filter(r => !r.passed), null, 2));
  process.exit(1);
}

// Map each pending action to evidence that genuinely appears in that institution's refs.
const loop = await (await fetch(`${AX}/api/verification/loops/${LOOP}`)).json();
const L = loop.loop || loop;
const refsByInstitution = Object.fromEntries(decision.results.map(r => [r.institution, r.evidenceRefs]));
const criteria = L.actions.filter(a => a.status === "pending").map(a => ({
  actionId: a.id,
  evidenceHashes: [refsByInstitution[a.institution]?.[0]].filter(Boolean),
}));
console.log("criteria:", JSON.stringify(criteria));

const attRes = await fetch(`${AX}/api/verification/loops/${LOOP}/attempts`, { method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ actorId: ACTOR, runId: decision.runId, criteria }) });
const attempt = await attRes.json();
writeFileSync(here("loop-attempt.json"), JSON.stringify({ httpStatus: attRes.status, attempt }, null, 2) + "\n");
console.log(`attempt HTTP ${attRes.status}`);
console.log(JSON.stringify(attempt, null, 2));
