import test from "node:test";
import assert from "node:assert/strict";
import {
  ProviderRosterSyncCoordinator,
  reconcileProviderRoster,
  type ProviderRosterAgent,
} from "./provider-roster.js";
import type { ProviderRegistrySnapshot } from "./provider-runtime.js";

function agent(overrides: Partial<ProviderRosterAgent> = {}): ProviderRosterAgent {
  return {
    id: "seed-provider",
    name: "Seed Provider",
    role: "developer",
    type: "orchestrated",
    model: "seed-model",
    score: 70,
    layer: "execution",
    capabilities: ["code"],
    status: "idle",
    currentTask: null,
    successRate: 0.91,
    totalTasks: 17,
    ...overrides,
  };
}

test("reconciles provider rows without provider-id assumptions", () => {
  const current = [
    agent(),
    agent({ id: "removed-provider", type: "api" }),
    agent({ id: "internal-agent", type: "virtual", model: "internal" }),
    agent({ id: "ax-expert-legal", type: "dynamic", model: "local" }),
  ];

  const result = reconcileProviderRoster(current, [
    {
      id: "seed-provider",
      name: "Renamed by NCO",
      role: "reviewer",
      model: "nco-model",
      score: 88,
      enabled: true,
      capabilities: ["verification", "code", "code"],
      status: "busy",
      currentTask: "task-1",
      runtime: { loaded: true },
      routing: { departments: ["quality"] },
    },
    {
      id: "provider-installed-on-this-pc",
      name: "PC Provider",
      role: "researcher",
      model: null,
      score: 60,
      enabled: true,
      capabilities: ["research"],
      runtime: { loaded: true },
      routing: { departments: ["information"] },
    },
  ]);

  const updated = result.agents.find(item => item.id === "seed-provider");
  assert.deepEqual(updated, {
    id: "seed-provider",
    name: "Renamed by NCO",
    role: "reviewer",
    type: "nco-provider",
    model: "nco-model",
    score: 88,
    layer: "quality",
    capabilities: ["code", "verification"],
    status: "busy",
    currentTask: "task-1",
    successRate: 0.91,
    totalTasks: 17,
    department: "quality",
  });
  assert.equal(result.agents.some(item => item.id === "removed-provider"), false);
  assert.equal(result.agents.find(item => item.id === "internal-agent")?.type, "virtual");
  assert.equal(result.agents.find(item => item.id === "ax-expert-legal")?.type, "dynamic");
  assert.equal(result.agents.find(item => item.id === "provider-installed-on-this-pc")?.status, "unknown");
  assert.equal(result.agents.find(item => item.id === "provider-installed-on-this-pc")?.department, "information");
  assert.deepEqual(result.changes.map(change => [change.type, change.agent.id]), [
    ["updated", "seed-provider"],
    ["removed", "removed-provider"],
    ["added", "provider-installed-on-this-pc"],
  ]);
});

test("valid empty authority removes managed providers and preserves internal agents", () => {
  const result = reconcileProviderRoster([
    agent({ id: "native-seed", type: "native" }),
    agent({ id: "local-seed", type: "local" }),
    agent({ id: "catalog-provider", type: "nco-provider" }),
    agent({ id: "internal", type: "virtual" }),
    agent({ id: "expert", type: "dynamic" }),
  ], []);

  assert.deepEqual(result.agents.map(item => [item.id, item.type]), [
    ["internal", "virtual"],
    ["expert", "dynamic"],
  ]);
  assert.deepEqual(result.changes.map(change => change.agent.id), [
    "native-seed",
    "local-seed",
    "catalog-provider",
  ]);
  assert.ok(result.changes.every(change => change.type === "removed"));
});

test("loaded=false and enabled=false are offline and never default to idle", () => {
  const result = reconcileProviderRoster([], [
    { id: "not-loaded", enabled: true, runtime: { loaded: false } },
    { id: "disabled", enabled: false, status: "idle", runtime: { loaded: true } },
    { id: "loaded-without-status", enabled: true, runtime: { loaded: true } },
  ]);

  assert.equal(result.agents.find(item => item.id === "not-loaded")?.status, "offline");
  assert.equal(result.agents.find(item => item.id === "disabled")?.status, "offline");
  assert.equal(result.agents.find(item => item.id === "loaded-without-status")?.status, "unknown");
});

test("protected id collisions never overwrite virtual or dynamic agents", () => {
  const current = [
    agent({ id: "same-virtual", type: "virtual" }),
    agent({ id: "same-dynamic", type: "dynamic" }),
  ];
  const result = reconcileProviderRoster(current, [
    { id: "same-virtual", enabled: true },
    { id: "same-dynamic", enabled: true },
  ]);

  assert.deepEqual(result.agents, current);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.conflicts, [
    { id: "same-dynamic", protectedType: "dynamic" },
    { id: "same-virtual", protectedType: "virtual" },
  ]);
});

