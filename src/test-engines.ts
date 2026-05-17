export {};
/**
 * Nova-AX 엔진 유닛 테스트 — 전 엔진 커버리지
 */

const BASE = "http://localhost:6300";
const TOKEN = process.env.AX_API_TOKEN || "test-token-dev";
const H = { "Content-Type": "application/json", "Authorization": `Bearer ${TOKEN}` };

let pass = 0, fail = 0;
const errors: string[] = [];

async function test(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`  ✅ ${name}`); pass++; }
  catch (e: any) { console.log(`  ❌ ${name}: ${e.message}`); fail++; errors.push(name); }
}

function assert(cond: boolean, msg = "Assertion failed") { if (!cond) throw new Error(msg); }

async function get(path: string) { const r = await fetch(`${BASE}${path}`); return r.json(); }
async function post(path: string, body: any) { const r = await fetch(`${BASE}${path}`, { method: "POST", headers: H, body: JSON.stringify(body) }); return r.json(); }
async function del(path: string) { const r = await fetch(`${BASE}${path}`, { method: "DELETE", headers: { "Authorization": `Bearer ${TOKEN}` } }); return r.json(); }

console.log("━━━ Nova-AX 엔진 유닛 테스트 ━━━\n");

// ── Health & Core ──
console.log("== Health & Core ==");
await test("Health 응답 구조 검증", async () => {
  const d = await get("/api/health") as any;
  assert(d.healthy === true); assert(typeof d.version === "string"); assert(d.agents >= 14);
  assert("ncoSync" in d); assert("engines" in d);
});

await test("Dashboard 전체 필드", async () => {
  const d = await get("/api/dashboard") as any;
  assert(Array.isArray(d.agents)); assert(Array.isArray(d.recentActivity));
  assert("workHistory" in d); assert("kanban" in d); assert("metrics" in d);
  assert(typeof d.metrics.totalTasksToday === "number");
});

await test("Statusline ANSI 포맷", async () => {
  const d = await get("/api/statusline") as any;
  assert(typeof d.text === "string" && d.text.includes("AX"));
  assert(typeof d.total === "number" && d.total >= 14);
});

// ── 에이전트 ──
console.log("\n== 에이전트 ==");
await test("에이전트 목록 (15+)", async () => {
  const d = await get("/api/agents") as any;
  assert(Array.isArray(d) && d.length >= 14);
  const claude = d.find((a: any) => a.id === "claude-code");
  assert(claude && claude.role === "ceo");
});

await test("에이전트 상세 조회", async () => {
  const d = await get("/api/agents/nvidia") as any;
  assert(d.id === "nvidia" && d.role === "analyst" && Array.isArray(d.capabilities));
});

await test("동적 에이전트 CRUD", async () => {
  await del("/api/agents/ax-expert-testing").catch(() => {}); const c = await post("/api/agents/create-expert", { domain: "testing", expertise: ["qa","unit-test"] }) as any;
  assert(c.id === "ax-expert-testing" && c.type === "dynamic");
  const d = await del("/api/agents/ax-expert-testing") as any;
  assert(d.ok === true);
});

await test("도메인 검증 (path traversal 차단)", async () => {
  const d = await post("/api/agents/create-expert", { domain: "../../etc", expertise: [] }) as any;
  assert("error" in d && d.error.includes("Invalid"));
});

// ── 활동 로그 ──
console.log("\n== 활동 로그 ==");
await test("활동 로그 추가 + 조회", async () => {
  const a = await post("/api/activity", { agentId: "test", agentName: "Test", action: "unit_test", description: "unit test entry" }) as any;
  assert(a.ok === true);
  const logs = await get("/api/activity?limit=5&action=unit_test") as any;
  assert(Array.isArray(logs) && logs.some((l: any) => l.action === "unit_test"));
});

// ── Curator ──
console.log("\n== Curator Engine ==");
await test("Curator 통계", async () => {
  const d = await get("/api/engines/curator/stats") as any;
  assert(typeof d.total === "number" && "active" in d && "categories" in d);
});

await test("스킬 목록 조회", async () => {
  const d = await get("/api/engines/curator/skills?state=active") as any;
  assert(Array.isArray(d));
});

// ── RAG ──
console.log("\n== RAG Engine ==");
await test("RAG 인제스트 + 검색", async () => {
  const ing = await post("/api/engines/rag/ingest", { source: "unit-test.md", content: "Nova-AX unit test document for RAG verification" }) as any;
  assert(ing.ok === true && ing.chunks > 0);
  const sr = await get("/api/engines/rag/search?q=unit+test&limit=3") as any;
  assert(Array.isArray(sr) && sr.length >= 1);
});

// ── Flow Engine ──
console.log("\n== Flow Engine ==");
await test("Flow 생성 + 목록", async () => {
  const f = await post("/api/engines/flows", { name: "test-flow", nodes: [{ id: "n1", type: "task", deps: [] }] }) as any;
  assert(f.id && f.name === "test-flow");
  const all = await get("/api/engines/flows") as any;
  assert(Array.isArray(all));
});

