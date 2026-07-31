#!/usr/bin/env node
// Team-mission probe for team_cli-core (CLI 코어 개발팀).
// Charter: NCO/Nova-AX REST + WebSocket integration, multi-provider hotswap,
// config parsing, command-history autocomplete control.
// Every fact here is a live HTTP response body, a real WebSocket 101 handshake,
// or a filesystem read - no self-report, no LLM claim.
import { createHash, randomBytes } from "node:crypto";
import { connect } from "node:net";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const observedAt = new Date().toISOString();
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const httpProbe = async (name, url) => {
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const body = await response.text();
    return {
      name,
      url,
      ok: response.ok,
      statusCode: response.status,
      durationMs: Math.max(Date.now() - started, 1),
      bodyBytes: Buffer.byteLength(body),
      bodySha256: sha256(body),
      bodyHead: body.slice(0, 400),
    };
  } catch (error) {
    return {
      name,
      url,
      ok: false,
      statusCode: 0,
      durationMs: Math.max(Date.now() - started, 1),
      error: `${error.name}: ${error.message}`,
    };
  }
};

// Real RFC6455 opening handshake against the NCO WebSocket port.
const wsHandshake = (host, port, path = "/") =>
  new Promise((resolvePromise) => {
    const started = Date.now();
    const key = randomBytes(16).toString("base64");
    const socket = connect({ host, port });
    let raw = "";
    const finish = (value) => {
      try {
        socket.destroy();
      } catch {}
      resolvePromise({
        ...value,
        durationMs: Math.max(Date.now() - started, 1),
      });
    };
    socket.setTimeout(8000);
    socket.on("connect", () => {
      socket.write(
        `GET ${path} HTTP/1.1\r\n`
          + `Host: ${host}:${port}\r\n`
          + "Upgrade: websocket\r\n"
          + "Connection: Upgrade\r\n"
          + `Sec-WebSocket-Key: ${key}\r\n`
          + "Sec-WebSocket-Version: 13\r\n\r\n",
      );
    });
    socket.on("data", (chunk) => {
      raw += chunk.toString("latin1");
      if (raw.includes("\r\n\r\n")) {
        const header = raw.slice(0, raw.indexOf("\r\n\r\n"));
        const statusLine = header.split("\r\n")[0] ?? "";
        const statusCode = Number.parseInt(statusLine.split(" ")[1] ?? "0", 10);
        // RFC6455: server proves it read our key by echoing the derived accept.
        const expectedAccept = createHash("sha1")
          .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
          .digest("base64");
        const acceptMatch = new RegExp(
          "sec-websocket-accept:\\s*(\\S+)",
          "i",
        ).exec(header);
        finish({
          host,
          port,
          statusLine,
          statusCode,
          switchingProtocols: statusCode === 101,
          acceptHeaderValid: (acceptMatch?.[1] ?? "") === expectedAccept,
          headerSha256: sha256(header),
        });
      }
    });
    socket.on("timeout", () =>
      finish({ host, port, statusCode: 0, switchingProtocols: false, error: "timeout" }));
    socket.on("error", (error) =>
      finish({
        host,
        port,
        statusCode: 0,
        switchingProtocols: false,
        error: `${error.name}: ${error.message}`,
      }));
  });

const ncoHealth = await httpProbe("nco-rest-health", "http://localhost:6200/health");
const ncoAgents = await httpProbe("nco-rest-agents", "http://localhost:6200/api/agents");
const ncoTasks = await httpProbe("nco-rest-tasks", "http://localhost:6200/api/tasks");
const axRoute = await httpProbe(
  "nova-ax-rest-verification-oversight",
  "http://localhost:6300/api/verification/oversight",
);
const ncoWs = await wsHandshake("127.0.0.1", 6201);

// Multi-provider hotswap: read the live provider inventory out of the health body.
let providerCount = 0;
let agentsOnline = 0;
try {
  const health = JSON.parse(ncoHealth.bodyHead ? ncoHealth.bodyHead : "{}");
  providerCount = Number(health?.providerCount ?? 0);
  agentsOnline = Number(health?.runtime?.agentsOnline ?? 0);
} catch {}

let registeredAgents = 0;
try {
  const response = await fetch("http://localhost:6200/api/agents", {
    signal: AbortSignal.timeout(8000),
  });
  const body = await response.json();
  const list = Array.isArray(body) ? body : (body.agents ?? body.data ?? []);
  registeredAgents = Array.isArray(list) ? list.length : 0;
} catch {}

// Config parsing: the team owns config load, so parse the real files.
const configFacts = [];
for (const relPath of ["package.json", "ecosystem.config.cjs", "tsconfig.json"]) {
  try {
    const bytes = readFileSync(resolve(projectRoot, relPath));
    let parsed = true;
    if (relPath.endsWith(".json")) {
      try {
        JSON.parse(bytes.toString("utf8"));
      } catch {
        parsed = false;
      }
    }
    configFacts.push({
      path: relPath,
      exists: true,
      parsed,
      byteSize: bytes.length,
      sha256: sha256(bytes),
    });
  } catch (error) {
    configFacts.push({ path: relPath, exists: false, parsed: false, error: String(error) });
  }
}

const assertions = {
  ncoRestHealthy: ncoHealth.ok && ncoHealth.statusCode === 200,
  ncoRestAgentsReachable: ncoAgents.statusCode === 200,
  ncoRestTasksReachable: ncoTasks.statusCode === 200,
  novaAxRestReachable: axRoute.statusCode > 0 && axRoute.statusCode < 500,
  ncoWebsocketHandshake101: ncoWs.switchingProtocols === true,
  ncoWebsocketAcceptValid: ncoWs.acceptHeaderValid === true,
  multiProviderPoolNonEmpty: providerCount > 0 && agentsOnline > 0,
  configFilesParsed: configFacts.every((fact) => fact.exists && fact.parsed),
};
const passed = Object.values(assertions).every(Boolean);

const output = {
  observedAt,
  scope: { companyId: "org_nova-cli", teamId: "team_cli-core" },
  charter:
    "NCO/Nova-AX REST + WebSocket integration, multi-provider hotswap, "
    + "config parsing, command-history autocomplete control",
  rest: { ncoHealth, ncoAgents, ncoTasks, axRoute },
  websocket: ncoWs,
  providerPool: { providerCount, agentsOnline, registeredAgents },
  configFacts,
  assertions,
  passed,
};
const outPath = resolve(evidenceDir, "cli-core-surface-probe.json");
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ ...output, rest: undefined }, null, 2)}\n`);
process.exitCode = passed ? 0 : 1;
