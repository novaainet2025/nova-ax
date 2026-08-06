import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, get as httpGet } from "node:http";

const stubOrganizations = [
  { id: "org_nova-ax", name: "노바 AX 회사", manager: "audit", isActive: true, isAlwaysOn: true },
  { id: "org_ui-inspection", name: "UI회사", manager: "최고 검증 지휘관", isActive: true, isAlwaysOn: true },
];
const stubTeams = [
  {
    id: "team_ui-audit-approval",
    organizationId: "org_ui-inspection",
    name: "UI 독립 감사 승인팀",
    lead: "audit",
    isActive: true,
    isAlwaysOn: true,
    members: [],
  },
];
const stubProviderControl = {
  schema: "nova-provider-control/v1",
  authority: "nco",
  revision: "engine-http-provider-revision-1",
  generatedAt: new Date().toISOString(),
  providers: [{
    id: "codex",
    name: "Codex",
    enabled: true,
    runtimeScope: "host",
    desiredInstallState: "managed",
    install: { status: "installed" },
    auth: { status: "ready", profileCount: 1 },
    health: { status: "ready" },
    usage: { kind: "unknown" },
    workflow: { running: 0, queued: 0 },
  }],
};
const stubProviderAssignment = {
  assignmentId: "engine-http-assignment-1",
  scopeType: "organization",
  scopeId: "org_nova-ax",
  registryRevision: "registry-1",
  status: "assigned",
  primaryProviderId: "codex",
  providerIds: ["codex"],
  policyFingerprint: "policy-fingerprint",
  providerConfigFingerprint: "provider-config-fingerprint",
  availabilityFingerprint: "availability-fingerprint",
  reason: "selected_1_of_1_eligible",
  candidates: [{ id: "codex", eligible: true, reasons: [] }],
  createdAt: new Date().toISOString(),
  validUntil: new Date(Date.now() + 300_000).toISOString(),
};
let ncoResponseNonce = 0;
function ncoResponseHeaders(method: string, path: string, status: number, rawBody: string) {
  const timestamp = Date.now().toString();
  const nonce = `engine-http-${++ncoResponseNonce}`;
  const bodyDigest = createHash("sha256").update(rawBody).digest("hex");
  const payload = `${method}:${path}:${status}:${timestamp}:${nonce}:${bodyDigest}`;
  const secret = process.env.AX_NCO_SECRET || process.env.AX_API_TOKEN || "";
  return {
    "x-nco-response-signature": createHmac("sha256", secret).update(payload).digest("hex"),
    "x-nco-response-timestamp": timestamp,
    "x-nco-response-nonce": nonce,
    "x-nco-service": "nco",
  };
}
const ncoStub = createServer((request, response) => {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  const pathname = url.pathname;
  let body: unknown = { ok: true };
  if (request.method === "GET" && pathname === "/api/organizations") body = { organizations: stubOrganizations };
  else if (request.method === "GET" && pathname === "/api/teams") body = { teams: stubTeams };
  else if (request.method === "GET" && pathname === "/api/ai-providers") body = { providers: [] };
  else if (request.method === "GET" && pathname === "/api/provider-control") body = stubProviderControl;
  else if (request.method === "GET" && pathname.endsWith("/provider-policy/effective")) {
    body = {
      scopeType: pathname.includes("/teams/") ? "team" : "organization",
      scopeId: pathname.split("/")[3],
      taskRequiredCapabilities: url.searchParams.getAll("taskCapability"),
      policy: { requiredCapabilities: [], assignmentSize: 1 },
    };
  }
  else if ((request.method === "GET" || request.method === "PUT") && pathname.endsWith("/provider-policy")) {
    body = {
      scopeType: pathname.includes("/teams/") ? "team" : "organization",
      scopeId: pathname.split("/")[3],
      policy: { policy: { requiredCapabilities: [], assignmentSize: 1 } },
    };
  }
  else if (request.method === "GET" && pathname.endsWith("/provider-assignment")) {
    const scopeType = pathname.includes("/teams/") ? "team" : "organization";
    const scopeId = pathname.split("/")[3];
    body = {
      assignment: { ...stubProviderAssignment, scopeType, scopeId },
      stale: false,
    };
  }
  else if (request.method === "GET" && pathname === "/api/provider-assignments/engine-http-assignment-1") {
    body = { assignment: stubProviderAssignment, events: [] };
  }
  else if (request.method === "GET" && pathname === "/api/events") body = { events: [] };
  else if (request.method === "GET" && pathname === "/api/tasks") body = { tasks: [] };
  else if (request.method === "POST" && pathname === "/api/task") body = { id: "stub-task" };
  const rawResponse = JSON.stringify(body);
  const requestPath = `${url.pathname}${url.search}`;
  response.writeHead(200, {
    "content-type": "application/json",
    ...ncoResponseHeaders(request.method || "GET", requestPath, 200, rawResponse),
  });
  response.end(rawResponse);
});
await new Promise<void>((resolve) => ncoStub.listen(0, "127.0.0.1", resolve));
const ncoAddress = ncoStub.address();
assert.ok(ncoAddress && typeof ncoAddress === "object");

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "engine-http-test-token";
process.env.AX_NCO_SECRET = "engine-http-dedicated-nco-authority-secret";
process.env.AX_VERIFICATION_SECRET = "engine-http-test-secret-32-bytes";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";
process.env.AX_REMEDIATION_AUTO_START = "0";
process.env.NCO_URL = `http://127.0.0.1:${ncoAddress.port}`;
process.env.NCO_WS_URL = `ws://127.0.0.1:${ncoAddress.port}`;
process.env.OPENAI_API_KEY = "";
process.env.ELEVENLABS_API_KEY = "";
process.env.FAL_API_KEY = "";
process.env.RUNWAY_API_KEY = "";

