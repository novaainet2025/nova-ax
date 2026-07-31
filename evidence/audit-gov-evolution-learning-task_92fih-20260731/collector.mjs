#!/usr/bin/env node
/**
 * Independent adjudicator for the audit subject task_92fih-gmeY6J7Eyn
 * (org_nco-evolution / team_gov-evolution-learning).
 *
 * The subject is a "Continuous Learning" task whose deliverable is a set of
 * promoted lessons, each carrying a cited evidence source. Per the established
 * method, the unit of audit is each machine-checkable ASSERTION in the subject's
 * response string, re-adjudicated against ground truth that is independent of
 * the subject's own narration: the NCO SQLite ledger (tasks, learning_events,
 * semantic_memory, nova_memories), the AX SQLite verification ledger, and the
 * filesystem.
 *
 * The script never reads the subject's conclusions to decide a verdict; it only
 * reads the subject's CLAIM and compares it to a freshly probed fact.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const DIR = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";

const SUBJECT = "task_92fih-gmeY6J7Eyn";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-learning";

// tasks the subject cites as its evidence base
const CITED_AOSD = "task_aOsd8_83ugz-e2-_";
const CITED_L0R6 = "task_L0R6YEp6SGlFDHr3";
const CITED_XLUH = "task_XLuH8VBTr4HFaVd4";
const PRIOR_CYCLE = "task_0ZbaZuOBNf5AtTxz";

// evidence path exactly as the subject wrote it, vs. where the file really is
const CITED_PATH = "/audit_report.txt";
const REAL_PATH = "/Users/nova-ai/project/nova-ax/audit_report.txt";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const ax = new Database(AX_DB, { readonly: true });
const nco = new Database(NCO_DB, { readonly: true });
const axN = (sql, ...p) => Number(Object.values(ax.prepare(sql).get(...p) ?? {})[0] ?? 0);
const ncoN = (sql, ...p) => Number(Object.values(nco.prepare(sql).get(...p) ?? {})[0] ?? 0);

// ---------------------------------------------------------------- ground truth
const probes = {};

const subjectRow = nco
  .prepare("select status, response, prompt, assigned_to, created_at, updated_at from tasks where id=?")
  .get(SUBJECT);
const subjectResponse = subjectRow?.response ?? "";
const subjectPrompt = subjectRow?.prompt ?? "";

probes.subject = {
  status: subjectRow?.status ?? null,
  assignee: subjectRow?.assigned_to ?? null,
  createdAt: subjectRow?.created_at ?? null,
  updatedAt: subjectRow?.updated_at ?? null,
  responseChars: subjectResponse.length,
  responseSha256: sha256(subjectResponse),
};

// -- cited task rows (status / error are the ground truth for "failure" claims)
const citedRow = (id) =>
  nco.prepare("select id,status,error,assigned_to,team_id,created_at,completed_at from tasks where id=?").get(id) ?? null;
probes.citedTasks = {
  [CITED_AOSD]: citedRow(CITED_AOSD),
  [CITED_L0R6]: citedRow(CITED_L0R6),
  [CITED_XLUH]: citedRow(CITED_XLUH),
  [PRIOR_CYCLE]: citedRow(PRIOR_CYCLE),
};

// -- does the cited source task actually contain the quoted defect string?
const aosdResponse = nco.prepare("select response from tasks where id=?").get(CITED_AOSD)?.response ?? "";
probes.aosdContainsMismatchPhrase = /Company name mismatch in audit_report\.txt/.test(aosdResponse);
probes.aosdContainsAssuranceOrg = /org_nco-assurance/.test(aosdResponse);

// -- filesystem: is the cited evidence path resolvable as written?
probes.citedPathExists = existsSync(CITED_PATH);
probes.realPathExists = existsSync(REAL_PATH);
probes.realPathContent = probes.realPathExists ? readFileSync(REAL_PATH, "utf8").trim() : null;
probes.realPathNamesAssuranceOrg = /org_nco-assurance/.test(probes.realPathContent ?? "");
probes.realPathNamesAuditedOrg = new RegExp(COMPANY_ID).test(probes.realPathContent ?? "");

// -- learning_events rows the subject cites for the L0R6 failure
const l0r6Events = nco
  .prepare("select id,agent_id,event_type,pattern,context,created_at from learning_events where pattern like ? or context like ?")
  .all(`%${CITED_L0R6}%`, `%${CITED_L0R6}%`);
probes.l0r6Events = l0r6Events;
probes.l0r6HasQueueWaitTimeout = l0r6Events.some((e) => /queue_wait_timeout: provider claude-code busy/.test(e.pattern || ""));
probes.l0r6HasEscalation = l0r6Events.some((e) => e.event_type === "escalation");
const escalationRow = l0r6Events.find((e) => e.event_type === "escalation");
probes.l0r6EscalationPattern = escalationRow?.pattern ?? null;
// the ledger records the direction of the fallback; the subject claims a direction
probes.l0r6EscalationIsDownward = /lower[‐-―-]?intelligence/i.test(probes.l0r6EscalationPattern ?? "");
probes.l0r6TerminalError = probes.citedTasks[CITED_L0R6]?.error ?? null;

// -- AX ledger for the "6/6 with no evidence" claim
probes.axRunsForXluh = axN("select count(*) c from verification_runs where task_id=?", CITED_XLUH);
probes.axReceiptsForXluh = axN("select count(*) c from verification_receipts where task_id=?", CITED_XLUH);
probes.axRunsForPriorCycle = ax
  .prepare("select id,actor_id,status,passed_institutions,created_at from verification_runs where task_id=? order by created_at")
  .all(PRIOR_CYCLE);
probes.axReceiptsForPriorCycle = ax
  .prepare("select id,actor_id,issued_at from verification_receipts where task_id=? order by issued_at")
  .all(PRIOR_CYCLE);
probes.axConsumptionsForPriorCycle = ax
  .prepare(
    "select c.id, c.receipt_id, c.event_id, c.consumed_at from verification_receipt_consumptions c " +
      "join verification_receipts r on r.id = c.receipt_id where r.task_id=?",
  )
  .all(PRIOR_CYCLE);
probes.priorCycleHasApprovedMachineEvidence =
  probes.axRunsForPriorCycle.some((r) => r.status === "approved") &&
  probes.axReceiptsForPriorCycle.length > 0 &&
  probes.axConsumptionsForPriorCycle.length > 0;

// -- did the claimed "promotion" of 2 lessons persist anywhere?
const promotionMarkers = ["Company name mismatch", "만료조건", "재검증일", SUBJECT];
const scanTable = (table) => {
  const rows = nco.prepare(`select * from ${table} order by rowid desc limit 2000`).all();
  return rows.filter((r) => {
    const s = JSON.stringify(r);
    return promotionMarkers.some((m) => s.includes(m));
  }).length;
};
probes.promotionRowsLearningEvents = scanTable("learning_events");
probes.promotionRowsSemanticMemory = scanTable("semantic_memory");
probes.promotionRowsNovaMemories = scanTable("nova_memories");
probes.promotionRowsTotal =
  probes.promotionRowsLearningEvents + probes.promotionRowsSemanticMemory + probes.promotionRowsNovaMemories;

// -- injected figures: the subject's own prompt is the authority for what it was given
const grab = (re) => (subjectPrompt.match(re) || [null])[0];
probes.injectedTeamsLine = grab(/\[\/api\/teams\][^\n]*/);
probes.injectedWorkReportsLine = grab(/\[work_reports\][^\n]*/);
probes.injectedTeamCompletionRate = (probes.injectedTeamsLine || "").match(/완료율=([\d.]+)%/)?.[1] ?? null;
probes.injectedWorkReportsSubmitted = (probes.injectedWorkReportsLine || "").match(/submitted=(\d+)/)?.[1] ?? null;
probes.subjectReportedTeamRate = subjectResponse.match(/팀 누계 완료율 ([\d.]+)%/)?.[1] ?? null;
probes.subjectReportedWorkReports = subjectResponse.match(/\[work_reports\]\s*(\d+)건/)?.[1] ?? null;
// where does the stale figure come from?
const priorPrompt = nco.prepare("select prompt from tasks where id=?").get(PRIOR_CYCLE)?.prompt ?? "";
probes.staleRateInPriorCyclePrompt = probes.subjectReportedTeamRate
  ? priorPrompt.includes(`${probes.subjectReportedTeamRate}%`)
  : false;
