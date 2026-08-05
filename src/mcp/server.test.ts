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