const { app } = await import("./index.js");
const observedRouteContracts = new Set<string>();
app.addHook("onResponse", async request => {
  if (request.routeOptions.url) {
    observedRouteContracts.add(`${request.method} ${request.routeOptions.url}`);
  }
});

type Method = "GET" | "POST" | "PUT" | "DELETE" | "OPTIONS";
type Response = { status: number; body: any; headers: Record<string, string | string[] | number | undefined> };

async function request(
  method: Method,
  url: string,
  payload?: unknown,
  options: { remoteAddress?: string; token?: string; origin?: string } = {},
): Promise<Response> {
  const response = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload }),
    ...(options.remoteAddress ? { remoteAddress: options.remoteAddress } : {}),
    headers: {
      ...(payload === undefined ? {} : { "content-type": "application/json" }),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.origin ? { origin: options.origin } : {}),
    },
  } as any);
  let body: any = response.body;
  try { body = response.body.length > 0 ? JSON.parse(response.body) : null; } catch {}
  return { status: response.statusCode, body, headers: response.headers };
}

function successful(response: Response, label: string): any {
  assert.ok(
    response.status >= 200 && response.status < 300,
    `${label}: expected 2xx, got ${response.status} ${JSON.stringify(response.body)}`,
  );
  return response.body;
}

let checks = 0;
function checked(response: Response, label: string): any {
  checks += 1;
  return successful(response, label);
}

