#!/usr/bin/env node
// kd-hygiene-test.mjs — 중복 제거 후 무회귀 검사.
// settings.json에서 standalone 등재를 제거한 3개 훅이 dispatcher 경유로 여전히 실행되는지,
// dispatcher 출력이 단일 유효 JSON인지 실제 실행으로 확인한다. 종료코드로만 판정.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const CLAUDE = join(homedir(), ".claude");
const HOOKS = join(CLAUDE, "hooks");
const DISPATCH = join(HOOKS, "nco-userprompt-dispatch.sh");
const REMOVED = ["improvement-inject.sh", "nco-workflow-inject.sh", "user-prompt-nco-route.sh"];

const results = [];
const check = (name, fn) => {
  try { const detail = fn(); results.push({ name, passed: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, passed: false, detail: String(e.message) }); }
};

const payload = JSON.stringify({
  session_id: "kd-hygiene-test",
  prompt: "위생 회귀 검사용 프롬프트",
  hook_event_name: "UserPromptSubmit",
});

// dispatcher를 실제 실행 (하위 훅이 통째로 돌아간다)
const run = spawnSync("bash", [DISPATCH], {
  input: payload,
  encoding: "utf8",
  timeout: 60_000,
  env: { ...process.env, NCO_SESSION_ID: "kd-hygiene-test", NCO_QUIET_BANNERS: "0" },
});

check("dispatcher-exit-zero", () => {
  if (run.status !== 0) throw new Error(`exit ${run.status}: ${String(run.stderr).slice(0, 200)}`);
  return "exit 0";
});

check("dispatcher-emits-single-valid-json", () => {
  const out = String(run.stdout ?? "").trim();
  if (!out) throw new Error("empty stdout");
  const parsed = JSON.parse(out); // 여러 JSON이 연접되면 여기서 throw
  const ctx = parsed?.hookSpecificOutput?.additionalContext;
  if (typeof ctx !== "string" || ctx.length === 0) throw new Error("additionalContext missing");
  return `additionalContext ${ctx.length} chars`;
});

check("removed-hooks-still-dispatched", () => {
  const raw = readFileSync(DISPATCH, "utf8");
  const dispatched = new Set();
  for (const m of raw.matchAll(/^\s*HOOKS="([^"]*)"/gm))
    for (const tok of m[1].split(/\s+/)) if (tok.endsWith(".sh")) dispatched.add(tok);
  const missing = REMOVED.filter((h) => !dispatched.has(h));
  if (missing.length) throw new Error(`no longer dispatched: ${missing.join(", ")}`);
  return `${REMOVED.length}/3 dispatched`;
});

check("no-standalone-duplicate-registration", () => {
  const settings = JSON.parse(readFileSync(join(CLAUDE, "settings.json"), "utf8"));
  const cmds = (settings?.hooks?.UserPromptSubmit ?? []).flatMap((m) => (m.hooks ?? []).map((h) => String(h.command ?? "")));
  const dupes = REMOVED.filter((h) => cmds.some((c) => c.includes(`/${h}`)));
  if (dupes.length) throw new Error(`still double-registered: ${dupes.join(", ")}`);
  return "0 duplicates";
});

check("all-shell-hooks-parse", () => {
  const out = execFileSync("bash", ["-c",
    `fail=0; for f in "${HOOKS}"/*.sh; do bash -n "$f" || fail=$((fail+1)); done; echo $fail`],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const n = Number(String(out).trim());
  if (n !== 0) throw new Error(`${n} hooks fail bash -n`);
  return "0 syntax failures";
});

check("settings-json-parses", () => {
  JSON.parse(readFileSync(join(CLAUDE, "settings.json"), "utf8"));
  return "valid JSON";
});

const failed = results.filter((r) => !r.passed);
console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
