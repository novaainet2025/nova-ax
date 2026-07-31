#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-ai-interaction-design
 * Static, read-only source audit of the nco-dashboard AI-interaction surface,
 * plus a read-only typecheck and live API reachability probe.
 *
 * Nothing under /Users/nova-ai/project/nco-dashboard is created, modified or
 * deleted: the source tree is only read, and `tsc --noEmit` cannot emit.
 * All outputs land in this evidence directory inside the nova-ax repo.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EVIDENCE_DIR = dirname(fileURLToPath(import.meta.url));
const DASHBOARD = "/Users/nova-ai/project/nco-dashboard";
const SRC = join(DASHBOARD, "src");
const sha256 = (v) => createHash("sha256").update(v).digest("hex");

/** Recursively list the source files this team is responsible for reviewing. */
const walk = (dir) => {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else if (/\.(tsx?|css)$/.test(entry)) out.push(full);
  }
  return out;
};

const files = walk(SRC).sort();

/**
 * The six AI-interaction design dimensions this team owns. Each matcher is a
 * concrete source pattern, so every hit carries a file:line citation.
 */
const DIMENSIONS = [
  {
    id: "capability-limit-disclosure",
    label: "AI 능력·한계 고지",
    re: /\b(provider|agent(?:Id|Name|Type)?|model|capabilit|limit|offline|unavailable|가용|한계|오프라인)\b/i,
  },
  {
    id: "prompt-input",
    label: "프롬프트·지시 입력",
    re: /\b(prompt|onSubmit|handleSubmit|<textarea|<input|placeholder=|onKeyDown|입력|지시|명령)\b/i,
  },
  {
    id: "generation-result",
    label: "생성 결과 표출",
    re: /\b(result|response|output|answer|content|message|생성|응답|결과)\b/i,
  },
  {
    id: "grounding-evidence",
    label: "근거·출처 연결",
    re: /\b(evidence|receipt|verification|audit|taskId|runId|source|log|근거|출처|검증|감사|영수증)\b/i,
  },
  {
    id: "uncertainty-state",
    label: "불확실성·상태 노출",
    re: /\b(status|pending|queued|running|failed|error|retry|timeout|loading|unknown|degraded|상태|실패|재시도|대기|진행)\b/i,
  },
  {
    id: "safety-approval-flow",
    label: "안전 경계·사람 승인/수정 흐름",
    re: /\b(confirm|approve|cancel|abort|stop|delete|disabled|readOnly|guard|승인|확인|취소|중지|삭제|수정)\b/i,
  },
];

const perDimension = Object.fromEntries(
  DIMENSIONS.map((d) => [d.id, { label: d.label, hits: 0, files: new Set(), citations: [] }])
);

let totalLines = 0;
const fileDigests = [];

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  totalLines += lines.length;
  fileDigests.push({ path: relative(DASHBOARD, file), sha256: sha256(text), lines: lines.length });

  lines.forEach((line, idx) => {
    for (const dim of DIMENSIONS) {
      if (!dim.re.test(line)) continue;
      const bucket = perDimension[dim.id];
      bucket.hits += 1;
      bucket.files.add(relative(DASHBOARD, file));
      // Keep a bounded, representative citation set — full counts stay exact.
      if (bucket.citations.length < 12) {
        bucket.citations.push({
          ref: `${relative(DASHBOARD, file)}:${idx + 1}`,
          snippet: line.trim().slice(0, 160),
        });
      }
    }
  });
}

const dimensionSummary = DIMENSIONS.map((d) => ({
  id: d.id,
  label: d.label,
  hits: perDimension[d.id].hits,
  fileCount: perDimension[d.id].files.size,
  files: [...perDimension[d.id].files].sort(),
  citations: perDimension[d.id].citations,
}));

const coveredDimensions = dimensionSummary.filter((d) => d.hits > 0).length;

// ---- Read-only typecheck of the audited surface -----------------------------
const runCmd = (cmd, args, cwd) => {
  const startedAt = Date.now();
  let stdout = "";
  let exitCode = 0;
  try {
    stdout = execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300000 });
  } catch (error) {
    exitCode = typeof error.status === "number" ? error.status : 1;
    stdout = `${error.stdout || ""}${error.stderr || ""}`;
  }
  return { command: `${cmd} ${args.join(" ")}`, cwd, exitCode, durationMs: Date.now() - startedAt, output: stdout };
};

