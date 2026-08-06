import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { FlowEngine, type FlowNode } from "./flow-engine.js";

type NodeSpec = Omit<FlowNode, "status" | "result">;

/**
 * 플로우 엔진은 노드 handler 를 호출자가 넘기는 구조라 엔진 자체는 spawn·IO 를
 * 하지 않는다. 더미 handler 로 전 경로를 부작용 없이 실행할 수 있다.
 * (kangNote 정적 분류 + 실행 실증에서 같은 결론.)
 */
function node(id: string, deps: string[] = [], handler?: NodeSpec["handler"]): NodeSpec {
  return {
    id,
    name: `node ${id}`,
    dependencies: deps,
    handler: handler ?? (async () => `${id}-ok`),
  };
}

describe("FlowEngine", () => {
  test("의존성 순서대로 실행하고 선행 결과를 입력으로 넘긴다", async () => {
    const engine = new FlowEngine();
    const seen: Record<string, unknown> = {};
    const flow = engine.create("chain", [
      node("a"),
      node("b", ["a"], async (input) => { seen.b = input; return "b-ok"; }),
      node("c", ["a", "b"], async (input) => { seen.c = input; return "c-ok"; }),
    ]);

    const done = await engine.execute(flow.id);
    assert.equal(done.status, "completed");
    assert.ok(done.nodes.every(n => n.status === "completed"));
    // 입력은 선행 노드 id 로 키가 잡힌다 — 이름이 어긋나면 노드가 서로 못 읽는다.
    assert.deepEqual(seen.b, { a: "a-ok" });
    assert.deepEqual(seen.c, { a: "a-ok", b: "b-ok" });
    assert.deepEqual(done.state.data, { a: "a-ok", b: "b-ok", c: "c-ok" });
  });

  test("의존이 없는 노드들은 같은 라운드에서 병렬로 돈다", async () => {
    const engine = new FlowEngine();
    let concurrent = 0;
    let peak = 0;
    const parallelNode = (id: string) => node(id, [], async () => {
      concurrent++;
      peak = Math.max(peak, concurrent);
      await new Promise(resolve => setTimeout(resolve, 5));
      concurrent--;
      return id;
    });
    const flow = engine.create("fanout", [parallelNode("x"), parallelNode("y"), parallelNode("z")]);
    await engine.execute(flow.id);
    assert.ok(peak >= 2, `independent nodes must overlap, peak was ${peak}`);
  });

  test("노드 실패는 플로우를 세우고 체크포인트는 성공분만 남는다", async () => {
    const engine = new FlowEngine();
    const flow = engine.create("failing", [
      node("ok"),
      node("boom", ["ok"], async () => { throw new Error("handler exploded"); }),
      node("never", ["boom"]),
    ]);

    const done = await engine.execute(flow.id);
    assert.equal(done.status, "failed");
    assert.equal(done.nodes.find(n => n.id === "boom")!.error, "handler exploded");
    // 실패 뒤 노드는 실행되면 안 된다.
    assert.equal(done.nodes.find(n => n.id === "never")!.status, "pending");
    assert.deepEqual(done.state.checkpoints.map(c => c.nodeId), ["ok"]);
  });

  test("resume 은 실패 노드만 되돌려 재실행한다", async () => {
    const engine = new FlowEngine();
    let attempts = 0;
    let okRuns = 0;
    const flow = engine.create("retryable", [
      node("ok", [], async () => { okRuns++; return "ok"; }),
      node("flaky", ["ok"], async () => {
        attempts++;
        if (attempts === 1) throw new Error("transient");
        return "recovered";
      }),
    ]);

    assert.equal((await engine.execute(flow.id)).status, "failed");
    const resumed = await engine.resume(flow.id);
    assert.equal(resumed.status, "completed");
    assert.equal(resumed.state.data.flaky, "recovered");
    // 이미 성공한 노드를 다시 돌리면 부작용이 두 번 난다.
    assert.equal(okRuns, 1);
  });

  test("순환 의존은 실행 전에 막는다 — 아니면 스케줄러가 영원히 돈다", async () => {
    const engine = new FlowEngine();
    const flow = engine.create("cyclic", [node("p", ["q"]), node("q", ["p"])]);
    await assert.rejects(() => engine.execute(flow.id), /Circular dependency/);
    await assert.rejects(() => engine.resume(flow.id), /Circular dependency/);
  });

  test("없는 플로우는 실행도 재개도 거부한다", async () => {
    const engine = new FlowEngine();
    await assert.rejects(() => engine.execute("flow_ghost"), /not found/);
    await assert.rejects(() => engine.resume("flow_ghost"), /not found/);
    assert.equal(engine.get("flow_ghost"), undefined);
    assert.equal(engine.fork("flow_ghost"), null);
  });

  test("리스너는 노드 시작·완료·실패와 플로우 종료를 모두 받는다", async () => {
    const engine = new FlowEngine();
    const flow = engine.create("observed", [
      node("good"),
      node("bad", ["good"], async () => { throw new Error("nope"); }),
    ]);
    const events: string[] = [];
    engine.on(flow.id, (event) => { events.push(event); });

    await engine.execute(flow.id);
    assert.deepEqual(events, [
      "node_start", "node_complete", "node_start", "node_fail", "flow_complete",
    ]);
  });

  test("fork 는 원본과 분리된 상태를 갖는다", async () => {
    const engine = new FlowEngine();
    const flow = engine.create("origin", [node("a")]);
    await engine.execute(flow.id);

    const forked = engine.fork(flow.id)!;
    assert.notEqual(forked.id, flow.id);
    assert.equal(forked.state.id, forked.id);
    assert.deepEqual(forked.state.data, { a: "a-ok" });

    // 분기본을 건드려도 원본이 오염되면 안 된다.
    forked.state.data.a = "mutated";
    assert.equal(engine.get(flow.id)!.state.data.a, "a-ok");
    assert.equal(engine.getAll().length, 2);
  });

  test("fork 된 플로우는 그대로 재실행할 수 있다", async () => {
    // 예전에는 플로우 전체를 JSON 왕복시켜 handler 가 소실됐다. 그런데도 fork 는
    // 성공한 것처럼 보였고, 분기본을 실행하면 전 노드가 failed 로 떨어지는데 그
    // 실패가 execute 의 catch 에 삼켜져 원인이 드러나지 않았다.
    const engine = new FlowEngine();
    let runs = 0;
    const flow = engine.create("origin", [
      node("a", [], async () => { runs++; return "a-ok"; }),
    ]);
    await engine.execute(flow.id);

    const forked = engine.fork(flow.id)!;
    assert.equal(typeof forked.nodes[0].handler, "function");
    // 분기본을 초기화해 다시 돌려도 정상 완료해야 한다.
    forked.nodes[0].status = "pending";
    const rerun = await engine.execute(forked.id);
    assert.equal(rerun.status, "completed");
    assert.equal(runs, 2);
    // 원본은 재실행되지 않았다.
    assert.equal(engine.get(flow.id)!.status, "completed");
  });
});
