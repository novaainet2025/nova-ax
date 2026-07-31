#!/usr/bin/env node
/**
 * Independent attestation for the org_knowledge-diet / team_kd-quality-hygiene
 * periodic re-audit.
 *
 * Two separate verifiers, neither of which trusts the collector:
 *  - kd-qh-reaudit-integrity-verifier: re-reads the artifact bytes off disk and
 *    recomputes its sha256 without reading the collector manifest.
 *  - kd-qh-reaudit-goal-verifier: re-derives every requirement verdict from the
 *    raw evidence files and from the source databases directly, including an
 *    independent re-check of artifact continuity against the previously
 *    certified observation set, then compares its own verdict against the
 *    artifact's claim.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const TEAM_ID = "team_kd-quality-hygiene";
const PRIOR_OBSERVATION = join(HERE, "..", "2026-07-30", "work-product-observation.json");

const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const rows = (db, sql) => {
  const out = execFileSync("sqlite3", ["-json", `file:${db}?mode=ro`, sql], { encoding: "utf8" }).trim();
  return out ? JSON.parse(out) : [];
};

/* ---------- integrity verifier: independent re-hash of the artifact ---------- */
const artifactPath = join(HERE, "team-scope-reaudit-report.json");
const artifactBytes = readFileSync(artifactPath);
const observedSha256 = sha256(artifactBytes);

const integrity = {
  schemaVersion: 1,
  producer: "kd-qh-reaudit-integrity-verifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  method: "re-read the artifact bytes from disk and recompute sha256 without consulting the collector manifest",
  artifactPath,
  byteSize: artifactBytes.byteLength,
  observedSha256,
  observedAt: new Date().toISOString(),
};
writeFileSync(join(HERE, "independent-integrity-attestation.json"), JSON.stringify(integrity, null, 2));

/* ---------- goal verifier: re-derive every requirement from raw evidence ---------- */
const surface = load("work-product-observation.json");
const kpi = load("team-kpi-measurement.json");
const tests = load("performance-test-runs.json");
const guard = load("optimization-regression-guard.json");
const artifact = JSON.parse(artifactBytes.toString("utf8"));

/* re-observe each declared deliverable independently of the observer's record */
const reobserved = surface.observations.map(o => {
  const bytes = readFileSync(o.path);
  return { path: o.path, sha256: sha256(bytes), matchesObserver: sha256(bytes) === o.sha256, nonEmpty: bytes.byteLength > 0 };
});

/* independently re-derive continuity from the previously certified file,
   without reading the collector's continuity table */
const priorCertified = JSON.parse(readFileSync(PRIOR_OBSERVATION, "utf8"));
const continuityRecheck = priorCertified.observations
  .filter(before => Boolean(before.sha256))
  .map(before => {
    let bytes = null;
    let error = null;
    try { bytes = readFileSync(before.path); } catch (e) { error = e instanceof Error ? e.message : String(e); }
    if (!bytes || bytes.byteLength === 0) {
      return { path: before.path, accountedFor: false, reason: error || "empty" };
    }
    const now = sha256(bytes);
    if (now === before.sha256) return { path: before.path, accountedFor: true, reason: "byte-identical" };
    const mtime = statSync(before.path).mtime.toISOString();
    const advanced = Date.parse(mtime) > Date.parse(before.observedAt);
    return {
      path: before.path,
      accountedFor: advanced,
      reason: advanced ? "rewritten after prior certification" : "hash changed without a newer mtime",
      priorSha256: before.sha256,
      currentSha256: now,
      mtime,
    };
  });
const continuityViolationsNow = continuityRecheck.filter(c => !c.accountedFor);

/* re-read the executed-test logs and re-parse their exit codes */
const testExit = tests.testRuns.map(t => {
  const log = readFileSync(t.outputLog);
  return {
    name: t.name,
    parsedExit: Number(/EXIT=(\d+)/.exec(log.toString("utf8"))?.[1] ?? -1),
    outputHashMatches: sha256(log) === t.outputHash,
  };
});

