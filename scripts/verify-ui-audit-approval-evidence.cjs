#!/usr/bin/env node
/**
 * Independent claims-match-ground-truth verifier for the
 * org_ui-inspection / team_ui-audit-approval evidence bundle.
 *
 * Run as a separate process from the collector: it re-reads every primary
 * source itself (Nova-AX SQLite, the browser preflight bundle, the screenshot
 * files) and fails if any figure in the bundle disagrees with what it observes.
 * Exit code 0 only when every check passes.
 *
 * Usage: node scripts/verify-ui-audit-approval-evidence.cjs <bundle.json>
 */
const { createHash } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");

const ROOT = join(__dirname, "..");
const DB = join(ROOT, "db", "nova-ax.db");
const VERIFIER = "nova-ax-ui-audit-approval-accessibility-verifier";
const bundlePath = process.argv[2];
if (!bundlePath) {
  console.error("usage: verify-ui-audit-approval-evidence.cjs <bundle.json>");
  process.exit(2);
}

const sha = (value) => createHash("sha256").update(value).digest("hex");
function sql(query) {
  const out = execFileSync("sqlite3", ["-json", DB, query], { encoding: "utf8" }).trim();
  return out ? JSON.parse(out) : [];
}

const bundleBytes = readFileSync(bundlePath);
const bundle = JSON.parse(bundleBytes.toString("utf8"));
const checks = [];
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  checks.push({ name, ok, actual, expected });
};

// 1) the approved work run really exists in the Nova-AX ledger, as described
const workRows = sql(`
  SELECT id, company_id companyId, team_id teamId, actor_id actorId, status,
         passed_institutions passedInstitutions, evidence_digest evidenceDigest
  FROM verification_runs WHERE id='${bundle.workRun.id}'
`);
check("work_run_row_exists", workRows.length, 1);
const workRow = workRows[0] || {};
check("work_run_status_approved", workRow.status, "approved");
check("work_run_six_of_six", Number(workRow.passedInstitutions), 6);
check("work_run_team_is_independent", workRow.teamId !== bundle.subject.teamId, true);
check("work_run_actor_is_independent", workRow.actorId !== bundle.subject.actorId, true);
check("work_evidence_digest_matches_ledger", bundle.workEvidenceDigest, workRow.evidenceDigest);
check(
  "work_evidence_digest_is_sha256",
  /^[a-f0-9]{64}$/.test(String(bundle.workEvidenceDigest || "")),
  true
);

// 2) approval scope is active in the synchronized registry
const scopeRows = sql(`
  SELECT active FROM verification_scopes
  WHERE company_id='${bundle.subject.companyId}' AND team_id='${bundle.subject.teamId}'
`);
check("approval_scope_active", scopeRows.length === 1 && Number(scopeRows[0].active) === 1, true);
check("bundle_scope_flag_matches", bundle.approvalScopeActive, true);

// 3) the browser preflight bundle is byte-identical to what the bundle claims
const reportBytes = readFileSync(bundle.browserEvidence.reportPath);
check("preflight_report_sha256", sha(reportBytes), bundle.browserEvidence.reportSha256);
check("preflight_report_bytes", reportBytes.length, bundle.browserEvidence.reportByteSize);
const report = JSON.parse(reportBytes.toString("utf8"));
check("preflight_url", report.url, bundle.browserEvidence.url);
check("preflight_step_count", (report.steps || []).length, bundle.browserEvidence.stepCount);

// 4) every screenshot listed is on disk with the listed size and hash
let screenshotMismatches = 0;
for (const shot of bundle.browserEvidence.screenshots) {
  const path = join(bundle.browserEvidence.dir, shot.name);
  try {
    const bytes = readFileSync(path);
    if (statSync(path).size !== shot.byteSize || sha(bytes) !== shot.sha256) screenshotMismatches++;
  } catch {
    screenshotMismatches++;
  }
}
check("screenshot_hash_mismatches", screenshotMismatches, 0);
check("screenshot_count", bundle.browserEvidence.screenshots.length, bundle.derived.screenshotCount);

// 5) recompute the accessibility figures independently of the collector
const contrastRows = [];
const tinyRows = [];
for (const step of report.steps || []) {
  for (const entry of step.contrastWorst || []) contrastRows.push(entry);
  for (const entry of step.tiny || []) tinyRows.push(entry);
}
const uniq = new Map();
for (const row of contrastRows) {
  const key = `${row.text}|${row.color}|${row.fontSize}`;
  const prev = uniq.get(key);
  if (!prev || row.ratio < prev.ratio) uniq.set(key, row);
}
const uniqueRows = [...uniq.values()];
const belowAa = uniqueRows.filter(row => row.ratio < 4.5);
const worst = belowAa.length ? Number(Math.min(...belowAa.map(row => row.ratio)).toFixed(2)) : null;

check("recomputed_unique_contrast_elements", uniqueRows.length, bundle.derived.uniqueContrastElements);
check("recomputed_below_aa_elements", belowAa.length, bundle.derived.belowWcagAaElements);
check("recomputed_worst_ratio", worst, bundle.derived.worstContrastRatio);
check(
  "recomputed_text_under_nine_px",
  uniqueRows.filter(row => row.fontSize < 9).length,
  bundle.derived.textUnderNinePxElements
);
check(
  "recomputed_text_at_or_under_nine_px",
  uniqueRows.filter(row => row.fontSize <= 9).length,
  bundle.derived.textAtOrUnderNinePxElements
);
check("recomputed_tiny_target_instances", tinyRows.length, bundle.derived.tinyTargetInstances);
check(
  "recomputed_keyboard_stops_without_focus_ring",
  Number(report.keyboard?.withoutVisibleFocusRing ?? -1),
  bundle.derived.keyboardStopsWithoutVisibleFocusRing
);
check("recomputed_keyboard_stops", Number(report.keyboard?.stops ?? -1), bundle.derived.keyboardStops);
check("recomputed_console_errors", (report.consoleErrors || []).length, bundle.derived.consoleErrors);

// 6) every prose claim carries a verdict, and each verdict matches observation
const claims = bundle.teamClaimReproduction || [];
check("claim_verdicts_present", claims.length >= 2, true);
let claimVerdictMismatches = 0;
for (const claim of claims) {
  const expected = Number(claim.claimedCount) === Number(claim.observedCount)
    && (claim.claimedWorstRatio === undefined
      || Number(claim.claimedWorstRatio) === Number(claim.observedWorstRatio));
  if (expected !== claim.reproduced) claimVerdictMismatches++;
}
check("claim_verdict_mismatches", claimVerdictMismatches, 0);
check(
  "non_reproduced_claims_disclosed",
  claims.filter(claim => !claim.reproduced).every(claim => typeof claim.note === "string" && claim.note.length > 10),
  true
);

// 7) the bundle carries no self-reported score or work journal
check("no_self_reported_score", Object.prototype.hasOwnProperty.call(bundle, "selfReportedScore"), false);
check("no_work_journal", Object.prototype.hasOwnProperty.call(bundle, "workJournal"), false);

const passed = checks.filter(item => item.ok).length;
const failed = checks.length - passed;
console.log(JSON.stringify({
  verifier: VERIFIER,
  bundlePath,
  bundleSha256: sha(bundleBytes),
  total: checks.length,
  passed,
  failed,
  checks,
}, null, 2));
process.exit(failed === 0 ? 0 : 1);
