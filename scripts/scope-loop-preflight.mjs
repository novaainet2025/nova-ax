#!/usr/bin/env node
/**
 * scope-and-loop-preflight collector.
 *
 * Independent, machine-produced check that a verification scope is safe to
 * submit against. It answers exactly two questions with live API state:
 *
 *   1. scope registry — is the Nova-AX scope registry synced and is the target
 *      company/team scope actually registered and active?
 *   2. loop hygiene   — are there any open (action_required / resubmitted)
 *      remediation loops in the scope other than the one this run is itself
 *      remediating?
 *
 * The self loop is excluded by design: a loop under active remediation is
 * necessarily open at the moment its own remediation run is submitted.
 *
 * Exit 0 = preflight satisfied, exit 1 = not satisfied. No LLM input, no
 * self-report: every field is derived from HTTP response bodies.
 *
 * Usage:
 *   node scripts/scope-loop-preflight.mjs \
 *     --company org_x --team team_y [--self-loop vloop_...] --out <dir> --label <name>
 */

import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OPEN_LOOP_STATES = new Set(["action_required", "resubmitted"]);
const PRODUCER = "nova-ax-scope-loop-preflight";

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function call(method, url) {
  // Fastify rejects a declared JSON content-type with an empty body, so POSTs
  // carry an explicit empty object rather than no body at all.
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* non-JSON body kept as raw text */ }
  return { method, url, statusCode: response.status, rawText: text, body: parsed };
}

const base = arg("base", "http://127.0.0.1:6300");
const companyId = arg("company");
const teamId = arg("team");
const selfLoopId = arg("self-loop");
const outDir = arg("out", "evidence/scope-loop-preflight");
const label = arg("label", "preflight");

if (!companyId || !teamId) {
  console.error("--company and --team are required");
  process.exit(2);
}

const observedAt = new Date().toISOString();

// 1. Force a scope-registry sync so readiness is measured, never assumed.
const sync = await call("POST", `${base}/api/verification/scopes/sync`);
// 2. Read oversight (carries runtime.scopeRegistryReady) and the loop ledger.
const oversight = await call("GET", `${base}/api/verification/oversight?companyId=${encodeURIComponent(companyId)}&teamId=${encodeURIComponent(teamId)}`);
const loops = await call("GET", `${base}/api/verification/loops?companyId=${encodeURIComponent(companyId)}&teamId=${encodeURIComponent(teamId)}`);

const loopList = Array.isArray(loops.body) ? loops.body : (loops.body?.loops ?? []);
const scopeLoops = loopList.filter(
  (loop) => loop?.ownerCompanyId === companyId && loop?.ownerTeamId === teamId
);
const openLoops = scopeLoops.filter((loop) => OPEN_LOOP_STATES.has(loop?.status));
const blockingLoops = openLoops.filter((loop) => loop?.loopId !== selfLoopId);

const runtime = oversight.body?.runtime ?? {};
const scopeRow = (oversight.body?.scopes ?? []).find(
  (scope) => scope?.companyId === companyId && scope?.teamId === teamId
) ?? null;

const checks = [
  {
    id: "scope-registry-synced",
    passed: sync.statusCode === 200,
    detail: `POST /api/verification/scopes/sync -> ${sync.statusCode}`,
  },
  {
    id: "scope-registry-ready",
    passed: runtime.scopeRegistryReady === true,
    detail: `runtime.scopeRegistryReady=${String(runtime.scopeRegistryReady)} lastSyncedAt=${String(runtime.scopeRegistryLastSyncedAt)}`,
  },
  {
    id: "scope-registered",
    passed: scopeRow !== null,
    detail: scopeRow
      ? `scope present: total=${scopeRow.total} approved=${scopeRow.approved} rejected=${scopeRow.rejected}`
      : "scope row absent from oversight.scopes",
  },
  {
    id: "no-blocking-open-loops",
    passed: blockingLoops.length === 0,
    detail: blockingLoops.length === 0
      ? `open loops in scope=${openLoops.length}, all accounted for (self=${selfLoopId ?? "none"})`
      : `blocking open loops: ${blockingLoops.map((loop) => `${loop.loopId}(${loop.taskId}/${loop.status})`).join(", ")}`,
  },
];

const satisfied = checks.every((check) => check.passed);

const report = {
  requirementId: "scope-and-loop-preflight",
  label,
  companyId,
  teamId,
  selfLoopId,
  observedAt,
  producer: PRODUCER,
  machineProduced: true,
  satisfied,
  checks,
  measured: {
    blockingOpenLoopCount: blockingLoops.length,
    openLoopCount: openLoops.length,
    scopeLoopCount: scopeLoops.length,
  },
  openLoops: openLoops.map((loop) => ({
    loopId: loop.loopId,
    taskId: loop.taskId,
    status: loop.status,
    actorId: loop.actorId,
    currentIteration: loop.currentIteration,
  })),
  sources: [sync, oversight, loops].map((call) => ({
    method: call.method,
    url: call.url,
    statusCode: call.statusCode,
    bodySha256: sha256(call.rawText),
  })),
};

await mkdir(outDir, { recursive: true });
const rawPath = join(outDir, `${label}-raw.json`);
const reportPath = join(outDir, `${label}-report.json`);
const rawPayload = JSON.stringify({ sync, oversight, loops }, null, 2);
const reportPayload = JSON.stringify(report, null, 2);
await writeFile(rawPath, rawPayload);
await writeFile(reportPath, reportPayload);

console.log(JSON.stringify({
  satisfied,
  blockingOpenLoopCount: blockingLoops.length,
  openLoopCount: openLoops.length,
  reportPath,
  reportSha256: sha256(reportPayload),
  rawPath,
  rawSha256: sha256(rawPayload),
  checks: checks.map((check) => `${check.id}=${check.passed ? "PASS" : "FAIL"}`),
}, null, 2));

process.exit(satisfied ? 0 : 1);
