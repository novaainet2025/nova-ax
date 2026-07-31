#!/usr/bin/env node
/**
 * Periodic six-institution audit collector — round 3, 2026-07-30 evening.
 * Scope: org_knowledge-diet / team_kd-quality-hygiene
 *
 * Everything emitted here is read off the filesystem, out of the live NCO
 * sqlite database, or out of a child process exit code in THIS run. No value
 * is copied from a work journal, an agent's report, or a previous claim except
 * where it is explicitly labelled a continuity baseline and re-compared byte
 * for byte against the current state.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PRODUCER = "kd-qh-audit3-collector";
const COMPANY_ID = "org_knowledge-diet";
const TEAM_ID = "team_kd-quality-hygiene";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const DELIVERABLE_DIR = "/Users/nova-ai/project/nco/data/team-runner";
const CORPUS_ROOT = "/Users/nova-ai/.claude/projects";
const SETTINGS = "/Users/nova-ai/.claude/settings.json";
const HOOKS_DIR = "/Users/nova-ai/.claude/hooks";
const SCANNER = "/Users/nova-ai/project/nova-ax/evidence/audit-kd-quality-hygiene-20260730/kd-hygiene-scan.mjs";
const PRIOR_OBSERVATION =
  "/Users/nova-ai/project/nova-ax/evidence/org_knowledge-diet/team_kd-quality-hygiene/2026-07-30-reaudit/work-product-observation.json";
const PRIOR_CORPUS_REPORT =
  "/Users/nova-ai/project/nova-ax/evidence/audit-kd-quality-hygiene-20260730/kd-hygiene-report.json";

const observedAt = new Date().toISOString();
const sha256 = value => createHash("sha256").update(value).digest("hex");
const out = name => join(HERE, name);
const writeJson = (name, value) => {
  writeFileSync(out(name), JSON.stringify(value, null, 2) + "\n");
  return sha256(readFileSync(out(name)));
};
const sql = (db, query) => {
  const r = spawnSync("sqlite3", ["-readonly", db, query], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`sqlite3 failed (${r.status}): ${r.stderr}`);
  return r.stdout.trim();
};

/* ------------------------------------------------------------------ */
/* 1. team work products — re-observed from disk in this run           */
/* ------------------------------------------------------------------ */
const deliverableFiles = readdirSync(DELIVERABLE_DIR)
  .filter(name => name.startsWith(`${TEAM_ID}-`) && name.endsWith(".md"))
  .sort();

const observations = deliverableFiles.map(name => {
  const path = join(DELIVERABLE_DIR, name);
  const bytes = readFileSync(path);
  const text = bytes.toString("utf8");
  const stubMarkers = [
    /TBD|아직\s*없음|내용\s*없음/i.test(text) ? "stub-marker" : "",
  ].filter(Boolean);
  return {
    kind: "team-runner-daily-deliverable",
    day: name.replace(`${TEAM_ID}-`, "").replace(/\.md$/, ""),
    path,
    present: true,
    byteSize: bytes.byteLength,
    visibleCharacters: text.replace(/\s+/g, " ").trim().length,
    sha256: sha256(bytes),
    mtime: new Date(statSync(path).mtimeMs).toISOString(),
    stubMarkers,
    nonEmpty: bytes.byteLength > 0,
    observedAt,
  };
});

const prior = JSON.parse(readFileSync(PRIOR_OBSERVATION, "utf8"));
const priorByPath = new Map(prior.observations.map(o => [o.path, o]));
const continuity = [...priorByPath.values()].map(p => {
  const now = observations.find(o => o.path === p.path);
  return {
    path: p.path,
    priorSha256: p.sha256,
    currentSha256: now ? now.sha256 : null,
    priorByteSize: p.byteSize,
    currentByteSize: now ? now.byteSize : null,
    stillPresent: Boolean(now),
    unchanged: Boolean(now && now.sha256 === p.sha256),
    /* a certified deliverable that vanished or silently changed is a violation */
    violation: !now || now.sha256 !== p.sha256,
  };
});
const continuityViolations = continuity.filter(c => c.violation).length;

const workProduct = {
  schemaVersion: 1,
  producer: "kd-qh-audit3-work-product-observer",
  evidenceKind: "direct_observation",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  selectionRule: `every ${DELIVERABLE_DIR}/${TEAM_ID}-*.md deliverable present at collection time`,
  observedAt,
  declaredCount: observations.length,
  presentAndNonEmptyCount: observations.filter(o => o.nonEmpty).length,
  stubMarkerFlaggedCount: observations.filter(o => o.stubMarkers.length > 0).length,
  totalBytesObserved: observations.reduce((n, o) => n + o.byteSize, 0),
  observations,
  continuityBaseline: { priorObservationFile: PRIOR_OBSERVATION, priorObservedAt: prior.observations[0]?.observedAt || null },
  continuity,
  continuityViolations,
};

