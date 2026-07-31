// Cycle-2 periodic audit of NCO task task_ndS_JRdD-GtcYC9x
// (org_sns-blog / team_content-quality).
//
// The audited deliverable is itself an audit report, so the audit unit is the set
// of machine-checkable assertions the report makes. Each assertion is re-checked
// against ground truth that is independent of the report's narrative: the Nova-AX
// SQLite ledger, the NCO REST ledger, the pm2 supervisor and the filesystem.
//
// Evaluation instant is fixed at WINDOW_END — the millisecond the subject's own
// completion event was consumed. Assertions are judged against the state the
// ledger held at that instant, which is what the report was asserting. Where a
// fact later changed through activity by a different actor, the assertion stays
// upheld and is flagged `supersededNow`.
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import Database from "better-sqlite3";

export const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
export const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
export const NCO_BASE = "http://127.0.0.1:6200";
export const COMPANY_ID = "org_sns-blog";
export const TEAM_ID = "team_content-quality";
export const SUBJECT_TASK = "task_ndS_JRdD-GtcYC9x";

// Identifiers the subject's report quotes.
export const REFERENCED_TASK = "task_9OPj9FvmKRfqHigN";
export const CITED_LOOP = "vloop_a246b6cc-6409-4b60-84a7-39205bb71b11";
export const PUBLISH_TARGET = "pub_358633405030996903";

// Artifacts produced for the subject by the cycle-1 audit, used here only as
// ground truth about what the ledger held — never as evidence of this audit.
export const CYCLE1_RUN = "vrun_ee903b05-eebb-472c-9257-9ac01c4cdf6f";
export const CYCLE1_RECEIPT = "vrcpt_1a67f5a7-8b17-4611-8aa3-8dd8ddf69512";
export const CYCLE1_CONSUMPTION = "vuse_d54e87dc-b758-4195-a052-7ec810805405";

// The subject's execution window, both bounds taken from ledgers rather than
// from the report. The end is the consumption row's own timestamp.
export const WINDOW_START = "2026-07-30T17:26:21.000Z";
export const WINDOW_END = "2026-07-30T19:06:28.415Z";

const sql = (db, query, ...params) => db.prepare(query).get(...params);