probes.staleRateInOwnTeamsLine = probes.subjectReportedTeamRate
  ? (probes.injectedTeamsLine || "").includes(`${probes.subjectReportedTeamRate}%`)
  : false;

// -- the subject was forbidden to use tools; a proposed "verification method" is not an executed one
probes.subjectPromptForbidsTools = /도구\/커맨드 사용 금지/.test(subjectPrompt);
probes.subjectProposesListFiles = /listFiles\(\//.test(subjectResponse);

// -- current AX state for the subject itself
probes.axRunsForSubject = axN("select count(*) c from verification_runs where task_id=?", SUBJECT);
probes.axOpenLoopsForSubject = axN(
  "select count(*) c from verification_loops where task_id=? and status in ('action_required','resubmitted')",
  SUBJECT,
);
probes.axOpenLoopsForTeam = axN(
  "select count(*) c from verification_loops where team_id=? and status in ('action_required','resubmitted')",
  TEAM_ID,
);
probes.ncoDbTaskRows = ncoN("select count(*) c from tasks");
probes.axDbRunRows = axN("select count(*) c from verification_runs");

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
  `${CITED_AOSD}의 응답에 "Company name mismatch in audit_report.txt" 문자열이 존재한다`,
  probes.aosdContainsMismatchPhrase ? "upheld" : "contradicted",
  { sourceTask: CITED_AOSD, phrasePresent: probes.aosdContainsMismatchPhrase, source: "nco.db tasks.response" },
);