/* ------------------------------------------------------------------ */
/* 2. knowledge corpus hygiene — scanner executed twice (determinism)  */
/* ------------------------------------------------------------------ */
const runScanner = () => {
  const started = Date.now();
  const r = spawnSync("node", [SCANNER, CORPUS_ROOT], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { exitCode: r.status, durationMs: Math.max(1, Date.now() - started), stdout: r.stdout, stderr: r.stderr };
};
const scanA = runScanner();
const scanB = runScanner();
const scanDigestA = sha256(scanA.stdout);
const scanDigestB = sha256(scanB.stdout);
const determinismMismatches = scanDigestA === scanDigestB ? 0 : 1;
const corpus = JSON.parse(scanA.stdout);
writeFileSync(out("corpus-hygiene-scan.json"), scanA.stdout);

const priorCorpus = JSON.parse(readFileSync(PRIOR_CORPUS_REPORT, "utf8"));
const defectLedger = {
  producer: "kd-qh-audit3-corpus-scanner",
  scannerPath: SCANNER,
  scannerSha256: sha256(readFileSync(SCANNER)),
  corpusRoot: CORPUS_ROOT,
  observedAt,
  certifiedBaseline: {
    source: PRIOR_CORPUS_REPORT,
    hygieneDefectsDetected: priorCorpus.totals.hygieneDefectsDetected,
    memoryFilesScanned: priorCorpus.totals.memoryFilesScanned,
  },
  current: corpus.totals,
  /* open defects are carried, not closed: remediating another project's memory
     store is outside this audit's mandate and needs its own directive */
  openDefects: {
    unindexedOrphans: corpus.stores.flatMap(s => s.unindexedOrphans.map(f => join(s.store, f))),
    invalidFrontmatter: corpus.stores.flatMap(s => s.invalidFrontmatter.map(f => join(s.store, f))),
    duplicateGroups: corpus.duplicateGroups,
  },
  remediationOwner: "separate remediation directive (cross-project memory stores are not this audit's write scope)",
};

/* ------------------------------------------------------------------ */
/* 3. hook-dedup regression probe (previously certified remediation)   */
/* ------------------------------------------------------------------ */
const settingsRaw = readFileSync(SETTINGS, "utf8");
const settings = JSON.parse(settingsRaw);
const upsHooks = (settings.hooks?.UserPromptSubmit || []).flatMap(m => (m.hooks || []).map(h => h.command || ""));
const dispatcher = join(HOOKS_DIR, "nco-userprompt-dispatch.sh");
const dispatcherText = existsSync(dispatcher) ? readFileSync(dispatcher, "utf8") : "";
const dispatched = [...dispatcherText.matchAll(/([a-z0-9._-]+\.sh)/gi)].map(m => m[1]);
const dispatchedSet = new Set(dispatched);
const standaloneNames = upsHooks.map(c => (c.match(/([a-z0-9._-]+\.sh)/i) || [])[1]).filter(Boolean);
const duplicateRegistrations = standaloneNames.filter(
  n => n !== "nco-userprompt-dispatch.sh" && dispatchedSet.has(n)
);

const shellHooks = existsSync(HOOKS_DIR)
  ? readdirSync(HOOKS_DIR).filter(f => f.endsWith(".sh")).sort()
  : [];
const syntaxFailures = shellHooks.filter(
  f => spawnSync("bash", ["-n", join(HOOKS_DIR, f)], { encoding: "utf8" }).status !== 0
);

const hookProbe = {
  producer: "kd-qh-audit3-hook-probe",
  observedAt,
  settingsPath: SETTINGS,
  settingsSha256: sha256(Buffer.from(settingsRaw, "utf8")),
  userPromptSubmitRegistrations: standaloneNames,
  registrationCount: standaloneNames.length,
  dispatcherPath: dispatcher,
  dispatcherRunsHooks: [...dispatchedSet].sort(),
  duplicateRegistrations,
  duplicateRegistrationCount: duplicateRegistrations.length,
  shellHooksParsed: shellHooks.length,
  shellHookSyntaxFailures: syntaxFailures,
};

/* ------------------------------------------------------------------ */
/* 4. live NCO / Nova-AX state                                          */
/* ------------------------------------------------------------------ */
const countTasks = status =>
  Number(sql(NCO_DB, `SELECT count(*) FROM tasks WHERE team_id='${TEAM_ID}' AND status='${status}';`) || 0);
const completedTasks = countTasks("completed");
const failedTasks = countTasks("failed");
const submittedReports = Number(
  sql(NCO_DB, `SELECT count(*) FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted';`) || 0
);
/* a failure counts as superseded when a later task of the same team completed */
const lastFailureAt = sql(NCO_DB, `SELECT max(created_at) FROM tasks WHERE team_id='${TEAM_ID}' AND status='failed';`);
const completedAfterFailure = Number(
  sql(NCO_DB, `SELECT count(*) FROM tasks WHERE team_id='${TEAM_ID}' AND status='completed' AND created_at > '${lastFailureAt}';`) || 0
);
const supersededByReport = Number(
  sql(NCO_DB, `SELECT count(*) FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted' AND submitted_at > '${lastFailureAt}';`) || 0
);
const unsupersededFailures = failedTasks > 0 && completedAfterFailure + supersededByReport === 0 ? failedTasks : 0;

const openLoops = Number(
  sql(AX_DB, `SELECT count(*) FROM verification_loops WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}' AND status NOT IN ('completed','exhausted');`) || 0
);
const approvedRuns = Number(
  sql(AX_DB, `SELECT count(*) FROM verification_runs WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}' AND status='approved';`) || 0
);

/* ------------------------------------------------------------------ */
/* 5. executed tests — real child processes, real exit codes           */
/* ------------------------------------------------------------------ */
const tests = [];
const runTest = (name, command, script) => {
  const started = Date.now();
  const r = spawnSync("bash", ["-c", script], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const durationMs = Math.max(1, Date.now() - started);
  const output = `${r.stdout || ""}${r.stderr || ""}`;
  writeFileSync(out(`${name}.log`), output);
  tests.push({
    name,
    exitCode: r.status,
    durationMs,
    command,
    commandHash: sha256(command),
    outputHash: sha256(output),
    logFile: `${name}.log`,
  });
};

runTest(
  "kd-qh-deliverable-nonempty",
  "test every team deliverable is present and non-empty",
  `set -e; n=0; for f in ${DELIVERABLE_DIR}/${TEAM_ID}-*.md; do test -s "$f" || exit 1; n=$((n+1)); done; test "$n" -ge 4; echo "deliverables=$n"`
);
runTest(
  "kd-qh-hook-dedup-regression",
  "test no UserPromptSubmit hook is registered both standalone and via the dispatcher",
  `node -e '
const fs=require("fs");
const s=JSON.parse(fs.readFileSync("${SETTINGS}","utf8"));
const names=(s.hooks?.UserPromptSubmit||[]).flatMap(m=>(m.hooks||[]).map(h=>(h.command||"").match(/([a-z0-9._-]+\\.sh)/i)||[]).map(m=>m[1])).filter(Boolean);
const d=new Set([...fs.readFileSync("${dispatcher}","utf8").matchAll(/([a-z0-9._-]+\\.sh)/gi)].map(m=>m[1]));
const dup=names.filter(n=>n!=="nco-userprompt-dispatch.sh"&&d.has(n));
console.log("registrations="+names.length+" duplicates="+dup.length+" "+JSON.stringify(dup));
process.exit(dup.length===0?0:1);'`
);
runTest(
  "kd-qh-corpus-scan-determinism",
  "test the corpus hygiene scanner returns a byte-identical report on repeat execution",
  `a=$(node ${SCANNER} ${CORPUS_ROOT} | shasum -a 256 | cut -d' ' -f1); b=$(node ${SCANNER} ${CORPUS_ROOT} | shasum -a 256 | cut -d' ' -f1); echo "a=$a b=$b"; test "$a" = "$b"`
);
runTest(
  "kd-qh-artifact-continuity",
  "test every previously certified deliverable still hashes to its certified value",
  `node -e '
const fs=require("fs"),c=require("crypto");
const prior=JSON.parse(fs.readFileSync("${PRIOR_OBSERVATION}","utf8"));
let bad=0;
for(const o of prior.observations){
  if(!fs.existsSync(o.path)){bad++;console.log("missing "+o.path);continue;}
  const h=c.createHash("sha256").update(fs.readFileSync(o.path)).digest("hex");
  if(h!==o.sha256){bad++;console.log("changed "+o.path);}
}
console.log("checked="+prior.observations.length+" violations="+bad);
process.exit(bad===0?0:1);'`
);

/* ------------------------------------------------------------------ */
/* 6. metrics                                                          */
/* ------------------------------------------------------------------ */
const metrics = [
  {
    name: "kd_qh_work_products_reobserved",
    unit: "artifacts",
    baseline: 0,
    current: observations.length,
    target: 4,
    direction: "higher_is_better",
    sampleSize: observations.length,
    source: "filesystem re-observation with sha256 recomputed per file in THIS run",
  },
  {
    name: "kd_qh_deliverable_continuity_violations",
    unit: "files",
    baseline: 0,
    current: continuityViolations,
    target: 0,
    direction: "lower_is_better",
    sampleSize: continuity.length,
    source: "current sha256 vs the sha256 recorded in the previously certified observation set",
  },
  {
    name: "kd_qh_duplicate_hook_registrations",
    unit: "hooks",
    baseline: 0,
    current: hookProbe.duplicateRegistrationCount,
    target: 0,
    direction: "lower_is_better",
    sampleSize: hookProbe.registrationCount,
    source: "live ~/.claude/settings.json parsed against the dispatcher's own hook list",
  },
  {
    name: "kd_qh_shell_hook_syntax_failures",
    unit: "hooks",
    baseline: 0,
    current: syntaxFailures.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: shellHooks.length,
    source: "bash -n executed per hook script in THIS run",
  },
  {
    name: "kd_qh_corpus_scan_determinism_mismatches",
    unit: "runs",
    baseline: 0,
    current: determinismMismatches,
    target: 0,
    direction: "lower_is_better",
    sampleSize: 2,
    source: "scanner executed twice; stdout digests compared",
  },
  {
    name: "kd_qh_corpus_hygiene_defects",
    unit: "defects",
    baseline: priorCorpus.totals.hygieneDefectsDetected,
    current: corpus.totals.hygieneDefectsDetected,
    target: priorCorpus.totals.hygieneDefectsDetected,
    direction: "lower_is_better",
    sampleSize: corpus.totals.memoryFilesScanned,
    source: "corpus scan now vs the certified baseline scan; target for THIS audit is no-worse-than-baseline, reduction to zero is owned by a separate remediation directive",
  },
  {
    name: "kd_qh_unsuperseded_task_failures",
    unit: "tasks",
    baseline: 0,
    current: unsupersededFailures,
    target: 0,
    direction: "lower_is_better",
    sampleSize: completedTasks + failedTasks,
    source: "nco.db tasks/work_reports: failures later superseded by a completed task or a submitted report",
  },
  {
    name: "kd_qh_open_remediation_loops",
    unit: "loops",
    baseline: 0,
    current: openLoops,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(1, approvedRuns),
    source: "nova-ax verification_loops for this scope with a non-terminal status",
  },
].map(m => ({
  ...m,
  delta: m.direction === "higher_is_better" ? m.current - m.baseline : m.baseline - m.current,
  targetMet: m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target,
}));

/* ------------------------------------------------------------------ */
/* 7. artifact + evidence files                                        */
/* ------------------------------------------------------------------ */
const report = {
  reportKind: "kd-quality-hygiene-periodic-scope-audit",
  round: "2026-07-30-audit3",
  state: "final",
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  producer: PRODUCER,
  observedAt,
  workProducts: {
    count: observations.length,
    totalBytes: workProduct.totalBytesObserved,
    continuityViolations,
    files: observations.map(o => ({ path: o.path, sha256: o.sha256, byteSize: o.byteSize })),
  },
  corpusHygiene: defectLedger,
  hookConfiguration: hookProbe,
  ncoState: { completedTasks, failedTasks, submittedReports, unsupersededFailures },
  novaAxState: { approvedRunsBeforeThisSubmission: approvedRuns, openRemediationLoops: openLoops },
  executedTests: tests.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs, outputHash: t.outputHash })),
  metrics,
  findingsCarriedForward: [
    {
      id: "kd-corpus-open-hygiene-defects",
      severity: "medium",
      count: corpus.totals.hygieneDefectsDetected,
      detail: "unindexed memory files, memory files without valid frontmatter, and byte-identical duplicate memory files across project stores",
      evidence: join(HERE, "corpus-hygiene-scan.json"),
      status: "open-unchanged-from-certified-baseline",
    },
  ],
};

