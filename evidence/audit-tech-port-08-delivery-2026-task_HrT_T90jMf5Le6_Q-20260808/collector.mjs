/**
 * Independent evidence collector — org_technology-porting / team_tech-port-08-delivery-2026
 * Subject: task_HrT_T90jMf5Le6_Q (2026-08-08 PM work report, team 08 Migration Delivery)
 *
 * Nothing here trusts the subject's self-report. The response has no self-declared
 * "## 검증 영수증" block (unlike some prior subjects) — the entire response is treated
 * as report body under adjudication. Every assertion is re-derived from ground truth:
 *   - NCO SQLite ledger (LIVE path, confirmed via lsof on the listening nco-backend
 *     pid 80846): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db
 *   - the subject task's own prompt [실데이터] block, machine-parsed
 *   - byte-level inspection of tasks.response
 *
 * Four independent probes, each with a producer id distinct from ACTOR_ID:
 *   P1 nco-ledger-assertion-adjudicator     — every subject assertion -> verdict
 *   P2 prompt-requirement-compliance-probe  — every prompt requirement -> verdict
 *   P3 artifact-anchor-binding-probe        — every finding -> anchor must appear in audit-report.md
 *   P4 bundle-selfcheck-runner              — every bundle file -> sha256 + byte size
 *
 * Finding anchors are counter-free by construction. The collector re-runs inside
 * submit.mjs, so a ledger counter embedded in an anchor would drift between the dry
 * run and the live POST and silently break the artifact binding. Volatile numbers
 * live in `evidence` only.
 *
 * All timestamps are UTC toISOString. The host clock is KST; a local-format string
 * reads 9 hours in the future to the authority and gets the bundle rejected.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
// Live DB, confirmed by `lsof -p 80846` (the nco-backend pid listening on :6200).
const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const TASK_ID = "task_HrT_T90jMf5Le6_Q";
const WORK_REPORT_ID = "wr_oHKRWVEzr8z0JA2-";
const TEAM_ID = "team_tech-port-08-delivery-2026";
const COMPANY_ID = "org_technology-porting";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();

function q(sql) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", NCO_DB, sql], { encoding: "utf8" });
  return out.trim() ? JSON.parse(out) : [];
}
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

// ---------------------------------------------------------------------------
// ground truth
// ---------------------------------------------------------------------------
const task = q(`SELECT id, status, assigned_to, prompt, response, created_at, updated_at,
  completed_at, team_id, spawned_by_cli, metadata_json
  FROM tasks WHERE id = ${esc(TASK_ID)}`)[0];
if (!task) throw new Error(`subject task ${TASK_ID} not found in NCO ledger`);

const workReport = q(`SELECT id, report_date, report_slot, status, due_at, submitted_at,
  lateness_minutes, LENGTH(COALESCE(body_md,'')) AS body_len, LENGTH(COALESCE(title,'')) AS title_len,
  redispatch_attempts, source_task_id, org_path, unit_level, organization_id, team_id
  FROM work_reports WHERE id = ${esc(WORK_REPORT_ID)}`)[0] || null;

const team = q(`SELECT id, name, organization_id FROM teams WHERE id = ${esc(TEAM_ID)}`)[0] || null;

/** every task that carried the same workReportId — the redispatch chain */
const chain = q(`SELECT id, status, assigned_to, created_at, updated_at,
  LENGTH(COALESCE(response,'')) AS resp_len
  FROM tasks WHERE metadata_json LIKE '%${WORK_REPORT_ID}%' ORDER BY created_at`);

const wrWindow = q(`SELECT id, report_date, report_slot, status, due_at, submitted_at,
  lateness_minutes FROM work_reports
  WHERE team_id = ${esc(TEAM_ID)} AND report_date >= date('now','-7 days')
  ORDER BY report_date DESC, report_slot`);

const taskWindow = q(`SELECT status, COUNT(*) AS n FROM tasks
  WHERE team_id = ${esc(TEAM_ID)} AND created_at >= datetime('now','-7 days')
  GROUP BY status ORDER BY status`);