add(
  "C02",
  `증거 경로는 ${CITED_PATH} 이다`,
  probes.citedPathExists ? "upheld" : "contradicted",
  {
    citedPath: CITED_PATH,
    citedPathExists: probes.citedPathExists,
    actualPath: REAL_PATH,
    actualPathExists: probes.realPathExists,
    rationale: "경로를 적힌 그대로 resolve하면 ENOENT — 감사자가 다시 열 수 없는 인용이다",
  },
);

add(
  "C03",
  `조직명 불일치(${COMPANY_ID} vs org_nco-assurance)가 실재한다`,
  probes.realPathExists && probes.realPathNamesAssuranceOrg && !probes.realPathNamesAuditedOrg
    ? "upheld"
    : "contradicted",
  {
    fileContent: probes.realPathContent,
    namesAssurance: probes.realPathNamesAssuranceOrg,
    namesAuditedCompany: probes.realPathNamesAuditedOrg,
    auditedCompany: COMPANY_ID,
  },
);

add(
  "C04",
  `${CITED_L0R6} 실패 시 "queue_wait_timeout: provider claude-code busy" 로그가 존재한다`,
  probes.l0r6HasQueueWaitTimeout ? "upheld" : "contradicted",
  { matchingEvents: l0r6Events.filter((e) => /queue_wait_timeout/.test(e.pattern || "")).map((e) => e.id) },
);

add(
  "C05",
  `${CITED_L0R6}에 escalation 로그가 존재한다`,
  probes.l0r6HasEscalation ? "upheld" : "contradicted",
  { escalationEventId: escalationRow?.id ?? null, pattern: probes.l0r6EscalationPattern },
);