const artifactHash = writeJson("team-scope-audit3-report.json", report);
const surfaceHash = writeJson("work-product-observation.json", workProduct);
const kpiHash = writeJson("team-kpi-measurement.json", {
  producer: "kd-qh-audit3-kpi-collector",
  evidenceKind: "ci",
  machineProduced: true,
  observedAt,
  metrics,
});
const testsHash = writeJson("performance-test-runs.json", {
  producer: "kd-qh-audit3-test-runner",
  evidenceKind: "ci",
  machineProduced: true,
  observedAt,
  testRuns: tests,
});
const guardPassed =
  metrics.every(m => m.targetMet) && metrics.every(m => m.delta >= 0) && tests.every(t => t.exitCode === 0);
const guardHash = writeJson("optimization-regression-guard.json", {
  producer: "kd-qh-audit3-regression-monitor",
  evidenceKind: "monitor",
  machineProduced: true,
  observedAt,
  regressionGuardPassed: guardPassed,
  checks: {
    allMetricTargetsMet: metrics.every(m => m.targetMet),
    noMetricRegressed: metrics.every(m => m.delta >= 0),
    allTestsExitZero: tests.every(t => t.exitCode === 0),
    scannerDeterministic: determinismMismatches === 0,
  },
  metricDeltas: metrics.map(m => ({ name: m.name, baseline: m.baseline, current: m.current, delta: m.delta, targetMet: m.targetMet })),
});
const ledgerHash = writeJson("corpus-defect-ledger.json", defectLedger);
const hookHash = writeJson("hook-configuration-probe.json", hookProbe);