test("malformed or duplicate authority fails before producing destructive changes", () => {
  const current = [agent(), agent({ id: "internal", type: "virtual" })];

  assert.throws(
    () => reconcileProviderRoster(current, [{ id: "valid" }, { name: "missing id" }]),
    /id is required/,
  );
  assert.throws(
    () => reconcileProviderRoster(current, [{ id: "duplicate" }, { id: "duplicate" }]),
    /duplicate provider id/,
  );
  assert.throws(
    () => reconcileProviderRoster(current, [{ id: "bad", runtime: { loaded: "yes" } }]),
    /runtime\.loaded must be a boolean/,
  );
  assert.equal(current[0]?.type, "orchestrated");
});

test("an identical authoritative snapshot produces no writes or events", () => {
  const current = [agent({
    type: "nco-provider",
    name: "Stable",
    role: "reviewer",
    model: "stable-model",
    score: 80,
    layer: "quality",
    capabilities: ["code", "review"],
    status: "unknown",
    department: "quality",
  })];
  const result = reconcileProviderRoster(current, [{
    id: "seed-provider",
    name: "Stable",
    role: "reviewer",
    model: "stable-model",
    score: 80,
    capabilities: ["review", "code"],
    runtime: { loaded: true },
    routing: { departments: ["quality"] },
  }]);

  assert.deepEqual(result.agents, current);
  assert.deepEqual(result.changes, []);
});

test("routing departments select a new department while every existing department is preserved", () => {
  const result = reconcileProviderRoster([
    agent({ id: "preserved", department: "research" }),
    agent({ id: "moved", department: "legacy" }),
    agent({ id: "unrouted", department: "engineering" }),
  ], [
    { id: "preserved", departments: ["quality", "research"] },
    { id: "moved", departments: ["quality", "engineering"] },
    { id: "unrouted", departments: [] },
  ]);

  assert.equal(result.agents.find(item => item.id === "preserved")?.department, "research");
  assert.equal(result.agents.find(item => item.id === "moved")?.department, "legacy");
  assert.equal(result.agents.find(item => item.id === "unrouted")?.department, "engineering");
});

function registrySnapshot(revision: string, ids: string[]): ProviderRegistrySnapshot {
  return {
    revision,
    etag: `"${revision}"`,
    stale: false,
    providers: ids.map(id => ({
      id,
      name: id,
      role: "provider",
      model: "model",
      score: 1,
      enabled: true,
      status: "unknown",
      type: "nco",
      capabilities: [],
      departments: [],
    })),
  };
}

test("coordinator applies a valid empty revision and never reapplies the same LKG revision", async () => {
  let current: ProviderRegistrySnapshot | null = registrySnapshot("r-empty", []);
  const applied: string[] = [];
  const coordinator = new ProviderRosterSyncCoordinator({
    invalidate() {},
    async getProviderRegistrySnapshot() { return current; },
  }, snapshot => { applied.push(snapshot.revision); });

  assert.equal(await coordinator.refresh(true), true);
  assert.equal(coordinator.getAppliedRevision(), "r-empty");
  current = { ...registrySnapshot("r-empty", ["must-not-reapply"]), stale: true };
  assert.equal(await coordinator.refresh(true), false);
  assert.deepEqual(applied, ["r-empty"]);
});

test("registry events share one flight and skip a response superseded by a newer event", async () => {
  let calls = 0;
  let active = 0;
  let maxActive = 0;
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });
  const applied: string[] = [];
  const coordinator = new ProviderRosterSyncCoordinator({
    invalidate() {},
    async getProviderRegistrySnapshot() {
      calls++;
      active++;
      maxActive = Math.max(maxActive, active);
      if (calls === 1) await firstGate;
      active--;
      return registrySnapshot(`r${calls}`, [`provider-${calls}`]);
    },
  }, snapshot => { applied.push(snapshot.revision); });

  const first = coordinator.invalidateAndRefresh();
  const second = coordinator.invalidateAndRefresh();
  assert.equal(first, second, "compatibility events must share the same in-flight promise");
  releaseFirst();
  await first;

  assert.equal(calls, 2, "the newer invalidation must receive one ETag-aware revalidation");
  assert.equal(maxActive, 1);
  assert.deepEqual(applied, ["r2"]);
  assert.equal(coordinator.getAppliedRevision(), "r2");
});