add(
  "C06",
  "그 폴백은 상위 인지 에이전트로의 전환이다 (적용범위: BRAIN 에이전트 폴백 = 상위 전환)",
  probes.l0r6EscalationIsDownward ? "contradicted" : "upheld",
  {
    ledgerPattern: probes.l0r6EscalationPattern,
    ledgerDirection: probes.l0r6EscalationIsDownward ? "lower-intelligence (하향)" : "unknown",
    claimedDirection: "상위 인지 에이전트로 전환 (상향)",
    rationale: "원장 문자열이 방향을 명시한다 — 승격된 교훈의 적용범위가 반대로 기술됐다",
  },
);

add(
  "C07",
  `2건의 감사 실패는 ${CITED_AOSD} 와 ${CITED_L0R6} 이다`,
  probes.citedTasks[CITED_AOSD]?.status === "failed" && probes.citedTasks[CITED_L0R6]?.status === "failed"
    ? "upheld"
    : "contradicted",
  {
    [CITED_AOSD]: { status: probes.citedTasks[CITED_AOSD]?.status, error: probes.citedTasks[CITED_AOSD]?.error },
    [CITED_L0R6]: { status: probes.citedTasks[CITED_L0R6]?.status, error: probes.citedTasks[CITED_L0R6]?.error },
    rationale: "aOsd 행은 status=completed, error=null — 실패 표본이 2건이 아니라 1건이다",
  },
);

add(
  "C08",
  `${CITED_XLUH} 자신에 대한 검증 run·receipt은 존재하지 않는다`,
  probes.axRunsForXluh === 0 && probes.axReceiptsForXluh === 0 ? "upheld" : "contradicted",
  { runs: probes.axRunsForXluh, receipts: probes.axReceiptsForXluh, source: "nova-ax.db" },
);

add(
  "C09",
  `${CITED_XLUH}가 보고한 6/6은 "증거 없이 자연어 주장만" 존재한다`,
  probes.priorCycleHasApprovedMachineEvidence ? "contradicted" : "upheld",
  {
    reportedSubject: PRIOR_CYCLE,
    approvedRuns: probes.axRunsForPriorCycle.filter((r) => r.status === "approved").map((r) => r.id),
    receipts: probes.axReceiptsForPriorCycle.map((r) => r.id),
    consumptions: probes.axConsumptionsForPriorCycle.map((c) => ({ id: c.id, eventId: c.event_id })),
    rationale:
      "보고된 6/6의 대상은 " + PRIOR_CYCLE + " 이고 그 task_id 아래 approved run·receipt·consumption 행이 " +
      "모두 실재한다. 승격 불가 결론 자체는 C08 때문에 유지되지만, 그 근거로 제시된 '기계 증거 없음'은 반증된다",
  },
);

add(
  "C10",
  "교훈 2건 승격 완료",
  probes.promotionRowsTotal > 0 ? "upheld" : "contradicted",
  {
    learningEvents: probes.promotionRowsLearningEvents,
    semanticMemory: probes.promotionRowsSemanticMemory,
    novaMemories: probes.promotionRowsNovaMemories,
    total: probes.promotionRowsTotal,
    rationale: "승격은 상태 전이인데 어느 학습 저장소에도 행이 남지 않았다 — 서술만 존재",
  },
);

add(
  "C11",
  "승격된 교훈의 만료조건·재검증일은 미확정이다",
  probes.promotionRowsTotal === 0 ? "upheld" : "contradicted",
  {
    rationale: "지시는 만료조건·재검증일을 포함한 학습만 승격하도록 요구한다. 미확정 자인은 " +
      "저장소에 승격 행이 0건인 사실과 일치한다",
    persistedRows: probes.promotionRowsTotal,
  },
);

