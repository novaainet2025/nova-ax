import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { PluginSystem } from "./plugin-system.js";

function manifest(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Plugin ${id}`,
    version: "1.0.0",
    author: "test",
    description: "test plugin",
    capabilities: ["render"],
    ...overrides,
  } as any;
}

/**
 * 등록·조회 계열은 누락이 빈 목록으로 조용히 나온다 — 예외가 없으니 호출부는
 * "플러그인이 없구나"로 읽고 지나간다. 등록이 실제로 조회에 반영되는지,
 * 의존성 게이트가 실제로 막는지를 고정한다.
 */
describe("PluginSystem", () => {
  test("등록만으로는 capability 검색에 잡히지 않는다 — 활성인 것만 나온다", async () => {
    const system = new PluginSystem();
    system.register(manifest("alpha", { capabilities: ["render", "export"] }));
    system.register(manifest("beta", { capabilities: ["export"] }));

    // list 는 등록 전체를 본다.
    assert.deepEqual(system.list().map(p => p.id).sort(), ["alpha", "beta"]);
    // findByCapability 는 active 만 본다. 비활성 플러그인의 기능을 쓸 수 있다고
    // 답하면 호출부가 없는 기능을 부른다.
    assert.deepEqual(system.findByCapability("export"), []);

    await system.activate("alpha");
    assert.deepEqual(system.findByCapability("render").map(p => p.id), ["alpha"]);
    assert.deepEqual(system.findByCapability("export").map(p => p.id), ["alpha"]);

    await system.activate("beta");
    assert.deepEqual(system.findByCapability("export").map(p => p.id).sort(), ["alpha", "beta"]);
    // 없는 capability 가 전체를 돌려주면 권한 판단이 뒤집힌다.
    assert.deepEqual(system.findByCapability("nope"), []);

    // 비활성화하면 다시 검색에서 빠져야 한다.
    system.deactivate("alpha");
    assert.deepEqual(system.findByCapability("render"), []);
  });

  test("활성화하면 상태와 적재 시각이 남는다", async () => {
    const system = new PluginSystem();
    system.register(manifest("alpha"));
    const result = await system.activate("alpha");
    assert.deepEqual(result, { ok: true });

    const [plugin] = system.list("active");
    assert.equal(plugin.id, "alpha");
    assert.ok(Date.parse(plugin.loadedAt!) > 0);
  });

  test("의존성이 활성이 아니면 활성화를 거부하고 사유를 남긴다", async () => {
    const system = new PluginSystem();
    system.register(manifest("base"));
    system.register(manifest("dependent", { dependencies: ["base"] }));

    // base 가 아직 inactive 이므로 막아야 한다.
    const blocked = await system.activate("dependent");
    assert.equal(blocked.ok, false);
    assert.match(blocked.error!, /Dependency not active: base/);
    // 실패가 상태에 남지 않으면 왜 안 떴는지 사후에 알 수 없다.
    assert.equal(system.list("error")[0].id, "dependent");

    await system.activate("base");
    assert.deepEqual(await system.activate("dependent"), { ok: true });
  });

  test("없는 의존성도 활성화를 막는다", async () => {
    const system = new PluginSystem();
    system.register(manifest("orphan", { dependencies: ["missing"] }));
    const result = await system.activate("orphan");
    assert.equal(result.ok, false);
    assert.match(result.error!, /missing/);
  });

  test("등록되지 않은 id 는 활성화·비활성화 모두 거부한다", async () => {
    const system = new PluginSystem();
    assert.deepEqual(await system.activate("ghost"), { ok: false, error: "Plugin not found" });
    assert.deepEqual(system.deactivate("ghost"), { ok: false });
  });

  test("비활성화는 등록을 지우지 않는다", async () => {
    const system = new PluginSystem();
    system.register(manifest("alpha"));
    await system.activate("alpha");
    assert.deepEqual(system.deactivate("alpha"), { ok: true });
    // 목록에서 사라지면 다시 켤 수 없다.
    assert.equal(system.list().length, 1);
    assert.equal(system.list("inactive")[0].id, "alpha");
  });

  test("제거하면 조회에서 완전히 사라진다", () => {
    const system = new PluginSystem();
    system.register(manifest("alpha"));
    assert.deepEqual(system.unregister("alpha"), { ok: true });
    assert.deepEqual(system.list(), []);
    assert.deepEqual(system.findByCapability("render"), []);
  });

  test("샌드박스 설정은 사본으로 나가고 부분 갱신이 병합된다", () => {
    const system = new PluginSystem();
    const sandbox = system.getSandbox();
    const before = { ...sandbox };
    // 반환값을 고쳐도 내부가 바뀌면 안 된다 — 호출자가 실수로 정책을 넓힐 수 있다.
    (sandbox as any).allowNetwork = !(sandbox as any).allowNetwork;
    assert.deepEqual(system.getSandbox(), before);

    system.setSandbox({ timeout: 1234 } as any);
    const updated = system.getSandbox() as any;
    assert.equal(updated.timeout, 1234);
  });

  test("통계는 상태별 실제 개수와 맞는다", async () => {
    const system = new PluginSystem();
    system.register(manifest("a"));
    system.register(manifest("b"));
    system.register(manifest("c", { dependencies: ["missing"] }));
    await system.activate("a");
    await system.activate("c");

    const stats = system.getStats() as any;
    assert.equal(stats.total, 3);
    assert.equal(stats.active, 1);
  });
});
