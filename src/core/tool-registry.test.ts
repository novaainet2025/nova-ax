import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { ToolRegistry, type ToolDefinition } from "./tool-registry.js";

function tool(overrides: Partial<ToolDefinition> = {}): ToolDefinition {
  return {
    id: "t1",
    name: "Tool One",
    description: "does one thing",
    toolset: "core",
    inputSchema: {},
    handler: async (args: any) => ({ echoed: args }),
    available: true,
    ...overrides,
  };
}

describe("ToolRegistry", () => {
  test("등록·해제가 도구와 툴셋 색인을 함께 유지한다", () => {
    const registry = new ToolRegistry();
    registry.register(tool({ id: "a", toolset: "alpha" }));
    registry.register(tool({ id: "b", toolset: "alpha" }));
    registry.register(tool({ id: "c", toolset: "beta" }));
    assert.deepEqual(registry.getStats(), { tools: 3, toolsets: 2 });
    assert.deepEqual(registry.getToolset("alpha").map(t => t.id), ["a", "b"]);

    registry.unregister("a");
    // 색인이 같이 안 지워지면 getToolset 이 죽은 id 를 계속 반환한다.
    assert.deepEqual(registry.getToolset("alpha").map(t => t.id), ["b"]);
    assert.equal(registry.getStats().tools, 2);
    registry.unregister("does-not-exist");
    assert.equal(registry.getStats().tools, 2);
  });

  test("가용성 판정 결과는 TTL 동안 캐시된다", async () => {
    const registry = new ToolRegistry();
    let checks = 0;
    registry.register(tool({
      id: "cached",
      checkAvailability: async () => { checks++; return true; },
    }));
    assert.equal(await registry.checkAvailability("cached"), true);
    assert.equal(await registry.checkAvailability("cached"), true);
    // 두 번째는 캐시에서 나와야 한다. 매번 물으면 외부 프로브가 폭주한다.
    assert.equal(checks, 1);
  });

  test("판정기가 없으면 사용 가능으로 보고, 없는 도구는 불가로 본다", async () => {
    const registry = new ToolRegistry();
    registry.register(tool({ id: "plain" }));
    assert.equal(await registry.checkAvailability("plain"), true);
    assert.equal(await registry.checkAvailability("ghost"), false);
  });

  test("호출은 미등록·불가 도구를 각각 다른 이유로 막는다", async () => {
    const registry = new ToolRegistry();
    registry.register(tool({
      id: "down",
      checkAvailability: async () => false,
      handler: async () => { throw new Error("handler must not run"); },
    }));
    await assert.rejects(() => registry.callTool("missing", {}), /not found/);
    // 불가 판정이면 handler 자체가 실행되면 안 된다.
    await assert.rejects(() => registry.callTool("down", {}), /not available/);
  });

  test("가용한 도구는 인자를 그대로 handler 에 넘긴다", async () => {
    const registry = new ToolRegistry();
    registry.register(tool({ id: "ok" }));
    assert.deepEqual(await registry.callTool("ok", { q: 1 }), { echoed: { q: 1 } });
  });

  test("없는 툴셋 조회는 빈 배열이다 — 배정도 같은 규약을 따른다", () => {
    const registry = new ToolRegistry();
    assert.deepEqual(registry.getToolset("nope"), []);
    assert.deepEqual(registry.assignToolset("agent-1", "nope"), []);
    assert.deepEqual(registry.listToolsets(), []);
    assert.deepEqual(registry.listAll(), []);
  });
});