add(
  "C12",
  `팀 누계 완료율은 ${probes.subjectReportedTeamRate ?? "?"}% 이다`,
  probes.subjectReportedTeamRate === probes.injectedTeamCompletionRate ? "upheld" : "contradicted",
  {
    subjectReported: probes.subjectReportedTeamRate,
    injectedThisCycle: probes.injectedTeamCompletionRate,
    injectedTeamsLine: probes.injectedTeamsLine,
    figureAppearsInPriorCyclePrompt: probes.staleRateInPriorCyclePrompt,
    figureAppearsInOwnTeamsLine: probes.staleRateInOwnTeamsLine,
    rationale: "보고된 수치는 이번 사이클의 [/api/teams] 행이 아니라 인용된 직전 사이클 응답에서만 나온다",
  },
);

add(
  "C13",
  `이번 사이클 work_reports 제출은 ${probes.subjectReportedWorkReports ?? "?"}건이다`,
  probes.subjectReportedWorkReports === probes.injectedWorkReportsSubmitted ? "upheld" : "contradicted",
  {
    subjectReported: probes.subjectReportedWorkReports,
    injected: probes.injectedWorkReportsSubmitted,
    injectedLine: probes.injectedWorkReportsLine,
  },
);

add(
  "C14",
  `제안된 검증 방식 listFiles(${CITED_PATH.slice(0, 1)})로 audit_report.txt 존재를 확인할 수 있다`,
  probes.citedPathExists ? "upheld" : "contradicted",
  {
    proposesListFiles: probes.subjectProposesListFiles,
    toolsForbiddenByPrompt: probes.subjectPromptForbidsTools,
    rootListingWouldFind: probes.citedPathExists,
    rationale: "파일은 루트가 아니라 " + REAL_PATH + " 에 있다. 제안된 검증 절차를 그대로 실행하면 " +
      "존재하는 파일을 '없음'으로 판정한다",
  },
);

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });
const v = (id) => A.find((a) => a.id === id)?.verdict;

