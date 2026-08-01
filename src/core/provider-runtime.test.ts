import test from "node:test";
import assert from "node:assert/strict";
import { NCORequestError } from "./nco-client.js";
import { ProviderRuntime } from "./provider-runtime.js";

test("provider runtime consumes revisioned NCO catalog without provider-id assumptions", async () => {
  const runtime = new ProviderRuntime();
  let catalogCalls = 0;
  runtime.connect({
    async providerCatalog() {
      catalogCalls++;
      return {
        status: 200 as const,
        etag: '"revision-42"',
        data: {
          revision: "revision-42",
          providers: [{
            schemaVersion: 1,
            id: "pc-local-provider-added-after-deploy",
            name: "PC local",
            enabled: true,
            type: "cli",
            role: "worker",
            score: 70,
            model: "local-model",
            capabilities: ["code"],
            runtime: { executor: "orchestrated-cli", adapter: "generic", loaded: true },
            routing: { departments: ["engineering", "quality"] },
          }],
        },
      };
    },
    async providers() { throw new Error("legacy endpoint must not be called"); },
  } as any);

  const providers = await runtime.listProviders();
  assert.equal(providers[0]?.id, "pc-local-provider-added-after-deploy");
  assert.equal(providers[0]?.protocol, "orchestrated-cli");
  assert.equal(providers[0]?.adapter, "generic");
  assert.deepEqual(providers[0]?.departments, ["engineering", "quality"]);
  assert.equal(runtime.getStats().catalogRevision, "revision-42");
  assert.equal(runtime.getStats().catalogSource, "nco-catalog");
  const snapshot = await runtime.getProviderRegistrySnapshot();
  assert.equal(snapshot?.revision, "revision-42");
  assert.deepEqual(snapshot?.providers.map(provider => provider.id), ["pc-local-provider-added-after-deploy"]);

  await runtime.listProviders();
  assert.equal(catalogCalls, 1, "fresh snapshot should be cached");
});

test("valid empty catalog replaces the last-known snapshot", async () => {
  const runtime = new ProviderRuntime();
  const snapshots = [
    { status: 200 as const, data: { revision: "1", providers: [{ id: "temporary", enabled: true }] } },
    { status: 200 as const, data: { revision: "2", providers: [] } },
  ];
  runtime.connect({
    async providerCatalog() { return snapshots.shift(); },
    async providers() { return []; },
  } as any);

  assert.equal((await runtime.listProviders()).length, 1);
  runtime.invalidate();
  assert.deepEqual(await runtime.listProviders(), []);
  assert.equal(runtime.getStats().catalogRevision, "2");
  assert.equal(runtime.getStats().stale, false);
  assert.deepEqual((await runtime.getProviderRegistrySnapshot())?.providers, []);
});

test("304 keeps the cached snapshot and refreshes its freshness", async () => {
  const runtime = new ProviderRuntime();
  let calls = 0;
  runtime.connect({
    async providerCatalog(etag?: string) {
      calls++;
      if (calls === 1) {
        assert.equal(etag, undefined);
        return { status: 200 as const, etag: '"r1"', data: { revision: "r1", providers: [{ id: "dynamic", enabled: true }] } };
      }
      assert.equal(etag, '"r1"');
      return { status: 304 as const, etag: '"r1"' };
    },
    async providers() { return []; },
  } as any);

  await runtime.listProviders();
  runtime.invalidate();
  assert.equal((await runtime.listProviders())[0]?.id, "dynamic");
  assert.equal(runtime.getStats().stale, false);
});

test("404 falls back to legacy endpoint while transient failures preserve stale LKG", async () => {
  const runtime = new ProviderRuntime();
  let fail = false;
  runtime.connect({
    async providerCatalog() {
      if (fail) throw new Error("catalog temporarily unavailable");
      throw new NCORequestError(404, { error: "not found" });
    },
    async providers() {
      return { providers: [{ id: "legacy-dynamic", enabled: true, capabilities: [] }] };
    },
  } as any);

  assert.equal((await runtime.listProviders())[0]?.id, "legacy-dynamic");
  assert.equal(runtime.getStats().catalogSource, "legacy-ai-providers");
  assert.equal(await runtime.getProviderRegistrySnapshot(), null, "legacy health data is never roster authority");

  fail = true;
  runtime.invalidate();
  assert.equal((await runtime.listProviders())[0]?.id, "legacy-dynamic");
  assert.equal(runtime.getStats().stale, true);
  assert.match(runtime.getStats().lastError ?? "", /temporarily unavailable/);
});

test("one malformed catalog row rejects the whole response and preserves LKG", async () => {
  const runtime = new ProviderRuntime();
  let malformed = false;
  runtime.connect({
    async providerCatalog() {
      return malformed
        ? { status: 200 as const, data: { revision: "broken", providers: [{ enabled: true }] } }
        : { status: 200 as const, data: { revision: "good", providers: [{ id: "good", enabled: true }] } };
    },
    async providers() { return []; },
  } as any);

  assert.equal((await runtime.listProviders())[0]?.id, "good");
  malformed = true;
  runtime.invalidate();
  assert.equal((await runtime.listProviders())[0]?.id, "good");
  assert.equal(runtime.getStats().catalogRevision, "good");
  assert.equal(runtime.getStats().stale, true);
  assert.match(runtime.getStats().lastError ?? "", /no provider id/);
});

