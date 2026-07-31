#!/usr/bin/env node
// kd-hygiene-collector.mjs — org_knowledge-diet / team_kd-quality-hygiene
// 기계 실측 수집기. LLM 주장·자가보고 없이 파일시스템/프로세스 종료코드만으로 위생 지표를 산출한다.
// 사용: node kd-hygiene-collector.mjs <출력경로.json>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const CLAUDE = join(homedir(), ".claude");
const HOOKS = join(CLAUDE, "hooks");
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// ── 1) 훅 셸 스크립트 구문 검사 (bash -n) ────────────────────────────
const shFiles = readdirSync(HOOKS).filter((f) => f.endsWith(".sh")).sort();
const syntax = shFiles.map((f) => {
  const p = join(HOOKS, f);
  let exitCode = 0, stderr = "";
  try {
    execFileSync("bash", ["-n", p], { stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    exitCode = typeof e.status === "number" ? e.status : 1;
    stderr = String(e.stderr || "").slice(0, 400);
  }
  return { file: f, exitCode, stderr };
});
const syntaxFailures = syntax.filter((s) => s.exitCode !== 0);

// ── 2) settings.json JSON 유효성 + 훅 인벤토리 ───────────────────────
const settingsPath = join(CLAUDE, "settings.json");
const settingsRaw = readFileSync(settingsPath, "utf8");
let settings = null, settingsValid = true, settingsError = null;
try { settings = JSON.parse(settingsRaw); } catch (e) { settingsValid = false; settingsError = String(e.message); }

const upsCommands = [];
if (settingsValid) {
  for (const matcher of settings?.hooks?.UserPromptSubmit ?? []) {
    for (const h of matcher.hooks ?? []) upsCommands.push(String(h.command ?? ""));
  }
}

// ── 3) 중복 실행 검출: dispatcher가 이미 실행하는 훅이 settings에도 등재 ──
// dispatcher 스크립트에서 HOOKS= 로 선언된 하위 훅 이름을 정적 추출한다.
const dispatcherPath = join(HOOKS, "nco-userprompt-dispatch.sh");
const dispatcherRaw = readFileSync(dispatcherPath, "utf8");
const dispatched = new Set();
for (const m of dispatcherRaw.matchAll(/^\s*HOOKS="([^"]*)"/gm)) {
  for (const tok of m[1].split(/\s+/)) if (tok.endsWith(".sh")) dispatched.add(tok);
}
const dispatcherRegistered = upsCommands.some((c) => c.includes("nco-userprompt-dispatch.sh"));
const doubleExecuted = dispatcherRegistered
  ? [...dispatched].filter((name) => upsCommands.some((c) => c.includes(`/${name}`))).sort()
  : [];

// ── 4) 메모리 파일 정확중복(md5) ─────────────────────────────────────
const memDir = join(CLAUDE, "projects", "-Users-nova-ai-project-nova-use", "memory");
let memFiles = [];
try { memFiles = readdirSync(memDir).filter((f) => f.endsWith(".md")); } catch { memFiles = []; }
const byDigest = new Map();
for (const f of memFiles) {
  const d = sha256(readFileSync(join(memDir, f)));
  byDigest.set(d, [...(byDigest.get(d) ?? []), f]);
}
const duplicateMemoryGroups = [...byDigest.values()].filter((g) => g.length > 1);

// ── 5) end-of-turn-check 회귀 마커 (GATE_PASS / LC_ALL=C) ────────────
const eotPath = join(HOOKS, "end-of-turn-check.sh");
const eotRaw = readFileSync(eotPath, "utf8");
const gatePassOccurrences = (eotRaw.match(/GATE_PASS/g) ?? []).length;
const lcAllOccurrences = (eotRaw.match(/LC_ALL=C/g) ?? []).length;

const observedAt = new Date().toISOString();
const bundle = {
  scope: { companyId: "org_knowledge-diet", teamId: "team_kd-quality-hygiene" },
  collector: { name: "kd-hygiene-collector", machineProduced: true, observedAt },
  hookSyntax: {
    totalShellHooks: shFiles.length,
    failingCount: syntaxFailures.length,
    failing: syntaxFailures,
  },
  settings: {
    path: settingsPath,
    valid: settingsValid,
    error: settingsError,
    sha256: sha256(settingsRaw),
    mtime: statSync(settingsPath).mtime.toISOString(),
    userPromptSubmitHookCount: upsCommands.length,
  },
  duplicateExecution: {
    dispatcherRegistered,
    dispatcherSubHooks: [...dispatched].sort(),
    doubleExecutedHooks: doubleExecuted,
    doubleExecutedCount: doubleExecuted.length,
  },
  memoryDedup: {
    totalMemoryFiles: memFiles.length,
    exactDuplicateGroups: duplicateMemoryGroups.length,
    groups: duplicateMemoryGroups,
  },
  endOfTurnCheck: {
    path: eotPath,
    sha256: sha256(eotRaw),
    gatePassOccurrences,
    lcAllOccurrences,
  },
};
bundle.bundleDigest = sha256(JSON.stringify(bundle));

const out = process.argv[2];
if (!out) { console.error("usage: kd-hygiene-collector.mjs <out.json>"); process.exit(2); }
writeFileSync(out, JSON.stringify(bundle, null, 2) + "\n");
console.log(JSON.stringify({
  out,
  bundleDigest: bundle.bundleDigest,
  failingHookSyntax: syntaxFailures.length,
  doubleExecutedCount: doubleExecuted.length,
  duplicateMemoryGroups: duplicateMemoryGroups.length,
  settingsValid,
  upsHookCount: upsCommands.length,
}, null, 2));
