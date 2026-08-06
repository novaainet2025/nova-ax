import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { SkillsFramework } from "./skills-framework.js";

function skill(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Skill ${id}`,
    description: "test skill",
    category: "general",
    trigger: { type: "command", value: `/${id}` },
    enabled: true,
    handler: async (input: unknown) => ({ success: true, output: input }),
    ...overrides,
  } as any;
}

/**
 * 스킬 매칭은 조용히 틀리는 부류다 — 잘못 매칭되면 엉뚱한 스킬이 돌고, 매칭이
 * 안 되면 그냥 null 이라 호출부가 "해당 없음"으로 읽는다. 트리거 규약과
 * enabled 게이트, 그리고 handler 예외가 프레임워크를 뚫지 않는지를 고정한다.
 */
describe("SkillsFramework", () => {
  test("command 트리거는 접두사로 매칭한다", () => {
    const framework = new SkillsFramework();
    framework.register(skill("deploy", { trigger: { type: "command", value: "/deploy" } }));
    assert.equal(framework.match("/deploy now")?.id, "deploy");
    // 접두사가 아니면 매칭되면 안 된다 — 중간 등장으로 잡히면 오작동한다.
    assert.equal(framework.match("please /deploy"), null);
    assert.equal(framework.match("/other"), null);
  });

  test("pattern 트리거는 대소문자를 가리지 않는 정규식이다", () => {
    const framework = new SkillsFramework();
    framework.register(skill("audit", {
      trigger: { type: "pattern", value: "감사|audit" },
    }));
    assert.equal(framework.match("run the AUDIT now")?.id, "audit");
    assert.equal(framework.match("감사 실행")?.id, "audit");
    assert.equal(framework.match("unrelated"), null);
  });

  test("꺼진 스킬은 매칭되지 않고 실행도 거부된다", async () => {
    const framework = new SkillsFramework();
    framework.register(skill("off"));
    assert.equal(framework.toggle("off", false), true);

    assert.equal(framework.match("/off"), null);
    const result = await framework.execute("off", {} as any);
    assert.equal(result.success, false);
    assert.match(result.error!, /Skill disabled/);

    // 다시 켜면 살아나야 한다.
    framework.toggle("off", true);
    assert.equal(framework.match("/off")?.id, "off");
  });

  test("없는 스킬은 실행도 토글도 거부한다", async () => {
    const framework = new SkillsFramework();
    const result = await framework.execute("ghost", {} as any);
    assert.equal(result.success, false);
    assert.match(result.error!, /Skill not found/);
    // 없는 id 토글이 true 를 주면 호출자가 켰다고 오인한다.
    assert.equal(framework.toggle("ghost", true), false);
  });

  test("handler 예외는 프레임워크를 뚫지 않고 실패로 변환된다", async () => {
    const framework = new SkillsFramework();
    framework.register(skill("boom", {
      handler: async () => { throw new Error("handler exploded"); },
    }));
    const result = await framework.execute("boom", {} as any);
    assert.equal(result.success, false);
    assert.equal(result.error, "handler exploded");
  });

  test("정상 스킬은 입력을 그대로 handler 에 넘긴다", async () => {
    const framework = new SkillsFramework();
    framework.register(skill("echo"));
    const result = await framework.execute("echo", { q: 1 } as any);
    assert.equal(result.success, true);
    assert.deepEqual((result as any).output, { q: 1 });
  });

  test("목록은 handler 를 노출하지 않고 카테고리로 좁혀진다", () => {
    const framework = new SkillsFramework();
    const before = framework.list().length;
    framework.register(skill("a", { category: "ops" }));
    framework.register(skill("b", { category: "ops" }));
    framework.register(skill("c", { category: "docs" }));

    // 기본 스킬에 이미 ops 가 있으므로 증분으로 확인한다.
    const ops = framework.list("ops");
    assert.ok(ops.some(s => s.id === "a") && ops.some(s => s.id === "b"));
    assert.equal(framework.list("docs").filter(s => s.id === "c").length, 1);
    // handler 가 새어 나가면 목록을 그대로 직렬화할 수 없다.
    assert.ok(ops.every(s => !("handler" in s)));
    assert.equal(framework.list().length, before + 3);
    assert.ok(framework.categories().includes("ops"));
    assert.ok(framework.categories().includes("docs"));
  });

  test("통계는 등록·활성 수와 카테고리 분포를 맞춘다", () => {
    const framework = new SkillsFramework();
    const base = framework.getStats();
    framework.register(skill("x", { category: "ops" }));
    framework.register(skill("y", { category: "ops" }));
    framework.toggle("y", false);

    const stats = framework.getStats();
    assert.equal(stats.total, base.total + 2);
    assert.equal(stats.enabled, base.enabled + 1);
    // 프레임워크는 기본 스킬을 미리 등록한다. 증분으로 확인해야 기본 세트가
    // 바뀌어도 이 테스트가 엉뚱하게 깨지지 않는다.
    assert.equal(stats.byCategory.ops, (base.byCategory.ops ?? 0) + 2);
  });
});