try {
  const publicHealth = checked(await request("GET", "/api/health", undefined, { remoteAddress: "203.0.113.10" }), "public health");
  assert.equal(publicHealth.healthy, true);

  const denied = await request("GET", "/api/agents", undefined, { remoteAddress: "203.0.113.10" });
  checks += 1;
  assert.equal(denied.status, 401);
  const authorizedAgents = checked(await request("GET", "/api/agents", undefined, {
    remoteAddress: "203.0.113.10",
    token: process.env.AX_API_TOKEN,
  }), "remote bearer auth");
  assert.ok(Array.isArray(authorizedAgents) && authorizedAgents.length > 0);
  const missingAgent = await request("GET", "/api/agents/missing-agent");
  checks += 1;
  assert.equal(missingAgent.status, 404);

  // /api/metrics 는 /metrics 를 먼저 치지 않아도 스스로 갱신해야 한다. 예전에는
  // 갱신이 /metrics 핸들러 안에만 있어서, /api/health 는 에이전트 수를 말하는데
  // /api/metrics 는 0 을 말하는 상태가 됐다. 이 조회 순서가 회귀 방어의 핵심이라
  // 아래 라우트 전수 점검(/metrics 포함)보다 반드시 앞에 있어야 한다.
  const coldMetrics = checked(await request("GET", "/api/metrics"), "cold /api/metrics");
  const coldGauges = (coldMetrics as any).gauges ?? coldMetrics;
  assert.ok(
    Number(coldGauges.ax_agents_total) > 0,
    "/api/metrics must refresh its own gauges without a prior /metrics call",
  );
  assert.equal(
    Number(coldGauges.ax_agents_total),
    (await request("GET", "/api/health")).body.agents,
    "/api/metrics and /api/health must report the same agent count",
  );

  const preflight = await request("OPTIONS", "/api/agents", undefined, { remoteAddress: "203.0.113.10" });
  checks += 1;
  assert.equal(preflight.status, 204);
  const allowedCors = await request("GET", "/api/health", undefined, {
    origin: "http://127.0.0.1:6300",
  });
  checks += 1;
  assert.equal(allowedCors.headers["access-control-allow-origin"], "http://127.0.0.1:6300");
  const deniedCors = await request("GET", "/api/health", undefined, {
    origin: "https://untrusted.example",
  });
  checks += 1;
  assert.equal(deniedCors.headers["access-control-allow-origin"], undefined);

  const invalidExpert = await request("POST", "/api/agents/create-expert", { domain: "../escape" });
  checks += 1;
  assert.equal(invalidExpert.status, 400);
  const invalidExpertise = await request("POST", "/api/agents/create-expert", {
    domain: "invalid expertise",
    expertise: "not-an-array",
  });
  checks += 1;
  assert.equal(invalidExpertise.status, 400);
  const expert = checked(await request("POST", "/api/agents/create-expert", {
    domain: "격리 감사",
    expertise: ["contract-testing"],
  }), "create expert");
  assert.equal(expert.type, "dynamic");
  const duplicateExpert = await request("POST", "/api/agents/create-expert", {
    domain: "격리 감사",
    expertise: ["contract-testing"],
  });
  checks += 1;
  assert.equal(duplicateExpert.status, 409);
  assert.equal((checked(await request("DELETE", `/api/agents/${expert.id}`), "delete expert")).ok, true);

  const invalidActivity = await request("POST", "/api/activity", { agentId: "missing-fields" });
  checks += 1;
  assert.equal(invalidActivity.status, 400);

  checked(await request("GET", "/api/organization-directory"), "organization directory");
  const organizationSync = checked(await request("POST", "/api/organization-directory/sync"), "organization directory sync");
  assert.ok(Array.isArray(organizationSync.organizations));
  const providerPolicyUpdate = checked(await request(
    "PUT",
    "/api/governance/provider-assignments/organization/org_nova-ax/policy",
    { requiredCapabilities: ["testing"], assignmentSize: 1 },
  ), "provider policy update");
  assert.equal(providerPolicyUpdate.governanceEvidence.receipt.operation, "policy_update");
  checked(await request("POST", "/api/engines/curator/consolidate"), "curator consolidate");
  assert.equal((checked(await request("POST", "/api/sync/force"), "state sync force")).ok, true);

  const flow = checked(await request("POST", "/api/engines/flows", { name: "isolated-flow", nodes: [] }), "create flow");
  assert.match(flow.id, /^flow_/);
  const flows = checked(await request("GET", "/api/engines/flows"), "list flows");
  assert.ok(flows.some((item: any) => item.id === flow.id));

  const ingest = checked(await request("POST", "/api/engines/rag/ingest", {
    source: "engine-http-test",
    content: "Nova AX isolated retrieval contract evidence.",
  }), "RAG ingest");
  assert.equal(ingest.ok, true);
  const ragSearch = checked(await request("GET", "/api/engines/rag/search?q=isolated&limit=3"), "RAG search");
  assert.ok(Array.isArray(ragSearch));

  const channel = checked(await request("POST", "/api/engines/channels/create", { type: "custom" }), "channel create");
  assert.match(channel.id, /^custom-/);
  const channelSend = checked(await request("POST", "/api/engines/channels/send", {
    channelId: channel.id,
    target: "test",
    message: "isolated message",
  }), "channel send while disconnected");
  assert.equal(channelSend.ok, false);
  const channelBroadcast = checked(await request("POST", "/api/engines/channels/broadcast", { message: "isolated" }), "channel broadcast");
  assert.equal(channelBroadcast.failed, 1);

  const ttsUnavailable = await request("POST", "/api/engines/voice/tts", { text: "isolated speech" });
  checks += 1;
  assert.equal(ttsUnavailable.status, 503);
  assert.equal(ttsUnavailable.body.ok, false);
  const imageJob = checked(await request("POST", "/api/engines/media/image", { prompt: "isolated image" }), "media image without provider");
  assert.equal(imageJob.status, "failed");
  const videoJob = checked(await request("POST", "/api/engines/media/video", { prompt: "isolated video", durationSec: 1 }), "media video without provider");
  assert.equal(videoJob.status, "failed");

  const plugin = checked(await request("POST", "/api/engines/plugins/register", {
    id: "isolated-plugin",
    name: "Isolated Plugin",
    version: "1.0.0",
    description: "contract test",
    type: "skill",
    capabilities: ["audit"],
  }), "plugin register");
  assert.equal(plugin.status, "inactive");
  assert.equal((checked(await request("POST", "/api/engines/plugins/isolated-plugin/activate"), "plugin activate")).ok, true);
  assert.equal((checked(await request("POST", "/api/engines/plugins/isolated-plugin/deactivate"), "plugin deactivate")).ok, true);

  const skillMatch = checked(await request("POST", "/api/engines/skills/match", { query: "/weather Seoul" }), "skill match");
  assert.equal(skillMatch.id, "weather");
  const skillRun = checked(await request("POST", "/api/engines/skills/execute", {
    skillId: "weather",
    query: "Seoul",
    args: {},
  }), "skill execute");
  assert.equal(skillRun.success, true);

  const memory = checked(await request("POST", "/api/engines/memory/store", {
    content: "isolated memory contract",
    type: "knowledge",
    tags: ["test"],
    importance: 0.8,
  }), "memory store");
  assert.ok(memory.id);
  const recalled = checked(await request("POST", "/api/engines/memory/recall", { query: "isolated", limit: 5 }), "memory recall");
  assert.ok(Array.isArray(recalled));
  const embedded = checked(await request("POST", "/api/engines/memory/embed-async", { id: memory.id, content: "isolated memory contract" }), "memory embedding fallback");
  assert.equal(embedded.model, "tf-v2-ngram");
  const embeddingRecall = checked(await request("POST", "/api/engines/memory/recall-embedding", { query: "isolated", limit: 5 }), "memory embedding recall");
  assert.ok(Array.isArray(embeddingRecall));
  assert.ok((checked(await request("POST", "/api/engines/memory/reindex"), "memory embedding reindex")).processed >= 0);
  assert.equal((checked(await request("DELETE", `/api/engines/memory/${memory.id}`), "memory delete")).ok, true);
  checked(await request("POST", "/api/engines/memory/cleanup"), "memory cleanup");

  const selection = checked(await request("POST", "/api/engines/router/select", { capabilities: ["coding"] }), "router select");
  assert.ok(selection?.agent?.id);
  const selectedAgent = selection.agent.id;
  const penalized = checked(await request("POST", "/api/engines/router/penalize", { agentId: selectedAgent, reason: "isolated test" }), "router penalize");
  assert.equal(penalized.changes, 1);
  assert.equal((checked(await request("POST", "/api/engines/router/reward", { agentId: selectedAgent }), "router reward")).changes, 1);
  assert.equal((checked(await request("GET", "/api/engines/router/infer-dept?text=budget%20report"), "router department inference")).department, "finance");
  const taskSelection = checked(await request("POST", "/api/engines/router/select-by-task", { text: "budget report", capabilities: [] }), "router select by task");
  assert.equal(taskSelection.inferredDepartment, "finance");
  assert.equal(taskSelection.agent.department, "finance");
  assert.equal(taskSelection.agent.id, "cfo");

  const incident = checked(await request("POST", "/api/engines/observability/track-error", {
    agentId: selectedAgent,
    service: "isolated-engine",
    severity: "low",
    description: "contract test incident",
  }), "observability error");
  assert.ok(incident.incidentId);
  checked(await request("POST", "/api/engines/observability/track-success", {
    agentId: selectedAgent,
    action: "contract-test",
    taskId: "isolated-task",
    durationMs: 1,
  }), "observability success");
  assert.equal((checked(await request("POST", `/api/engines/observability/resolve/${incident.incidentId}`, { resolution: "verified" }), "resolve incident")).ok, true);

  const rpc = checked(await request("POST", "/api/engines/mcp-server/rpc", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  }), "internal MCP RPC");
  assert.equal(rpc.jsonrpc, "2.0");
  assert.ok(rpc.result.tools.length >= 7);

  const context = checked(await request("POST", "/api/engines/context/create", { sessionId: "isolated-session", maxTokens: 200 }), "context create");
  assert.equal(context.maxTokens, 200);
  const entry = checked(await request("POST", "/api/engines/context/add", {
    sessionId: "isolated-session",
    role: "user",
    content: "contract evidence",
    priority: 9,
  }), "context add");
  assert.ok(entry.id);
  assert.equal((checked(await request("GET", "/api/engines/context/isolated-session"), "context get")).entries.length, 1);
  checked(await request("POST", "/api/engines/context/isolated-session/compress"), "context compress");

  const securityDecision = checked(await request("POST", "/api/engines/security-layer/evaluate", {
    action: "write",
    actor: "isolated-test",
    target: "../escape",
  }), "security policy evaluate");
  assert.equal(securityDecision.allowed, false);
  checked(await request("POST", "/api/db/maintenance"), "database maintenance");

  const employee = checked(await request("POST", "/api/engines/hr/register", {
    agentId: "isolated-employee",
    name: "격리 직원",
    role: "tester",
    department: "quality",
  }), "HR register");
  assert.equal(employee.agentId, "isolated-employee");
  const review = checked(await request("POST", "/api/engines/hr/review", {
    agentId: "isolated-employee",
    reviewer: "audit",
    score: 95,
    period: "2026-Q3",
    feedback: "verified",
  }), "HR review");
  assert.equal(review.score, 95);

  assert.ok((checked(await request("POST", "/api/engines/finance/cost", {
    agentId: selectedAgent,
    model: "test-model",
    tokensInput: 100,
    tokensOutput: 50,
    costUsd: 0.01,
  }), "finance cost")).id);
  assert.equal((checked(await request("POST", "/api/engines/finance/budget", {
    department: "quality",
    period: "2026-Q3",
    allocated: 1000,
  }), "finance budget")).ok, true);

  assert.ok((checked(await request("POST", "/api/engines/legal/check", {
    type: "privacy",
    target: "isolated-contract",
    checkedBy: "audit",
  }), "legal compliance")).id);
  assert.ok((checked(await request("POST", "/api/engines/marketing/campaign", {
    name: "Isolated Campaign",
    type: "awareness",
    channel: "web",
    audience: "testers",
    budget: 100,
    startDate: "2026-08-01",
    endDate: "2026-08-02",
  }), "marketing campaign")).id);
  const lead = checked(await request("POST", "/api/engines/sales/lead", { name: "Isolated Lead", source: "test" }), "sales lead");
  assert.ok(lead.id);
  assert.ok((checked(await request("POST", "/api/engines/sales/deal", {
    leadId: lead.id,
    title: "Isolated Deal",
    value: 500,
    owner: selectedAgent,
    closeDate: "2026-08-31",
  }), "sales deal")).id);
  assert.ok((checked(await request("POST", "/api/engines/support/ticket", {
    subject: "Isolated Ticket",
    description: "contract test",
    priority: "low",
  }), "support ticket")).id);
  assert.equal((checked(await request("POST", "/api/engines/analytics/metric", {
    name: "isolated_metric",
    value: 1,
    unit: "count",
  }), "analytics metric")).ok, true);
  assert.ok((checked(await request("POST", "/api/engines/governance/policy", {
    name: "Isolated Policy",
    category: "quality",
    rules: [{ id: "rule-1", condition: "always", action: "audit" }],
  }), "governance policy")).id);
  assert.ok((checked(await request("POST", "/api/engines/infra/incident", {
    service: "isolated-service",
    severity: "low",
    description: "contract test",
  }), "infra incident")).id);
  assert.ok((checked(await request("POST", "/api/engines/autonomy/goal", {
    title: "Isolated Goal",
    description: "contract test",
    priority: 1,
    deadline: "2026-08-31",
  }), "autonomy goal")).id);
  assert.equal((checked(await request("POST", "/api/engines/recovery/run"), "recovery tick")).ok, true);
  const missingRecoveryRetry = await request("POST", "/api/engines/recovery/missing-case/retry-now");
  checks += 1;
  assert.equal(missingRecoveryRetry.status, 404);
  assert.equal(missingRecoveryRetry.body.error, "Case not found");
  checked(await request("POST", "/api/verification/scopes/sync"), "verification scope sync");
  checked(await request("POST", "/api/verification/directives/dispatch", { limit: 1 }), "verification directive dispatch");

  const announcement = checked(await request("POST", "/api/engines/comms/announcements", {
    title: "Isolated Announcement",
    content: "contract test",
    author: "audit",
    priority: "high",
    audience: "quality",
  }), "announcement create");
  assert.ok(announcement.id);
  assert.equal((checked(await request("POST", `/api/engines/comms/announcements/${announcement.id}/read`, { agentId: selectedAgent }), "announcement read")).ok, true);
  assert.equal((checked(await request("POST", `/api/engines/comms/announcements/${announcement.id}/pin`, { pinned: true }), "announcement pin")).ok, true);
  assert.ok((checked(await request("POST", "/api/engines/comms/broadcast", { message: "isolated broadcast", author: "audit" }), "comms broadcast")).id);
  assert.ok((checked(await request("POST", "/api/engines/comms/notify", {
    targetAgentId: selectedAgent,
    message: "isolated notification",
    fromAgent: "audit",
  }), "comms notify")).id);

  const meeting = checked(await request("POST", "/api/engines/comms/meetings", {
    title: "Isolated Meeting",
    organizer: "audit",
    scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
    participants: [selectedAgent],
    durationMin: 15,
  }), "meeting create");
  assert.ok(meeting.id);
  assert.equal((checked(await request("POST", `/api/engines/comms/meetings/${meeting.id}/participant`, { agentId: "isolated-employee" }), "meeting participant")).ok, true);
  assert.equal((checked(await request("POST", `/api/engines/comms/meetings/${meeting.id}/start`), "meeting start")).ok, true);
  assert.equal((checked(await request("POST", `/api/engines/comms/meetings/${meeting.id}/complete`, { notes: "verified" }), "meeting complete")).ok, true);

  const cancelledMeeting = checked(await request("POST", "/api/engines/comms/meetings", {
    title: "Cancelled Meeting",
    organizer: "audit",
    scheduledAt: new Date(Date.now() + 7_200_000).toISOString(),
  }), "second meeting create");
  assert.equal((checked(await request("POST", `/api/engines/comms/meetings/${cancelledMeeting.id}/cancel`), "meeting cancel")).ok, true);

  const newsletter = checked(await request("POST", "/api/engines/comms/newsletters", {
    title: "Isolated Newsletter",
    content: "contract test",
    author: "audit",
    audience: "quality",
    tags: ["test"],
    draft: true,
  }), "newsletter create");
  assert.ok(newsletter.id);
  assert.equal((checked(await request("POST", `/api/engines/comms/newsletters/${newsletter.id}/send`), "newsletter send")).ok, true);
  assert.equal((checked(await request("POST", `/api/engines/comms/newsletters/${newsletter.id}/open`), "newsletter open")).ok, true);
  assert.equal((checked(await request("POST", `/api/engines/comms/newsletters/${newsletter.id}/archive`), "newsletter archive")).ok, true);

  assert.equal((checked(await request("DELETE", `/api/engines/comms/announcements/${announcement.id}`), "announcement delete")).ok, true);
  const commsStats = checked(await request("GET", "/api/engines/comms/stats"), "communications stats");
  assert.ok(commsStats.meetings.total >= 2);
  assert.ok(commsStats.newsletters.total >= 1);

  // Read-only route census: invoke every non-streaming GET surface against the
  // isolated app. Dynamic lookup routes deliberately exercise their 404
  // contracts when a fixture does not exist.
  const readContracts: Array<{ url: string; status?: number }> = [
    { url: "/api/dashboard" },
    { url: "/api/organization-directory" },
    { url: "/api/agents" },
    { url: "/api/agents/cfo" },
    { url: "/api/activity" },
    { url: "/api/leaderboard" },
    { url: "/api/report" },
    { url: "/api/statusline" },
    { url: "/api/engines/curator/stats" },
    { url: "/api/engines/curator/skills" },
    { url: "/api/engines/flows" },
    { url: "/api/engines/rag/stats" },
    { url: "/api/engines/rag/search?q=isolated&limit=3" },
    { url: "/api/engines/mcp/servers" },
    { url: "/api/engines/mcp/tools" },
    { url: "/api/engines/credentials/stats" },
    { url: "/api/engines/tools" },
    { url: "/api/engines/cache/metrics" },
    { url: "/api/engines/backends" },
    { url: "/api/engines/gateway/platforms" },
    { url: "/api/sync/state" },
    { url: "/api/engines/channels" },
    { url: "/api/engines/channels/list" },
    { url: "/api/engines/channels/types" },
    { url: "/api/engines/search/stats" },
    { url: "/api/engines/search/providers" },
    { url: "/api/engines/search?q=" },
    { url: "/api/engines/search/all?q=" },
    { url: "/api/engines/voice/stats" },
    { url: "/api/engines/voice/providers" },
    { url: "/api/engines/media/stats" },
    { url: "/api/engines/media/jobs" },
    { url: "/api/engines/plugins/stats" },
    { url: "/api/engines/plugins" },
    { url: "/api/engines/skills/stats" },
    { url: "/api/engines/skills" },
    { url: "/api/engines/skills/categories" },
    { url: "/api/engines/memory/stats" },
    { url: "/api/engines/router/stats" },
    { url: "/api/engines/router/infer-dept?text=budget%20report" },
    { url: "/api/engines/observability/stats" },
    { url: "/api/engines/mcp-server/stats" },
    { url: "/api/engines/mcp-server/tools" },
    { url: "/api/engines/context/stats" },
    { url: "/api/engines/context/isolated-session" },
    { url: "/api/engines/providers/stats" },
    { url: "/api/engines/providers/list" },
    { url: "/api/engines/security-layer/stats" },
    { url: "/api/engines/security-layer/policies" },
    { url: "/api/engines/security-layer/audit" },
    { url: "/api/logs" },
    { url: "/api/logs/stats" },
    { url: "/metrics" },
    { url: "/api/metrics" },
    { url: "/api/db/stats" },
    { url: "/api/security/scan" },
    { url: "/api/security/score" },
    { url: "/api/health" },
    { url: "/health" },
    { url: "/api/engines" },
    { url: "/api/capabilities" },
    { url: "/api/provider-control" },
    { url: "/api/provider-control/evidence?revision=engine-http-provider-revision-1" },
    { url: "/api/governance/provider-assignments/organization/org_nova-ax/policy" },
    { url: "/api/governance/provider-assignments/organization/org_nova-ax/policy/effective?taskCapability=testing" },
    { url: "/api/governance/provider-assignments/organization/org_nova-ax/assignment?refresh=0&taskCapability=testing" },
    { url: "/api/governance/provider-assignments/organization/org_nova-ax/evidence" },
    { url: "/api/governance/provider-assignments/receipts/engine-http-assignment-1" },
    { url: "/api/engines/hr/stats" },
    { url: "/api/engines/hr/headcount" },
    { url: "/api/engines/hr/burnout" },
    { url: "/api/engines/finance/stats" },
    { url: "/api/engines/finance/report?period=2026-Q3" },
    { url: "/api/engines/legal/stats" },
    { url: "/api/engines/legal/compliance" },
    { url: "/api/engines/legal/risks" },
    { url: "/api/engines/marketing/stats" },
    { url: "/api/engines/sales/stats" },
    { url: "/api/engines/sales/pipeline" },
    { url: "/api/engines/support/stats" },
    { url: "/api/engines/support/sla" },
    { url: "/api/engines/support/faq/search?q=isolated" },
    { url: "/api/engines/analytics/stats" },
    { url: "/api/engines/analytics/kpi" },
    { url: "/api/engines/governance/stats" },
    { url: "/api/engines/governance/compliance" },
    { url: "/api/engines/governance/audit" },
    { url: "/api/governance/orchestrations/missing-run/gate", status: 404 },
    { url: "/api/verification/institutions" },
    { url: "/api/verification/policies" },
    { url: "/api/verification/runs/missing-run", status: 404 },
    { url: "/api/verification/oversight" },
    { url: "/api/verification/loops" },
    { url: "/api/verification/loops/missing-loop", status: 404 },
    { url: "/api/engines/infra/stats" },
    { url: "/api/engines/infra/incidents" },
    { url: "/api/engines/autonomy/stats" },
    { url: "/api/engines/autonomy/level" },
    { url: "/api/engines/recovery/policy" },
    { url: "/api/engines/recovery/status" },
    { url: "/api/engines/recovery/cases" },
    { url: "/api/engines/recovery/attempts" },
    { url: "/api/engines/comms/stats" },
    { url: "/api/engines/comms/announcements" },
    { url: `/api/engines/comms/unread/${selectedAgent}` },
    { url: "/api/engines/comms/meetings" },
    { url: "/api/engines/comms/meetings/upcoming" },
    { url: "/api/engines/comms/newsletters" },
  ];
  for (const contract of readContracts) {
    const response = await request("GET", contract.url);
    checks += 1;
    assert.equal(
      response.status,
      contract.status ?? 200,
      `read contract ${contract.url}: ${JSON.stringify(response.body)}`,
    );
  }

  // Every mutation route must fail safely on malformed/minimal input. Parse
  // the registered source declarations so newly added POST routes enter this
  // guard automatically instead of silently escaping negative testing.
  const indexSource = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  const postRoutes = [...indexSource.matchAll(/app\.post\(\s*["']([^"']+)["']/g)]
    .map(match => match[1]);
  assert.equal(new Set(postRoutes).size, postRoutes.length, "POST routes must be unique");
  const unsafePostResponses: string[] = [];
  for (const route of postRoutes) {
    const url = route.replace(/:[^/]+/g, "missing-contract-id");
    const response = await request("POST", url, {});
    checks += 1;
    if (response.status >= 500) {
      unsafePostResponses.push(`${route}: ${response.status} ${JSON.stringify(response.body)}`);
    }
  }
  assert.deepEqual(unsafePostResponses, [], `unsafe negative POST contracts:\n${unsafePostResponses.join("\n")}`);

  // Streaming routes cannot be proven by Fastify injection because they stay
  // open. Bind an ephemeral loopback listener, observe the SSE headers, then
  // close the client immediately.
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address === "object");
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("SSE route did not respond")), 2_000);
    const client = httpGet(`http://127.0.0.1:${address.port}/api/stream`, response => {
      clearTimeout(timeout);
      checks += 1;
      try {
        assert.equal(response.statusCode, 200);
        assert.match(String(response.headers["content-type"]), /^text\/event-stream/);
        observedRouteContracts.add("GET /api/stream");
        response.destroy();
        client.destroy();
        resolve();
      } catch (error) {
        reject(error);
      }
    });
    client.on("error", reject);
  });

  const declaredRouteContracts = [...indexSource.matchAll(/app\.(get|post|delete|put|patch)\(\s*["']([^"']+)["']/g)]
    .map(match => `${match[1].toUpperCase()} ${match[2]}`)
    .sort();
  assert.deepEqual(
    [...observedRouteContracts].sort(),
    declaredRouteContracts,
    "every declared HTTP route must be exercised by the isolated lifecycle suite",
  );

  console.log(
    `engine-http: ${checks} isolated HTTP lifecycle checks passed `
    + `(${declaredRouteContracts.length}/${declaredRouteContracts.length} routes exercised)`,
  );
} finally {
  await app.close();
  await new Promise<void>((resolve, reject) => ncoStub.close(error => error ? reject(error) : resolve()));
}
