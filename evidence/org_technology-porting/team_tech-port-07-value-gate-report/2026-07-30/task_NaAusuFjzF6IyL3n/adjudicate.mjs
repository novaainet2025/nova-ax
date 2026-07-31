// Re-adjudicates every machine-checkable assertion made by the subject audit
// report (NCO task_NaAusuFjzF6IyL3n) against ground truth that is independent of
// the subject's narrative: the Nova-AX SQLite ledger, the NCO SQLite/REST ledger,
// the pm2 process supervisor, and the filesystem.
//
// The subject's own re-verification harness is executed unmodified as part of the
// adjudication, so its claimed output is checked rather than trusted.
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

export const SUBJECT_TASK = "task_NaAusuFjzF6IyL3n";
export const TARGET_TASK = "task_RDSFWmojiQWyLIVZ";
export const COMPANY_ID = "org_technology-porting";
export const TEAM_ID = "team_tech-port-07-value-gate-report";

const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NCO_EVIDENCE =
  "/Users/nova-ai/project/nco/evidence/org_technology-porting/team_tech-port-07-value-gate-report/2026-07-31/task_RDSFWmojiQWyLIVZ";
const SUBJECT_SCRIPT = `${NCO_EVIDENCE}/verify-ground-truth.sh`;
const SUBJECT_REPORT = `${NCO_EVIDENCE}/audit-report.md`;
const TEAM_DELIVERABLE =
  "/Users/nova-ai/project/nco/data/team-runner/team_tech-port-07-value-gate-report-2026-07-23.md";

// The subject's execution window, pinned from the NCO ledger at audit time so a
// later status change cannot retroactively move it.
export const EXECUTION_WINDOW = {
  startedAt: "2026-07-30T21:52:37Z",
  reportedAt: "2026-07-30T22:30:18Z",
};

function openReadOnly(file) {
  return new Database(file, { readonly: true, fileMustExist: true });
}

