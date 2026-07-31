#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-ai-interaction-design
 * Independent machine probe of the LIVE nco-dashboard AI-interaction surface.
 *
 * Read-only with respect to /Users/nova-ai/project/nco-dashboard: this script
 * lives in the nova-ax evidence tree, drives the app over HTTP only, and writes
 * every output under this evidence directory.
 *
 * Measures the six AI-interaction design dimensions this team owns:
 *   capability/limit disclosure, prompt input, generation result, grounding
 *   evidence, uncertainty, safety boundary + human approval/edit flow.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("/Users/nova-ai/project/nco-dashboard/package.json");
const { chromium } = require("playwright");

const EVIDENCE_DIR = dirname(fileURLToPath(import.meta.url));
const SHOT_DIR = resolve(EVIDENCE_DIR, "browser-shots");
mkdirSync(SHOT_DIR, { recursive: true });

const TARGET = "http://127.0.0.1:5173/";
const startedAt = Date.now();
const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const steps = [];
const consoleErrors = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1512, height: 945 } });
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 300));
});
page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${String(err).slice(0, 300)}`));

/** Inventory the rendered DOM for AI-interaction affordances. */
const inventory = async () =>
  page.evaluate(() => {
    const all = (sel) => Array.from(document.querySelectorAll(sel));
    // A <select>'s innerText contains every <option>, which would match any
    // keyword and inflate the counts. Use only its own accessible name.
    const label = (el) => {
      const tag = el.tagName.toLowerCase();
      const own =
        tag === "select"
          ? el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("name") || ""
          : el.innerText ||
            el.getAttribute("aria-label") ||
            el.getAttribute("title") ||
            el.getAttribute("placeholder") ||
            "";
      const clean = own.replace(/\s+/g, " ").trim();
      // A control label is a short phrase; anything longer is container text
      // that leaked in and must not be credited as an affordance.
      return clean.length > 80 ? "" : clean;
    };

    const bodyText = document.body.innerText || "";
    const controls = all("button,[role=button],input,textarea,select,a[href]");

    // Dimension matchers run against the live accessible label of each control.
    const DIMS = {
      promptInput: /입력|보내기|send|prompt|명령|질문|검색|search|추가|생성|실행|run|submit|지시/i,
      humanApproval: /승인|approve|확인|confirm|저장|save|적용|apply|수정|edit|편집|취소|cancel|삭제|delete|되돌|revert|중지|stop|일시|pause/i,
      safetyBoundary: /삭제|delete|중지|stop|취소|cancel|초기화|reset|강제|force|종료|kill|해제|disconnect/i,
    };

    const matched = (re) =>
      controls
        .map((el) => ({ tag: el.tagName.toLowerCase(), text: label(el) }))
        .filter((c) => c.text && re.test(c.text));

    // Uncertainty / limit disclosure: agent+task state vocabulary rendered as text.
    const stateVocab = [
      "running", "실행", "queued", "대기", "failed", "실패", "error", "오류",
      "pending", "진행", "idle", "유휴", "offline", "오프라인", "online",
      "timeout", "재시도", "retry", "blocked", "취소", "cancelled", "completed", "완료",
      "unknown", "미확인", "degraded",
    ];
    const uncertaintyTerms = stateVocab.filter((t) =>
      new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(bodyText)
    );

    // Grounding evidence: surfaces that tie an AI result back to a source.
    const evidenceTerms = [
      "근거", "evidence", "증거", "출처", "source", "로그", "log", "이력",
      "history", "검증", "verif", "감사", "audit", "영수증", "receipt",
      "taskId", "task_", "runId", "hash", "리포트", "report",
    ].filter((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(bodyText));

    // Capability/limit disclosure: named AI agents/providers the user can reason about.
    const agentNames = [
      "codex", "claude", "ollama", "opencode", "cursor", "copilot", "agy",
      "hermes", "gemini", "gpt", "nova", "agent", "에이전트",
    ].filter((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(bodyText));

    return {
      title: document.title,
      visibleChars: bodyText.length,
      totalControls: controls.length,
      focusableControls: controls.filter((el) => el.tabIndex >= 0 || !el.hasAttribute("tabindex")).length,
      disabledControls: controls.filter((el) => el.disabled === true || el.getAttribute("aria-disabled") === "true").length,
      ariaLiveRegions: all("[aria-live]").length,
      labelledControls: controls.filter(
        (el) => el.getAttribute("aria-label") || el.getAttribute("title") || label(el)
      ).length,
      promptInputControls: matched(DIMS.promptInput),
      humanApprovalControls: matched(DIMS.humanApproval),
      safetyBoundaryControls: matched(DIMS.safetyBoundary),
      uncertaintyTerms,
      evidenceTerms,
      agentNames,
      textDigestSample: bodyText.slice(0, 4000),
    };
  });

/**
 * Authoritative accessibility view, computed by the browser's own a11y engine.
 * The DOM inventory above over-counts: it sees aria-hidden and display:none
 * controls and treats raw innerText as an accessible name. Anything asserted
 * as a defect must be grounded in THIS view, not in the raw DOM counts.
 */
const axInventory = async (name) => {
  const yaml = await page.locator("body").ariaSnapshot();
  writeFileSync(resolve(SHOT_DIR, `${name}.aria.yml`), yaml);
  const nodes = yaml
    .split("\n")
    .map((line) => line.match(/^\s*-\s+([a-z]+)(?:\s+"([^"]*)")?/))
    .filter(Boolean)
    .map((m) => ({ role: m[1], name: (m[2] || "").trim() }));
  const interactiveRoles = new Set([
    "button", "link", "textbox", "combobox", "searchbox", "checkbox",
    "radio", "slider", "menuitem", "tab", "switch", "spinbutton",
  ]);
  const interactive = nodes.filter((n) => interactiveRoles.has(n.role));
  const unnamed = interactive.filter((n) => !n.name);
  const inputs = interactive.filter((n) =>
    ["textbox", "combobox", "searchbox", "spinbutton"].includes(n.role)
  );
  // Live regions include implicit ones: role=status/alert/log.
  const liveRegions = await page.evaluate(
    () => document.querySelectorAll("[aria-live],[role=status],[role=alert],[role=log]").length
  );
  return {
    totalNodes: nodes.length,
    interactiveCount: interactive.length,
    unnamedCount: unnamed.length,
    labelCoverage: interactive.length ? (interactive.length - unnamed.length) / interactive.length : 1,
    textEntryCount: inputs.length,
    textEntryNames: inputs.map((n) => n.name),
    liveRegions,
  };
};

const step = async (name, note, action) => {
  if (action) await action();
  await page.waitForTimeout(600);
  const png = resolve(SHOT_DIR, `${name}.png`);
  await page.screenshot({ path: png });
  const inv = await inventory();
  const ax = await axInventory(name);
  steps.push({ name, note, png, inventory: inv, accessibility: ax });
  return inv;
};

const response = await page.goto(TARGET, { waitUntil: "networkidle", timeout: 30000 });
await page.waitForTimeout(2500);

const httpStatus = response?.status() ?? 0;

// 1. Default desktop view — baseline AI-interaction surface.
const base = await step("01-desktop-default", "기본 데스크톱 뷰 (1512x945)");

// 2. Exercise every top-level control that opens an AI-related surface,
//    so overlay-only affordances are counted too.
await step("02-after-tab-focus", "키보드 Tab 순회 — 포커스 가시성/조작 가능 컨트롤 확인", async () => {
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("Tab");
});

// 3. Open each header/dock toggle to reveal overlay AI surfaces.
const toggles = await page.$$("button");
let opened = 0;
for (const t of toggles.slice(0, 14)) {
  try {
    const visible = await t.isVisible();
    if (!visible) continue;
    await t.click({ timeout: 1500 });
    opened += 1;
    await page.waitForTimeout(250);
  } catch {
    /* non-interactive control — bounded retry, not a blocker */
  }
}
const expanded = await step("03-overlays-opened", `상단/독 컨트롤 ${opened}개 클릭 후 오버레이 노출 상태`);

// 4. Tablet + mobile: the approval/limit surfaces must survive reflow.
await page.setViewportSize({ width: 1024, height: 800 });
const tablet = await step("04-tablet-1024", "태블릿 1024x800 리플로우");
await page.setViewportSize({ width: 390, height: 844 });
const mobile = await step("05-mobile-390", "모바일 390x844 리플로우");

await browser.close();

const durationMs = Date.now() - startedAt;

// Union across all observed states — an affordance counts if it is reachable.
const union = (pick) => {
  const seen = new Set();
  for (const s of steps) for (const v of pick(s.inventory)) seen.add(typeof v === "string" ? v : v.text);
  return [...seen];
};

const summary = {
  target: TARGET,
  httpStatus,
  observedAt: new Date().toISOString(),
  durationMs,
  stepCount: steps.length,
  consoleErrors,
  dimensions: {
    promptInputAffordances: union((i) => i.promptInputControls),
    humanApprovalAffordances: union((i) => i.humanApprovalControls),
    safetyBoundaryAffordances: union((i) => i.safetyBoundaryControls),
    uncertaintyVocabulary: union((i) => i.uncertaintyTerms),
    groundingEvidenceVocabulary: union((i) => i.evidenceTerms),
    disclosedAgentIdentities: union((i) => i.agentNames),
  },
  maxControls: Math.max(...steps.map((s) => s.inventory.totalControls)),
  minVisibleChars: Math.min(...steps.map((s) => s.inventory.visibleChars)),
  // Raw DOM counts — retained for traceability, NOT used to assert defects.
  rawDom: {
    maxAriaLiveAttrOnly: Math.max(...steps.map((s) => s.inventory.ariaLiveRegions)),
    worstRawLabelRatio: steps.reduce(
      (acc, s) =>
        s.inventory.totalControls > 0 &&
        s.inventory.labelledControls / s.inventory.totalControls < acc.ratio
          ? { ratio: s.inventory.labelledControls / s.inventory.totalControls, step: s.name }
          : acc,
      { ratio: 1, step: "none" }
    ),
  },
  // Authoritative accessibility-engine view — defect claims must cite these.
  accessibility: {
    maxLiveRegions: Math.max(...steps.map((s) => s.accessibility.liveRegions)),
    minLiveRegions: Math.min(...steps.map((s) => s.accessibility.liveRegions)),
    maxInteractiveNodes: Math.max(...steps.map((s) => s.accessibility.interactiveCount)),
    totalUnnamedInteractive: steps.reduce((n, s) => n + s.accessibility.unnamedCount, 0),
    worstLabelCoverage: steps.reduce(
      (acc, s) => (s.accessibility.labelCoverage < acc.ratio
        ? { ratio: s.accessibility.labelCoverage, step: s.name }
        : acc),
      { ratio: 1, step: "none" }
    ),
    maxTextEntryControls: Math.max(...steps.map((s) => s.accessibility.textEntryCount)),
    textEntryNames: [...new Set(steps.flatMap((s) => s.accessibility.textEntryNames))],
  },
  screenshots: steps.map((s) => s.png),
};

summary.counts = Object.fromEntries(
  Object.entries(summary.dimensions).map(([k, v]) => [k, v.length])
);

const full = { summary, steps };
const outPath = resolve(EVIDENCE_DIR, "browser-probe-report.json");
const body = JSON.stringify(full, null, 2);
writeFileSync(outPath, body);
summary.reportPath = outPath;
summary.reportSha256 = sha256(body);
writeFileSync(resolve(EVIDENCE_DIR, "browser-probe-summary.json"), JSON.stringify(summary, null, 2));

console.log(JSON.stringify(summary, null, 2));

// Exit non-zero when the probe itself could not observe the surface.
if (httpStatus !== 200 || summary.maxControls === 0) process.exit(1);
