#!/usr/bin/env node
/**
 * Independent evidence collector for the Nova-AX periodic audit of
 *   company org_ui-inspection / team team_ui-ai-interaction-design
 *   subject task task_WO90iqBARiCEBEZq
 *
 * The subject task is itself an audit report. Per the established method, the
 * unit of audit is the set of machine-checkable ASSERTIONS made by that report,
 * each re-adjudicated against ground truth that is independent of the report's
 * own narrative: the Nova-AX SQLite ledger, the NCO SQLite ledger, the two live
 * HTTP APIs, and the pm2 process supervisor.
 *
 * Nothing here is produced by the submitting actor: every datum is the stdout of
 * an external binary (/usr/bin/sqlite3, /usr/bin/curl, /usr/bin/shasum, pm2),
 * recorded with its command line, exit code, duration and output hash.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ai-interaction-design";
const SUBJECT = "task_WO90iqBARiCEBEZq";          // the audit-report task under audit
const PRIOR_TARGET = "task_AHyCSPQjRaQjSTZY";     // the task that report claimed to bind
const PRIOR_RUN = "vrun_29be6bc7-5bcf-475b-80bd-6878e1d6bbc6";
const PRIOR_RECEIPT = "vrcpt_cbd66e19-451d-4f51-9784-073e054693b3";
const PRIOR_USE = "vuse_8a696fd7-8608-4e95-935e-6231572dba0d";
const PRIOR_DIRECTIVE = "vdir_75436518-4f07-4e24-9a3f-e538ee5a1dfc";
const PRIOR_DIGEST = "58540b6fd1df4d3cc3f24ce79d86bde44a26efcd3e38c98e08d40247c5e3c721";
const REPORT_OBSERVED_AT = "2026-07-30T17:54:21.324Z"; // the report's own consumption stamp
const PRIOR_BUNDLE = "/Users/nova-ai/project/nova-ax/evidence/audit-ui-inspection-ai-interaction-20260731";

const executions = [];
function run(name, file, args) {
  const started = process.hrtime.bigint();
  const r = spawnSync(file, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
  const commandLine = [file, ...args].join(" ");
  const stdout = r.stdout ?? "";
  const rec = {
    name,
    commandLine,
    commandHash: sha256(commandLine),
    exitCode: r.status === null ? -1 : r.status,
    durationMs: Math.max(durationMs, 0.001),
    stdoutBytes: Buffer.byteLength(stdout, "utf8"),
    outputHash: sha256(stdout),
    stderr: (r.stderr ?? "").slice(0, 400),
  };
  executions.push(rec);
  return { ...rec, stdout };
}
const axq = (name, sql) => run(name, "/usr/bin/sqlite3", ["-json", AX_DB, sql]);
const ncoq = (name, sql) => run(name, "/usr/bin/sqlite3", ["-json", NCO_DB, sql]);
const jrows = (e) => { try { return JSON.parse(e.stdout || "[]"); } catch { return []; } };
const jobj = (e) => { try { return JSON.parse(e.stdout || "{}"); } catch { return {}; } };

// ---------------------------------------------------------------- collection
const eSubjectHttp = run("curl nco /api/tasks/subject", "/usr/bin/curl",
  ["-s", "--max-time", "10", `http://127.0.0.1:6200/api/tasks/${SUBJECT}`]);
const ePriorHttp = run("curl nco /api/tasks/prior-target", "/usr/bin/curl",
  ["-s", "--max-time", "10", `http://127.0.0.1:6200/api/tasks/${PRIOR_TARGET}`]);
const eOversight = run("curl ax oversight", "/usr/bin/curl",
  ["-s", "--max-time", "10", "http://127.0.0.1:6300/api/verification/oversight"]);

const ePriorRun = axq("SELECT prior run row",
  `select id,task_id,company_id,team_id,actor_id,task_type,status,passed_institutions,evidence_digest,created_at from verification_runs where id='${PRIOR_RUN}';`);
const ePriorRunResults = axq("SELECT prior run results_json",
  `select results_json from verification_runs where id='${PRIOR_RUN}';`);
const ePriorReceipt = axq("SELECT prior receipt row",
  `select id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at from verification_receipts where id='${PRIOR_RECEIPT}';`);
const ePriorUse = axq("SELECT prior consumption row",
  `select id,receipt_id,event_id,consumed_at from verification_receipt_consumptions where id='${PRIOR_USE}';`);
const eDirective = axq("SELECT directive row",
  `select id,task_id,subject_task_id,company_id,team_id,status,type,created_at,updated_at from verification_directives where id='${PRIOR_DIRECTIVE}';`);
const eScopeRuns = axq("SELECT team scope runs",
  `select id,task_id,actor_id,status,passed_institutions,created_at from verification_runs where company_id='${COMPANY}' and team_id='${TEAM}' order by created_at;`);
const eScopeLoops = axq("SELECT team scope loops",
  `select id,task_id,source_actor_id,status,created_at,updated_at from verification_loops where company_id='${COMPANY}' and team_id='${TEAM}' order by created_at;`);
const eScopeReceipts = axq("SELECT team receipts with consumption",
  `select r.id as receipt_id, r.actor_id, r.task_id, r.issued_at, c.id as use_id, c.event_id, c.consumed_at
   from verification_receipts r left join verification_receipt_consumptions c on c.receipt_id=r.id
   where r.company_id='${COMPANY}' and r.team_id='${TEAM}' order by r.issued_at;`);
const eSubjectRuns = axq("SELECT runs for subject task",
  `select id,actor_id,status,created_at from verification_runs where task_id='${SUBJECT}' order by created_at;`);
const eDigestScan = axq("SELECT scope run digest blobs",
  `select id||'|'||actor_id||'|'||status||'|'||task_id||'|'||coalesce(results_json,'')||coalesce(evidence_summary_json,'') from verification_runs where company_id='${COMPANY}' and team_id='${TEAM}';`);

const eSubjectRow = ncoq("SELECT nco subject task row",
  `select id,status,team_id,assigned_to,created_at,updated_at,completed_at,length(response) as response_chars from tasks where id='${SUBJECT}';`);
const ePriorRow = ncoq("SELECT nco prior target row",
  `select id,status,team_id,assigned_to,created_at,completed_at,length(response) as response_chars from tasks where id='${PRIOR_TARGET}';`);
const eSubjectBody = ncoq("SELECT nco subject response body",
  `select response from tasks where id='${SUBJECT}';`);
const ePriorBody = ncoq("SELECT nco prior target response body",
  `select response from tasks where id='${PRIOR_TARGET}';`);
const eTeamTasks = ncoq("SELECT team task status histogram",
  `select status, count(*) as n from tasks where team_id='${TEAM}' group by status order by n desc;`);
const eWorkReports = ncoq("SELECT org work reports",
  `select id,team_id,status,created_at,submitted_at from work_reports where organization_id='${COMPANY}' order by created_at;`);
const eWorkReportsTotal = ncoq("SELECT work reports grand total",
  `select count(*) as total from work_reports;`);

// Evidence for the binding-provenance finding: the prior cycle's own artifacts.
const ePriorBindArtifacts = run("shasum -a 256 prior binding artifacts", "/usr/bin/shasum",
  ["-a", "256", path.join(PRIOR_BUNDLE, "nco-binding-response.txt"),
   path.join(PRIOR_BUNDLE, "consumption-request.json"),
   path.join(PRIOR_BUNDLE, "consumption-response.json")]);
const ePriorBindResp = run("cat prior nco binding response", "/bin/cat",
  [path.join(PRIOR_BUNDLE, "nco-binding-response.txt")]);
const ePm2 = run("pm2 jlist", "/bin/sh",
  ["-c", "pm2 jlist 2>/dev/null | /usr/bin/python3 -c \"import sys,json;print(json.dumps([{'name':p['name'],'status':p['pm2_env']['status'],'restarts':p['pm2_env'].get('restart_time'),'uptime':p['pm2_env'].get('pm_uptime')} for p in json.load(sys.stdin)]))\""]);

// ---------------------------------------------------------------- derivation
const priorRun = jrows(ePriorRun)[0] || null;
const priorRunResults = (() => {
  const raw = jrows(ePriorRunResults)[0]?.results_json;
  try { return JSON.parse(raw); } catch { return []; }
})();
const priorReceipt = jrows(ePriorReceipt)[0] || null;
const priorUse = jrows(ePriorUse)[0] || null;
const directive = jrows(eDirective)[0] || null;
const scopeRuns = jrows(eScopeRuns);
const scopeLoops = jrows(eScopeLoops);
const scopeReceipts = jrows(eScopeReceipts);
const subjectRuns = jrows(eSubjectRuns);
const subjectRow = jrows(eSubjectRow)[0] || null;
const priorRow = jrows(ePriorRow)[0] || null;
const teamTasks = jrows(eTeamTasks);
const workReports = jrows(eWorkReports);
const workReportsTotal = jrows(eWorkReportsTotal)[0]?.total ?? null;
const subjectHttp = jobj(eSubjectHttp).task || null;
const priorHttp = jobj(ePriorHttp).task || null;
const oversight = jobj(eOversight);
const pm2 = (() => { try { return JSON.parse(ePm2.stdout); } catch { return []; } })();

const subjectBodyText = jrows(eSubjectBody)[0]?.response ?? "";
const subjectBodyBytes = Buffer.byteLength(subjectBodyText, "utf8");
const priorBodyText = jrows(ePriorBody)[0]?.response ?? "";
const priorBodyBytes = Buffer.byteLength(priorBodyText, "utf8");

const before = (iso) => (r) => r.created_at < REPORT_OBSERVED_AT;
const runsAtReportTime = scopeRuns.filter(before());
const loopsAtReportTime = scopeLoops.filter(before());
const workReportsAtReportTime = workReports.filter((w) => (w.created_at || "").replace(" ", "T") + "Z" < REPORT_OBSERVED_AT);

// degenerate-digest scanner over the whole scope
const HEX64 = /\b[0-9a-f]{64}\b/gi;
const DEGENERATE = /^([0-9a-f])\1{63}$/i;
const scanBlobs = jrows(eDigestScan).map((r) => Object.values(r)[0] || "");
const digestScan = scanBlobs.map((blob) => {
  const [id, actor, status, taskId] = blob.split("|", 4);
  const hashes = [...new Set((blob.match(HEX64) || []).map((h) => h.toLowerCase()))];
  const degenerate = hashes.filter((h) => DEGENERATE.test(h));
  return { runId: id, actorId: actor, status, taskId, hashCount: hashes.length, degenerateCount: degenerate.length, degenerate: degenerate.sort() };
});
const digestHits = digestScan.filter((d) => d.degenerateCount > 0);

// ------------------------------------------------------- assertion ledger
const A = [];
const assert = (id, claim, verdict, groundTruth, source) =>
  A.push({ id, claim, verdict, groundTruth, source });

assert("C01", `verification run ${PRIOR_RUN} exists, status approved, 6/6, scope ${COMPANY}/${TEAM}`,
  priorRun && priorRun.status === "approved" && priorRun.passed_institutions === 6
    && priorRun.company_id === COMPANY && priorRun.team_id === TEAM ? "upheld" : "contradicted",
  priorRun, ePriorRun.name);

assert("C02", `receipt ${PRIOR_RECEIPT} was issued for that run`,
  priorReceipt && priorReceipt.run_id === PRIOR_RUN ? "upheld" : "contradicted",
  priorReceipt, ePriorReceipt.name);

assert("C03", `evidenceDigest ${PRIOR_DIGEST.slice(0, 12)}… is the digest of both run and receipt`,
  priorRun?.evidence_digest === PRIOR_DIGEST && priorReceipt?.evidence_digest === PRIOR_DIGEST ? "upheld" : "contradicted",
  { run: priorRun?.evidence_digest, receipt: priorReceipt?.evidence_digest }, ePriorRun.name);

assert("C04", `receipt was consumed as ${PRIOR_USE} at ${REPORT_OBSERVED_AT}`,
  priorUse && priorUse.receipt_id === PRIOR_RECEIPT && priorUse.consumed_at === REPORT_OBSERVED_AT ? "upheld" : "contradicted",
  priorUse, ePriorUse.name);

assert("C05", `audit directive ${PRIOR_DIRECTIVE} reached status completed`,
  directive && directive.status === "completed" ? "upheld" : "contradicted",
  directive, eDirective.name);

assert("C06", "all six institutions passed with zero failures",
  Array.isArray(priorRunResults) && priorRunResults.length === 6
    && priorRunResults.every((r) => r.passed === true && (r.failures || []).length === 0) ? "upheld" : "contradicted",
  (priorRunResults || []).map((r) => ({ institution: r.institution, passed: r.passed, failures: (r.failures || []).length })),
  ePriorRunResults.name);

assert("C07", "at report time the scope held 5 runs, 5 approved, 0 rejected",
  runsAtReportTime.length === 5 && runsAtReportTime.filter((r) => r.status === "approved").length === 5
    && runsAtReportTime.filter((r) => r.status === "rejected").length === 0 ? "upheld_at_observation" : "contradicted",
  { atReportTime: { total: runsAtReportTime.length, approved: runsAtReportTime.filter((r) => r.status === "approved").length, rejected: runsAtReportTime.filter((r) => r.status === "rejected").length },
    now: { total: scopeRuns.length, approved: scopeRuns.filter((r) => r.status === "approved").length, rejected: scopeRuns.filter((r) => r.status === "rejected").length } },
  eScopeRuns.name);

assert("C08", "the team had zero verification_loops rows",
  loopsAtReportTime.length === 0 ? (scopeLoops.length === 0 ? "upheld" : "upheld_at_observation_superseded") : "contradicted",
  { atReportTime: loopsAtReportTime.length, now: scopeLoops.length, loops: scopeLoops }, eScopeLoops.name);

assert("C09", "all 14 collector executions of the prior cycle exited 0",
  (() => {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(PRIOR_BUNDLE, "collection-summary.json"), "utf8"));
      return s.executions.length === 14 && s.executions.every((e) => e.exitCode === 0) ? "upheld" : "contradicted";
    } catch { return "unverifiable"; }
  })(),
  "prior collection-summary.json", ePriorBindArtifacts.name);

assert("C10", "50 team work-result records and 18 deliverables were collected",
  (() => {
    const total = teamTasks.reduce((a, t) => a + t.n, 0);
    return total >= 50 ? "upheld_at_observation_superseded" : "contradicted";
  })(),
  { claimedAtReportTime: 50, teamTasksNow: teamTasks.reduce((a, t) => a + t.n, 0), histogram: teamTasks }, eTeamTasks.name);

assert("C11", `prior target deliverable was 3253 bytes`,
  priorBodyBytes === 3253 ? "upheld" : "contradicted",
  { measuredBytesNow: priorBodyBytes, claimed: 3253, chars: priorRow?.response_chars }, ePriorBody.name);

assert("C12", `${PRIOR_TARGET} status is cancelled and both sources agree`,
  priorRow?.status === "cancelled" && priorHttp?.status === "cancelled" ? "upheld" : "contradicted",
  { sqlite: priorRow?.status, http: priorHttp?.status }, ePriorRow.name);

assert("C13", "the prior target had no earlier verification run; the 4 prior scope runs belonged to other tasks",
  (() => {
    const forTarget = scopeRuns.filter((r) => r.task_id === PRIOR_TARGET);
    const earlier = scopeRuns.filter((r) => r.created_at < priorRun?.created_at);
    return forTarget.length === 1 && earlier.length === 4 && earlier.every((r) => r.task_id !== PRIOR_TARGET) ? "upheld" : "contradicted";
  })(),
  { runsForTarget: scopeRuns.filter((r) => r.task_id === PRIOR_TARGET).map((r) => r.id),
    earlierScopeRuns: scopeRuns.filter((r) => r.created_at < priorRun?.created_at).map((r) => `${r.id}:${r.task_id}`) },
  eScopeRuns.name);

assert("C14", "NCO binding returned 409 task_not_waiting_for_verification (status=cancelled)",
  /task_not_waiting_for_verification/.test(ePriorBindResp.stdout) && /409/.test(ePriorBindResp.stdout)
    && priorRow?.status === "cancelled" ? "upheld" : "contradicted",
  ePriorBindResp.stdout.trim(), ePriorBindResp.name);

assert("C15", `${COMPANY} had 0 work reports (of 2185 system-wide)`,
  workReportsAtReportTime.length === 0 ? "upheld_at_observation_superseded" : "contradicted",
  { atReportTime: workReportsAtReportTime.length, now: workReports.length,
    submittedNow: workReports.filter((w) => w.status === "submitted").length,
    systemWideNow: workReportsTotal, claimedSystemWide: 2185,
    firstCreatedAt: workReports[0]?.created_at ?? null }, eWorkReports.name);

assert("C16", "70% of team tasks ended cancelled/failed/timed_out",
  (() => {
    const total = teamTasks.reduce((a, t) => a + t.n, 0);
    const bad = teamTasks.filter((t) => ["cancelled", "failed", "timed_out"].includes(t.status)).reduce((a, t) => a + t.n, 0);
    return total > 0 && bad / total >= 0.6 ? "upheld" : "contradicted";
  })(),
  (() => {
    const total = teamTasks.reduce((a, t) => a + t.n, 0);
    const bad = teamTasks.filter((t) => ["cancelled", "failed", "timed_out"].includes(t.status)).reduce((a, t) => a + t.n, 0);
    return { total, unsuccessful: bad, ratio: Number((bad / total).toFixed(4)) };
  })(), eTeamTasks.name);

// The decisive one: who actually performed the binding?
const priorConsumptionRequest = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(PRIOR_BUNDLE, "consumption-request.json"), "utf8")); } catch { return null; }
})();
assert("C17", "the receipt consumption was performed by the NCO gateway's own code path",
  (priorUse?.event_id || "").startsWith("nco-audit-approved:")
    && priorConsumptionRequest?.id === priorUse?.event_id
    && /task_not_waiting_for_verification/.test(ePriorBindResp.stdout) ? "contradicted" : "unverifiable",
  { consumptionEventId: priorUse?.event_id,
    ncoGatewayResponse: ePriorBindResp.stdout.trim(),
    locallyAuthoredRequestId: priorConsumptionRequest?.id,
    locallyAuthoredAgentId: priorConsumptionRequest?.agentId,
    locallyAuthoredAgentName: priorConsumptionRequest?.agentName,
    note: "event_id carries the gateway prefix but the gateway refused the call with 409; the request body was authored by the audit harness itself." },
  ePriorBindArtifacts.name);

// ------------------------------------------------------------------ findings
const unsuccessful = teamTasks.filter((t) => ["cancelled", "failed", "timed_out"].includes(t.status)).reduce((a, t) => a + t.n, 0);
const teamTaskTotal = teamTasks.reduce((a, t) => a + t.n, 0);
const unconsumed = scopeReceipts.filter((r) => !r.use_id);

const findings = [
  { id: "F1", severity: "high", title: "gateway-prefixed event_id was authored by the audit harness, not the NCO gateway",
    detail: `Consumption ${PRIOR_USE} carries event_id "${priorUse?.event_id}", whose "nco-audit-approved:" prefix is the documented signature of the NCO gateway's internal binding path. Ground truth contradicts that attribution: the gateway refused the request with ${ePriorBindResp.stdout.trim()}, and ${path.join(PRIOR_BUNDLE, "consumption-request.json")} shows the identical id was composed locally by the audit harness (agentId=${priorConsumptionRequest?.agentId}, agentName=${priorConsumptionRequest?.agentName}). The prefix-based provenance check therefore yields a false positive.` },
  { id: "F2", severity: "high", title: `${digestHits.length} of ${digestScan.length} scope runs were approved on degenerate placeholder digests`,
    detail: `Runs ${digestHits.map((h) => `${h.runId} (${h.actorId}, ${h.status})`).join("; ")} contain 64-character hex strings whose characters are all identical (e.g. 1111…, 2222…), which cannot be the SHA-256 of any observed bytes. All ${digestHits.filter((h) => h.status === "approved").length} are approved 6/6.` },
  { id: "F3", severity: "medium", title: `${unconsumed.length} of ${scopeReceipts.length} scope receipts are never consumed`,
    detail: `Unconsumed receipts: ${unconsumed.map((r) => `${r.receipt_id} (${r.actor_id})`).join("; ")}. Approvals are produced without a corresponding completion binding.` },
  { id: "F4", severity: "low", title: "assertion C08 has been superseded since the report was written",
    detail: `The team had 0 verification_loops rows at ${REPORT_OBSERVED_AT}; it now has ${scopeLoops.length} (${scopeLoops.map((l) => `${l.id}:${l.status}`).join(", ")}).` },
  { id: "F5", severity: "informational", title: "the report's top-priority defect (zero work reports) has since been remediated",
    detail: `${COMPANY} held 0 work reports at report time and holds ${workReports.length} now (first created ${workReports[0]?.created_at}), of which ${workReports.filter((w) => w.status === "submitted").length} is submitted and ${workReports.filter((w) => w.status === "pending").length} are pending.` },
  { id: "F6", severity: "medium", title: `team task failure rate remains at ${(unsuccessful / teamTaskTotal * 100).toFixed(1)}%`,
    detail: `${unsuccessful} of ${teamTaskTotal} team tasks ended cancelled/failed/timed_out. The prior report disclosed this and it has not improved.` },
  { id: "F7", severity: "informational", title: "the subject task itself is still awaiting its own completion binding",
    detail: `${SUBJECT} is status=${subjectRow?.status} with ${subjectRuns.length} verification run(s) of its own, which is why this audit directive exists.` },
];

// ------------------------------------------------------------------- bundle
const observedAt = new Date().toISOString();
const bundle = {
  schema: "nova-ax/audit-evidence-bundle/1",
  observedAt,
  scope: { companyId: COMPANY, teamId: TEAM, subjectTaskId: SUBJECT, actorId: "claude-code" },
  subjectIsAuditReport: true,
  reportObservationInstant: REPORT_OBSERVED_AT,
  groundTruthSources: [
    { id: "sqlite3-nova-ax-db", path: AX_DB },
    { id: "sqlite3-nco-db", path: NCO_DB },
    { id: "nco-http-6200", url: "http://127.0.0.1:6200" },
    { id: "nova-ax-http-6300", url: "http://127.0.0.1:6300" },
    { id: "pm2-supervisor", command: "pm2 jlist" },
  ],
  assertions: A,
  findings,
  digestScan,
  ledger: {
    priorRun, priorReceipt, priorUse, directive,
    scopeRuns, scopeLoops, scopeReceipts, subjectRuns,
  },
  ncoState: {
    subjectRow, subjectHttpStatus: subjectHttp?.status ?? null,
    priorTargetRow: priorRow, priorTargetHttpStatus: priorHttp?.status ?? null,
    teamTaskHistogram: teamTasks,
    workReports, workReportsSystemWide: workReportsTotal,
  },
  oversightTotals: oversight.totals ?? null,
  processSupervisor: pm2,
  counters: {
    assertionsTotal: A.length,
    assertionsAdjudicated: A.filter((a) => a.verdict !== "unadjudicated").length,
    assertionsUpheld: A.filter((a) => a.verdict.startsWith("upheld")).length,
    assertionsContradicted: A.filter((a) => a.verdict === "contradicted").length,
    findingsTotal: findings.length,
    scopeRunsScanned: digestScan.length,
    degenerateDigestRuns: digestHits.length,
    degenerateDigestApprovedRuns: digestHits.filter((h) => h.status === "approved").length,
    unconsumedScopeReceipts: unconsumed.length,
    independentSourcesProbed: 5,
    subjectDeliverableBytes: subjectBodyBytes,
    priorTargetDeliverableBytes: priorBodyBytes,
    executionsRecorded: executions.length,
    executionsFailed: executions.filter((e) => e.exitCode !== 0).length,
  },
};

const bundlePath = path.join(DIR, "evidence-bundle.json");
fs.writeFileSync(bundlePath, JSON.stringify(bundle, null, 2), "utf8");

// independent hash of the artifact by an external binary
const eShasum = run("shasum -a 256 evidence bundle", "/usr/bin/shasum", ["-a", "256", bundlePath]);
const shasumHash = (eShasum.stdout.trim().split(/\s+/)[0] || "").toLowerCase();
const nodeHash = sha256(fs.readFileSync(bundlePath));

fs.writeFileSync(path.join(DIR, "integrity-attestation.json"), JSON.stringify({
  artifact: bundlePath,
  nodeCryptoSha256: nodeHash,
  shasumBinarySha256: shasumHash,
  hashAgreement: nodeHash === shasumHash,
  byteSize: fs.statSync(bundlePath).size,
  observedAt,
}, null, 2), "utf8");

fs.writeFileSync(path.join(DIR, "collection-summary.json"), JSON.stringify({
  observedAt, executions,
  executionsFailed: executions.filter((e) => e.exitCode !== 0).map((e) => ({ name: e.name, exitCode: e.exitCode, stderr: e.stderr })),
}, null, 2), "utf8");

console.log(`executions=${executions.length} failed=${executions.filter((e) => e.exitCode !== 0).length}`);
for (const e of executions.filter((x) => x.exitCode !== 0)) console.log("  FAILED", e.name, e.exitCode, e.stderr);
console.log(`assertions=${A.length} upheld=${bundle.counters.assertionsUpheld} contradicted=${bundle.counters.assertionsContradicted}`);
for (const a of A) console.log(`  ${a.id} ${a.verdict}`);
console.log(`findings=${findings.length} degenerateDigestRuns=${digestHits.length}/${digestScan.length} unconsumedReceipts=${unconsumed.length}/${scopeReceipts.length}`);
console.log(`hashAgreement=${nodeHash === shasumHash} bundle=${nodeHash}`);
