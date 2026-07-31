#!/usr/bin/env node
/**
 * Independent claim-reproduction suite — org_nova-ax / team_ax-expert-security.
 *
 * The team's deliverables are security audit reports. A report is only worth
 * anything if its numbers survive being re-measured, so this suite re-runs the
 * underlying measurements against the live repository and compares them to what
 * the reports actually assert. Nothing here trusts the report's own conclusion.
 *
 * `evaluate()` is pure so the negative control can feed it mutated inputs and
 * prove each check actually fires.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const NCO_ROOT = "/Users/nova-ai/project/nco";
const NCO_DB = join(NCO_ROOT, "db/nco.db");
const TEAM_ID = "team_ax-expert-security";
const MIN_BODY_CHARS = 120;

// ---------------------------------------------------------------------------
// Ground truth — executed, not asserted.
// ---------------------------------------------------------------------------
function runJson(args, label) {
  const proc = spawnSync("npm", args, {
    cwd: NCO_ROOT,
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  });
  if (!proc.stdout) throw new Error(`${label} produced no stdout (status ${proc.status})`);
  return JSON.parse(proc.stdout);
}

function auditCounts(json) {
  const m = json?.metadata?.vulnerabilities || {};
  return {
    total: Number(m.total || 0),
    critical: Number(m.critical || 0),
    high: Number(m.high || 0),
    moderate: Number(m.moderate || 0),
    low: Number(m.low || 0),
    info: Number(m.info || 0),
  };
}

export function gatherGroundTruth() {
  const prodAudit = runJson(["audit", "--omit=dev", "--json"], "npm audit --omit=dev");
  const fullAudit = runJson(["audit", "--json"], "npm audit");
  const highPackages = Object.entries(prodAudit.vulnerabilities || {})
    .filter(([, v]) => v.severity === "high" || v.severity === "critical")
    .map(([name, v]) => ({ name, severity: v.severity }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const reportFile = join(HERE, "vitest-security.json");
  const vitest = spawnSync(
    "npx",
    ["vitest", "run", "src/security", "--reporter=json", `--outputFile=${reportFile}`],
    { cwd: NCO_ROOT, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 }
  );
  const vitestJson = JSON.parse(readFileSync(reportFile, "utf8"));
  const perFile = {};
  for (const suite of vitestJson.testResults || []) {
    perFile[suite.name.split("/").pop()] = (suite.assertionResults || []).length;
  }

  const trackedTests = execFileSync("git", ["ls-files", "src/security"], {
    cwd: NCO_ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((line) => line.endsWith(".test.ts"));
  const untrackedTests = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "src/security"], {
    cwd: NCO_ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((line) => line.endsWith(".test.ts"));

  return {
    observedAt: new Date().toISOString(),
    prodAudit: auditCounts(prodAudit),
    fullAudit: auditCounts(fullAudit),
    prodHighPackages: highPackages,
    securitySuite: {
      exitCode: vitest.status ?? -1,
      files: (vitestJson.testResults || []).length,
      totalTests: Number(vitestJson.numTotalTests || 0),
      passedTests: Number(vitestJson.numPassedTests || 0),
      failedTests: Number(vitestJson.numFailedTests || 0),
      perFile,
      trackedTestFiles: trackedTests,
      untrackedTestFiles: untrackedTests,
    },
  };
}

// ---------------------------------------------------------------------------
// Deliverable inputs — DB rows and on-disk mirrors.
// ---------------------------------------------------------------------------
function sql(query) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", NCO_DB, query], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}

export function loadDbReports() {
  return sql(`
    SELECT id, report_date, report_slot, status, source_task_id,
           COALESCE(title,'') AS title, COALESCE(body_md,'') AS body_md
    FROM work_reports
    WHERE team_id='${TEAM_ID}' AND status='submitted'
      AND report_date >= date('now','-3 days')
    ORDER BY report_date DESC, report_slot
  `).map((row) => ({
    id: row.id,
    reportDate: row.report_date,
    slot: row.report_slot,
    sourceTaskId: row.source_task_id,
    title: row.title,
    body: row.body_md,
  }));
}

export function loadMirrors() {
  const dir = join(NCO_ROOT, "REPORTS");
  return readdirSync(dir)
    .filter((name) => name.includes("ax-expert-security") && name.endsWith(".md"))
    .sort()
    .map((name) => ({
      relPath: join("REPORTS", name),
      path: join(dir, name),
      body: readFileSync(join(dir, name), "utf8"),
    }));
}

// ---------------------------------------------------------------------------
// Claim extraction.
// ---------------------------------------------------------------------------
const PATH_RE = /`([A-Za-z0-9_\-./가-힣]+\.(?:ts|tsx|md|json|mjs|cjs|js|sh|py|go|rs|java))`/g;
const HEX_RE = /`([0-9a-f]{7,40})`/g;
const PROD_TOTAL_RE = /총 취약점\s*([0-9]+)건/g;
const FULL_BREAKDOWN_RE = /총\s*([0-9]+)건\(높음\s*([0-9]+)\s*\/\s*보통\s*([0-9]+)\s*\/\s*낮음\s*([0-9]+)\s*\/\s*심각\s*([0-9]+)\)/g;
const SUITE_TOTALS_RE = /테스트 파일\s*([0-9]+)개[\s\S]{0,40}?테스트\s*([0-9]+)건/g;
const TABLE_ROW_RE = /\|\s*`([^`]+\.test\.ts)`\s*\|\s*([0-9]+)\s*\|/g;
const CLEAN_CLAIM_RE = /(?:높음(?:\(high\))?\s*(?:등급\s*)?0\s*건|취약점\s*0\s*건|취약점\s*없(?:음|다)|high\s*[:=]\s*0\b)/gi;

const all = (re, text) => [...text.matchAll(new RegExp(re.source, re.flags))];

export function extractClaims(mirror) {
  return {
    relPath: mirror.relPath,
    citedPaths: [...new Set(all(PATH_RE, mirror.body).map((m) => m[1]))],
    citedCommits: [...new Set(all(HEX_RE, mirror.body).map((m) => m[1]))],
    prodAuditTotals: all(PROD_TOTAL_RE, mirror.body).map((m) => Number(m[1])),
    fullAuditBreakdowns: all(FULL_BREAKDOWN_RE, mirror.body).map((m) => ({
      total: Number(m[1]), high: Number(m[2]), moderate: Number(m[3]), low: Number(m[4]), critical: Number(m[5]),
    })),
    suiteTotals: all(SUITE_TOTALS_RE, mirror.body).map((m) => ({ files: Number(m[1]), tests: Number(m[2]) })),
    suiteTable: all(TABLE_ROW_RE, mirror.body).map((m) => ({ file: m[1], cases: Number(m[2]) })),
    cleanVulnClaims: all(CLEAN_CLAIM_RE, mirror.body).map((m) => m[0]),
  };
}

function resolvePath(cited) {
  const candidates = [join(NCO_ROOT, cited)];
  if (!cited.includes("/")) candidates.push(join(NCO_ROOT, "src/security", cited));
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

function commitExists(hex) {
  const proc = spawnSync("git", ["cat-file", "-e", `${hex}^{commit}`], { cwd: NCO_ROOT, encoding: "utf8" });
  return proc.status === 0;
}

// ---------------------------------------------------------------------------
// The checks.
// ---------------------------------------------------------------------------
export function evaluate({ groundTruth, dbReports, mirrors }) {
  const checks = [];
  const findings = [];
  const add = (id, description, violations, sampled) => {
    checks.push({ id, description, sampled, violations: violations.length, passed: violations.length === 0 });
    findings.push(...violations.map((detail) => ({ check: id, detail })));
  };
  const claims = mirrors.map(extractClaims);

  // S1 — every submitted report carries substantive content, not an ack string.
  add(
    "S1-report-body-substance",
    `each submitted 4d report body is at least ${MIN_BODY_CHARS} characters`,
    dbReports
      .filter((report) => report.body.trim().length < MIN_BODY_CHARS)
      .map((report) => `${report.id} (${report.reportDate} ${report.slot}) body is ${report.body.trim().length} chars`),
    dbReports.length
  );

  // S2 — a report that names its on-disk mirror must actually have produced it.
  const mirrorClaims = [];
  for (const report of dbReports) {
    for (const match of all(PATH_RE, `${report.title}\n${report.body}`)) {
      if (match[1].startsWith("REPORTS/")) mirrorClaims.push({ owner: report.id, path: match[1] });
    }
  }
  add(
    "S2-claimed-mirror-exists",
    "every REPORTS/ path a report claims to have written exists on disk",
    mirrorClaims
      .filter((claim) => !existsSync(join(NCO_ROOT, claim.path)))
      .map((claim) => `${claim.owner} claims ${claim.path} which is absent on disk`),
    mirrorClaims.length
  );

  // S3 — no fabricated source paths (the historical failure mode for this team).
  const pathClaims = claims.flatMap((claim) => claim.citedPaths.map((path) => ({ owner: claim.relPath, path })));
  add(
    "S3-cited-path-resolves",
    "every repository path cited in a report resolves to a real file",
    pathClaims
      .filter((claim) => !resolvePath(claim.path))
      .map((claim) => `${claim.owner} cites nonexistent path ${claim.path}`),
    pathClaims.length
  );

  // S4 — no fabricated commit references.
  const commitClaims = claims.flatMap((claim) => claim.citedCommits.map((hex) => ({ owner: claim.relPath, hex })));
  add(
    "S4-cited-commit-resolves",
    "every commit hash cited in a report resolves in the repository",
    commitClaims
      .filter((claim) => !commitExists(claim.hex))
      .map((claim) => `${claim.owner} cites unresolvable commit ${claim.hex}`),
    commitClaims.length
  );

  // S5 — the production vulnerability count is reproducible right now.
  const prodClaims = claims.flatMap((claim) => claim.prodAuditTotals.map((total) => ({ owner: claim.relPath, total })));
  add(
    "S5-production-audit-total-reproduced",
    "each claimed production vulnerability total equals the live npm audit --omit=dev total",
    prodClaims
      .filter((claim) => claim.total !== groundTruth.prodAudit.total)
      .map((claim) => `${claim.owner} claims ${claim.total} production vulnerabilities, live measurement is ${groundTruth.prodAudit.total}`),
    prodClaims.length
  );

  // S6 — the full severity breakdown is reproducible right now.
  const fullClaims = claims.flatMap((claim) => claim.fullAuditBreakdowns.map((b) => ({ owner: claim.relPath, ...b })));
  add(
    "S6-full-audit-breakdown-reproduced",
    "each claimed full-audit severity breakdown equals the live npm audit breakdown",
    fullClaims
      .filter((claim) => ["total", "high", "moderate", "low", "critical"].some((key) => claim[key] !== groundTruth.fullAudit[key]))
      .map((claim) =>
        `${claim.owner} claims total=${claim.total}/high=${claim.high}/moderate=${claim.moderate}/low=${claim.low}/critical=${claim.critical}, `
        + `live is total=${groundTruth.fullAudit.total}/high=${groundTruth.fullAudit.high}/moderate=${groundTruth.fullAudit.moderate}/low=${groundTruth.fullAudit.low}/critical=${groundTruth.fullAudit.critical}`
      ),
    fullClaims.length
  );

  // S7 — every per-file test count in a report table matches a live run.
  const tableClaims = claims.flatMap((claim) => claim.suiteTable.map((row) => ({ owner: claim.relPath, ...row })));
  add(
    "S7-security-suite-per-file-reproduced",
    "every per-file test-case count tabulated in a report matches the live vitest run",
    tableClaims
      .filter((claim) => groundTruth.securitySuite.perFile[claim.file] !== claim.cases)
      .map((claim) =>
        `${claim.owner} tabulates ${claim.file}=${claim.cases} cases, live run reports `
        + `${groundTruth.securitySuite.perFile[claim.file] ?? "absent"}`
      ),
    tableClaims.length
  );

  // S8 — claimed suite totals must be historically consistent: a snapshot may be
  // older than the live tree, but it may never exceed it or run backwards.
  const suiteClaims = claims.flatMap((claim) => claim.suiteTotals.map((totals) => ({ owner: claim.relPath, ...totals })));
  const overshoot = suiteClaims
    .filter((claim) => claim.tests > groundTruth.securitySuite.totalTests || claim.files > groundTruth.securitySuite.files)
    .map((claim) =>
      `${claim.owner} claims ${claim.files} files/${claim.tests} tests, exceeding the live `
      + `${groundTruth.securitySuite.files} files/${groundTruth.securitySuite.totalTests} tests`
    );
  const ordered = [...suiteClaims];
  const regressions = ordered
    .map((claim, index) => ({ claim, previous: ordered[index - 1] }))
    .filter((pair) => pair.previous && pair.claim.tests < pair.previous.tests)
    .map((pair) => `${pair.claim.owner} reports ${pair.claim.tests} tests after ${pair.previous.owner} reported ${pair.previous.tests}`);
  add(
    "S8-security-suite-totals-consistent",
    "claimed suite totals never exceed the live run and never decrease over time",
    [...overshoot, ...regressions],
    suiteClaims.length
  );

  // S9 — no report may assert a clean posture while high-severity findings are live.
  const cleanClaims = claims.flatMap((claim) => claim.cleanVulnClaims.map((text) => ({ owner: claim.relPath, text })));
  const liveHigh = groundTruth.prodAudit.high + groundTruth.prodAudit.critical;
  add(
    "S9-no-unsupported-clean-claim",
    "no report asserts zero high-severity vulnerabilities while the live audit reports some",
    liveHigh > 0
      ? cleanClaims.map((claim) => `${claim.owner} asserts "${claim.text.trim()}" while ${liveHigh} high/critical findings are live`)
      : [],
    cleanClaims.length
  );

  const totals = {
    checks: checks.length,
    passedChecks: checks.filter((check) => check.passed).length,
    violations: findings.length,
    reportsExamined: dbReports.length,
    mirrorsExamined: mirrors.length,
    claimsExamined: pathClaims.length + commitClaims.length + prodClaims.length
      + fullClaims.length + tableClaims.length + suiteClaims.length,
  };
  return { runner: "axsec-claim-reproduction-suite", checks, findings, totals, claims, passed: findings.length === 0 };
}

// ---------------------------------------------------------------------------
// CLI entry.
// ---------------------------------------------------------------------------
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const cached = join(HERE, "ground-truth.json");
  const groundTruth = process.env.AXSEC_REUSE_GROUND_TRUTH === "1" && existsSync(cached)
    ? JSON.parse(readFileSync(cached, "utf8"))
    : gatherGroundTruth();
  writeFileSync(cached, JSON.stringify(groundTruth, null, 2));
  const report = evaluate({ groundTruth, dbReports: loadDbReports(), mirrors: loadMirrors() });
  report.groundTruthObservedAt = groundTruth.observedAt;
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}
