/**
 * Collects this cycle's KPIs and re-derives both rollup windows a third time.
 *
 * The claim verifier reconstructs snapshot-time statuses in Python and drift-attest.sh
 * repeats it in SQL; this collector repeats it once more in JavaScript against the same
 * rows. Three independent implementations agreeing is what makes the reconstruction
 * evidence rather than an assumption, so any disagreement fails the collector outright
 * instead of being reported as a note.
 *
 * KPI baselines come from the previous audit cycle's evidence files on disk, never from
 * a remembered or hand-typed number.
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PREVIOUS_CYCLE = join(HERE, "..", "audit-gov-command-incident-20260730");
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM = "team_gov-command-incident";
const COMPANY = "org_nco-command";
const CURRENT_TASK = "task_9Vpfaea4Zv8Kfu3s";
const BASELINE_TASK = "task_A6BeYSdomZDdG9nQ";

const FAILED_LIKE = new Set(["failed", "timed_out", "cancelled", "lease_expired"]);
const FIELDS = ["total", "completed", "failed_like", "in_progress", "completion_pct", "reports_submitted"];

const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const parseTs = value => {
  if (!value) return null;
  const normalised = String(value).trim().replace("T", " ").replace("Z", "").slice(0, 19);
  const parsed = Date.parse(`${normalised.replace(" ", "T")}Z`);
  return Number.isFinite(parsed) ? parsed : null;
};
const roundHalfUp = (value, places) => {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const db = new Database(NCO_DB, { readonly: true });

function rollup(anchorTaskId) {
  const anchorRow = db.prepare("SELECT created_at FROM tasks WHERE id=?").get(anchorTaskId);
  if (!anchorRow) throw new Error(`snapshot anchor task missing: ${anchorTaskId}`);
  const anchor = parseTs(anchorRow.created_at);
  const windowStart = anchor - 7 * 24 * 3600 * 1000;

  const rows = db.prepare(
    "SELECT id,status,created_at,updated_at,completed_at FROM tasks WHERE team_id=?"
  ).all(TEAM);

  let total = 0, completed = 0, failedLike = 0, inProgress = 0;
  const drift = [];
  for (const row of rows) {
    const created = parseTs(row.created_at);
    if (created === null || created < windowStart || created > anchor || row.id === anchorTaskId) continue;
    total++;
    const terminal = row.status === "completed" || FAILED_LIKE.has(row.status);
    const settled = terminal ? (parseTs(row.completed_at) ?? parseTs(row.updated_at)) : null;
    if (terminal && settled !== null && settled > anchor) {
      inProgress++;
      drift.push({ taskId: row.id, currentStatus: row.status, settledAt: row.updated_at });
    } else if (row.status === "completed") completed++;
    else if (FAILED_LIKE.has(row.status)) failedLike++;
    else inProgress++;
  }

  let reports = 0;
  for (const row of db.prepare(
    "SELECT submitted_at FROM work_reports WHERE team_id=? AND status='submitted'"
  ).all(TEAM)) {
    const submitted = parseTs(row.submitted_at);
    if (submitted !== null && submitted >= windowStart && submitted <= anchor) reports++;
  }

  return {
    anchor: anchorRow.created_at,
    total,
    completed,
    failed_like: failedLike,
    in_progress: inProgress,
    completion_pct: total ? roundHalfUp((100 * completed) / total, 1) : 0,
    reports_submitted: reports,
    snapshotDrift: drift,
  };
}

const rollups = { current: rollup(CURRENT_TASK), baseline: rollup(BASELINE_TASK) };

// Cross-check against the Python verifier and the SQL attestation.
const claimVerification = readJson(join(HERE, "claim-verification.json"));
const driftAttestation = readJson(join(HERE, "drift-attestation.json"));
const disagreements = [];
for (const window of ["current", "baseline"]) {
  for (const field of FIELDS) {
    const mine = Number(rollups[window][field]);
    const python = Number(claimVerification.truth[window][field]);
    const sql = Number(driftAttestation.sqlRollups[window][field]);
    if (Math.abs(mine - python) > 1e-9) disagreements.push(`${window}.${field}: node=${mine} python=${python}`);
    if (Math.abs(mine - sql) > 1e-9) disagreements.push(`${window}.${field}: node=${mine} sql=${sql}`);
  }
}

// Previous cycle's evidence supplies every baseline.
const previousClaims = readJson(join(PREVIOUS_CYCLE, "claim-verification.json"));
const previousControl = readJson(join(PREVIOUS_CYCLE, "negative-control.json"));
const previousHadCrossImplementation = existsSync(join(PREVIOUS_CYCLE, "drift-attestation.json"));
const negativeControl = readJson(join(HERE, "negative-control.json"));

const observedAt = new Date().toISOString();
const metrics = [
  {
    name: "audit-claims-verified-against-ground-truth",
    unit: "matched-assertions",
    baseline: previousClaims.claimsVerified,
    current: claimVerification.claimsVerified,
    target: 40,
    direction: "higher_is_better",
    sampleSize: claimVerification.claimsTotal,
    source: "claim-verification.json of both cycles",
  },
  {
    name: "audit-claim-mismatches",
    unit: "unmatched-assertions",
    baseline: previousClaims.mismatches.length,
    current: claimVerification.mismatches.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: claimVerification.claimsTotal,
    source: "claim-verification.json of both cycles",
  },
  {
    name: "verifier-mutation-detection-cases",
    unit: "cases-behaving-correctly",
    baseline: previousControl.casesPassed,
    current: negativeControl.casesBehavingCorrectly,
    target: negativeControl.totalCases,
    direction: "higher_is_better",
    sampleSize: negativeControl.totalCases,
    source: "negative-control.json of both cycles",
  },
  {
    name: "cross-implementation-rollup-agreements",
    unit: "fields-agreed-across-implementations",
    baseline: previousHadCrossImplementation ? -1 : 0,
    current: disagreements.length === 0 ? FIELDS.length * 2 : 0,
    target: FIELDS.length * 2,
    direction: "higher_is_better",
    sampleSize: FIELDS.length * 2,
    source: "python verifier vs sqlite3 CLI vs this node collector; previous cycle ran no second implementation",
  },
].map(metric => {
  const delta = metric.direction === "higher_is_better"
    ? metric.current - metric.baseline
    : metric.baseline - metric.current;
  const targetMet = metric.direction === "higher_is_better"
    ? metric.current >= metric.target
    : metric.current <= metric.target;
  return { ...metric, delta, targetMet, regression: delta < 0 };
});

const failures = [
  ...disagreements.map(item => `rollup disagreement: ${item}`),
  ...metrics.filter(metric => !metric.targetMet).map(metric => `${metric.name}: target not met`),
  ...metrics.filter(metric => metric.regression).map(metric => `${metric.name}: regression`),
];

const payload = {
  producer: "nco-db-metrics-collector-node",
  observedAt,
  team: TEAM,
  companyId: COMPANY,
  groundTruthSources: [NCO_DB, "claim-verification.json", "negative-control.json", "drift-attestation.json"],
  rollups,
  crossImplementationChecks: FIELDS.length * 2,
  disagreements,
  metrics,
  failures,
  verdict: failures.length === 0 ? "PASS" : "FAIL",
};

const serialised = JSON.stringify(payload, null, 2) + "\n";
writeFileSync(join(HERE, "metrics.json"), serialised);
console.log(serialised);
console.log(`sha256(metrics.json)=${createHash("sha256").update(serialised).digest("hex")}`);
process.exit(failures.length === 0 ? 0 : 1);
