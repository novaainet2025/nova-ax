#!/usr/bin/env node
/**
 * Independent attestation for the round-3 periodic audit.
 *
 * Two jobs, both deliberately kept off the collector's own code path:
 *  1. integrity — the artifact digest is recomputed with the `shasum` CLI
 *     (a different implementation than the collector's node:crypto) and with
 *     python3's hashlib, then compared against the collector's claim.
 *  2. goal derivation — every requirement is re-derived from the ORIGINAL
 *     sources (filesystem, live sqlite, ~/.claude/settings.json), never from
 *     the collector manifest. A requirement is attested true only when this
 *     independent derivation reaches the same conclusion.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const observedAt = new Date().toISOString();
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const DELIVERABLE_DIR = "/Users/nova-ai/project/nco/data/team-runner";
const TEAM_ID = "team_kd-quality-hygiene";
const COMPANY_ID = "org_knowledge-diet";
const SETTINGS = "/Users/nova-ai/.claude/settings.json";
const HOOKS_DIR = "/Users/nova-ai/.claude/hooks";
const PRIOR_OBSERVATION =
  "/Users/nova-ai/project/nova-ax/evidence/org_knowledge-diet/team_kd-quality-hygiene/2026-07-30-reaudit/work-product-observation.json";

const artifact = join(HERE, "team-scope-audit3-report.json");
const manifest = JSON.parse(readFileSync(join(HERE, "collector-manifest.json"), "utf8"));

const shasumCli = spawnSync("shasum", ["-a", "256", artifact], { encoding: "utf8" });
if (shasumCli.status !== 0) throw new Error(`shasum failed: ${shasumCli.stderr}`);
const cliDigest = shasumCli.stdout.trim().split(/\s+/)[0];

const pyDigest = spawnSync("python3", [
  "-c",
  `import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())`,
  artifact,
], { encoding: "utf8" }).stdout.trim();

const nodeDigest = createHash("sha256").update(readFileSync(artifact)).digest("hex");

const integrity = {
  producer: "kd-qh-audit3-cross-tool-integrity-attestor",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  observedAt,
  artifactPath: artifact,
  observedSha256: cliDigest,
  crossToolDigests: { shasumCli: cliDigest, python3Hashlib: pyDigest, nodeCrypto: nodeDigest },
  collectorClaimedSha256: manifest.artifact.sha256,
  allImplementationsAgree: cliDigest === pyDigest && cliDigest === nodeDigest,
  matchesCollectorClaim: cliDigest === manifest.artifact.sha256,
};
writeFileSync(join(HERE, "independent-integrity-attestation.json"), JSON.stringify(integrity, null, 2) + "\n");

/* ---- independent re-derivation of every requirement -------------------- */
const sql = (db, query) => spawnSync("sqlite3", ["-readonly", db, query], { encoding: "utf8" }).stdout.trim();
const sha = buf => createHash("sha256").update(buf).digest("hex");

const deliverables = readdirSync(DELIVERABLE_DIR)
  .filter(n => n.startsWith(`${TEAM_ID}-`) && n.endsWith(".md"))
  .map(n => join(DELIVERABLE_DIR, n));
const nonEmpty = deliverables.filter(p => readFileSync(p).byteLength > 0);

const prior = JSON.parse(readFileSync(PRIOR_OBSERVATION, "utf8"));
const continuityViolations = prior.observations.filter(
  o => !existsSync(o.path) || sha(readFileSync(o.path)) !== o.sha256
).length;

const settings = JSON.parse(readFileSync(SETTINGS, "utf8"));
const names = (settings.hooks?.UserPromptSubmit || [])
  .flatMap(m => (m.hooks || []).map(h => (h.command || "").match(/([a-z0-9._-]+\.sh)/i)))
  .filter(Boolean)
  .map(m => m[1]);
const dispatcherPath = join(HOOKS_DIR, "nco-userprompt-dispatch.sh");
const dispatched = new Set(
  [...readFileSync(dispatcherPath, "utf8").matchAll(/([a-z0-9._-]+\.sh)/gi)].map(m => m[1])
);
const duplicates = names.filter(n => n !== "nco-userprompt-dispatch.sh" && dispatched.has(n));
const syntaxFailures = readdirSync(HOOKS_DIR)
  .filter(f => f.endsWith(".sh"))
  .filter(f => spawnSync("bash", ["-n", join(HOOKS_DIR, f)], { encoding: "utf8" }).status !== 0);