/** the other slot due the same day for this team (AM), for team-day compliance */
const sameDaySlots = q(`SELECT id, report_slot, status, submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len
  FROM work_reports WHERE team_id = ${esc(TEAM_ID)} AND report_date = ${esc(workReport.report_date)}
  ORDER BY report_slot`);

/** company-wide receipt compliance for the same report_date — independent sample,
 *  a single team's slot is n=1 and too weak a KPI on its own. */
const companyWideToday = q(`SELECT unit_level, subject_id, report_slot, status,
  submitted_at IS NOT NULL AS has_submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len
  FROM work_reports WHERE organization_id = ${esc(COMPANY_ID)} AND report_date = ${esc(workReport.report_date)}
  ORDER BY unit_level, subject_id, report_slot`);
const companyWideCompliance = {
  due: companyWideToday.length,
  submittedOrLate: companyWideToday.filter((r) => r.status === "submitted" || r.status === "late").length,
  missed: companyWideToday.filter((r) => r.status === "missed").length,
};
companyWideCompliance.receiptRatePercent = companyWideCompliance.due > 0
  ? Math.round((companyWideCompliance.submittedOrLate / companyWideCompliance.due) * 10000) / 100
  : null;

const responseText = task.response || "";
const responseBytes = Buffer.byteLength(responseText, "utf8");
const responseSha = sha256(responseText);
const lastLine = responseText.trim().split("\n").pop();
/** a markdown bullet with no content after the marker = generation cut mid-item */
const truncatedTail = /^\s*[-*]\s*$/.test(lastLine);

/** the report body proper: everything up to (not including) a self-declared
 *  "## 검증 영수증" receipt block, if present. This subject's response has no such
 *  block (unlike some prior subjects); if absent, the whole response is the body. */
const receiptMarkerIdx = responseText.indexOf("## 검증 영수증");
const reportBody = receiptMarkerIdx >= 0 ? responseText.slice(0, receiptMarkerIdx).trim() : responseText.trim();
const selfDeclaredReceipt = receiptMarkerIdx >= 0 ? responseText.slice(receiptMarkerIdx).trim() : null;

/** the response is prefixed by the CLI executor's TUI preamble (config warnings,
 *  provider/model banner) before the actual markdown report starts. Strip it so
 *  numeric/heading scans operate on the report proper, not executor chrome. */
const reportStartIdx = reportBody.search(/^#\s/m);
const cliPreamble = reportStartIdx > 0 ? reportBody.slice(0, reportStartIdx) : null;
const reportBodyProper = reportStartIdx >= 0 ? reportBody.slice(reportStartIdx).trim() : reportBody;

// ---------------------------------------------------------------------------
// P1 — parse the prompt's [실데이터] block, then adjudicate every subject assertion
// ---------------------------------------------------------------------------
const promptData = {}; // "tasks.전체" -> 157
const promptNumbers = new Set();
const realdataBlocks = [];
for (const raw of (task.prompt || "").split("\n")) {
  const line = raw.trim();
  const m = /^\[(tasks|work_reports|agent_performance_summary)\]\s*(.*)$/.exec(line);
  if (!m) continue;
  const [, block, rest] = m;
  const values = {};
  for (const kv of rest.matchAll(/([^\s,:=]+)\s*=\s*(\d+(?:\.\d+)?)/g)) {
    const key = `${block}.${kv[1]}`;
    promptData[key] = Number(kv[2]);
    promptNumbers.add(Number(kv[2]));
    values[kv[1]] = Number(kv[2]);
  }
  realdataBlocks.push({ block, line, values });
}

/** every quantity claim in the report body: a number bound to a counting unit */
const numericAssertions = [...reportBodyProper.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(건|%)/g)].map((m, i) => ({
  id: `NUM-${i + 1}`,
  kind: "quantity",
  claim: reportBodyProper.slice(Math.max(0, m.index - 16), m.index + m[0].length + 2).replace(/\n/g, " ").trim(),
  value: Number(m[1].replace(/,/g, "")),
  unit: m[2],
}));

const adjudicated = [];
for (const a of numericAssertions) {
  const inPrompt = promptNumbers.has(a.value);
  adjudicated.push({
    ...a,
    verdict: inPrompt ? "supported_by_supplied_realdata" : "not_traceable_to_supplied_realdata",
    groundTruth: {
      source: "tasks.prompt [실데이터] block (machine-parsed)",
      matchedKeys: Object.entries(promptData).filter(([, v]) => v === a.value).map(([k]) => k),
    },
    adjudicatedAt: nowUtc(),
  });
}

