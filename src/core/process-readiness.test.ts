import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { notifyProcessManagerReady } from "./process-readiness.js";

test("PM2 waits for an explicit ready signal with a bounded timeout", () => {
  const require = createRequire(import.meta.url);
  const ecosystem = require("../../ecosystem.config.cjs") as {
    apps: Array<Record<string, unknown>>;
  };
  const app = ecosystem.apps.find(candidate => candidate.name === "nova-ax");

  assert.ok(app);
  assert.equal(app.wait_ready, true);
  assert.equal(typeof app.listen_timeout, "number");
  assert.ok((app.listen_timeout as number) >= 30_000);
});

test("ready is emitted exactly once when an IPC channel is connected", () => {
  const messages: string[] = [];
  const notified = notifyProcessManagerReady({
    connected: true,
    send(message) {
      messages.push(message);
    },
  });

  assert.equal(notified, true);
  assert.deepEqual(messages, ["ready"]);
});

test("direct node execution remains a no-op without a connected IPC channel", () => {
  let sends = 0;
  const notified = notifyProcessManagerReady({
    connected: false,
    send() {
      sends += 1;
    },
  });

  assert.equal(notified, false);
  assert.equal(sends, 0);
});
