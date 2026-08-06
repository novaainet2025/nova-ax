import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { NCOClient, NCORequestError, NCO_REQUEST_TIMEOUT_MS } from "./nco-client.js";

/**
 * NCO 연동 계층의 전송 규약을 고정한다.
 *
 * 이 계층은 오늘 세션에서 DB 경로·재시도 404·정원 게이트 문제가 전부 통과한
 * 자리인데 단위테스트가 없어 커버리지 32~62%(측정 환경별)에 머물렀다.
 * 여기서 검증하는 것은 "무엇을 호출하느냐"가 아니라 응답을 어떻게 해석하고
 * 어떤 실패를 던지느냐다 — 상위 계층의 판단이 전부 여기 결과에 걸려 있다.
 */
type Captured = { method: string; url: string; headers: Record<string, string>; body?: string };

function harness(responder: (captured: Captured) => Response | Promise<Response>) {
  const calls: Captured[] = [];
  const fetchImpl = (async (input: any, init?: RequestInit) => {
    const captured: Captured = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>),
      ),
      body: typeof init?.body === "string" ? init.body : undefined,
    };
    calls.push(captured);
    return responder(captured);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

/** authority 경로는 응답 서명 검증을 통과해야 값을 준다. 통과하는 최소 스텁. */
function acceptingAuth() {
  return {
    signHeaders: (method: string, path: string) => ({ "x-ax-method": method, "x-ax-path": path }),
    verifyNcoResponse: () => ({ valid: true }),
  } as any;
}

function withFetch<T>(fetchImpl: typeof fetch, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  return run().finally(() => { globalThis.fetch = original; });
}