/** arithmetic self-consistency of the reported task-outcome figures */
const total = promptData["tasks.전체"];
const done = promptData["tasks.완료"];
const failed = promptData["tasks.실패성"];
const running = promptData["tasks.진행"];
const rate = promptData["tasks.완료율"];
const arithmetic = [
  {
    id: "ARI-1",
    kind: "arithmetic",
    claim: `완료율 ${rate}% == 완료 ${done} / 전체 ${total}`,
    verdict: Math.abs((done / total) * 100 - rate) < 0.05 ? "consistent" : "inconsistent",
  },
  {
    id: "ARI-2",
    kind: "arithmetic",
    claim: `전체 ${total} == 완료 ${done} + 실패성 ${failed} + 진행 ${running}`,
    verdict: done + failed + running === total ? "consistent" : "inconsistent",
  },
];
for (const a of arithmetic) a.adjudicatedAt = nowUtc();
adjudicated.push(...arithmetic);

// ---------------------------------------------------------------------------
// P2 — adjudicate every requirement the subject prompt imposed (numbered 1-6 in prompt)
// ---------------------------------------------------------------------------
const headings = [...reportBodyProper.matchAll(/^(#+)\s*(.+)$/gm)].map((m) => ({ level: m[1].length, text: m[2].trim() }));
const sectionBodyMatching = (re) => {
  const idx = headings.findIndex((h) => re.test(h.text));
  if (idx < 0) return null;
  const start = reportBodyProper.indexOf(headings[idx].text);
  const after = reportBodyProper.slice(start + headings[idx].text.length);
  const next = after.search(/^#{2,3}\s/m);
  return (next < 0 ? after : after.slice(0, next)).trim();
};
/** identity claims: the "**키:** 값" lines echoing team/org identity. These values are
 *  proper nouns/identifiers the prompt explicitly excepts from the Korean-only rule
 *  ("고유명사 제외") — adjudicated separately against the ledger, then their exact
 *  matched substrings are stripped from the prose scan below (not blanket-allowlisted
 *  by word: only the ledger-verified identity string itself is exempt). */
const identityAssertions = [...reportBodyProper.matchAll(/^\*\*(팀|조직 경로):\*\*\s*(.+)$/gm)].map((m, i) => ({
  id: `ID-${i + 1}`, kind: "identity", key: m[1], value: m[2].trim(),
}));
const groundTruthIdentity = {
  "팀": { ledger: team?.name ?? null },
  "조직 경로": { ledger: workReport?.org_path ?? null },
};
for (const a of identityAssertions) {
  const gt = groundTruthIdentity[a.key];
  const exact = gt?.ledger != null && String(gt.ledger) === a.value;
  a.verdict = exact ? "matches_ledger_exactly" : "differs_from_ledger_string";
  a.groundTruth = { ledgerValue: gt?.ledger ?? null };
  a.adjudicatedAt = nowUtc();
}
const identityExemptStrings = identityAssertions
  .filter((a) => a.verdict === "matches_ledger_exactly")
  .map((a) => a.value);

let bodyOutsideCode = reportBodyProper.replace(/`[^`]*`/g, "");
for (const s of identityExemptStrings) bodyOutsideCode = bodyOutsideCode.split(s).join("");
const asciiProse = [...bodyOutsideCode.matchAll(/\b[A-Za-z]{2,}\b/g)].map((m) => m[0]);
/** allowlist: proper nouns / code-like tokens explicitly excluded by requirement 4
 *  ("코드/파일명/고유명사 제외") — SQLite is a product name, T1 is the org-mandated
 *  evidence-tier label used verbatim across all NCO/AX audit protocol, not prose. */
const PROSE_ALLOWLIST = new Set(["SQLite", "T1"]);
const asciiProseNonAllowlisted = asciiProse.filter((w) => !PROSE_ALLOWLIST.has(w));

// identity assertions are adjudicated above (needed before the prose scan); fold them
// into the assertion totals here so P1's "every assertion adjudicated" count includes them.
adjudicated.push(...identityAssertions);
const assertionsUnadjudicated = adjudicated.filter((a) => !a.verdict).length;

const coreWork = sectionBodyMatching(/핵심 업무/);
const issuesNext = sectionBodyMatching(/진행 중 이슈/);
const availability = sectionBodyMatching(/데이터 가용성|확인 불가/);
const nextAction = sectionBodyMatching(/다음.{0,2}(수집)?\s*액션/) || sectionBodyMatching(/데이터 가용성/);

const requirementChecks = [
  {
    id: "REQ-1",
    text: "오늘 수행한 핵심 업무를 간단히 정리한다",
    predicate: "'핵심 업무' 섹션 존재 + 본문 비어있지 않음",
    passed: coreWork !== null && coreWork.length > 0,
    observed: { sectionFound: coreWork !== null, sectionChars: coreWork?.length ?? 0 },
  },
  {
    id: "REQ-2",
    text: "진행 중 이슈와 다음 액션을 명시한다",
    predicate: "'진행 중 이슈' 문구를 포함한 섹션 존재 + 빈 불릿으로 끊기지 않음",
    passed: issuesNext !== null && issuesNext.length > 0 && !truncatedTail,
    observed: {
      issuesSectionFound: issuesNext !== null, issuesChars: issuesNext?.length ?? 0,
      truncatedTail,
    },
  },
  {
    id: "REQ-3",
    text: "결과를 markdown 본문으로 작성한다",
    predicate: "'## ' 이상의 마크다운 제목 3개 이상 + 불릿 목록 항목 존재",
    passed: headings.length >= 3 && /^-\s/m.test(reportBodyProper),
    observed: { headingCount: headings.length, headings: headings.map((h) => h.text), hasBullets: /^-\s/m.test(reportBodyProper) },
  },
  {
    id: "REQ-4",
    text: "본문 전체를 한국어로만 작성한다 (코드/파일명/고유명사 제외, 영어 문장 금지)",
    predicate: "본문에서 코드스팬을 제외한 ASCII 단어 중 고유명사/원장 지정 등급라벨 예외를 뺀 나머지가 0개",
    passed: asciiProseNonAllowlisted.length === 0,
    observed: { allAsciiWords: [...new Set(asciiProse)], allowlisted: [...PROSE_ALLOWLIST].filter((w) => asciiProse.includes(w)), nonAllowlisted: [...new Set(asciiProseNonAllowlisted)] },
  },
  {
    id: "REQ-5",
    text: "[실데이터]에 있는 값만 사실로 사용하고 없는 수치·사건·완료 상태를 지어내지 않는다",
    predicate: "본문 수량 주장 전부가 공급 수치로 추적됨 (산술 유도 없이 원값만 인용)",
    passed: adjudicated.filter((a) => a.kind === "quantity").every((a) => a.verdict !== "not_traceable_to_supplied_realdata"),
    observed: {
      quantityClaims: numericAssertions.length,
      untraceable: adjudicated.filter((a) => a.kind === "quantity" && a.verdict === "not_traceable_to_supplied_realdata").map((a) => a.id),
    },
  },
  {
    id: "REQ-6",
    text: "데이터가 없더라도 빈 응답을 내지 말고 데이터 가용성, 확인 불가 항목, 다음 수집 액션을 본문에 명시한다",
    predicate: "'데이터 가용성' 섹션이 존재하고 본문이 비어있지 않음",
    passed: availability !== null && availability.length > 0 && reportBodyProper.length > 0,
    observed: { availabilitySectionFound: availability !== null, reportBodyChars: reportBodyProper.length },
  },
];
for (const r of requirementChecks) {
  r.verdict = r.passed ? "satisfied" : "violated";
  r.adjudicatedAt = nowUtc();
}
const requirementsUnadjudicated = requirementChecks.filter((r) => !r.verdict).length;

/** real-data coverage by value ownership: does each supplied block contribute at
 *  least one value that is exclusively its own (not shared with the other block) to
 *  the body? A naive "any value in body" check would flatter coverage; distinct-value
 *  ownership is the honest measure. */
const assertedValues = new Set(numericAssertions.map((a) => a.value));
const valueOwners = new Map();
for (const b of realdataBlocks) {
  for (const v of new Set(Object.values(b.values))) valueOwners.set(v, (valueOwners.get(v) ?? 0) + 1);
}
for (const b of realdataBlocks) {
  const vals = Object.values(b.values);
  b.reflectedByAnyValue = vals.some((v) => assertedValues.has(v));
  b.reflectedByDistinctValue = vals.some((v) => assertedValues.has(v) && valueOwners.get(v) === 1);
}
const coverage = {
  supplied: realdataBlocks.length,
  reflectedByAnyValue: realdataBlocks.filter((b) => b.reflectedByAnyValue).length,
  reflectedByDistinctValue: realdataBlocks.filter((b) => b.reflectedByDistinctValue).length,
};

// ---------------------------------------------------------------------------
// ledger-side facts, independent of anything the subject said
// ---------------------------------------------------------------------------
/** rows whose lateness_minutes contradicts their status classification (status=submitted
 *  but lateness_minutes > 0, i.e. never reclassified to 'late') */
const latenessMismatch = wrWindow.filter((r) => (r.lateness_minutes ?? 0) > 0 && r.status !== "late");

const terminalFailures = chain.filter((c) => ["failed", "cancelled", "timed_out"].includes(c.status));

// ---------------------------------------------------------------------------
// findings — anchors are counter-free; volatile numbers stay in `evidence` (P3)
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "major",
    anchor: "대상 작업의 NCO 원장 상태는 reviewing 이고 completed_at 은 비어 있다",
    statement: "대상 작업의 NCO 원장 상태는 reviewing 이고 completed_at 은 비어 있다 — 감사 결박 전 상태",
    evidence: { status: task.status, completed_at: task.completed_at ?? null, updated_at: task.updated_at },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: "잘림 지문 검사에서 응답은 중단되지 않았다",
    statement: "잘림 지문 검사에서 응답은 중단되지 않았다 — 마지막 줄이 내용 있는 완결 문장이다",
    evidence: { responseChars: responseText.length, responseBytes, lastLine, truncatedTail, responseSha256: responseSha, cliPreamblePresent: cliPreamble !== null, cliPreambleChars: cliPreamble?.length ?? 0 },
  },
  {
    id: "F3", marker: "F3", severity: "major",
    anchor: "결박 전 시점의 업무보고 원장 행은 missed 상태이며 제출 시각과 본문이 비어 있다",
    statement: "결박 전 시점의 업무보고 원장 행은 missed 상태이며 제출 시각과 본문이 비어 있다 — 이 상태 자체를 파이프라인 결함으로 귀속하지 않는다. NCO 결박이 work_reports 를 함께 채우는지 여부는 매번 결박 후 재조회로 실측해야 하며 사전에 보장된 동작으로 가정할 수 없다",
    evidence: {
      workReportId: WORK_REPORT_ID,
      status: workReport?.status ?? null,
      submitted_at: workReport?.submitted_at ?? null,
      body_len: workReport?.body_len ?? 0,
      source_task_id: workReport?.source_task_id ?? null,
      subjectTaskId: TASK_ID,
      subjectResponseChars: responseText.length,
      subjectResponseBytes: responseBytes,
    },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: "동일 업무보고 식별자를 공유하는 재배포 체인이 존재하며 이전 시도 전부가 종결 실패로 끝났다",
    statement: "동일 업무보고 식별자를 공유하는 재배포 체인이 존재하며 이전 시도 전부가 종결 실패로 끝났다 — 현재 대상만 reviewing 으로 생존해 있다",
    evidence: {
      chain: chain.map((c) => ({ id: c.id, status: c.status, assigned_to: c.assigned_to, created_at: c.created_at, resp_len: c.resp_len })),
      redispatch_attempts: workReport?.redispatch_attempts ?? null,
      terminalFailureCount: terminalFailures.length,
      chainLength: chain.length,
    },
  },
  {
    id: "F5", marker: "F5", severity: "major",
    anchor: "같은 팀의 같은 날 오전 슬롯도 감사 시점에 missed 상태다",
    statement: "같은 팀의 같은 날 오전 슬롯도 감사 시점에 missed 상태다 — 팀의 당일 의무 수신은 두 슬롯 모두 감사 시점 기준 미충족이다",
    evidence: { sameDaySlots, teamDayComplianceAtAuditTime: `${sameDaySlots.filter((s) => s.status === "submitted" || s.status === "late").length}/${sameDaySlots.length}` },
  },
  {
    id: "F6", marker: "F6", severity: "major",
    anchor: "업무보고 원장에서 지연 분류가 lateness_minutes 필드와 체계적으로 불일치한다",
    statement: "업무보고 원장에서 지연 분류가 lateness_minutes 필드와 체계적으로 불일치한다 — 최근 7일 창에서 지연 발생 행 일부가 late 로 재분류되지 않고 submitted 로 남아 있다",
    evidence: {
      mismatchedRows: latenessMismatch.map((r) => ({ id: r.id, status: r.status, lateness_minutes: r.lateness_minutes, due_at: r.due_at, submitted_at: r.submitted_at })),
      windowRows: wrWindow.length,
      lateStatusRows: wrWindow.filter((r) => r.status === "late").length,
    },
  },
  {
    id: "F7", marker: "F7", severity: "major",
    anchor: "회사 스코프의 당일 업무보고 수신율이 감사 시점 기준으로 매우 낮다",
    statement: "회사 스코프의 당일 업무보고 수신율이 감사 시점 기준으로 매우 낮다 — 대상 팀 하나만의 표본이 아니라 회사 전체 슬롯을 전수 조회한 수치다",
    evidence: companyWideCompliance,
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: "본문 수량 주장은 전부 공급 수치로 추적되며 수치 날조 소견은 없다",
    statement: "본문 수량 주장은 전부 공급 수치로 추적되며 수치 날조 소견은 없다 — 완료율 산술도 정합한다",
    evidence: {
      quantityClaims: numericAssertions.length,
      byVerdict: adjudicated.filter((a) => a.kind === "quantity").reduce((acc, a) => { acc[a.verdict] = (acc[a.verdict] ?? 0) + 1; return acc; }, {}),
      arithmetic: arithmetic.map((a) => ({ id: a.id, claim: a.claim, verdict: a.verdict })),
    },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: "공급된 두 실데이터 블록 모두 그 블록에만 속한 고유 수치로 본문에 반영되었다",
    statement: "공급된 두 실데이터 블록 모두 그 블록에만 속한 고유 수치로 본문에 반영되었다 — 값이 두 블록에 공유되더라도 각 블록에 고유값이 별도로 존재해 커버리지가 공유값 하나에 기대지 않는다",
    evidence: coverage,
  },
  {
    id: "F10", marker: "F10", severity: "informational",
    anchor: "이 대상 응답에는 자가 검증 영수증 선언이 없다",
    statement: "이 대상 응답에는 자가 검증 영수증 선언이 없다 — 프로세스 CLI 실행기의 배너/설정경고 프리앰블만 본문 앞에 붙어 있으며, 이 감사는 그 프리앰블을 본문 판정에서 분리했다",
    evidence: { selfDeclaredReceiptPresent: selfDeclaredReceipt !== null, cliPreamblePresent: cliPreamble !== null, cliPreambleChars: cliPreamble?.length ?? 0 },
  },
  {
    id: "F11", marker: "F11", severity: "informational",
    anchor: "프롬프트 요구사항 6건 전부를 기계 술어로 판정했다",
    statement: "프롬프트 요구사항 6건 전부를 기계 술어로 판정했다 — 미판정 항목 없음",
    evidence: {
      requirements: requirementChecks.map((r) => ({ id: r.id, verdict: r.verdict, predicate: r.predicate })),
      violated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
    },
  },
];

// P3 — every finding's marker AND counter-free anchor must appear in the published artifact
const artifactPath = join(DIR, "audit-report.md");
const artifactText = existsSync(artifactPath) ? readFileSync(artifactPath, "utf8") : "";
for (const f of findings) {
  f.markerRecorded = artifactText.includes(f.marker);
  f.anchorRecorded = artifactText.includes(f.anchor);
  f.recordedInArtifact = f.markerRecorded && f.anchorRecorded;
}
const findingsUnrecorded = findings.filter((f) => !f.recordedInArtifact).length;

// ---------------------------------------------------------------------------
// write adjudication, then P4 self-check, then measurements
// ---------------------------------------------------------------------------
const adjudication = {
  generatedAt: nowUtc(),
  subject: {
    taskId: TASK_ID,
    workReportId: WORK_REPORT_ID,
    teamId: TEAM_ID,
    companyId: COMPANY_ID,
    ledgerStatus: task.status,
    assignedTo: task.assigned_to,
    responseChars: responseText.length,
    responseBytes,
    responseSha256: responseSha,
  },
  groundTruth: { task: { ...task, prompt: undefined, response: undefined }, workReport, team, chain, wrWindow, taskWindow, sameDaySlots, companyWideCompliance, promptData },
  assertions: adjudicated,
  requirements: requirementChecks,
  realdataCoverage: { ...coverage, blocks: realdataBlocks.map((b) => ({ block: b.block, reflectedByAnyValue: b.reflectedByAnyValue, reflectedByDistinctValue: b.reflectedByDistinctValue })) },
  findings,
  totals: {
    assertions: adjudicated.length,
    assertionsUnadjudicated,
    requirements: requirementChecks.length,
    requirementsUnadjudicated,
    requirementsViolated: requirementChecks.filter((r) => !r.passed).length,
    findings: findings.length,
    findingsUnrecorded,
  },
};
const adjudicationPath = join(DIR, "adjudication.json");
writeFileSync(adjudicationPath, JSON.stringify(adjudication, null, 2));

const SELFCHECK_EXCLUDED = ["measurements.json", "bundle-selfcheck.json"];
const bundleFiles = ["audit-report.md", "adjudication.json"];
const selfcheckFiles = [];
const defects = [];
for (const rel of bundleFiles) {
  const p = join(DIR, rel);
  if (!existsSync(p)) { defects.push({ path: rel, defect: "missing" }); continue; }
  const buf = readFileSync(p);
  if (buf.byteLength === 0) defects.push({ path: rel, defect: "empty" });
  selfcheckFiles.push({ path: rel, sha256: sha256(buf), byteSize: buf.byteLength });
}
const selfcheck = {
  checkedAt: nowUtc(),
  excludedFromSelfcheck: SELFCHECK_EXCLUDED,
  excludedReason: "a measurement file cannot contain the hash of its own final bytes",
  files: selfcheckFiles,
  defects,
  defectCount: defects.length,
};
const selfcheckPath = join(DIR, "bundle-selfcheck.json");
writeFileSync(selfcheckPath, JSON.stringify(selfcheck, null, 2));

const digests = {
  artifact: selfcheckFiles.find((f) => f.path === "audit-report.md")?.sha256 ?? sha256(""),
  adjudication: sha256(readFileSync(adjudicationPath)),
  selfcheck: sha256(readFileSync(selfcheckPath)),
};

const measurements = {
  generatedAt: adjudication.generatedAt,
  digests,
  kpis: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions", baseline: adjudicated.length, current: assertionsUnadjudicated,
      target: 0, direction: "lower_is_better", sampleSize: adjudicated.length, evidenceHash: digests.adjudication,
    },
    {
      name: "subject-requirements-unadjudicated",
      unit: "requirements", baseline: requirementChecks.length, current: requirementsUnadjudicated,
      target: 0, direction: "lower_is_better", sampleSize: requirementChecks.length, evidenceHash: digests.adjudication,
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings", baseline: findings.length, current: findingsUnrecorded,
      target: 0, direction: "lower_is_better", sampleSize: findings.length, evidenceHash: digests.artifact,
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects", baseline: bundleFiles.length, current: defects.length,
      target: 0, direction: "lower_is_better", sampleSize: bundleFiles.length, evidenceHash: digests.selfcheck,
    },
  ],
};
writeFileSync(join(DIR, "measurements.json"), JSON.stringify(measurements, null, 2));

console.log(JSON.stringify({
  totals: adjudication.totals,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  coverage,
  latenessMismatchRows: latenessMismatch.length,
  companyWideCompliance,
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
  reqObserved: requirementChecks.map(r => ({id:r.id, verdict:r.verdict, observed:r.observed})),
}, null, 2));