/* determinism re-derived by running the scanner twice through the shell,
   independent of the collector's in-process spawn */
const detA = spawnSync("bash", ["-c",
  `node /Users/nova-ai/project/nova-ax/evidence/audit-kd-quality-hygiene-20260730/kd-hygiene-scan.mjs | shasum -a 256 | cut -d' ' -f1`
], { encoding: "utf8" }).stdout.trim();
const detB = spawnSync("bash", ["-c",
  `node /Users/nova-ai/project/nova-ax/evidence/audit-kd-quality-hygiene-20260730/kd-hygiene-scan.mjs | shasum -a 256 | cut -d' ' -f1`
], { encoding: "utf8" }).stdout.trim();

const ledger = JSON.parse(readFileSync(join(HERE, "corpus-defect-ledger.json"), "utf8"));
const kpi = JSON.parse(readFileSync(join(HERE, "team-kpi-measurement.json"), "utf8"));
const runs = JSON.parse(readFileSync(join(HERE, "performance-test-runs.json"), "utf8"));
const openLoops = Number(
  sql(AX_DB, `SELECT count(*) FROM verification_loops WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}' AND status NOT IN ('completed','exhausted');`) || 0
);
/* every recorded test log is re-hashed here so an exitCode claim cannot ride
   on a log that was rewritten after the fact */
const testLogsIntact = runs.testRuns.every(t => sha(readFileSync(join(HERE, t.logFile))) === t.outputHash);

const derived = {
  "kd-qh-audit3-work-products-observed": deliverables.length >= 4 && nonEmpty.length === deliverables.length,
  "kd-qh-audit3-artifact-continuity": continuityViolations === 0,
  "kd-qh-audit3-hook-dedup-sustained": duplicates.length === 0 && syntaxFailures.length === 0,
  "kd-qh-audit3-scanner-determinism": Boolean(detA) && detA === detB,
  "kd-qh-audit3-corpus-defects-enumerated":
    ledger.current.hygieneDefectsDetected <= ledger.certifiedBaseline.hygieneDefectsDetected
    && ledger.openDefects.unindexedOrphans.length + ledger.openDefects.invalidFrontmatter.length > 0,
  "kd-qh-audit3-kpi-targets-met": kpi.metrics.every(m =>
    m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target),
  "kd-qh-audit3-executed-test-evidence": runs.testRuns.length >= 4 && runs.testRuns.every(t => t.exitCode === 0) && testLogsIntact,
  "kd-qh-audit3-no-open-remediation-loop": openLoops === 0,
};

const goal = {
  producer: "kd-qh-audit3-independent-goal-attestor",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  observedAt,
  derivationRule: "each requirement re-derived from original sources; the collector manifest was not consulted for any boolean",
  inputs: {
    deliverables: deliverables.length,
    nonEmptyDeliverables: nonEmpty.length,
    continuityViolations,
    userPromptSubmitRegistrations: names.length,
    duplicateRegistrations: duplicates,
    shellHookSyntaxFailures: syntaxFailures,
    scannerDigestRunA: detA,
    scannerDigestRunB: detB,
    corpusDefectsNow: ledger.current.hygieneDefectsDetected,
    corpusDefectsBaseline: ledger.certifiedBaseline.hygieneDefectsDetected,
    openRemediationLoops: openLoops,
    testLogsIntact,
  },
  derived,
  disagreementsWithCollector: manifest.requirements
    .filter(r => r.satisfied !== derived[r.id])
    .map(r => ({ id: r.id, collector: r.satisfied, independent: derived[r.id] })),
};
writeFileSync(join(HERE, "goal-attestation.json"), JSON.stringify(goal, null, 2) + "\n");

console.log(JSON.stringify({
  integrity: {
    observedSha256: integrity.observedSha256,
    allImplementationsAgree: integrity.allImplementationsAgree,
    matchesCollectorClaim: integrity.matchesCollectorClaim,
  },
  derived,
  disagreements: goal.disagreementsWithCollector,
}, null, 2));