describe("NCOClient transport contract", () => {
  test("요청 상한이 항상 걸린다 — 상한이 없으면 NCO 포화가 디스패치 정체로 번진다", async () => {
    assert.ok(NCO_REQUEST_TIMEOUT_MS >= 1_000);
    const { calls, fetchImpl } = harness(() => Response.json({ ok: true }));
    await withFetch(fetchImpl, () => new NCOClient("http://nco.test").health());
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://nco.test/api/health");
  });

  test("본문이 JSON 이면 파싱하고, 아니면 원문을 그대로 준다", async () => {
    const { fetchImpl } = harness((c) => c.url.endsWith("/api/stats")
      ? Response.json({ tasks: 3 })
      : new Response("plain text", { status: 200 }));
    await withFetch(fetchImpl, async () => {
      const client = new NCOClient("http://nco.test");
      assert.deepEqual(await client.stats(), { tasks: 3 });
      assert.equal(await client.health(), "plain text");
    });
  });

  test("비-2xx 는 상태와 본문을 보존한 NCORequestError 로 던진다", async () => {
    const { fetchImpl } = harness(() => Response.json(
      { error: "provider_gated", gate: { circuitState: "open" } },
      { status: 409 },
    ));
    await withFetch(fetchImpl, async () => {
      const error = await new NCOClient("http://nco.test").createTask("p").then(
        () => null,
        (e) => e as NCORequestError,
      );
      assert.ok(error instanceof NCORequestError);
      assert.equal(error.status, 409);
      // 상위 계층(handleRetryFailure·백프레셔)이 body 로 사유를 가른다. 본문이
      // 뭉개지면 인프라 실패와 영구 실패를 구분할 수 없다.
      assert.deepEqual((error.body as any).error, "provider_gated");
    });
  });

  test("accepted 로 선언한 상태코드는 던지지 않고 status 와 함께 돌려준다", async () => {
    const { fetchImpl } = harness(() => Response.json(
      { assignment: { status: "unassigned" } },
      { status: 409 },
    ));
    await withFetch(fetchImpl, async () => {
      const result = await new NCOClient("http://nco.test", acceptingAuth())
        .providerAssignment("team", "team-x", { taskCapabilities: ["review"] });
      assert.equal(result.status, 409);
      assert.equal((result.body as any).assignment.status, "unassigned");
    });
  });

  test("배정 조회는 refresh 와 taskCapability 를 쿼리에 싣는다", async () => {
    const { calls, fetchImpl } = harness(() => Response.json({ assignment: null }));
    await withFetch(fetchImpl, () => new NCOClient("http://nco.test", acceptingAuth())
      .providerAssignment("organization", "org_nova-ax", {
        refresh: true, taskCapabilities: ["review", "code"],
      }));
    const url = new URL(calls[0].url);
    assert.equal(url.pathname, "/api/organizations/org_nova-ax/provider-assignment");
    assert.equal(url.searchParams.get("refresh"), "1");
    assert.deepEqual(url.searchParams.getAll("taskCapability"), ["review", "code"]);
  });

  test("authority 경로는 응답 인증을 통과해야만 값을 준다", async () => {
    const rejectingAuth = {
      signHeaders: () => ({ "x-ax-signature": "sig" }),
      verifyNcoResponse: () => ({ valid: false, error: "signature mismatch" }),
    } as any;
    const { fetchImpl } = harness(() => Response.json({ policy: { requiredCapabilities: [] } }));
    await withFetch(fetchImpl, async () => {
      const error = await new NCOClient("http://nco.test", rejectingAuth)
        .providerPolicy("team", "team-x")
        .then(() => null, (e) => e as NCORequestError);
      assert.ok(error instanceof NCORequestError);
      // 502 로 승격한다 — NCO 가 200 을 줬어도 서명이 안 맞으면 그 본문을 믿을 수 없다.
      assert.equal(error.status, 502);
      assert.equal((error.body as any).error, "nco_response_authentication_failed");
    });
  });

  test("서명이 맞으면 authority 응답을 그대로 통과시킨다", async () => {
    const { calls, fetchImpl } = harness(() => Response.json({ policy: { assignmentSize: 2 } }));
    await withFetch(fetchImpl, async () => {
      const body = await new NCOClient("http://nco.test", acceptingAuth())
        .providerPolicy("team", "team-x");
      assert.equal((body as any).policy.assignmentSize, 2);
    });
    assert.equal(calls[0].headers["x-ax-method"], "GET");
    assert.equal(calls[0].headers["x-ax-path"], "/api/teams/team-x/provider-policy");
  });

  test("훅이 던져도 호출 결과를 삼키지 않는다", async () => {
    const { fetchImpl } = harness(() => Response.json({ ok: true }));
    await withFetch(fetchImpl, async () => {
      const client = new NCOClient("http://nco.test", undefined, {
        onSuccess: () => { throw new Error("telemetry down"); },
      });
      assert.deepEqual(await client.health(), { ok: true });
    });
  });

  test("에러 훅이 던져도 원래 NCORequestError 가 전달된다", async () => {
    const { fetchImpl } = harness(() => Response.json({ error: "boom" }, { status: 500 }));
    await withFetch(fetchImpl, async () => {
      const client = new NCOClient("http://nco.test", undefined, {
        onError: () => { throw new Error("telemetry down"); },
      });
      const error = await client.health().then(() => null, (e) => e as NCORequestError);
      assert.ok(error instanceof NCORequestError);
      assert.equal(error.status, 500);
    });
  });

  test("scope id 는 URL 인코딩된다", async () => {
    const { calls, fetchImpl } = harness(() => Response.json({ policy: null }));
    await withFetch(fetchImpl, () => new NCOClient("http://nco.test", acceptingAuth())
      .updateProviderPolicy("team", "team/with space", { requiredCapabilities: [] }));
    assert.ok(calls[0].url.includes("team%2Fwith%20space"));
    assert.equal(calls[0].method, "PUT");
  });

  test("태스크 생성은 ai 를 생략할 수 있다 — 비우면 NCO 라우터가 고른다", async () => {
    const { calls, fetchImpl } = harness(() => Response.json({ taskId: "task_1" }));
    await withFetch(fetchImpl, () => new NCOClient("http://nco.test")
      .createTask("do work", undefined, 10, { teamId: "team-x" }));
    const sent = JSON.parse(calls[0].body!);
    assert.equal(sent.prompt, "do work");
    assert.equal(sent.ai, undefined);
    assert.equal(sent.priority, 10);
    assert.equal(sent.metadata.teamId, "team-x");
  });
});

