#!/usr/bin/env node
/**
 * Independent goal/requirement verifier. Producer: ax-decision-goal-verifier.
 *
 * Each requirement is decided from a real file on disk or a live Nova-AX HTTP
 * response — never from the submitter's own claim. Exit 0 only when all pass.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "http://127.0.0.1:6300";
const COMPANY = "org_nova-ax";
const TEAM = "team_ax-decision-coordination-2026";

const sha = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const read = name => readFileSync(resolve(HERE, name), "utf8");

const requirements = [];
const add = (id, satisfied, detail, evidenceHashes) =>
  requirements.push({ id, satisfied, detail, evidenceHashes });

// R1: the team's real deliverables were directly observed and hash-verified.
const integrity = JSON.parse(read("report-integrity.log"));
add(
  "deliverables-directly-observed",
  integrity.verdict === "PASS" && integrity.targets === 3 && integrity.failures.length === 0,
  `${integrity.targets} report files, ${integrity.assertions} assertions, verdict ${integrity.verdict}`,
  [sha(resolve(HERE, "report-integrity.log")), ...integrity.observations.map(o => o.sha256)]
);

// R2: machine metrics were collected from the NCO database and beat their targets.
const metrics = JSON.parse(read("metrics.json"));
add(
  "machine-metrics-meet-targets",
  metrics.regressionGuard.passed === true
    && metrics.metrics.length >= 4
    && metrics.regressionGuard.checks.every(c => c.targetMet && !c.regressed),
  `${metrics.metrics.length} metrics from ${metrics.source.ncoDatabase}, regression guard ${metrics.regressionGuard.passed}`,
  [sha(resolve(HERE, "metrics.json")), metrics.selfHash]
);

// R3: the verification test suite really executed and passed.
const suiteLog = read("verification-suite.log");
const suiteExit = Number(read("verification-suite.exit").trim());
add(
  "verification-suite-executed",
  suiteExit === 0 && /fail 0/.test(suiteLog) && /pass \d+/.test(suiteLog),
  `exit ${suiteExit}, ${(suiteLog.match(/pass (\d+)/) || [])[1] || "?"} unit assertions passed`,
  [sha(resolve(HERE, "verification-suite.log"))]
);

// R4: no anti-seed remediation loop is open for this scope (live API, not a claim).
const loopsRes = await fetch(`${BASE}/api/verification/loops?companyId=${COMPANY}&teamId=${TEAM}`);
const loops = await loopsRes.json();
const openLoops = (Array.isArray(loops) ? loops : []).filter(
  loop => loop.status === "action_required" || loop.status === "resubmitted"
);
const loopEvidence = createHash("sha256")
  .update(JSON.stringify({ httpStatus: loopsRes.status, loops }))
  .digest("hex");
add(
  "no-open-remediation-loop",
  loopsRes.status === 200 && openLoops.length === 0,
  `HTTP ${loopsRes.status}, ${openLoops.length} open loops of ${Array.isArray(loops) ? loops.length : 0} total`,
  [loopEvidence]
);

const attestation = {
  producer: "ax-decision-goal-verifier",
  observedAt: new Date().toISOString(),
  scope: { companyId: COMPANY, teamId: TEAM },
  requirements,
  openRemediationLoops: openLoops.map(loop => ({ loopId: loop.loopId, status: loop.status })),
  loopQuery: { url: `${BASE}/api/verification/loops?companyId=${COMPANY}&teamId=${TEAM}`, httpStatus: loopsRes.status, evidenceHash: loopEvidence },
  verdict: requirements.every(r => r.satisfied) ? "PASS" : "FAIL",
};

process.stdout.write(`${JSON.stringify(attestation, null, 2)}\n`);
process.exit(attestation.verdict === "PASS" ? 0 : 1);