test("malformed runtime metadata rejects the whole response and preserves LKG", async () => {
  const runtime = new ProviderRuntime();
  let malformed = false;
  runtime.connect({
    async providerCatalog() {
      return malformed
        ? {
            status: 200 as const,
            data: {
              revision: "broken-runtime",
              providers: [{
                id: "good",
                enabled: true,
                capabilities: ["code"],
                runtime: { executor: "native-cli", adapter: "generic", loaded: "yes" },
              }],
            },
          }
        : { status: 200 as const, data: { revision: "good-runtime", providers: [{ id: "good", enabled: true }] } };
    },
    async providers() { return []; },
  } as any);

  assert.equal((await runtime.listProviders())[0]?.id, "good");
  malformed = true;
  runtime.invalidate();
  assert.equal((await runtime.listProviders())[0]?.id, "good");
  assert.equal(runtime.getStats().catalogRevision, "good-runtime");
  assert.equal(runtime.getStats().stale, true);
  assert.match(runtime.getStats().lastError ?? "", /runtime\.loaded is invalid/);
});

test("malformed routing metadata rejects the whole response and preserves the registry LKG", async () => {
  const runtime = new ProviderRuntime();
  let malformed = false;
  runtime.connect({
    async providerCatalog() {
      return malformed
        ? {
            status: 200 as const,
            data: {
              revision: "broken-routing",
              providers: [{ id: "good", routing: { departments: ["engineering", 42] } }],
            },
          }
        : {
            status: 200 as const,
            etag: '"good-routing"',
            data: {
              revision: "good-routing",
              providers: [{ id: "good", routing: { departments: ["engineering"] } }],
            },
          };
    },
    async providers() { return []; },
  } as any);

  await runtime.listProviders();
  malformed = true;
  runtime.invalidate();
  await runtime.listProviders();
  const snapshot = await runtime.getProviderRegistrySnapshot();
  assert.equal(snapshot?.revision, "good-routing");
  assert.equal(snapshot?.stale, true);
  assert.deepEqual(snapshot?.providers[0]?.departments, ["engineering"]);
  assert.match(runtime.getStats().lastError ?? "", /routing\.departments is invalid/);
});

test("registry disappearance after a committed revision preserves v2 LKG instead of legacy replacement", async () => {
  const runtime = new ProviderRuntime();
  let missing = false;
  let legacyCalls = 0;
  runtime.connect({
    async providerCatalog() {
      if (missing) throw new NCORequestError(404, { error: "not found" });
      return { status: 200 as const, etag: '"r1"', data: { revision: "r1", providers: [{ id: "v2" }] } };
    },
    async providers() {
      legacyCalls++;
      return { providers: [{ id: "legacy-must-not-win" }] };
    },
  } as any);

  await runtime.listProviders();
  missing = true;
  runtime.invalidate();
  assert.equal((await runtime.listProviders())[0]?.id, "v2");
  assert.equal(legacyCalls, 0);
  assert.equal((await runtime.getProviderRegistrySnapshot())?.revision, "r1");
  assert.equal(runtime.getStats().stale, true);
});

test("runtime.loaded=false is exposed as offline and is not recommended", async () => {
  const runtime = new ProviderRuntime();
  runtime.connect({
    async providerCatalog() {
      return {
        status: 200 as const,
        data: {
          revision: "r1",
          providers: [{
            id: "configured-but-not-loaded",
            enabled: true,
            capabilities: ["code"],
            runtime: { executor: "native-cli", adapter: "generic", loaded: false },
          }],
        },
      };
    },
    async providers() { return []; },
  } as any);

  assert.equal((await runtime.listProviders())[0]?.status, "offline");
  assert.equal(await runtime.recommend("code"), null);
});

test("refresh calls are single-flight", async () => {
  const runtime = new ProviderRuntime();
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  runtime.connect({
    async providerCatalog() {
      calls++;
      await gate;
      return { status: 200 as const, data: { revision: "r1", providers: [{ id: "one", enabled: true }] } };
    },
    async providers() { return []; },
  } as any);

  const first = runtime.listProviders(true);
  const second = runtime.listProviders(true);
  release();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

test("304 without a sent ETag snapshot is rejected", async () => {
  const runtime = new ProviderRuntime();
  runtime.connect({
    async providerCatalog() { return { status: 304 as const }; },
    async providers() { return []; },
  } as any);

  assert.deepEqual(await runtime.listProviders(), []);
  assert.equal(runtime.getStats().stale, true);
  assert.match(runtime.getStats().lastError ?? "", /without a cached ETag snapshot/);
});

test("Registry v2 rejects nested or revisionless envelopes instead of inventing authority", async () => {
  for (const data of [
    { data: { revision: "nested", providers: [] } },
    { providers: [] },
  ]) {
    const runtime = new ProviderRuntime();
    runtime.connect({
      async providerCatalog() { return { status: 200 as const, data }; },
      async providers() { throw new Error("malformed v2 must not use legacy fallback"); },
    } as any);

    assert.deepEqual(await runtime.listProviders(), []);
    assert.equal(await runtime.getProviderRegistrySnapshot(), null);
    assert.equal(runtime.getStats().stale, true);
  }
});