// ── Channel Gateway ──
console.log("\n== Channel Gateway ==");
await test("채널 타입 23개", async () => {
  const d = await get("/api/engines/channels/types") as any;
  assert(Array.isArray(d) && d.length === 23);
  assert(d.includes("telegram") && d.includes("slack") && d.includes("discord"));
});

await test("채널 생성 + 목록", async () => {
  await post("/api/engines/channels/create", { type: "matrix", token: "t" });
  const list = await get("/api/engines/channels/list") as any;
  assert(list.some((c: any) => c.type === "matrix"));
});

// ── Web Search ──
console.log("\n== Web Search ==");
await test("DuckDuckGo 프로바이더 확인", async () => {
  const d = await get("/api/engines/search/providers") as any;
  assert(d.some((p: any) => p.id === "duckduckgo" && p.enabled));
});

// ── Voice ──
console.log("\n== Voice Engine ==");
await test("Voice 프로바이더 구조", async () => {
  const d = await get("/api/engines/voice/providers") as any;
  assert("tts" in d && "stt" in d);
});

// ── Media ──
console.log("\n== Media Engine ==");
await test("이미지 생성 graceful fail", async () => {
  const d = await post("/api/engines/media/image", { prompt: "test" }) as any;
  assert(d.status === "failed" && d.error?.includes("API_KEY"));
});

await test("잡 목록", async () => {
  const d = await get("/api/engines/media/jobs") as any;
  assert(Array.isArray(d));
});

// ── Plugin System ──
console.log("\n== Plugin System ==");
await test("플러그인 라이프사이클", async () => {
  const r = await post("/api/engines/plugins/register", { id: "ut-plug", name: "UT", version: "1.0", description: "t", type: "code", capabilities: ["test"] }) as any;
  assert(r.id === "ut-plug");
  const a = await post("/api/engines/plugins/ut-plug/activate", {}) as any;
  assert(a.ok === true);
  const d = await post("/api/engines/plugins/ut-plug/deactivate", {}) as any;
  assert(d.ok === true);
});

// ── Skills Framework ──
console.log("\n== Skills Framework ==");
await test("15+ 스킬, 8+ 카테고리", async () => {
  const d = await get("/api/engines/skills/stats") as any;
  assert(d.total >= 15 && d.categories >= 8);
});

await test("커맨드 매칭 4종", async () => {
  for (const [q, exp] of [["/weather x","Weather"],["/canvas x","Canvas"],["/summarize x","Summarize"],["/play x","Spotify"]] as const) {
    const r = await post("/api/engines/skills/match", { query: q }) as any;
    assert(r.name === exp, `Expected ${exp}, got ${r.name} for "${q}"`);
  }
});

await test("패턴 매칭", async () => {
  const r = await post("/api/engines/skills/match", { query: "check github pr" }) as any;
  assert(r.name === "GitHub");
});

await test("스킬 실행 성공/실패", async () => {
  const ok = await post("/api/engines/skills/execute", { skillId: "taskflow", query: "do it" }) as any;
  assert(ok.success === true);
  const fail_ = await post("/api/engines/skills/execute", { skillId: "nope", query: "x" }) as any;
  assert(fail_.success === false);
});

// ── Memory System ──
console.log("\n== Memory System ==");
await test("메모리 CRUD + FTS5 검색", async () => {
  const s = await post("/api/engines/memory/store", { content: "Unit test memory for FTS5 verification", type: "fact", tags: ["unit","test"], importance: 0.8 }) as any;
  assert("id" in s);
  const r = await post("/api/engines/memory/recall", { query: "FTS5 verification", limit: 5 }) as any;
  assert(Array.isArray(r) && r.length >= 1);
  const d = await del(`/api/engines/memory/${s.id}`) as any;
  assert(d.ok === true);
});

await test("메모리 정리", async () => {
  const d = await post("/api/engines/memory/cleanup", {}) as any;
  assert("removed" in d);
});

// ── MCP Server ──
console.log("\n== MCP Server ==");
await test("MCP 프로토콜 (init/list/call/error)", async () => {
  const init = await post("/api/engines/mcp-server/rpc", { id: 1, method: "initialize" }) as any;
  assert(init.result?.protocolVersion?.startsWith("2024"));
  const list = await post("/api/engines/mcp-server/rpc", { id: 2, method: "tools/list" }) as any;
  assert(list.result?.tools?.length >= 7);
  const call = await post("/api/engines/mcp-server/rpc", { id: 3, method: "tools/call", params: { name: "ax_search", arguments: { query: "test" } } }) as any;
  assert(call.result?.content?.length >= 1);
  const err = await post("/api/engines/mcp-server/rpc", { id: 4, method: "bad" }) as any;
  assert("error" in err);
});