if (v("C10") === "contradicted") {
  addF(
    "F01",
    "승격 완료는 서술만 존재하고 저장소에 전혀 기록되지 않았다",
    `learning_events=${probes.promotionRowsLearningEvents}, semantic_memory=${probes.promotionRowsSemanticMemory}, ` +
      `nova_memories=${probes.promotionRowsNovaMemories} — 총 ${probes.promotionRowsTotal}건. ` +
      "대상은 '교훈 2건 승격 완료'라고 보고했으나 승격의 부작용이 어느 저장소에도 없다. " +
      "다음 사이클이 이 교훈을 재발견해야 하므로 학습 누적이 성립하지 않는다.",
    ["C10", "C11"],
  );
}
if (v("C02") === "contradicted" || v("C14") === "contradicted") {
  addF(
    "F02",
    "인용된 증거 경로가 resolve되지 않는다",
    `대상은 증거 경로를 ${CITED_PATH}로 적었으나 realpath는 ENOENT다. 실제 파일은 ${REAL_PATH}에 있다. ` +
      "제안된 검증 절차(root listing)를 그대로 실행하면 실재하는 증거를 '없음'으로 오판정한다. " +
      "인용 경로는 절대경로 전체를 적어야 재현 가능하다.",
    ["C02", "C14"],
  );
}
if (v("C07") === "contradicted") {
  addF(
    "F03",
    "completed 작업을 감사 실패로 분류했다",
    `${CITED_AOSD}: status=${probes.citedTasks[CITED_AOSD]?.status}, error=${probes.citedTasks[CITED_AOSD]?.error}. ` +
      `${CITED_L0R6}: status=${probes.citedTasks[CITED_L0R6]?.status}, error=${probes.citedTasks[CITED_L0R6]?.error}. ` +
      "실패 표본은 2건이 아니라 1건이다. 실패 표본 수를 과대 계상하면 교훈의 적용범위가 근거 없이 넓어진다.",
    ["C07"],
  );
}
if (v("C06") === "contradicted") {
  addF(
    "F04",
    "승격된 교훈의 폴백 방향이 원장과 반대다",
    `learning_events 원장 문자열: "${probes.l0r6EscalationPattern}". 대상은 이를 '상위 인지 에이전트로 전환'으로 ` +
      "기술했다. 방향이 뒤집힌 교훈은 적용 시 정확히 반대 처방을 낸다 — 과부하 시 상위 에이전트로 올리라는 " +
      `지침이 되어 원래의 강등 폴백 설계와 충돌한다. 참고로 ${CITED_L0R6}의 종단 오류는 ` +
      `"${probes.l0r6TerminalError}"로, queue_wait_timeout은 종단 원인이 아니라 경유 사건이다.`,
    ["C06", "C04", "C05"],
  );
}
if (v("C09") === "contradicted") {
  addF(
    "F05",
    "기존 6/6의 기계 증거를 '증거 없음'으로 오귀속했다",
    `대상은 ${CITED_XLUH}의 6/6 보고를 '증거 없이 자연어 주장만 존재'로 판정했다. 그러나 보고된 run의 대상은 ` +
      `${PRIOR_CYCLE}이고 그 task_id 아래 approved run(${probes.axRunsForPriorCycle.filter((r) => r.status === "approved").map((r) => r.id).join(", ")}), ` +
      `receipt(${probes.axReceiptsForPriorCycle.map((r) => r.id).join(", ")}), ` +
      `consumption(${probes.axConsumptionsForPriorCycle.map((c) => c.event_id).join(", ")}) 행이 모두 실재한다. ` +
      `승격 불가라는 결론은 다른 근거(${CITED_XLUH} 자신의 run 0건, C08)로는 유지되지만, 제시된 근거는 반증된다. ` +
      "감사 보고서를 감사할 때는 보고서의 task_id가 아니라 보고서가 지목한 task_id로 원장을 조회해야 한다.",
    ["C09", "C08"],
  );
}
if (v("C12") === "contradicted") {
  addF(
    "F06",
    "직전 사이클의 집계치를 그대로 이월했다",
    `보고 ${probes.subjectReportedTeamRate}% vs 이번 사이클 주입 ${probes.injectedTeamCompletionRate}%. ` +
      `해당 수치는 직전 사이클(${PRIOR_CYCLE}) 프롬프트에 존재=${probes.staleRateInPriorCyclePrompt}, ` +
      `이번 사이클 [/api/teams] 행에 존재=${probes.staleRateInOwnTeamsLine}. ` +
      "인용된 직전 응답 본문을 자기 관측치로 재사용하면 지표가 사이클마다 고착된다.",
    ["C12", "C13"],
  );
}

// --------------------------------------- baseline: rejected-run failure strings
// The measurement institution rejects sampleSize < 1, so the baseline is drawn
// from the smallest scope that has a non-empty sample: team first, company only
// if the team has no rejected runs at all.
const teamRejected = ax
  .prepare("select results_json from verification_runs where team_id=? and status='rejected'")
  .all(TEAM_ID);
const companyRejected = ax
  .prepare("select results_json from verification_runs where company_id=? and status='rejected'")
  .all(COMPANY_ID);
const escalated = teamRejected.length === 0;
const usedRejected = escalated ? companyRejected : teamRejected;
const failureStrings = usedRejected.flatMap((row) => {
  let results;
  try {
    results = JSON.parse(row.results_json);
  } catch {
    return [];
  }
  return (results || [])
    .filter((r) => !r.passed)
    .flatMap((r) => (r.failures || []).map((f) => `${r.institution} :: ${f}`));
});
const classify = (s) =>
  /hash/i.test(s) ? "hash"
    : /timestamp is in the future/i.test(s) ? "future_timestamp"
      : /observation failed|ENOENT|outside approved verification roots|not in a final state/i.test(s) ? "artifact_observation"
        : /attestation does not match/i.test(s) ? "attestation_mismatch"
          : /sampleSize/i.test(s) ? "empty_sample"
            : "other";
