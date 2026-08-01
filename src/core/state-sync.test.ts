import test from "node:test";
import assert from "node:assert/strict";
import { AuthBridge } from "./auth-bridge.js";
import { StateSyncEngine } from "./state-sync.js";

test("provider registry events immediately refresh the authoritative roster once", async () => {
  const originalFetch = globalThis.fetch;
  const providerUpdates: unknown[][] = [];
  let providerRequests = 0;
  let releaseProviders!: () => void;
  const providersReady = new Promise<void>(resolve => { releaseProviders = resolve; });
  const auth = new AuthBridge({
    sharedSecret: "state-sync-test-secret",
    timestampTolerance: 30_000,
    serviceId: "nova-ax",
  });

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    if (url.pathname === "/api/ai-providers") {
      providerRequests++;
      await providersReady;
      return Response.json({ providers: [{ id: "added-on-this-pc", enabled: true }] });
    }
    if (url.pathname === "/api/tasks") return Response.json({ tasks: [] });
    if (url.pathname === "/api/events") return Response.json({ events: [] });
    throw new Error(`unexpected request: ${url.pathname}`);
  }) as typeof fetch;

  try {
    const engine = new StateSyncEngine({
      ncoBaseUrl: "http://nco.test",
      ncoWsUrl: "ws://nco.test",
      pollIntervalMs: 10_000,
      auth,
      onAgentUpdate: providers => providerUpdates.push(providers),
      onTaskEvent: () => {},
      onProviderCatalogChange: () => {},
      onConnectionChange: () => {},
    });

    (engine as any).handleEvent({ seq: 1, type: "provider.registry.committed" });
    (engine as any).handleEvent({ seq: 2, type: "provider.registry.changed" });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(providerRequests, 1, "compatibility events must share one in-flight refresh");

    releaseProviders();
    await engine.syncNow();
    assert.deepEqual(providerUpdates, [[{ id: "added-on-this-pc", enabled: true }]]);
  } finally {
    auth.stop();
    globalThis.fetch = originalFetch;
  }
});