// ── Context Engine ──
console.log("\n== Context Engine ==");
await test("컨텍스트 윈도우 생명주기", async () => {
  const c = await post("/api/engines/context/create", { sessionId: "ut-ctx", maxTokens: 32000 }) as any;
  assert(c.maxTokens === 32000);
  const a = await post("/api/engines/context/add", { sessionId: "ut-ctx", role: "user", content: "hello world context test", priority: 5 }) as any;
  assert(a.role === "user" && a.tokenCount > 0);
  const w = await get("/api/engines/context/ut-ctx") as any;
  assert(w.totalTokens > 0 && w.entries.length === 1);
  const cp = await post("/api/engines/context/ut-ctx/compress", {}) as any;
  assert("savedTokens" in cp);
});

// ── Provider Runtime ──
console.log("\n== Provider Runtime ==");
await test("NCO 프록시 모드 + 9개 프로바이더", async () => {
  const s = await get("/api/engines/providers/stats") as any;
  assert(s.mode === "nco-proxy" && s.ncoConnected === true);
  const l = await get("/api/engines/providers/list") as any;
  assert(Array.isArray(l) && l.length >= 9);
  const ids = l.map((p: any) => p.id);
  for (const id of ["claude-code","opencode","gemini","codex","mlx","nvidia"]) {
    assert(ids.includes(id), `Missing provider: ${id}`);
  }
});

// ── Security Layer ──
console.log("\n== Security Layer ==");
await test("6개 정책 활성", async () => {
  const d = await get("/api/engines/security-layer/stats") as any;
  assert(d.enabledPolicies >= 6);
});

await test("보안 평가 (허용/차단 5종)", async () => {
  const ok = await post("/api/engines/security-layer/evaluate", { action: "read", actor: "agent", content: "safe" }) as any;
  assert(ok.allowed === true);
  const attacks = [
    { action: "w", actor: "a", target: "../../etc/passwd" },
    { action: "x", actor: "a", content: "rm -rf /" },
    { action: "q", actor: "a", content: "x; DROP TABLE users;--" },
    { action: "r", actor: "a", content: "<script>alert(1)</script>" },
  ];
  for (const atk of attacks) {
    const r = await post("/api/engines/security-layer/evaluate", atk) as any;
    assert(r.allowed === false, `Should block: ${JSON.stringify(atk)}`);
  }
});

await test("감사 로그 기록", async () => {
  const d = await get("/api/engines/security-layer/audit") as any;
  assert(Array.isArray(d) && d.length >= 1);
});

// ── Auth Bridge ──
console.log("\n== Auth Bridge & Sync ==");
await test("Sync 상태 조회", async () => {
  const d = await get("/api/sync/state") as any;
  assert(d.authEnabled === true && d.serviceId === "nova-ax" && d.sync.ncoConnected === true);
});

await test("미인증 POST 차단", async () => {
  const r = await fetch(`${BASE}/api/sync/push`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: [] }) });
  const d = await r.json() as any;
  assert(d.error?.includes("Unauthorized"));
});

await test("인증 POST 허용", async () => {
  const d = await post("/api/sync/push", { events: [{ type: "task:test", agentId: "t", agentName: "T", description: "ut" }] }) as any;
  assert(d.ok === true && d.processed === 1);
});

// ── 캐시/기타 ──
console.log("\n== 기타 엔진 ==");
await test("Prompt Cache 메트릭", async () => {
  const d = await get("/api/engines/cache/metrics") as any;
  assert("hitRate" in d && "savedTokens" in d);
});

await test("Tool Registry", async () => {
  const d = await get("/api/engines/tools") as any;
  assert("tools" in d);
});

await test("Credential Pool 통계", async () => {
  const d = await get("/api/engines/credentials/stats") as any;
  assert(typeof d === "object");
});

await test("리포트 생성", async () => {
  const d = await get("/api/report") as any;
  assert("summary" in d && "leaderboard" in d && "timeline" in d);
});

// ── Logging ──
console.log("\n== 로깅 & 메트릭 ==");
await test("로그 조회", async () => {
  const d = await get("/api/logs") as any;
  assert(Array.isArray(d));
});

await test("로그 통계", async () => {
  const d = await get("/api/logs/stats") as any;
  assert("totalLogs" in d && "byLevel" in d);
});

await test("Prometheus 메트릭", async () => {
  const r = await fetch(`${BASE}/metrics`);
  const text = await r.text();
  assert(text.includes("ax_uptime_seconds") && text.includes("ax_agents_total"));
});

await test("JSON 메트릭", async () => {
  const d = await get("/api/metrics") as any;
  assert("counters" in d && "gauges" in d);
});

await test("DB 유지보수 통계", async () => {
  const d = await get("/api/db/stats") as any;
  assert("activeRecords" in d && "retentionDays" in d);
});

// ═══ 결과 ═══
console.log(`\n━━━ 엔진 테스트 결과: ${pass}/${pass + fail} 통과 (${fail} 실패) ━━━`);
if (errors.length > 0) { console.log("\n  실패 목록:"); errors.forEach(e => console.log(`    ✗ ${e}`)); }
process.exit(fail > 0 ? 1 : 0);
