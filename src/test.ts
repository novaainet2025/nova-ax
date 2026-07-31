/**
 * D3: Nova-AX 자동화 테스트 (자체 테스트 러너)
 */

export {};

const BASE = "http://localhost:6300";
let passed = 0, failed = 0, total = 0;

async function test(name: string, fn: () => Promise<void>) {
  total++;
  try {
    await fn();
    passed++;
    console.log(`  ✅ ${name}`);
  } catch (e: any) {
    failed++;
    console.log(`  ❌ ${name}: ${e.message}`);
  }
}

function assert(condition: boolean, msg = "Assertion failed") {
  if (!condition) throw new Error(msg);
}

async function get(path: string) {
  const res = await fetch(`${BASE}${path}`);
  assert(res.ok, `GET ${path} → ${res.status}`);
  return res.json();
}

async function post(path: string, body: any) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.AX_API_TOKEN || "test-token"}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

// ── 테스트 시작 ──

console.log("\n━━━ Nova-AX 자동화 테스트 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
console.log("== API 기본 ==");

await test("GET / → 200 (대시보드)", async () => {
  const res = await fetch(BASE);
  assert(res.ok);
  const html = await res.text();
  assert(html.includes("Nova-AX"), "HTML에 Nova-AX 포함");
  assert(html.includes("에이전트"), "HTML에 한국어 포함");
});

await test("GET /api/health → healthy", async () => {
  const d = await get("/api/health");
  assert(d.healthy === true);
  assert(d.version === "1.1.0");
  assert(d.agents >= 14);
  assert(d.engines !== undefined, "엔진 상태 포함");
});

await test("GET /api/dashboard → 에이전트+메트릭", async () => {
  const d = await get("/api/dashboard");
  assert(d.agents.length >= 14, "14+ 에이전트");
  assert(d.kanban !== undefined, "칸반 포함");
  assert(d.metrics !== undefined, "메트릭 포함");
});

await test("GET /api/agents → 14+ 에이전트", async () => {
  const agents = await get("/api/agents");
  assert(agents.length >= 14);
  assert(agents[0].id !== undefined);
  assert(agents[0].score !== undefined);
});

await test("GET /api/agents/claude-code → CEO", async () => {
  const a = await get("/api/agents/claude-code");
  assert(a.role === "ceo");
  assert(a.capabilityScore === 95);
  assert(a.score === a.verifiedScore, "표시 점수는 검증 점수만 사용");
});

await test("GET /api/leaderboard → 성공률 정렬", async () => {
  const lb = await get("/api/leaderboard");
  assert(Array.isArray(lb));
  if (lb.length >= 2) assert(lb[0].successRate >= lb[1].successRate, "내림차순");
});

await test("GET /api/statusline → 상태바 텍스트", async () => {
  const d = await get("/api/statusline");
  assert(d.text !== undefined, "text 필드");
  assert(d.total >= 14, "에이전트 수");
  assert(d.layers !== undefined, "레이어 정보");
});

await test("GET /api/report → 보고서", async () => {
  const d = await get("/api/report");
  assert(d.generatedAt !== undefined);
  assert(d.summary.totalAgents >= 14);
});

console.log("\n== 동적 에이전트 ==");

await test("POST /api/agents/create-expert → 전문가 생성", async () => {
  const { status, data } = await post("/api/agents/create-expert", { domain: "TestDomain", expertise: ["testing"] });
  assert(status === 200);
  assert(data.id === "ax-expert-testdomain");
  assert(data.type === "dynamic");
});

await test("DELETE /api/agents/ax-expert-testdomain → 삭제", async () => {
  const res = await fetch(`${BASE}/api/agents/ax-expert-testdomain`, { method: "DELETE", headers: { Authorization: `Bearer ${process.env.AX_API_TOKEN || "test-token"}` } });
  const d = await res.json();
  assert(d.ok === true);
});

console.log("\n== 활동 로그 ==");

await test("POST /api/activity → 미검증 완료 차단", async () => {
  const { status, data } = await post("/api/activity", { agentId: "codex", agentName: "Codex", action: "task_complete", description: "테스트 태스크", duration: 1000 });
  assert(status === 409);
  assert(data.ok === false);
  assert(data.status === "verification_rejected");
});

await test("GET /api/verification/institutions → 6개 독립기관", async () => {
  const institutions = await get("/api/verification/institutions");
  assert(Array.isArray(institutions));
  assert(institutions.length === 6);
});

await test("GET /api/verification/oversight → 최고 지휘 현황", async () => {
  const oversight = await get("/api/verification/oversight");
  assert(oversight.commander === "Supreme Verification Commander");
  assert(oversight.policy.includes("6/6"));
});

await test("GET /api/activity → 로그 조회", async () => {
  const logs = await get("/api/activity");
  assert(Array.isArray(logs));
  assert(logs.length > 0);
});

console.log("\n== 엔진 API ==");

await test("GET /api/engines/curator/stats → Curator 통계", async () => {
  const d = await get("/api/engines/curator/stats");
  assert(d.total !== undefined);
  assert(d.active !== undefined);
});

await test("GET /api/engines/rag/stats → RAG 통계", async () => {
  const d = await get("/api/engines/rag/stats");
  assert(d.totalDocs !== undefined);
});

await test("POST /api/engines/rag/ingest → 문서 인제스트", async () => {
  const { data } = await post("/api/engines/rag/ingest", { source: "test.md", content: "Nova-AX is an AI company system." });
  assert(data.ok === true);
  assert(data.chunks > 0);
});

await test("GET /api/engines/rag/search → 검색", async () => {
  const d = await get("/api/engines/rag/search?q=Nova-AX");
  assert(Array.isArray(d));
});

await test("GET /api/engines/flows → Flow 목록", async () => {
  const d = await get("/api/engines/flows");
  assert(Array.isArray(d));
});

await test("GET /api/engines/cache/metrics → 캐시 메트릭", async () => {
  const d = await get("/api/engines/cache/metrics");
  assert(d.size !== undefined);
  assert(d.hitRate !== undefined);
});

await test("GET /api/engines/mcp/servers → MCP 서버", async () => {
  const d = await get("/api/engines/mcp/servers");
  assert(Array.isArray(d));
});

await test("GET /api/engines/tools → 도구 레지스트리", async () => {
  const d = await get("/api/engines/tools");
  assert(d.tools !== undefined);
  assert(d.toolsets !== undefined);
});

await test("GET /api/engines/backends → 백엔드", async () => {
  const d = await get("/api/engines/backends");
  assert(Array.isArray(d));
});

await test("GET /api/engines/gateway/platforms → 플랫폼", async () => {
  const d = await get("/api/engines/gateway/platforms");
  assert(Array.isArray(d));
});

// 결과
console.log(`\n━━━ 결과: ${passed}/${total} 통과 (${failed} 실패) ━━━\n`);
if (failed > 0) process.exit(1);
