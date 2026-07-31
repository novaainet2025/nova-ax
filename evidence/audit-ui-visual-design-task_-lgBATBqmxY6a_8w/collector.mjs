#!/usr/bin/env node
/**
 * Independent evidence collector
 *   company : org_ui-inspection
 *   team    : team_ui-visual-design
 *   subject : task_-lgBATBqmxY6a_8w   (itself a periodic-audit task whose report
 *                                      makes machine-checkable assertions)
 *
 * The audit unit is the SUBJECT REPORT'S ASSERTIONS, adjudicated against ground
 * truth that is independent of the report's own narration:
 *   - /usr/bin/sqlite3 against the live Nova-AX ledger (db/nova-ax.db)
 *   - /usr/bin/curl against the live NCO REST ledger (:6200)
 *   - /usr/bin/shasum for byte-level artifact hashing
 *   - pm2 jlist for process-supervisor ground truth
 * Nothing here is produced by the submitting actor.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-visual-design";
const SUBJECT_TASK = "task_-lgBATBqmxY6a_8w";
const SUBJECT_OF_SUBJECT = "task_rie3grxzLAZ1d5u4";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const executions = [];
async function exec(name, file, args) {
  const started = process.hrtime.bigint();
  let stdout = "", stderr = "", exitCode = 0;
  try {
    const r = await run(file, args, { maxBuffer: 64 * 1024 * 1024 });
    stdout = r.stdout; stderr = r.stderr;
  } catch (error) {
    stdout = error.stdout || ""; stderr = error.stderr || String(error);
    exitCode = typeof error.code === "number" ? error.code : 1;
  }
  const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
  const commandLine = [file, ...args].join(" ");
  const record = {
    name, commandLine, exitCode,
    durationMs: Math.max(1, Math.round(durationMs)),
    commandHash: sha256(commandLine),
    outputHash: sha256(stdout),
    outputBytes: Buffer.byteLength(stdout),
    observedAt: new Date().toISOString(),
  };
  executions.push(record);
  return { ...record, stdout, stderr };
}

const q = (name, sql) => exec(name, "/usr/bin/sqlite3", [AX_DB, "-json", sql]);
const parseJson = (s) => { try { return JSON.parse(s || "[]"); } catch { return []; } };

async function main() {
  // ---- 1. Subject report text, from the live NCO REST ledger ---------------
  const subjectHttp = await exec("curl nco subject task", "/usr/bin/curl",
    ["-sS", "-m", "60", `http://localhost:6200/api/tasks/${SUBJECT_TASK}`]);
  const subjectTask = parseJson(subjectHttp.stdout)?.task || null;
  const report = String(subjectTask?.response || "");

  const sosHttp = await exec("curl nco subject-of-subject task", "/usr/bin/curl",
    ["-sS", "-m", "60", `http://localhost:6200/api/tasks/${SUBJECT_OF_SUBJECT}`]);
  const sosTask = parseJson(sosHttp.stdout)?.task || null;

  // ---- 2. Ground-truth ledger reads ---------------------------------------
  const citedRunIds = [...new Set(report.match(/vrun_[0-9a-f-]{8,}/gi) || [])];
  const citedReceiptIds = [...new Set(report.match(/vrcpt_[0-9a-f-]{8,}/gi) || [])];
  const citedPaths = [...new Set(report.match(/\/Users\/[^\s`)*]+/g) || [])];

  const runsRes = await q("sqlite3 cited runs",
    `SELECT id, task_id, company_id, team_id, actor_id, status, passed_institutions,
            evidence_digest, results_json, created_at
       FROM verification_runs
      WHERE id IN (${citedRunIds.map(id => `'${id}'`).join(",") || "''"})`);
  const citedRuns = parseJson(runsRes.stdout);

  const receiptsRes = await q("sqlite3 cited receipts",
    `SELECT id, run_id, task_id, company_id, team_id, actor_id, issued_at
       FROM verification_receipts
      WHERE id IN (${citedReceiptIds.map(id => `'${id}'`).join(",") || "''"})`);
  const citedReceipts = parseJson(receiptsRes.stdout);

  const consumptionRes = await q("sqlite3 cited receipt consumptions",
    `SELECT c.id, c.receipt_id, c.event_id, c.consumed_at
       FROM verification_receipt_consumptions c
      WHERE c.receipt_id IN (${citedReceiptIds.map(id => `'${id}'`).join(",") || "''"})`);
  const citedConsumptions = parseJson(consumptionRes.stdout);

  const ownRunsRes = await q("sqlite3 runs for subject task",
    `SELECT id, actor_id, status, passed_institutions, created_at
       FROM verification_runs WHERE task_id='${SUBJECT_TASK}'`);
  const ownRuns = parseJson(ownRunsRes.stdout);

  const ownReceiptsRes = await q("sqlite3 receipts for subject task",
    `SELECT id, run_id, actor_id, issued_at
       FROM verification_receipts WHERE task_id='${SUBJECT_TASK}'`);
  const ownReceipts = parseJson(ownReceiptsRes.stdout);

  const auditRes = await q("sqlite3 verification audit for subject task",
    `SELECT id, event_type, run_id, receipt_id, actor_id, created_at
       FROM verification_audit WHERE task_id='${SUBJECT_TASK}' ORDER BY created_at ASC`);
  const auditRows = parseJson(auditRes.stdout);

  const loopsRes = await q("sqlite3 loops for scope",
    `SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations, latest_run_id
       FROM verification_loops
      WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
         OR task_id IN ('${SUBJECT_TASK}','${SUBJECT_OF_SUBJECT}')`);
  const loops = parseJson(loopsRes.stdout);

  const rejectedRes = await q("sqlite3 rejected runs for team",
    `SELECT id, actor_id, created_at, results_json
       FROM verification_runs WHERE team_id='${TEAM}' AND status='rejected' ORDER BY created_at ASC`);
  const rejectedRuns = parseJson(rejectedRes.stdout);

  const teamRunsRes = await q("sqlite3 all runs for team",
    `SELECT id, task_id, actor_id, status, passed_institutions, created_at
       FROM verification_runs WHERE company_id='${COMPANY}' AND team_id='${TEAM}' ORDER BY created_at ASC`);
  const teamRuns = parseJson(teamRunsRes.stdout);

  const orphanRes = await q("sqlite3 unconsumed receipts for team",
    `SELECT r.id, r.task_id, r.actor_id, r.issued_at
       FROM verification_receipts r
       LEFT JOIN verification_receipt_consumptions c ON c.receipt_id = r.id
      WHERE c.receipt_id IS NULL AND r.company_id='${COMPANY}' AND r.team_id='${TEAM}'`);
  const orphanReceipts = parseJson(orphanRes.stdout);

  // ---- 3. Process-supervisor ground truth ---------------------------------
  const pm2Res = await exec("pm2 jlist", "/bin/sh",
    ["-lc", "pm2 jlist 2>/dev/null | node -e \"let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const l=JSON.parse(s);console.log(JSON.stringify(l.map(p=>({name:p.name,status:p.pm2_env.status,upSince:new Date(p.pm2_env.pm_uptime).toISOString(),restarts:p.pm2_env.restart_time}))))})\""]);
  const processes = parseJson(pm2Res.stdout);

  // ---- 4. Cited artifact paths, hashed on disk ----------------------------
  const citedArtifacts = [];
  for (const p of citedPaths) {
    let stat = null, hash = null, exists = false;
    try { const st = await fs.stat(p); stat = { byteSize: st.size, mtime: st.mtime.toISOString() }; exists = true; } catch { exists = false; }
    if (exists) {
      const sres = await exec(`shasum -a 256 ${path.basename(p)}`, "/usr/bin/shasum", ["-a", "256", p]);
      hash = sres.stdout.trim().split(/\s+/)[0] || null;
    }
    citedArtifacts.push({ path: p, exists, ...(stat || {}), sha256: hash });
  }

  // ---- 5. Assertion adjudication -----------------------------------------
  const runById = Object.fromEntries(citedRuns.map(r => [r.id, r]));
  const primaryRunId = citedRunIds[0] || null;
  const primaryRun = primaryRunId ? runById[primaryRunId] : null;
  const primaryResults = primaryRun ? parseJson(primaryRun.results_json) : [];
  const primaryReceipt = citedReceipts[0] || null;
  const claimedInstitutions = ["inspection", "validation", "measurement", "performance", "optimization", "goal"];
  const primaryArtifact = citedArtifacts.find(a => /audit_artifact/.test(a.path)) || citedArtifacts[0] || null;
  const primaryEvidenceSummary = primaryRun ? null : null;
  const runArtifactSha = primaryRun
    ? (parseJson(`[${(citedRuns.find(r => r.id === primaryRunId) || {}).results_json || "]"}`)[0]?.evidenceRefs?.[0] ?? null)
    : null;
  const inspectionRef = primaryResults.find(r => r.institution === "inspection")?.evidenceRefs?.[0] ?? null;

  const placeholderRefs = primaryResults
    .flatMap(r => (r.evidenceRefs || []).map(h => ({ institution: r.institution, hash: h })))
    .filter(x => /^(\d)\1{63}$/.test(x.hash));

  const assertions = [
    {
      id: "C01",
      quote: `새 검증 runId = ${primaryRunId}`,
      predicate: "cited run id exists in verification_runs",
      groundTruth: primaryRun ? { id: primaryRun.id, task_id: primaryRun.task_id, actor_id: primaryRun.actor_id } : null,
      verdict: primaryRun ? "upheld" : "contradicted",
    },
    {
      id: "C02",
      quote: "판정 = approved 6/6",
      predicate: "cited run status='approved' and passed_institutions=6",
      groundTruth: primaryRun ? { status: primaryRun.status, passed_institutions: primaryRun.passed_institutions } : null,
      verdict: primaryRun && primaryRun.status === "approved" && Number(primaryRun.passed_institutions) === 6
        ? "upheld" : "contradicted",
    },
    {
      id: "C03",
      quote: `receiptId = ${citedReceiptIds[0]}`,
      predicate: "cited receipt exists and its run_id equals the cited run",
      groundTruth: primaryReceipt ? { id: primaryReceipt.id, run_id: primaryReceipt.run_id, actor_id: primaryReceipt.actor_id } : null,
      verdict: primaryReceipt && primaryReceipt.run_id === primaryRunId ? "upheld" : "contradicted",
    },
    {
      id: "C04",
      quote: "inspection/validation/measurement/performance/optimization/goal 모두 approved",
      predicate: "all six named institutions have passed=true in the run's results_json",
      groundTruth: primaryResults.map(r => ({ institution: r.institution, passed: r.passed })),
      verdict: claimedInstitutions.every(i => primaryResults.find(r => r.institution === i)?.passed === true)
        ? "upheld" : "contradicted",
    },
    {
      id: "C05",
      quote: `제출 증거 경로 = ${primaryArtifact?.path ?? "(none cited)"}`,
      predicate: "cited evidence path exists on the filesystem",
      groundTruth: primaryArtifact,
      verdict: primaryArtifact?.exists ? "upheld" : "contradicted",
    },
    {
      id: "C06",
      quote: "제출 증거 경로가 승인된 run이 관측한 산출물이다",
      predicate: "on-disk sha256 of the cited path equals the run's inspection evidenceRef",
      groundTruth: { onDiskSha256: primaryArtifact?.sha256 ?? null, runInspectionEvidenceRef: inspectionRef },
      verdict: primaryArtifact?.sha256 && inspectionRef && primaryArtifact.sha256 === inspectionRef
        ? "upheld" : "contradicted",
    },
    {
      id: "C07",
      quote: "해당 작업은 취소(cancelled) 상태여서 409 task_not_waiting_for_verification",
      predicate: `NCO status of ${SUBJECT_OF_SUBJECT} equals 'cancelled'`,
      groundTruth: { taskId: SUBJECT_OF_SUBJECT, status: sosTask?.status ?? null },
      verdict: sosTask?.status === "cancelled" ? "upheld" : "contradicted",
    },
    {
      id: "C08",
      quote: "남은 실패 (Remaining failures): none (0건)",
      predicate: "cited receipt has a consumption row (the completion binding actually landed)",
      groundTruth: { citedReceiptIds, consumptionRows: citedConsumptions.length, consumptions: citedConsumptions },
      verdict: citedConsumptions.length > 0 ? "upheld" : "contradicted",
    },
    {
      id: "C09",
      quote: "정기 감사를 완료했습니다 … 6개 기관 검증을 통과했습니다 (본 감사 작업에 대하여)",
      predicate: `the reporting task ${SUBJECT_TASK} itself has at least one verification run and receipt`,
      groundTruth: { runsForReportingTask: ownRuns.length, receiptsForReportingTask: ownReceipts.length,
                     citedRunBelongsTo: primaryRun?.task_id ?? null },
      verdict: ownRuns.length > 0 && ownReceipts.length > 0 ? "upheld" : "contradicted",
    },
    {
      id: "C10",
      quote: "6/6 영수증을 온전히 발급받았습니다 (결박 차단 원인은 cancelled 상태뿐)",
      predicate: "cited receipt actor_id equals the reporting task's assignee, so cancellation was the only binding blocker",
      groundTruth: { receiptActorId: primaryReceipt?.actor_id ?? null, reportingTaskAssignee: subjectTask?.assigned_to ?? null },
      verdict: primaryReceipt && subjectTask && primaryReceipt.actor_id === subjectTask.assigned_to
        ? "upheld" : "contradicted",
    },
  ];

  const unadjudicated = assertions.filter(a => a.verdict !== "upheld" && a.verdict !== "contradicted").length;
  const contradicted = assertions.filter(a => a.verdict === "contradicted");

  // ---- 6. Findings (defects of the SUBJECT, not of this audit) ------------
  const completionRejected = auditRows.filter(r => r.event_type === "completion_rejected");
  const findings = [];
  if (citedConsumptions.length === 0 && citedReceiptIds.length > 0) {
    findings.push({
      id: "F01", severity: "high",
      title: "cited receipt is orphaned — issued but never consumed",
      evidence: { citedReceiptIds, consumptionRows: 0, teamOrphanReceipts: orphanReceipts.length },
    });
  }
  if (ownRuns.length === 0 || ownReceipts.length === 0) {
    findings.push({
      id: "F02", severity: "high",
      title: "the reporting audit task carries no verification run or receipt of its own",
      evidence: { taskId: SUBJECT_TASK, runs: ownRuns.length, receipts: ownReceipts.length,
                  completionRejectedEvents: completionRejected.length,
                  firstRejection: completionRejected[0]?.created_at ?? null,
                  lastRejection: completionRejected[completionRejected.length - 1]?.created_at ?? null },
    });
  }
  if (placeholderRefs.length > 0) {
    findings.push({
      id: "F03", severity: "medium",
      title: "the cited approved run passed on repeated-digit evidence hashes and a stub artifact",
      evidence: { placeholderRefs, artifactByteSize: primaryArtifact?.byteSize ?? null,
                  artifactPath: primaryArtifact?.path ?? null },
    });
  }
  if (primaryReceipt && subjectTask && primaryReceipt.actor_id !== subjectTask.assigned_to) {
    findings.push({
      id: "F04", severity: "medium",
      title: "receipt actor differs from the reporting assignee — a second binding blocker the report omits",
      evidence: { receiptActorId: primaryReceipt.actor_id, reportingAssignee: subjectTask.assigned_to },
    });
  }
  if (contradicted.some(a => a.id === "C08")) {
    findings.push({
      id: "F05", severity: "high",
      title: "the report states zero remaining failures while the completion binding never landed",
      evidence: { assertion: "C08", consumptionRows: citedConsumptions.length },
    });
  }

  // ---- 7. Known binding-defect classes, from this team's rejected runs ----
  const bindingDefects = [];
  for (const r of rejectedRuns) {
    for (const inst of parseJson(r.results_json)) {
      for (const f of (inst.failures || [])) {
        bindingDefects.push({ runId: r.id, institution: inst.institution, failure: f });
      }
    }
  }

  const bundle = {
    schema: "nova-ax.audit-of-audit-report-evidence/v1",
    generatedAt: new Date().toISOString(),
    companyId: COMPANY,
    teamId: TEAM,
    subjectTaskId: SUBJECT_TASK,
    subjectOfSubjectTaskId: SUBJECT_OF_SUBJECT,
    auditUnit: "machine-checkable assertions made by the subject task's own report",
    collectorProducers: ["sqlite3-cli", "curl-http-probe", "shasum-256", "pm2-supervisor"],
    statement: "Every verdict below was decided by the recorded executions, independently of the subject report's narration.",
    subjectTask: subjectTask && {
      id: subjectTask.id, status: subjectTask.status, assignedTo: subjectTask.assigned_to,
      createdAt: subjectTask.created_at, updatedAt: subjectTask.updated_at,
      responseBytes: Buffer.byteLength(report), responseSha256: sha256(report),
    },
    subjectOfSubjectTask: sosTask && {
      id: sosTask.id, status: sosTask.status, assignedTo: sosTask.assigned_to, updatedAt: sosTask.updated_at,
    },
    citations: { citedRunIds, citedReceiptIds, citedPaths, citedArtifacts },
    ledger: {
      citedRuns: citedRuns.map(({ results_json, ...rest }) => rest),
      citedRunResults: primaryResults,
      citedReceipts, citedConsumptions,
      runsForReportingTask: ownRuns, receiptsForReportingTask: ownReceipts,
      verificationAuditForReportingTask: auditRows,
      teamRuns, rejectedRuns: rejectedRuns.map(({ results_json, ...rest }) => rest),
      orphanReceipts, loops,
    },
    processes,
    assertions,
    assertionTotals: {
      total: assertions.length,
      upheld: assertions.filter(a => a.verdict === "upheld").length,
      contradicted: contradicted.length,
      unadjudicated,
    },
    findings,
    bindingDefects,
    counters: {
      assertionsExtracted: assertions.length,
      assertionsUnadjudicated: unadjudicated,
      findingsRecorded: findings.length,
      knownBindingDefectClasses: bindingDefects.length,
      independentSourcesProbed: 4,
    },
    executions,
  };

  const bundlePath = path.join(DIR, "evidence-bundle.json");
  await fs.writeFile(bundlePath, JSON.stringify(bundle, null, 2), "utf8");

  const shasumRes = await exec("shasum -a 256 evidence-bundle.json", "/usr/bin/shasum", ["-a", "256", bundlePath]);
  const shasumHash = shasumRes.stdout.trim().split(/\s+/)[0];
  const nodeHash = sha256(await fs.readFile(bundlePath));
  await fs.writeFile(path.join(DIR, "integrity-attestation.json"), JSON.stringify({
    bundlePath, nodeCryptoSha256: nodeHash, shasumBinarySha256: shasumHash,
    agree: nodeHash === shasumHash, shasumExitCode: shasumRes.exitCode,
    observedAt: new Date().toISOString(),
  }, null, 2), "utf8");

  const summary = {
    bundlePath, bundleSha256: nodeHash,
    assertionTotals: bundle.assertionTotals,
    findings: findings.map(f => ({ id: f.id, severity: f.severity, title: f.title })),
    counters: bundle.counters,
    executions: executions.map(e => ({ name: e.name, exitCode: e.exitCode, durationMs: e.durationMs,
      commandHash: e.commandHash, outputHash: e.outputHash })),
  };
  await fs.writeFile(path.join(DIR, "collection-summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