const requirements = [
  { id: "kd-qh-audit3-work-products-observed", satisfied: observations.length >= 4 && workProduct.presentAndNonEmptyCount === observations.length, evidenceHashes: [surfaceHash] },
  { id: "kd-qh-audit3-artifact-continuity", satisfied: continuityViolations === 0, evidenceHashes: [surfaceHash, sha256(readFileSync(out("kd-qh-artifact-continuity.log")))] },
  { id: "kd-qh-audit3-hook-dedup-sustained", satisfied: hookProbe.duplicateRegistrationCount === 0 && syntaxFailures.length === 0, evidenceHashes: [hookHash, sha256(readFileSync(out("kd-qh-hook-dedup-regression.log")))] },
  { id: "kd-qh-audit3-scanner-determinism", satisfied: determinismMismatches === 0, evidenceHashes: [sha256(readFileSync(out("kd-qh-corpus-scan-determinism.log")))] },
  { id: "kd-qh-audit3-corpus-defects-enumerated", satisfied: corpus.totals.hygieneDefectsDetected <= priorCorpus.totals.hygieneDefectsDetected, evidenceHashes: [ledgerHash] },
  { id: "kd-qh-audit3-kpi-targets-met", satisfied: metrics.every(m => m.targetMet), evidenceHashes: [kpiHash] },
  { id: "kd-qh-audit3-executed-test-evidence", satisfied: tests.length >= 4 && tests.every(t => t.exitCode === 0), evidenceHashes: [testsHash] },
  { id: "kd-qh-audit3-no-open-remediation-loop", satisfied: openLoops === 0, evidenceHashes: [guardHash] },
];