const typecheck = runCmd("npx", ["--no-install", "tsc", "--noEmit", "-p", "tsconfig.json"], DASHBOARD);
writeFileSync(resolve(EVIDENCE_DIR, "dashboard-typecheck.log"), typecheck.output || "(no output)");

// ---- Live API reachability behind the AI-interaction surface ----------------
const endpoints = [
  { name: "dashboard-root", url: "http://127.0.0.1:5173/" },
  { name: "nco-api-health", url: "http://localhost:6200/api/health" },
  { name: "nova-ax-api-health", url: "http://localhost:6300/api/health" },
];
const apiProbe = [];
for (const ep of endpoints) {
  const startedAt = Date.now();
  try {
    const res = await fetch(ep.url, { signal: AbortSignal.timeout(10000) });
    const body = await res.text();
    apiProbe.push({
      ...ep,
      status: res.status,
      ok: res.ok,
      bytes: Buffer.byteLength(body),
      bodySha256: sha256(body),
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    apiProbe.push({ ...ep, status: 0, ok: false, error: String(error).slice(0, 200), durationMs: Date.now() - startedAt });
  }
}
const reachableEndpoints = apiProbe.filter((e) => e.ok).length;

// ---- Cross-origin check for the AI work-report surface ----------------------
// The browser probe recorded CORS failures; confirm them at the protocol level.
let corsFinding = null;
try {
  const res = await fetch("http://localhost:6200/api/work-reports/range?from=2026-07-25&to=2026-07-31", {
    headers: { Origin: "http://127.0.0.1:5173" },
    signal: AbortSignal.timeout(10000),
  });
  corsFinding = {
    status: res.status,
    accessControlAllowOrigin: res.headers.get("access-control-allow-origin"),
    allowsDashboardOrigin: Boolean(res.headers.get("access-control-allow-origin")),
  };
} catch (error) {
  corsFinding = { status: 0, error: String(error).slice(0, 200), allowsDashboardOrigin: false };
}

const browserSummary = JSON.parse(readFileSync(resolve(EVIDENCE_DIR, "browser-probe-summary.json"), "utf8"));

// ---- Findings: honest defects observed, not a pass claim --------------------
// Every defect below is grounded in the browser's own accessibility engine.
// An earlier iteration of this audit asserted "aria-live = 0" and "label
// coverage = 40%" from raw DOM queries; the independent UI approval team
// refuted both (the DOM query missed role=status and counted aria-hidden and
// decorative nodes). Those claims are withdrawn and are not re-asserted here.
const ax = browserSummary.accessibility;
const findings = [];
const withdrawnClaims = [
  {
    id: "no-aria-live-for-ai-updates",
    withdrawnBecause: `raw DOM counted only [aria-live] (=${browserSummary.rawDom.maxAriaLiveAttrOnly}); the accessibility engine reports ${ax.minLiveRegions}–${ax.maxLiveRegions} live regions once role=status/alert/log are included.`,
  },
  {
    id: "low-control-label-coverage",
    withdrawnBecause: `raw DOM label ratio ${(browserSummary.rawDom.worstRawLabelRatio.ratio * 100).toFixed(1)}% counted hidden and decorative nodes; accessible-name coverage over exposed interactive nodes is ${(ax.worstLabelCoverage.ratio * 100).toFixed(1)}%.`,
  },
];

if (ax.worstLabelCoverage.ratio < 0.9) {
  findings.push({
    id: "low-accessible-name-coverage",
    severity: "high",
    dimension: "safety-approval-flow",
    statement:
      "노출된 상호작용 노드 중 접근 가능한 이름이 없는 것이 있어, 사람 승인·수정 조작 대상이 프로그램적으로 식별되지 않는다.",
    observed: `accessible-name coverage = ${(ax.worstLabelCoverage.ratio * 100).toFixed(1)}% at step ${ax.worstLabelCoverage.step} (${ax.totalUnnamedInteractive} unnamed nodes across ${browserSummary.stepCount} states)`,
    evidence: "browser-probe-summary.json .accessibility.worstLabelCoverage",
  });
}
if (ax.maxLiveRegions <= 1) {
  findings.push({
    id: "single-live-region-for-async-ai-updates",
    severity: "medium",
    dimension: "uncertainty-state",
    statement:
      "에이전트 상태·작업 결과가 여러 영역에서 비동기로 갱신되지만 라이브 리전이 최대 1개뿐이라, 대부분의 상태 변화가 스크린리더에 고지되지 않는다.",
    observed: `live regions (aria-live|role=status|alert|log) = ${ax.minLiveRegions}–${ax.maxLiveRegions} across ${browserSummary.stepCount} view states; interactive nodes = ${ax.maxInteractiveNodes}`,
    evidence: "browser-probe-report.json .steps[].accessibility.liveRegions",
  });
}
if (corsFinding && !corsFinding.allowsDashboardOrigin) {
  findings.push({
    id: "work-report-surface-cors-blocked",
    severity: "high",
    dimension: "grounding-evidence",
    statement:
      "업무보고 근거 데이터(/api/work-reports/range)가 127.0.0.1:5173 오리진에서 CORS로 차단되어, 생성 결과의 근거 표면이 런타임에 비어 있다.",
    observed: `Access-Control-Allow-Origin = ${corsFinding.accessControlAllowOrigin ?? "(absent)"}; browser console errors = ${browserSummary.consoleErrors.length}`,
    evidence: "browser-probe-summary.json .consoleErrors + api-cors-check",
  });
}
if (ax.maxTextEntryControls < 3) {
  findings.push({
    id: "sparse-prompt-input-affordance",
    severity: "medium",
    dimension: "prompt-input",
    statement:
      "접근성 트리에 노출된 텍스트 입력 컨트롤이 극소수라, 사람이 AI에 지시를 입력하고 결과를 수정하는 흐름이 UI에 사실상 노출되지 않는다.",
    observed: `accessibility-tree text-entry controls (textbox|combobox|searchbox|spinbutton) = ${ax.maxTextEntryControls}${ax.textEntryNames.length ? ` (${ax.textEntryNames.join(", ")})` : ""}; source-level prompt-input hits = ${perDimension["prompt-input"].hits}`,
    evidence: "browser-probe-summary.json .accessibility.maxTextEntryControls",
  });
}

const artifact = {
  schema: "nova-ax/ui-ai-interaction-audit/1",
  scope: {
    companyId: "org_ui-inspection",
    teamId: "team_ui-ai-interaction-design",
    teamName: "AI 상호작용 설계팀",
    subjectTaskId: "task_wh8zk8d9NjmytbAf",
    auditTarget: DASHBOARD,
  },
  status: "final",
  collectedAt: new Date().toISOString(),
  sourceInventory: {
    fileCount: files.length,
    totalLines,
    fileDigests,
    treeDigest: sha256(fileDigests.map((f) => `${f.path}:${f.sha256}`).join("\n")),
  },
  dimensions: dimensionSummary,
  coveredDimensions,
  totalDimensions: DIMENSIONS.length,
  typecheck: {
    command: typecheck.command,
    cwd: typecheck.cwd,
    exitCode: typecheck.exitCode,
    durationMs: typecheck.durationMs,
    outputSha256: sha256(typecheck.output || "(no output)"),
    outputBytes: Buffer.byteLength(typecheck.output || "(no output)"),
  },
  apiProbe,
  reachableEndpoints,
  corsCheck: corsFinding,
  browserProbe: {
    reportPath: browserSummary.reportPath,
    reportSha256: browserSummary.reportSha256,
    httpStatus: browserSummary.httpStatus,
    durationMs: browserSummary.durationMs,
    stepCount: browserSummary.stepCount,
    counts: browserSummary.counts,
    accessibility: browserSummary.accessibility,
    rawDom: browserSummary.rawDom,
    consoleErrorCount: browserSummary.consoleErrors.length,
    consoleErrors: browserSummary.consoleErrors,
    screenshots: browserSummary.screenshots,
  },
  findings,
  findingCount: findings.length,
  withdrawnClaims,
  // Explicit: this audit asserts audit rigour, NOT that the audited UI passes.
  verdictOnAuditedSurface: findings.length > 0 ? "defects-open" : "no-defects-observed",
};

const body = JSON.stringify(artifact, null, 2);
writeFileSync(resolve(EVIDENCE_DIR, "audit-artifact.json"), body);

console.log(
  JSON.stringify(
    {
      files: files.length,
      totalLines,
      coveredDimensions,
      dimensionHits: dimensionSummary.map((d) => `${d.id}=${d.hits}/${d.fileCount}f`),
      typecheckExit: typecheck.exitCode,
      typecheckMs: typecheck.durationMs,
      reachableEndpoints,
      corsAllowsDashboard: corsFinding?.allowsDashboardOrigin,
      findingCount: findings.length,
      findings: findings.map((f) => `${f.severity}:${f.id}`),
      artifactSha256: sha256(body),
    },
    null,
    2
  )
);
