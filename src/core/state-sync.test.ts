import test from "node:test";
import assert from "node:assert/strict";
import { AuthBridge } from "./auth-bridge.js";
import { StateSyncEngine } from "./state-sync.js";

test("state sync never treats the legacy provider health endpoint as roster authority", async () => {
  const originalFetch = globalThis.fetch;
  const catalogEvents: string[] = [];
  const requestedPaths: string[] = [];
  const auth = new AuthBridge({
    sharedSecret: "state-sync-test-secret",
    timestampTolerance: 30_000,
    serviceId: "nova-ax",
  });

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    requestedPaths.push(url.pathname);
    if (url.pathname === "/api/ai-providers") throw new Error("legacy provider endpoint must not be called");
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
      onTaskEvent: () => {},
      onProviderCatalogChange: event => catalogEvents.push(event.type),
      onConnectionChange: () => {},
    });

    await engine.syncNow();
    (engine as any).handleEvent({ seq: 1, type: "provider.registry.committed" });
    (engine as any).handleEvent({ seq: 2, type: "provider.registry.changed" });
    assert.deepEqual(catalogEvents, ["provider.registry.committed", "provider.registry.changed"]);
    assert.equal(requestedPaths.includes("/api/ai-providers"), false);
    assert.deepEqual(requestedPaths.sort(), ["/api/events", "/api/tasks"]);
  } finally {
    auth.stop();
    globalThis.fetch = originalFetch;
  }
});