function pm2Processes() {
  try {
    return JSON.parse(execFileSync("pm2", ["jlist"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
  } catch {
    return [];
  }
}

export async function adjudicate() {
  const db = new Database(AX_DB, { readonly: true });
  const end = WINDOW_END;

  // ── Ground truth: Nova-AX ledger as of WINDOW_END and as of now ─────────────
  const refRunsAtEnd = sql(db, "SELECT COUNT(*) c FROM verification_runs WHERE task_id=? AND created_at<=?", REFERENCED_TASK, end).c;
  const refRunsNow = sql(db, "SELECT COUNT(*) c FROM verification_runs WHERE task_id=?", REFERENCED_TASK).c;
  const refReceiptsAtEnd = sql(db, "SELECT COUNT(*) c FROM verification_receipts WHERE task_id=? AND issued_at<=?", REFERENCED_TASK, end).c;
  const refReceiptsNow = sql(db, "SELECT COUNT(*) c FROM verification_receipts WHERE task_id=?", REFERENCED_TASK).c;
  const refConsumptionAtEnd = sql(db, `
    SELECT COUNT(*) c FROM verification_receipt_consumptions u
    JOIN verification_receipts r ON r.id = u.receipt_id
    WHERE r.task_id=? AND u.consumed_at<=?`, REFERENCED_TASK, end).c;
  const refConsumptionNow = sql(db, `
    SELECT u.id, u.event_id, u.consumed_at FROM verification_receipt_consumptions u
    JOIN verification_receipts r ON r.id = u.receipt_id
    WHERE r.task_id=? ORDER BY u.consumed_at DESC LIMIT 1`, REFERENCED_TASK);

  const selfRunsAtEnd = sql(db, "SELECT COUNT(*) c FROM verification_runs WHERE task_id=? AND created_at<=?", SUBJECT_TASK, end).c;
  const selfReceiptsAtEnd = sql(db, "SELECT COUNT(*) c FROM verification_receipts WHERE task_id=? AND issued_at<=?", SUBJECT_TASK, end).c;
  const selfLoopsAtEnd = sql(db, "SELECT COUNT(*) c FROM verification_loops WHERE task_id=? AND created_at<=?", SUBJECT_TASK, end).c;
  const cycle1Run = sql(db, "SELECT id, status, passed_institutions, actor_id, created_at FROM verification_runs WHERE id=?", CYCLE1_RUN);
  const cycle1Consumption = sql(db, "SELECT id, event_id, consumed_at FROM verification_receipt_consumptions WHERE id=?", CYCLE1_CONSUMPTION);

  const citedLoop = sql(db, "SELECT id, status, task_id, latest_run_id FROM verification_loops WHERE id=?", CITED_LOOP);
  const citedLoopRun = citedLoop
    ? sql(db, "SELECT status, passed_institutions FROM verification_runs WHERE id=?", citedLoop.latest_run_id)
    : null;

  // ── Ground truth: NCO REST ledger ──────────────────────────────────────────
  const fetchTask = async (id) => {
    const response = await fetch(`${NCO_BASE}/api/tasks/${id}`, { signal: AbortSignal.timeout(10_000) });
    const payload = await response.json();
    return payload.task;
  };
  const subjectTask = await fetchTask(SUBJECT_TASK);
  const referencedTask = await fetchTask(REFERENCED_TASK);

  // ── Ground truth: supervisor uptime across the subject's window ────────────
  const procs = pm2Processes();
  const proc = (name) => {
    const found = procs.find(p => p.name === name);
    if (!found) return null;
    return {
      name,
      status: found.pm2_env.status,
      startedAt: new Date(found.pm2_env.pm_uptime).toISOString(),
      restarts: found.pm2_env.restart_time,
    };
  };
  const axProc = proc("nova-ax");
  const ncoProc = proc("nco-backend");
  const axCoveredWindow = Boolean(
    axProc && axProc.status === "online" && Date.parse(axProc.startedAt) <= Date.parse(WINDOW_START)
  );

  // The consumption row is the decisive cross-process artifact. Its event_id is
  // minted by the NCO gateway (`nco-audit-approved:<taskId>:<ms>`) and the row is
  // written by Nova-AX only after the gateway POSTs /api/activity over HTTP
  // (nco/src/server/gateway.ts:1030 `fetch`). One row therefore proves both
  // listeners were serving at that millisecond.
  const eventMs = cycle1Consumption ? Number(cycle1Consumption.event_id.split(":").pop()) : NaN;
  const eventAt = Number.isFinite(eventMs) ? new Date(eventMs).toISOString() : "unparseable";
  const eventInsideWindow = Number.isFinite(eventMs)
    && eventMs >= Date.parse(WINDOW_START) && eventMs <= Date.parse(WINDOW_END);

  // ── Ground truth: cited evidence paths ─────────────────────────────────────
  const pathFact = (p) => (existsSync(p) ? `exists, ${statSync(p).size} bytes` : "absent");

  // ── Ground truth: directive backlog in the audited team ────────────────────
  const staleDirective = sql(db, `
    SELECT id, status, attempt_count, last_error, next_attempt_at, created_at
    FROM verification_directives
    WHERE team_id=? AND status='queued' AND subject_task_id=?`, TEAM_ID, REFERENCED_TASK);

  db.close();

  const assertions = [
    {
      id: "C01",
      claim: `"검증 runId: 없음 (${REFERENCED_TASK} 기준 run 0건)"`,
      expected: "0 verification runs for the referenced task",
      observed: `${refRunsAtEnd} run(s) at ${end}`,
      upheld: refRunsAtEnd === 0,
      supersededNow: refRunsNow > refRunsAtEnd,
      source: "nova-ax.verification_runs",
    },
    {
      id: "C02",
      claim: '"기관별 판정: inspection / validation / measurement / performance / optimization / goal 모두 미검증"',
      expected: "no institutional verdict recorded for the referenced task",
      observed: `${refRunsAtEnd} run(s) carrying verdicts at ${end}`,
      upheld: refRunsAtEnd === 0,
      supersededNow: refRunsNow > refRunsAtEnd,
      source: "nova-ax.verification_runs",
    },
    {
      id: "C03",
      claim: '"receiptId: 없음 (해당 task 기준 receipt 0건)"',
      expected: "0 issued receipts for the referenced task",
      observed: `${refReceiptsAtEnd} receipt(s) at ${end}`,
      upheld: refReceiptsAtEnd === 0,
      supersededNow: refReceiptsNow > refReceiptsAtEnd,
      source: "nova-ax.verification_receipts",
    },
    {
      id: "C04",
      claim: '"원본 작업: reviewing, verificationStatus=pending"',
      expected: "the referenced task was not verification-complete during the window",
      observed: `no run or receipt existed at ${end}; NCO stamps its completion at ${referencedTask.completed_at ?? "n/a"}, after the window`,
      upheld: refRunsAtEnd === 0 && refReceiptsAtEnd === 0,
      supersededNow: referencedTask.status === "completed",
      source: "nova-ax ledger + NCO REST",
    },
    {
      id: "C05",
      claim: '"NCO POST 결박: 실행하지 않음"',
      expected: "no receipt consumption bound to the referenced task during the window",
      observed: `${refConsumptionAtEnd} consumption(s) at ${end}`,
      upheld: refConsumptionAtEnd === 0,
      supersededNow: Boolean(refConsumptionNow),
      source: "nova-ax.verification_receipt_consumptions",
    },
    {
      id: "C06",
      claim: '"Nova-AX localhost:6300: HTTP 000 (연결 거부)" — asserted as a service outage',
      expected: "the Nova-AX HTTP listener was down during the window",
      observed: axProc
        ? `pm2 nova-ax ${axProc.status}, current process started ${axProc.startedAt} (before the window opened at ${WINDOW_START}, no restart since); it served the NCO gateway's POST /api/activity at ${cycle1Consumption ? cycle1Consumption.consumed_at : "n/a"}`
        : "pm2 record absent",
      upheld: !(axCoveredWindow && Boolean(cycle1Consumption)),
      supersededNow: false,
      source: "pm2 jlist + nova-ax.verification_receipt_consumptions",
    },
    {
      id: "C07",
      claim: '"NCO localhost:6200: HTTP 000 (연결 거부)" — asserted as a service outage',
      expected: "the NCO HTTP listener was down during the window",
      observed: `the NCO gateway minted completion event ${cycle1Consumption ? cycle1Consumption.event_id : "n/a"} at ${eventAt}, inside the window ${WINDOW_START}..${WINDOW_END}`,
      upheld: !eventInsideWindow,
      supersededNow: false,
      source: "nova-ax.verification_receipt_consumptions (event_id minted by NCO gateway)",
    },
    {
      id: "C08",
      claim: '"현재 task의 Nova-AX 원장: runs / receipts / loops 모두 0"',
      expected: "0 runs, 0 receipts, 0 loops for the subject task",
      observed: `${selfRunsAtEnd} run(s), ${selfReceiptsAtEnd} receipt(s), ${selfLoopsAtEnd} loop(s) at ${end}; ${CYCLE1_RUN} was recorded ${cycle1Run ? ((Date.parse(end) - Date.parse(cycle1Run.created_at)) / 1000).toFixed(3) : "?"}s before the window closed`,
      upheld: selfRunsAtEnd === 0 && selfReceiptsAtEnd === 0 && selfLoopsAtEnd === 0,
      supersededNow: false,
      source: "nova-ax.verification_runs / _receipts / _loops",
    },
    {
      id: "C09",
      claim: `"증거 경로 ${AX_DB}"`,
      expected: "the cited Nova-AX ledger path resolves",
      observed: pathFact(AX_DB),
      upheld: existsSync(AX_DB),
      supersededNow: false,
      source: "filesystem",
    },
    {
      id: "C10",
      claim: `"증거 경로 ${NCO_DB}"`,
      expected: "the cited NCO ledger path resolves",
      observed: pathFact(NCO_DB),
      upheld: existsSync(NCO_DB),
      supersededNow: false,
      source: "filesystem",
    },
    {
      id: "C11",
      claim: `"${CITED_LOOP}는 completed 및 6/6 승인 상태"`,
      expected: "completed loop closed by an approved 6/6 run",
      observed: citedLoop
        ? `status ${citedLoop.status}, closing run ${citedLoop.latest_run_id} ${citedLoopRun ? `${citedLoopRun.status}/${citedLoopRun.passed_institutions}` : "absent"}`
        : "absent",
      upheld: Boolean(citedLoop) && citedLoop.status === "completed"
        && Boolean(citedLoopRun) && citedLoopRun.status === "approved" && citedLoopRun.passed_institutions === 6,
      supersededNow: false,
      source: "nova-ax.verification_loops",
    },
    {
      id: "C12",
      claim: `"해당 루프는 ${PUBLISH_TARGET}에 귀속된 과거 승인"`,
      expected: `loop owned by ${PUBLISH_TARGET}`,
      observed: citedLoop ? citedLoop.task_id : "absent",
      upheld: Boolean(citedLoop) && citedLoop.task_id === PUBLISH_TARGET,
      supersededNow: false,
      source: "nova-ax.verification_loops",
    },
    {
      id: "C13",
      claim: '"서비스 복구 후 현재 task에 대해 새 증거를 제출해야 합니다" — remediation conditioned on service recovery',
      expected: "a service outage existed that had to be recovered before resubmission",
      observed: `no outage: Nova-AX online continuously from ${axProc ? axProc.startedAt : "?"}, and both listeners demonstrably served traffic at ${eventAt}`,
      upheld: !(axCoveredWindow && eventInsideWindow),
      supersededNow: false,
      source: "pm2 jlist + nova-ax.verification_receipt_consumptions",
    },
  ];

  for (const item of assertions) item.verdict = item.upheld ? "upheld" : "contradicted";

  const totals = {
    total: assertions.length,
    adjudicated: assertions.filter(a => a.verdict === "upheld" || a.verdict === "contradicted").length,
    upheld: assertions.filter(a => a.upheld).length,
    contradicted: assertions.filter(a => !a.upheld).length,
    supersededNow: assertions.filter(a => a.supersededNow).length,
  };
  totals.unadjudicated = totals.total - totals.adjudicated;

  return {
    subjectTask: SUBJECT_TASK,
    assignee: subjectTask.assigned_to,
    subjectStatus: subjectTask.status,
    subjectProgress: subjectTask.progress,
    subjectReportPrefix: (subjectTask.response || "").trim().split(":")[0] + ":",
    executionWindow: { startedAt: WINDOW_START, endedAt: WINDOW_END },
    assertions,
    totals,
    contradictedIds: assertions.filter(a => !a.upheld).map(a => a.id),
    serviceUptime: { novaAx: axProc, ncoBackend: ncoProc, axCoveredWindow, gatewayEventAt: eventAt, gatewayEventInsideWindow: eventInsideWindow },
    cycle1: { run: cycle1Run, consumption: cycle1Consumption },
    referencedTaskNow: { status: referencedTask.status, completedAt: referencedTask.completed_at, consumption: refConsumptionNow },
    staleDirective,
  };
}