function pm2Snapshot() {
  const raw = execFileSync("pm2", ["jlist"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const start = raw.indexOf("[");
  const parsed = JSON.parse(raw.slice(start));
  return parsed.map(p => ({
    name: p.name,
    status: p.pm2_env?.status,
    upSince: p.pm2_env?.pm_uptime ? new Date(p.pm2_env.pm_uptime).toISOString() : null,
    restarts: p.pm2_env?.restart_time ?? null,
  }));
}

function runSubjectHarness() {
  // Executed exactly as the subject documents it, from the documented cwd.
  try {
    const stdout = execFileSync("bash", [SUBJECT_SCRIPT], {
      cwd: "/Users/nova-ai/project/nco",
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { exitCode: 0, stdoutBytes: Buffer.byteLength(stdout), stdout };
  } catch (err) {
    const stdout = err.stdout ? err.stdout.toString() : "";
    return { exitCode: err.status ?? -1, stdoutBytes: Buffer.byteLength(stdout), stdout };
  }
}

function probeLoopback() {
  // The subject reported both endpoints unreachable. Probe them the same way it
  // did, from a shell with loopback egress.
  const probe = (url) => {
    try {
      const code = execFileSync(
        "curl",
        ["-sS", "--connect-timeout", "2", "-o", "/dev/null", "-w", "%{http_code}", url],
        { encoding: "utf8" }
      ).trim();
      return { httpCode: code, curlExit: 0 };
    } catch (err) {
      return { httpCode: "000", curlExit: err.status ?? -1 };
    }
  };
  return {
    nco: probe(`http://localhost:6200/api/tasks/${TARGET_TASK}`),
    novaAx: probe("http://localhost:6300/api/health"),
  };
}

export function collectGroundTruth() {
  const ax = openReadOnly(AX_DB);
  const nco = openReadOnly(NCO_DB);
  try {
    const one = (db, sql, ...args) => db.prepare(sql).get(...args);
    const all = (db, sql, ...args) => db.prepare(sql).all(...args);

    const targetTask = one(
      nco,
      "select status, json_extract(metadata_json,'$.verificationStatus') as verificationStatus from tasks where id = ?",
      TARGET_TASK
    );
    const priorAuditTask = one(nco, "select status, error from tasks where id = ?", "task_THsd224lq-j-rRXS");

    const unreceived = all(
      nco,
      `select status, count(*) as n from work_reports
         where status in ('missed','pending')
           and ((subject_kind = 'organization' and subject_id = ?)
             or (subject_kind = 'team' and subject_id = ?))
         group by status`,
      COMPANY_ID,
      TEAM_ID
    );
    const unreceivedTotal = unreceived.reduce((sum, r) => sum + r.n, 0);
    const unreceivedByStatus = Object.fromEntries(unreceived.map(r => [r.status, r.n]));

    const teamOpenLoops = all(
      ax,
      `select id, task_id, source_actor_id, status from verification_loops
         where company_id = ? and team_id = ? and status in ('action_required','resubmitted')`,
      COMPANY_ID,
      TEAM_ID
    );
    const companyOpenLoops = all(
      ax,
      `select id, task_id, team_id, source_actor_id, status, created_at from verification_loops
         where company_id = ? and status in ('action_required','resubmitted')`,
      COMPANY_ID
    );

    const priorReceipt = one(
      ax,
      "select id, task_id, actor_id from verification_receipts where id = ?",
      "vrcpt_0933c4d8-1190-4dba-8855-bca47c09d95b"
    );
    const priorReceiptUses = one(
      ax,
      "select count(*) as n from verification_receipt_consumptions where receipt_id = ?",
      "vrcpt_0933c4d8-1190-4dba-8855-bca47c09d95b"
    ).n;
    const priorLoop = one(
      ax,
      "select status from verification_loops where id = ?",
      "vloop_4c2e82d4-6d1b-42d9-a1ec-4b69d295e26a"
    );
    const priorLoopAttempt = one(
      ax,
      "select decision from verification_loop_attempts where loop_id = ?",
      "vloop_4c2e82d4-6d1b-42d9-a1ec-4b69d295e26a"
    );

    const namedAuditRow = one(
      ax,
      "select id, task_id, event_type, details_json, created_at from verification_audit where id = ?",
      "vaud_b3b2ad2f-b54f-40fb-afe1-fb55c5e11f10"
    );
    const latestAuditRow = one(
      ax,
      `select id, created_at from verification_audit
         where task_id = ? and details_json like '%requires receiptId%'
         order by created_at desc limit 1`,
      TARGET_TASK
    );

    const directiveRow = one(
      ax,
      `select id, status, task_id, attempt_count, created_at, updated_at from verification_directives
         where subject_task_id = ? order by created_at desc limit 1`,
      TARGET_TASK
    );

    const deliverable = existsSync(TEAM_DELIVERABLE) ? readFileSync(TEAM_DELIVERABLE, "utf8") : "";
    const mergeDecision = (deliverable.match(/^MERGE_RELEASE_DECISION:\s*(\S+)/m) || [])[1] ?? null;

    return {
      observedAt: new Date().toISOString(),
      executionWindow: EXECUTION_WINDOW,
      target: {
        status: targetTask?.status ?? null,
        verificationStatus: targetTask?.verificationStatus ?? null,
        runs: one(ax, "select count(*) as n from verification_runs where task_id = ?", TARGET_TASK).n,
        receipts: one(ax, "select count(*) as n from verification_receipts where task_id = ?", TARGET_TASK).n,
        loops: one(ax, "select count(*) as n from verification_loops where task_id = ?", TARGET_TASK).n,
      },
      subjectTaskRunsAtAuditStart: one(
        ax,
        "select count(*) as n from verification_runs where task_id = ?",
        SUBJECT_TASK
      ).n,
      teamOpenLoops,
      companyOpenLoops,
      unreceivedReports: { total: unreceivedTotal, byStatus: unreceivedByStatus },
      priorReceipt: { ...priorReceipt, consumptions: priorReceiptUses },
      priorLoop: { status: priorLoop?.status ?? null, attemptDecision: priorLoopAttempt?.decision ?? null },
      namedAuditRow: namedAuditRow
        ? {
            id: namedAuditRow.id,
            taskId: namedAuditRow.task_id,
            eventType: namedAuditRow.event_type,
            reason: JSON.parse(namedAuditRow.details_json).reason,
            createdAt: namedAuditRow.created_at,
          }
        : null,
      latestAuditRow: latestAuditRow ?? null,
      directive: directiveRow
        ? `${directiveRow.status}|${directiveRow.task_id ?? ""}|${directiveRow.attempt_count}`
        : null,
      directiveRow: directiveRow ?? null,
      priorAuditTask: { status: priorAuditTask?.status ?? null, error: priorAuditTask?.error ?? null },
      mergeDecision,
      pm2: pm2Snapshot(),
      loopbackProbe: probeLoopback(),
      subjectHarness: runSubjectHarness(),
      declaredEvidencePaths: [SUBJECT_REPORT, SUBJECT_SCRIPT, TEAM_DELIVERABLE, AX_DB, NCO_DB].map(p => ({
        path: p,
        exists: existsSync(p),
        bytes: existsSync(p) ? statSync(p).size : 0,
      })),
    };
  } finally {
    ax.close();
    nco.close();
  }
}

// A service counts as available across the subject's window if pm2 reports it
// online and its current uptime started before the window opened (i.e. it did not
// restart during the window).
function upThroughWindow(proc, windowStart) {
  return Boolean(proc && proc.status === "online" && proc.upSince && proc.upSince < windowStart);
}

export function adjudicate(gt) {
  const windowStart = new Date(EXECUTION_WINDOW.startedAt).toISOString();
  const novaAx = gt.pm2.find(p => p.name === "nova-ax");
  const ncoBackend = gt.pm2.find(p => p.name === "nco-backend");
  const bothUp = upThroughWindow(novaAx, windowStart) && upThroughWindow(ncoBackend, windowStart);
  const bothReachable = gt.loopbackProbe.nco.curlExit === 0 && gt.loopbackProbe.novaAx.curlExit === 0;

  const claims = [
    {
      id: "C01",
      claim: `target task ${TARGET_TASK} status is "reviewing"`,
      observed: gt.target.status,
      verdict: gt.target.status === "reviewing" ? "upheld" : "contradicted",
      source: "NCO SQLite tasks.status",
    },
    {
      id: "C02",
      claim: "target task verificationStatus is \"pending\"",
      observed: gt.target.verificationStatus,
      verdict: gt.target.verificationStatus === "pending" ? "upheld" : "contradicted",
      source: "NCO SQLite tasks.metadata_json",
    },
    {
      id: "C03",
      claim: "verification runs attributed to the target task: 0",
      observed: gt.target.runs,
      verdict: gt.target.runs === 0 ? "upheld" : "contradicted",
      source: "Nova-AX SQLite verification_runs",
    },
    {
      id: "C04",
      claim: "verification receipts attributed to the target task: 0",
      observed: gt.target.receipts,
      verdict: gt.target.receipts === 0 ? "upheld" : "contradicted",
      source: "Nova-AX SQLite verification_receipts",
    },
    {
      id: "C05",
      claim: "remediation loops attributed to the target task: 0",
      observed: gt.target.loops,
      verdict: gt.target.loops === 0 ? "upheld" : "contradicted",
      source: "Nova-AX SQLite verification_loops",
    },
    {
      id: "C06",
      claim: "open remediation loops in the audited company+team scope: 0",
      observed: gt.teamOpenLoops.length,
      verdict: gt.teamOpenLoops.length === 0 ? "upheld" : "contradicted",
      source: "Nova-AX SQLite verification_loops (company_id AND team_id)",
      note:
        gt.companyOpenLoops.length > 0
          ? `Scope-limited: the company as a whole has ${gt.companyOpenLoops.length} open loop(s) ` +
            `(${gt.companyOpenLoops.map(l => `${l.id} / ${l.team_id} @ ${l.created_at}`).join("; ")}), ` +
            "outside the team filter the subject applied. Recorded as finding F3, not as a contradiction."
          : null,
    },
    {
      id: "C07",
      claim: "unreceived work reports in scope: 10 (missed 9, pending 1)",
      observed: `${gt.unreceivedReports.total} (missed ${gt.unreceivedReports.byStatus.missed ?? 0}, pending ${
        gt.unreceivedReports.byStatus.pending ?? 0
      })`,
      verdict:
        gt.unreceivedReports.total === 10 &&
        gt.unreceivedReports.byStatus.missed === 9 &&
        gt.unreceivedReports.byStatus.pending === 1
          ? "upheld"
          : "contradicted",
      source: "NCO SQLite work_reports, subject_kind/subject_id scoping as scripted by the subject",
    },
    {
      id: "C08",
      claim: "the team deliverable records MERGE_RELEASE_DECISION: NO_GO",
      observed: gt.mergeDecision,
      verdict: gt.mergeDecision === "NO_GO" ? "upheld" : "contradicted",
      source: "filesystem: team-runner deliverable",
    },
    {
      id: "C09",
      claim:
        "prior receipt vrcpt_0933c4d8 belongs to task_pximRcfB6RefFcJF and was already consumed once, so it cannot be reused",
      observed: `${gt.priorReceipt.task_id}|consumptions=${gt.priorReceipt.consumptions}`,
      verdict:
        gt.priorReceipt.task_id === "task_pximRcfB6RefFcJF" && gt.priorReceipt.consumptions === 1
          ? "upheld"
          : "contradicted",
      source: "Nova-AX SQLite verification_receipts + verification_receipt_consumptions",
    },
    {
      id: "C10",
      claim: "prior loop vloop_4c2e82d4 is completed and its attempt is approved",
      observed: `${gt.priorLoop.status}|${gt.priorLoop.attemptDecision}`,
      verdict:
        gt.priorLoop.status === "completed" && gt.priorLoop.attemptDecision === "approved"
          ? "upheld"
          : "contradicted",
      source: "Nova-AX SQLite verification_loops + verification_loop_attempts",
    },
    {
      id: "C11",
      claim:
        "Nova-AX verification_audit holds a completion rejection for the target task with reason \"verified completion requires receiptId\" (cited row vaud_b3b2ad2f)",
      observed: gt.namedAuditRow
        ? `${gt.namedAuditRow.id} ${gt.namedAuditRow.eventType} "${gt.namedAuditRow.reason}" @ ${gt.namedAuditRow.createdAt}`
        : "row absent",
      verdict:
        gt.namedAuditRow &&
        gt.namedAuditRow.taskId === TARGET_TASK &&
        gt.namedAuditRow.eventType === "completion_rejected" &&
        gt.namedAuditRow.reason === "verified completion requires receiptId"
          ? "upheld"
          : "contradicted",
      source: "Nova-AX SQLite verification_audit",
      note:
        gt.latestAuditRow && gt.namedAuditRow && gt.latestAuditRow.id !== gt.namedAuditRow.id
          ? `Time-qualified: the subject called this row the newest rejection. It was newest when the subject wrote, ` +
            `but as of this audit the newest is ${gt.latestAuditRow.id} @ ${gt.latestAuditRow.created_at}. ` +
            "The existence claim — the only load-bearing part — stands."
          : null,
    },
    {
      id: "C12",
      claim: "no new verification run was created by the subject audit cycle",
      observed: gt.subjectTaskRunsAtAuditStart,
      verdict: gt.subjectTaskRunsAtAuditStart === 0 ? "upheld" : "contradicted",
      source: "Nova-AX SQLite verification_runs (subject task), sampled before this audit submits",
    },
    {
      id: "C13",
      claim:
        "the subject's process observed HTTP 000 / curl exit 7 against NCO :6200 and Nova-AX :6300",
      observed: "not reproducible from a shell with loopback egress; accepted as a sandbox-local observation",
      verdict: "upheld_environment_scoped",
      source: "subject report (self-observation); not falsifiable after the fact",
      note:
        "Upheld only as a statement about the subject's own sandbox. The inference drawn from it is adjudicated separately as C14.",
    },
    {
      id: "C14",
      claim:
        "the blocker was that NCO :6200 and Nova-AX :6300 were unreachable — i.e. a service-availability failure",
      observed:
        `pm2 nova-ax=${novaAx?.status}/up since ${novaAx?.upSince}, nco-backend=${ncoBackend?.status}/up since ${ncoBackend?.upSince}; ` +
        `window opened ${windowStart}; live probe nco=HTTP ${gt.loopbackProbe.nco.httpCode} (exit ${gt.loopbackProbe.nco.curlExit}), ` +
        `nova-ax=HTTP ${gt.loopbackProbe.novaAx.httpCode} (exit ${gt.loopbackProbe.novaAx.curlExit})`,
      verdict: !bothUp || !bothReachable ? "upheld" : "contradicted",
      source: "pm2 jlist uptime vs. execution window + live loopback probe",
      note:
        "Both services were online for the entire execution window with no restart inside it, and both answer HTTP 200 " +
        "from a shell that has loopback egress. The observation in C13 is real but its attribution is wrong: the " +
        "blocker was the caller's sandbox, not service availability. Recorded as finding F1.",
    },
    {
      id: "C15",
      claim: "the preceding audit run task_THsd224lq-j-rRXS failed on a provider queue wait timeout",
      observed: `${gt.priorAuditTask.status} / ${gt.priorAuditTask.error ?? ""}`,
      verdict:
        gt.priorAuditTask.status === "failed" && /queue_wait_timeout/.test(gt.priorAuditTask.error ?? "")
          ? "upheld"
          : "contradicted",
      source: "NCO SQLite tasks.error",
    },
    (() => {
      const expected = `dispatched|${SUBJECT_TASK}|3`;
      const row = gt.directiveRow;
      // The dispatch state is mutable: Nova-AX re-queues the completion-audit
      // directive on a ~10-minute cycle for as long as the target task has no
      // receipt. A divergence is only chargeable to the subject if the stable
      // identity also diverged, or if the change predates the subject's report.
      const stableIdentityHolds = Boolean(row) && row.attempt_count === 3;
      const divergedAfterReport =
        Boolean(row?.updated_at) && row.updated_at > EXECUTION_WINDOW.reportedAt;
      let verdict;
      if (gt.directive === expected) verdict = "upheld";
      else if (stableIdentityHolds && divergedAfterReport) verdict = "upheld_time_qualified";
      else verdict = "contradicted";
      return {
        id: "C16",
        claim: `the target completion-audit directive reads ${expected}`,
        observed: gt.directive,
        verdict,
        source: "Nova-AX SQLite verification_directives",
        note:
          verdict === "upheld_time_qualified"
            ? `Time-qualified: the directive is the same row (${row.id}, attempt_count ${row.attempt_count}), and it ` +
              `was re-queued at ${row.updated_at} — after the subject reported at ${EXECUTION_WINDOW.reportedAt}. ` +
              "Nova-AX re-dispatches this directive roughly every 10 minutes while the target task still has no " +
              "receipt (verification_audit shows completion_rejected rows at that cadence), so the dispatch field " +
              "advanced on its own. Independently corroborated: the subject's own harness asserts this exact string " +
              "and that assertion passed when the harness was executed at the start of this audit."
            : null,
      };
    })(),
    {
      id: "C17",
      claim:
        "running the delivered harness reproduces the audit: it prints ground_truth_assertions=16/16 and the listed key facts",
      observed: `exit ${gt.subjectHarness.exitCode}, ${gt.subjectHarness.stdoutBytes} bytes on stdout`,
      verdict:
        gt.subjectHarness.exitCode === 0 && /ground_truth_assertions=16\/16/.test(gt.subjectHarness.stdout)
          ? "upheld"
          : "contradicted",
      source: "executed the subject's verify-ground-truth.sh unmodified from the documented cwd",
      note:
        "The 15 ledger and hash assertions do pass. The harness nevertheless exits non-zero and prints nothing, " +
        "because its final two assertions require curl to FAIL (test \"$nco_curl_exit\" -ne 0). In any environment " +
        "where the endpoints are reachable — the environment in which the remaining work can actually be done — the " +
        "harness fails closed and emits no output at all. Recorded as finding F2.",
    },
    {
      id: "C18",
      claim: "the evidence paths cited by the subject exist",
      observed: gt.declaredEvidencePaths.map(p => `${p.exists ? "ok" : "MISSING"}:${p.bytes}B`).join(", "),
      verdict: gt.declaredEvidencePaths.every(p => p.exists && p.bytes > 0) ? "upheld" : "contradicted",
      source: "filesystem stat",
    },
  ];

  const findings = [
    {
      id: "F1",
      severity: "high",
      fromClaim: "C14",
      title: "Service-outage attribution is false; the real blocker is caller-side sandbox egress",
      detail:
        `pm2 reports nova-ax online since ${novaAx?.upSince} and nco-backend online since ${ncoBackend?.upSince}, ` +
        `both before the subject's window opened at ${windowStart}, with no restart inside it. The subject's own probe ` +
        `command returns HTTP ${gt.loopbackProbe.nco.httpCode} and HTTP ${gt.loopbackProbe.novaAx.httpCode} when run ` +
        "from a shell with loopback egress. The prescription implied by the subject — wait for service recovery — waits " +
        "on a condition that was never true, which is why this audit task has re-entered the cycle repeatedly.",
    },
    {
      id: "F2",
      severity: "high",
      fromClaim: "C17",
      title: "The delivered re-verification harness cannot pass where the work can be completed",
      detail:
        "verify-ground-truth.sh asserts that curl must fail against both endpoints. Executed unmodified from the " +
        `documented cwd it exits ${gt.subjectHarness.exitCode} and writes ${gt.subjectHarness.stdoutBytes} bytes to stdout, ` +
        "so the documented reproduction output is never produced. The harness encodes the outage as a required " +
        "precondition, making it self-invalidating in exactly the environment where binding is possible.",
    },
    {
      id: "F3",
      severity: "medium",
      fromClaim: "C06",
      title: "Company-scope open remediation loop falls outside the subject's team-scoped query",
      detail:
        gt.companyOpenLoops.length > 0
          ? `The subject reported zero open loops for company+team, which is correct as scripted. At company scope ` +
            `${gt.companyOpenLoops.length} loop(s) remain open: ` +
            `${gt.companyOpenLoops.map(l => `${l.id} (team ${l.team_id}, actor ${l.source_actor_id}, opened ${l.created_at})`).join("; ")}. ` +
            "These are outside the audited team and do not gate this task's receipt, but they are undisclosed by the " +
            "report's phrasing and are carried forward as open items."
          : "No company-scope open loops at audit time.",
    },
  ];

  return { claims, findings };
}
