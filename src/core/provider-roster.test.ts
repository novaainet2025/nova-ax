import test from "node:test";
import assert from "node:assert/strict";
import {
  reconcileProviderRoster,
  type ProviderRosterAgent,
} from "./provider-roster.js";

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
  });
  assert.equal(result.agents.some(item => item.id === "removed-provider"), false);
  assert.equal(result.agents.find(item => item.id === "internal-agent")?.type, "virtual");
  assert.equal(result.agents.find(item => item.id === "ax-expert-legal")?.type, "dynamic");
  assert.equal(result.agents.find(item => item.id === "provider-installed-on-this-pc")?.status, "unknown");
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