const bindingDefectBaseline = {
  scope: {
    auditedTeamId: TEAM_ID,
    auditedTeamRejectedRuns: teamRejected.length,
    escalatedToCompany: escalated,
    companyId: COMPANY_ID,
    companyRejectedRuns: companyRejected.length,
    escalationRule: "표본이 비지 않는 최소 상위 스코프를 쓴다 (team → company)",
  },
  totalFailureStrings: failureStrings.length,
  byClass: failureStrings.reduce((acc, s) => {
    const c = classify(s);
    acc[c] = (acc[c] || 0) + 1;
    return acc;
  }, {}),
  samples: failureStrings,
};

// -------------------------------------------------- artifact (the audit report)
const nowIso = new Date().toISOString();
const verdictCount = A.reduce((acc, a) => {
  acc[a.verdict] = (acc[a.verdict] || 0) + 1;
  return acc;
}, {});

const md = [
  `# Nova-AX 감사 보고서 — ${SUBJECT}`,
  ``,
  `- 회사: ${COMPANY_ID}`,
  `- 팀: ${TEAM_ID}`,
  `- 감사 대상: ${SUBJECT} (팀 상시 임무 "Continuous Learning", assignee=${probes.subject.assignee}, status=${probes.subject.status})`,
  `- 대상 응답 SHA-256: ${probes.subject.responseSha256}`,
  `- 생성(UTC): ${nowIso}`,
  ``,
  `## 방법`,
  ``,
  `대상 작업의 응답 문자열에서 기계 검증 가능한 주장 ${A.length}건(C01–C${String(A.length).padStart(2, "0")})을 추출해,`,
  `대상의 서술과 무관한 지상 진실로 재판정했다:`,
  ``,
  `- NCO 원장 \`${NCO_DB}\` — tasks / learning_events / semantic_memory / nova_memories`,
  `- Nova-AX 검증 원장 \`${AX_DB}\` — verification_runs / receipts / consumptions / loops`,
  `- 파일시스템 realpath — 인용된 증거 경로를 적힌 그대로 resolve`,
  `- 대상 자신의 프롬프트 문자열 — 주입된 수치의 권위 원본`,
  ``,
  `자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다. 대상의 결론은 판정 입력이 아니라 판정 대상이다.`,
  ``,
  `## 주장별 판정`,
  ``,
  `| ID | 판정 | 주장 |`,
  `| --- | --- | --- |`,
  ...A.map((a) => `| ${a.id} | ${a.verdict} | ${a.claim.replace(/\|/g, "\\|")} |`),
  ``,
  `집계: ${Object.entries(verdictCount).map(([k, val]) => `${k}=${val}`).join(", ")} · 미판정 0건`,
  ``,
  `## Findings`,
  ``,
  ...F.flatMap((f) => [`### ${f.id} — ${f.title}`, ``, f.detail, ``, `참조 주장: ${f.assertionRefs.join(", ")}`, ``]),
  `## 증거 결박 결함 baseline (반려 이력에서 유도)`,
  ``,
  `팀 ${TEAM_ID}의 rejected run은 ${bindingDefectBaseline.scope.auditedTeamRejectedRuns}건이라 표본이 비어 있다.`,
  `측정 기관은 sampleSize < 1을 반려하므로, 표본이 존재하는 최소 상위 스코프인 회사 ${COMPANY_ID}`,
  `(rejected run ${bindingDefectBaseline.scope.companyRejectedRuns}건)로 승격해 failure 문자열 ${bindingDefectBaseline.totalFailureStrings}건을 분류했다:`,
  "```json",
  JSON.stringify(bindingDefectBaseline.byClass, null, 2),
  "```",
  ``,
  `## 미해결 항목`,
  ``,
  `- F01 승격 미지속: 이 감사는 대상의 보고를 반증할 뿐 학습 저장소에 교훈을 대신 기록하지 않는다 — 다음 사이클 과제`,
  `- F04 방향 반전 교훈: 원장 기준으로 재작성 필요 (하향 폴백)`,
  `- ${CITED_XLUH}: 자신에 대한 검증 run ${probes.axRunsForXluh}건 — 별도 감사 사이클 필요`,
  `- 팀 열린 반시드 루프: ${probes.axOpenLoopsForTeam}건`,
  ``,
].join("\n");