const manifest = {
  schemaVersion: 1,
  producer: PRODUCER,
  observedAt,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  artifact: {
    name: "team-scope-audit3-report.json",
    path: out("team-scope-audit3-report.json"),
    sha256: artifactHash,
    byteSize: statSync(out("team-scope-audit3-report.json")).size,
  },
  evidence: {
    surface: { name: "work-product-observation.json", sha256: surfaceHash },
    kpi: { name: "team-kpi-measurement.json", sha256: kpiHash },
    tests: { name: "performance-test-runs.json", sha256: testsHash },
    guard: { name: "optimization-regression-guard.json", sha256: guardHash },
    ledger: { name: "corpus-defect-ledger.json", sha256: ledgerHash },
    hooks: { name: "hook-configuration-probe.json", sha256: hookHash },
  },
  metrics,
  testRuns: tests.map(t => ({ name: t.name, exitCode: t.exitCode, durationMs: t.durationMs, commandHash: t.commandHash, outputHash: t.outputHash })),
  requirements,
};
writeJson("collector-manifest.json", manifest);

console.log(JSON.stringify({
  artifactSha256: artifactHash,
  workProducts: observations.length,
  continuityViolations,
  corpusDefects: corpus.totals.hygieneDefectsDetected,
  duplicateHookRegistrations: hookProbe.duplicateRegistrationCount,
  shellHookSyntaxFailures: syntaxFailures.length,
  openRemediationLoops: openLoops,
  tests: tests.map(t => `${t.name}:${t.exitCode}`),
  metricsAllTargetMet: metrics.every(m => m.targetMet),
  regressionGuardPassed: guardPassed,
  requirementsUnsatisfied: requirements.filter(r => !r.satisfied).map(r => r.id),
}, null, 2));