/**
 * 전 메서드 스모크.
 *
 * kangNote 가 실제 NCO(1.0.5)를 붙여도 커버리지가 안 오른다는 것을 실측으로
 * 보였다 — 스텁 24/126, 실제 19/125. 스텁의 깊이가 아니라 테스트가 부르는
 * 메서드 수가 문제였다. 부르지 않으면 실제 연동이어도 안 밟힌다.
 *
 * 여기서 검증하는 것은 각 엔드포인트의 의미가 아니라, 모든 래퍼가 실제로
 * 호출 가능하고 전송 계층을 통과한다는 것이다. 래퍼 하나가 잘못된 경로나
 * 메서드로 나가면 상위 계층은 런타임에야 알게 된다.
 */
describe("NCOClient method surface smoke", () => {
  test("모든 public 래퍼가 전송 계층을 통과한다", async () => {
    const seen: Captured[] = [];
    const fetchImpl = (async (input: any, init?: RequestInit) => {
      seen.push({
        method: init?.method ?? "GET",
        url: String(input),
        headers: {},
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      // reconcile·assignment 계열은 409 를 accepted 로 선언하므로 200 으로 충분하다.
      return Response.json({ ok: true });
    }) as typeof fetch;

    await withFetch(fetchImpl, async () => {
      const client = new NCOClient("http://nco.test", acceptingAuth());
      // eventsStream 은 브라우저 EventSource 를 쓴다. Node 런타임에는 없으므로
      // 전송 계층 스모크 대상이 아니다.
      const skip = new Set(["setHooks", "constructor", "eventsStream"]);
      const proto = Object.getPrototypeOf(client) as Record<string, unknown>;
      const names = Object.getOwnPropertyNames(proto)
        .filter((name) => !skip.has(name))
        .filter((name) => typeof (client as any)[name] === "function")
        // private 헬퍼는 전송 계층 자체라 래퍼를 통해 이미 밟힌다.
        .filter((name) => !/^(req|reqAccepted|get|getAccepted|getAuthority|getAuthorityAccepted|post|postAccepted|postAuthorityAccepted|put|putAuthority|del)$/.test(name));

      assert.ok(names.length >= 90, `expected the full wrapper surface, got ${names.length}`);

      const failures: string[] = [];
      for (const name of names) {
        const fn = (client as any)[name] as (...args: unknown[]) => unknown;
        // 인자는 타입만 맞으면 된다 — 전송 계층 통과 여부만 본다.
        const args = Array.from({ length: fn.length }, (_, index) => {
          if (index === 0 && /^(providerPolicy|providerPolicyEffective|updateProviderPolicy|providerAssignment)$/.test(name)) {
            return "team";
          }
          return "smoke";
        });
        try {
          await (fn.apply(client, args) as Promise<unknown>);
        } catch (error) {
          // 스텁이 200 만 주므로 전송 실패는 래퍼 결함이다.
          failures.push(`${name}: ${(error as Error).message}`);
        }
      }
      assert.deepEqual(failures, [], "every wrapper must reach the transport layer");
      assert.ok(seen.length >= 90, `expected one request per wrapper, got ${seen.length}`);

      // 경로는 전부 /api 아래여야 한다. 오타 난 래퍼는 여기서 걸린다.
      const strays = seen.filter((call) => !new URL(call.url).pathname.startsWith("/api/"));
      assert.deepEqual(strays.map((call) => call.url), []);
    });
  });
});