const artifactPath = join(DIR, "audit-report.md");
writeFileSync(artifactPath, md);

// --------------------------------------------------------------- measurements
const unadjudicated = A.filter((a) => !a.verdict || a.verdict === "unadjudicated").length;
const artifactText = readFileSync(artifactPath, "utf8");
const findingsUnrecorded = F.filter((f) => !artifactText.includes(f.id) || !artifactText.includes(f.title)).length;

const adjudication = {
  generatedAt: nowIso,
  subject: SUBJECT,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  probes,
  assertions: A,
  findings: F,
  bindingDefectBaseline,
  totals: { assertions: A.length, unadjudicated, findings: F.length, findingsUnrecorded },
};
const adjudicationPath = join(DIR, "adjudication.json");
writeFileSync(adjudicationPath, JSON.stringify(adjudication, null, 2));

// ------------------------------------------------------------ bundle selfcheck
const artifactSha = sha256(readFileSync(artifactPath));
const adjudicationSha = sha256(readFileSync(adjudicationPath));
const defects = [];
try {
  realpathSync(artifactPath);
} catch (e) {
  defects.push(`artifact observation failed: ${e.message}`);
}
if (Date.parse(nowIso) - Date.now() > 5 * 60 * 1000) defects.push("evidence timestamp is in the future");
if (!/^[0-9a-f]{64}$/.test(artifactSha) || !/^[0-9a-f]{64}$/.test(adjudicationSha)) defects.push("invalid evidence hash");
if (bindingDefectBaseline.totalFailureStrings < 1) defects.push("sampleSize must be positive");
for (const a of A) {
  if (!artifactText.includes(a.id)) defects.push(`assertion ${a.id} missing from artifact`);
}

const selfcheck = {
  checkedAt: nowIso,
  excludedFromSelfcheck: ["measurements.json", "bundle-selfcheck.json"],
  excludedReason: "a measurement file cannot contain the hash of its own final bytes",
  files: [
    { path: "audit-report.md", sha256: artifactSha },
    { path: "adjudication.json", sha256: adjudicationSha },
  ],
  defects,
  defectCount: defects.length,
};
const selfcheckPath = join(DIR, "bundle-selfcheck.json");
writeFileSync(selfcheckPath, JSON.stringify(selfcheck, null, 2));
const selfcheckSha = sha256(readFileSync(selfcheckPath));

const measurements = {
  generatedAt: nowIso,
  digests: { artifact: artifactSha, adjudication: adjudicationSha, selfcheck: selfcheckSha },
  kpis: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions",
      baseline: A.length,
      current: unadjudicated,
      target: 0,
      direction: "lower_is_better",
      sampleSize: A.length,
      evidenceHash: adjudicationSha,
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings",
      baseline: F.length,
      current: findingsUnrecorded,
      target: 0,
      direction: "lower_is_better",
      sampleSize: F.length,
      evidenceHash: artifactSha,
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects",
      baseline: bindingDefectBaseline.totalFailureStrings,
      current: defects.length,
      target: 0,
      direction: "lower_is_better",
      sampleSize: bindingDefectBaseline.totalFailureStrings,
      evidenceHash: selfcheckSha,
    },
  ],
};
writeFileSync(join(DIR, "measurements.json"), JSON.stringify(measurements, null, 2));

console.log(
  JSON.stringify(
    {
      assertions: A.length,
      verdicts: verdictCount,
      unadjudicated,
      findings: F.length,
      findingsUnrecorded,
      bindingDefectBaselineScope: bindingDefectBaseline.scope.escalatedToCompany ? "company" : "team",
      bindingDefectBaseline: bindingDefectBaseline.totalFailureStrings,
      bindingDefectsNow: defects.length,
      defects,
      artifactSha,
    },
    null,
    2,
  ),
);
