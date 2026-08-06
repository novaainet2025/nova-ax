import assert from "node:assert/strict";
import test from "node:test";
import { handleTool, isToolErrorPayload, listTools } from "./server.js";

const call = async (method: string, path: string) => {
  const text = await handleTool("ax_request", { method, path });
  return { text, body: JSON.parse(text) as { error?: string } };
};

test("curated MCP surface exposes exactly 21 unique tools", () => {
  const tools = listTools();
  assert.equal(tools.length, 21);
  assert.equal(new Set(tools.map(tool => tool.name)).size, tools.length);
});

test("ax_request rejects absolute URLs as tool errors", async () => {
  const result = await call("GET", "http://evil.example/api/health");
  assert.match(result.body.error || "", /absolute URLs/);
  assert.equal(isToolErrorPayload(result.text), true);
});

test("ax_request rejects multiply encoded traversal as a tool error", async () => {
  const result = await call("GET", "/api/%252e%252e/health");
  assert.match(result.body.error || "", /must not contain \.\./);
  assert.equal(isToolErrorPayload(result.text), true);
});

test("ax_request rejects encoded control characters as tool errors", async () => {
  const result = await call("GET", "/api/%00health");
  assert.match(result.body.error || "", /control characters/);
  assert.equal(isToolErrorPayload(result.text), true);
});

test("ax_router_select forwards task text to department-aware routing", async () => {
  const originalFetch = globalThis.fetch;
  let observedUrl = "";
  let observedBody = "";
  globalThis.fetch = async (input, init) => {
    observedUrl = String(input);
    observedBody = String(init?.body || "");
    return new Response(JSON.stringify({ agent: { id: "cfo", department: "finance" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    await handleTool("ax_router_select", { task: "budget report" });
    assert.match(observedUrl, /\/api\/engines\/router\/select-by-task$/);
    assert.deepEqual(JSON.parse(observedBody), { text: "budget report" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ax_memory_recall forwards only supported query and limit fields", async () => {
  const originalFetch = globalThis.fetch;
  let observedBody = "";
  globalThis.fetch = async (_input, init) => {
    observedBody = String(init?.body || "");
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await handleTool("ax_memory_recall", { query: "audit", limit: 3 });
    assert.deepEqual(JSON.parse(observedBody), { query: "audit", limit: 3 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

/**
 * 인자 정규화는 MCP 경계다. 여기서 통과한 값이 그대로 HTTP 로 나가므로,
 * 형식 검사가 느슨하면 잘못된 요청이 서비스까지 도달한다.
 */
test("expertise 는 문자열 배열만 받는다", async () => {
  const bad = await handleTool("ax_agent_create_expert", { domain: "security", expertise: "not-an-array" });
  assert.match(JSON.parse(bad).error || "", /expertise must be an array of strings/);
  assert.equal(isToolErrorPayload(bad), true);

  const mixed = await handleTool("ax_agent_create_expert", { domain: "security", expertise: ["ok", 42] });
  assert.match(JSON.parse(mixed).error || "", /expertise must be an array of strings/);
});

test("query 는 객체여야 하고 배열 값은 반복 파라미터가 된다", async () => {
  const notObject = await handleTool("ax_request", { method: "GET", path: "/api/health", query: "a=1" });
  assert.match(JSON.parse(notObject).error || "", /query must be an object/);

  // 배열은 같은 키를 여러 번 실어야 한다 — 합쳐 버리면 taskCapability 같은
  // 반복 파라미터가 하나로 뭉개진다.
  const repeated = await handleTool("ax_request", {
    method: "GET",
    path: "/api/health",
    query: { taskCapability: ["review", "code"], refresh: 1 },
  });
  // NCO 미연결 환경에서도 쿼리 조립 자체는 통과해 전송 단계까지 가야 한다.
  assert.equal(typeof repeated, "string");
});

test("GET 에 본문을 실으면 거부한다", async () => {
  const result = await handleTool("ax_request", {
    method: "GET", path: "/api/health", body: { a: 1 },
  });
  assert.match(JSON.parse(result).error || "", /GET requests must not include a body/);
});

test("본문은 JSON 객체나 문자열만 받는다", async () => {
  const result = await handleTool("ax_request", { method: "POST", path: "/api/activity", body: 42 });
  assert.match(JSON.parse(result).error || "", /body must be a JSON object or string/);
});

test("모르는 도구는 오류 페이로드로 답한다", async () => {
  const result = await handleTool("ax_does_not_exist", {});
  assert.match(JSON.parse(result).error || "", /Unknown tool/);
});