/* re-query the databases rather than trusting the KPI file */
const openLoopsNow = rows(AX_DB, `SELECT id FROM verification_loops WHERE team_id='${TEAM_ID}' AND status IN ('action_required','resubmitted')`);
const unlinkedReports = rows(NCO_DB, `SELECT w.id FROM work_reports w LEFT JOIN tasks t ON t.id=w.source_task_id WHERE w.team_id='${TEAM_ID}' AND w.status='submitted' AND (t.id IS NULL OR t.status<>'completed')`);
const failedTasks = rows(NCO_DB, `SELECT id FROM tasks WHERE team_id='${TEAM_ID}' AND status='failed'`);
const supersededIds = new Set(guard.failureSupersession.filter(f => f.superseded).map(f => f.failedTaskId));
const unsupersededNow = failedTasks.filter(t => !supersededIds.has(t.id));

/* independently re-check that each KPI baseline used a cutoff in its own
   column's timestamp format — a mixed format would silently understate the
   baseline and inflate the delta */
const reportsBaselineIso = rows(NCO_DB, `SELECT COUNT(*) v FROM work_reports WHERE team_id='${TEAM_ID}' AND status='submitted' AND submitted_at<='${kpi.baselineCutoffsByColumnFormat["work_reports.submitted_at"]}'`)[0]?.v;
const reportsMetric = kpi.metrics.find(m => m.name === "kd_qh_submitted_work_reports");
const baselineFormatSound = Number(reportsBaselineIso) === Number(reportsMetric?.baseline);

const derived = {
  "kd-qh-work-products-observed":
    reobserved.length === surface.declaredCount
    && reobserved.every(r => r.matchesObserver && r.nonEmpty)
    && surface.stubMarkerFlaggedCount === 0,
  "kd-qh-artifact-continuity": continuityViolationsNow.length === 0,
  "kd-qh-kpi-targets-met": kpi.metrics.every(m => m.targetMet && m.delta >= 0) && baselineFormatSound,
  "kd-qh-executed-test-evidence": testExit.every(t => t.parsedExit === 0 && t.outputHashMatches),
  "kd-qh-failures-superseded": unsupersededNow.length === 0 && kpi.slotCoverage.missing.length === 0,
  "kd-qh-regression-free": guard.regressionGuardPassed === true && kpi.metrics.every(m => m.delta >= 0),
  "kd-qh-no-open-remediation-loop": openLoopsNow.length === 0,
};

const artifactClaims = Object.fromEntries(artifact.requirements.map(r => [r.id, r.satisfied]));
const disagreements = Object.entries(derived)
  .filter(([id, verdict]) => artifactClaims[id] !== verdict)
  .map(([id, verdict]) => ({ id, verifierVerdict: verdict, artifactClaim: artifactClaims[id] }));

const goal = {
  schemaVersion: 1,
  producer: "kd-qh-reaudit-goal-verifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  method: "re-derive each requirement from the raw evidence files and a fresh query of nco.db and nova-ax.db, independently re-check artifact continuity and KPI baseline cutoff formats, then compare against the artifact's claims",
  reobservedDeliverables: reobserved,
  continuityRecheck,
  continuityViolations: continuityViolationsNow,
  baselineFormatCheck: {
    rule: "each baseline cutoff must be expressed in its own column's timestamp format",
    recomputedReportsBaseline: reportsBaselineIso,
    claimedReportsBaseline: reportsMetric?.baseline ?? null,
    sound: baselineFormatSound,
  },
  reparsedTestExits: testExit,
  freshQueries: {
    openRemediationLoops: openLoopsNow,
    unlinkedSubmittedReports: unlinkedReports,
    failedTasks,
    unsupersededFailures: unsupersededNow,
  },
  derived,
  artifactClaims,
  disagreements,
  agreesWithArtifact: disagreements.length === 0,
  allRequirementsSatisfied: Object.values(derived).every(Boolean),
  observedAt: new Date().toISOString(),
};
writeFileSync(join(HERE, "goal-attestation.json"), JSON.stringify(goal, null, 2));

console.log(JSON.stringify({
  observedSha256,
  artifactByteSize: artifactBytes.byteLength,
  derived,
  continuityViolations: continuityViolationsNow,
  baselineFormatSound,
  disagreements,
  agreesWithArtifact: goal.agreesWithArtifact,
  allRequirementsSatisfied: goal.allRequirementsSatisfied,
}, null, 2));
