#!/usr/bin/env node
/**
 * Self-test for scripts/scope-loop-preflight.mjs.
 *
 * Proves the preflight check is non-vacuous — that it actually discriminates
 * rather than returning "satisfied" unconditionally:
 *
 *   Case A (negative control) — a scope with known open remediation loops must
 *     report satisfied=false and exit 1.
 *   Case B (self-exclusion)   — re-running Case A while naming one of those
 *     open loops as the self loop must drop blockingOpenLoopCount by exactly 1,
 *     proving the exclusion is targeted and not a blanket pass.
 *
 * Exits 0 only when both assertions hold.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-audit-approval";

async function collect(selfLoopId) {
  const args = [
    "scripts/scope-loop-preflight.mjs",
    "--company", COMPANY,
    "--team", TEAM,
    "--out", "evidence/tech-port-05-remediation-20260731/selftest",
    "--label", selfLoopId ? "case-b" : "case-a",
  ];
  if (selfLoopId) args.push("--self-loop", selfLoopId);
  try {
    const { stdout } = await run("node", args);
    return { exitCode: 0, parsed: JSON.parse(stdout) };
  } catch (error) {
    // non-zero exit is an expected outcome here, not a harness failure
    return { exitCode: error.code ?? 1, parsed: JSON.parse(error.stdout) };
  }
}

const failures = [];

const caseA = await collect(null);
if (caseA.parsed.satisfied !== false) failures.push("case-a: expected satisfied=false");
if (caseA.exitCode !== 1) failures.push(`case-a: expected exit 1, got ${caseA.exitCode}`);
if (!(caseA.parsed.blockingOpenLoopCount > 0)) failures.push("case-a: expected at least one blocking loop");

const raw = JSON.parse(
  await (await import("node:fs/promises")).readFile(
    "evidence/tech-port-05-remediation-20260731/selftest/case-a-raw.json", "utf8"
  )
);
const loopList = Array.isArray(raw.loops.body) ? raw.loops.body : (raw.loops.body?.loops ?? []);
const anOpenLoop = loopList.find(
  (loop) => loop.ownerCompanyId === COMPANY && loop.ownerTeamId === TEAM
    && ["action_required", "resubmitted"].includes(loop.status)
);
if (!anOpenLoop) failures.push("case-b: no open loop available to exclude");

let caseB = null;
if (anOpenLoop) {
  caseB = await collect(anOpenLoop.loopId);
  const delta = caseA.parsed.blockingOpenLoopCount - caseB.parsed.blockingOpenLoopCount;
  if (delta !== 1) failures.push(`case-b: expected blocking count to drop by exactly 1, dropped by ${delta}`);
}

console.log(JSON.stringify({
  caseA: { exitCode: caseA.exitCode, satisfied: caseA.parsed.satisfied, blocking: caseA.parsed.blockingOpenLoopCount },
  caseB: caseB && { exitCode: caseB.exitCode, blocking: caseB.parsed.blockingOpenLoopCount, excludedLoop: anOpenLoop.loopId },
  assertions: failures.length === 0 ? "all passed" : failures,
}, null, 2));

process.exit(failures.length === 0 ? 0 : 1);
