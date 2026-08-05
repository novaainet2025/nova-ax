/**
 * Nova-AX MCP Server
 * Exposes the local Nova-AX HTTP API through stdio JSON-RPC 2.0.
 */

import { createInterface } from 'readline';
import { pathToFileURL } from 'url';

const AX_API = (process.env.AX_API_URL || 'http://localhost:6300').replace(/\/+$/, '');
const FETCH_TIMEOUT_MS = 30_000;
const MAX_BODY_CHARS = 200_000;

type JsonObject = Record<string, unknown>;
type AxResponse = {
  status: number;
  ok: boolean;
  body: unknown;
};
type AxOfflineResponse = {
  error: 'nova-ax offline';
  hint: string;
};
type McpTool = {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: boolean;
  };
};

const STRING_PROPERTY = { type: 'string' };
const STRING_ARRAY_PROPERTY = {
  type: 'array',
  items: { type: 'string' },
};

const TOOLS: McpTool[] = [
  {
    name: 'ax_health',
    description: 'Health check for the Nova-AX server (GET /api/health — note: /health does not exist)',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_dashboard',
    description: 'Get the Nova-AX dashboard summary',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_agents',
    description: 'List all Nova-AX agents',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_agent_get',
    description: 'Get a single Nova-AX agent by ID',
    inputSchema: {
      type: 'object',
      properties: { id: STRING_PROPERTY },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'ax_agent_create_expert',
    description: 'Create a new domain-expert agent',
    inputSchema: {
      type: 'object',
      properties: { domain: STRING_PROPERTY, expertise: STRING_ARRAY_PROPERTY },
      required: ['domain'],
      additionalProperties: false,
    },
  },
  {
    name: 'ax_activity',
    description: 'Get the recent Nova-AX activity log',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_leaderboard',
    description: 'Get the Nova-AX agent leaderboard',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_report',
    description: 'Get the Nova-AX aggregate report',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_statusline',
    description: 'Get the Nova-AX status line summary',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_db_stats',
    description: 'Get Nova-AX SQLite database statistics',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_metrics',
    description: 'Get Nova-AX runtime metrics',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_logs',
    description: 'Get recent Nova-AX server logs',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_security_score',
    description: 'Get the Nova-AX security score',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_sync_state',
    description: 'Get the Nova-AX sync state',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_engines_backends',
    description: 'List Nova-AX multi-backend session status',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_engines_tools',
    description: 'List tools registered in the Nova-AX tool engine',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_analytics_stats',
    description: 'Get Nova-AX analytics engine statistics',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_governance_audit',
    description: 'Get the Nova-AX governance audit trail',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ax_memory_recall',
    description: 'Recall entries from the Nova-AX memory engine',
    inputSchema: {
      type: 'object',
      properties: { query: STRING_PROPERTY, limit: { type: 'number', minimum: 1 } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'ax_router_select',
    description: 'Ask the Nova-AX router engine to select a provider for a task',
    inputSchema: {
      type: 'object',
      properties: { task: STRING_PROPERTY },
      required: ['task'],
      additionalProperties: false,
    },
  },
  {
    name: 'ax_request',
    description: 'Send a validated request to a Nova-AX /api/ endpoint',
    inputSchema: {
      type: 'object',
      properties: {
        method: {
          type: 'string',
          enum: ['GET', 'POST', 'PUT', 'DELETE'],
        },
        path: {
          type: 'string',
          description: 'Nova-AX API path beginning with /api/',
        },
        body: {
          oneOf: [
            { type: 'object', additionalProperties: true },
            { type: 'string' },
          ],
        },
        query: {
          type: 'object',
          additionalProperties: {
            oneOf: [
              { type: 'string' },
              { type: 'number' },
              { type: 'boolean' },
              { type: 'null' },
              {
                type: 'array',
                items: {
                  oneOf: [
                    { type: 'string' },
                    { type: 'number' },
                    { type: 'boolean' },
                    { type: 'null' },
                  ],
                },
              },
            ],
          },
        },
      },
      required: ['method', 'path'],
      additionalProperties: false,
    },
  },
];

class ToolInputError extends Error {}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(args: JsonObject, name: string): string {
  const value = args[name];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ToolInputError(`${name} must be a non-empty string`);
  }
  return value;
}

function optionalStringArray(args: JsonObject, name: string): string[] | undefined {
  const value = args[name];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new ToolInputError(`${name} must be an array of strings`);
  }
  return value;
}

function optionalPositiveNumber(args: JsonObject, name: string): number | undefined {
  const value = args[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new ToolInputError(`${name} must be a positive number`);
  }
  return value;
}

function validateApiPath(path: string): void {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(path) || path.startsWith('//')) {
    throw new ToolInputError('absolute URLs are not allowed');
  }
  if (!path.startsWith('/')) {
    throw new ToolInputError('path must start with /');
  }
  if (!path.startsWith('/api/')) {
    throw new ToolInputError('path must start with /api/');
  }

  // Decode repeatedly so multiply-encoded traversal (%252e%252e -> %2e%2e -> ..)
  // cannot slip past a single-pass check.
  let decodedPath = path;
  for (let i = 0; i < 5; i += 1) {
    let next: string;
    try {
      next = decodeURIComponent(decodedPath);
    } catch {
      throw new ToolInputError('path contains invalid percent-encoding');
    }
    if (next === decodedPath) break;
    decodedPath = next;
  }

  if (path.includes('..') || decodedPath.includes('..')) {
    throw new ToolInputError('path must not contain ..');
  }
  if (decodedPath.includes('\\')) {
    throw new ToolInputError('path must not contain backslashes');
  }
  if (/:\/\//.test(decodedPath)) {
    throw new ToolInputError('path must not contain a URL scheme');
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(decodedPath)) {
    throw new ToolInputError('path must not contain control characters');
  }
  if (!decodedPath.startsWith('/api/')) {
    throw new ToolInputError('decoded path must start with /api/');
  }
}

function queryString(query: unknown): string {
  if (query === undefined) return '';
  if (!isJsonObject(query)) {
    throw new ToolInputError('query must be an object');
  }

  const params = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(query)) {
    const values = Array.isArray(rawValue) ? rawValue : [rawValue];
    for (const value of values) {
      if (
        value !== null
        && typeof value !== 'string'
        && typeof value !== 'number'
        && typeof value !== 'boolean'
      ) {
        throw new ToolInputError(`query.${key} must contain only primitive values`);
      }
      params.append(key, value === null ? '' : String(value));
    }
  }

  const encoded = params.toString();
  return encoded.length > 0 ? `?${encoded}` : '';
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) return null;
  // Endpoints such as /api/logs can return very large payloads. Cap what we
  // forward so a single tool call cannot blow up the MCP process or the client
  // context window.
  if (text.length > MAX_BODY_CHARS) {
    return {
      truncated: true,
      totalChars: text.length,
      maxChars: MAX_BODY_CHARS,
      preview: text.slice(0, MAX_BODY_CHARS),
    };
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function axFetch(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  body?: JsonObject | string,
): Promise<AxResponse | AxOfflineResponse> {
  const init: RequestInit = {
    method,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    // Never chase a Location header — a redirect could take us off the
    // configured Nova-AX host entirely.
    redirect: 'manual',
  };

  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  try {
    const response = await fetch(`${AX_API}${path}`, init);
    return {
      status: response.status,
      ok: response.ok,
      body: await readBody(response),
    };
  } catch {
    return {
      error: 'nova-ax offline',
      hint: `AX_API_URL=${AX_API} 확인, pm2/tsx 프로세스 확인`,
    };
  }
}

function isOffline(response: AxResponse | AxOfflineResponse): response is AxOfflineResponse {
  return 'error' in response;
}

async function curatedFetch(
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: JsonObject,
): Promise<unknown> {
  const response = await axFetch(path, method, body);
  if (isOffline(response)) return response;
  if (response.ok) return response.body;
  return {
    error: 'nova-ax request failed',
    status: response.status,
    body: response.body,
  };
}

export function listTools(): McpTool[] {
  return TOOLS;
}

export async function handleTool(name: string, args: JsonObject): Promise<string> {
  try {
    let result: unknown;

    switch (name) {
      case 'ax_health':
        result = await curatedFetch('/api/health');
        break;
      case 'ax_dashboard':
        result = await curatedFetch('/api/dashboard');
        break;
      case 'ax_agents':
        result = await curatedFetch('/api/agents');
        break;
      case 'ax_agent_get':
        result = await curatedFetch(`/api/agents/${encodeURIComponent(requiredString(args, 'id'))}`);
        break;
      case 'ax_agent_create_expert': {
        const expertise = optionalStringArray(args, 'expertise');
        result = await curatedFetch('/api/agents/create-expert', 'POST', {
          domain: requiredString(args, 'domain'),
          ...(expertise === undefined ? {} : { expertise }),
        });
        break;
      }
      case 'ax_activity':
        result = await curatedFetch('/api/activity');
        break;
      case 'ax_leaderboard':
        result = await curatedFetch('/api/leaderboard');
        break;
      case 'ax_report':
        result = await curatedFetch('/api/report');
        break;
      case 'ax_statusline':
        result = await curatedFetch('/api/statusline');
        break;
      case 'ax_db_stats':
        result = await curatedFetch('/api/db/stats');
        break;
      case 'ax_metrics':
        result = await curatedFetch('/api/metrics');
        break;
      case 'ax_logs':
        result = await curatedFetch('/api/logs');
        break;
      case 'ax_security_score':
        result = await curatedFetch('/api/security/score');
        break;
      case 'ax_sync_state':
        result = await curatedFetch('/api/sync/state');
        break;
      case 'ax_engines_backends':
        result = await curatedFetch('/api/engines/backends');
        break;
      case 'ax_engines_tools':
        result = await curatedFetch('/api/engines/tools');
        break;
      case 'ax_analytics_stats':
        result = await curatedFetch('/api/engines/analytics/stats');
        break;
      case 'ax_governance_audit':
        result = await curatedFetch('/api/engines/governance/audit');
        break;
      case 'ax_memory_recall': {
        const limit = optionalPositiveNumber(args, 'limit');
        result = await curatedFetch('/api/engines/memory/recall', 'POST', {
          query: requiredString(args, 'query'),
          ...(limit === undefined ? {} : { limit }),
        });
        break;
      }
      case 'ax_router_select':
        result = await curatedFetch('/api/engines/router/select-by-task', 'POST', {
          text: requiredString(args, 'task'),
        });
        break;
      case 'ax_request': {
        const method = requiredString(args, 'method').toUpperCase();
        if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
          throw new ToolInputError('method must be GET, POST, PUT, or DELETE');
        }

        const path = requiredString(args, 'path');
        validateApiPath(path);

        const body = args.body;
        if (body !== undefined && typeof body !== 'string' && !isJsonObject(body)) {
          throw new ToolInputError('body must be a JSON object or string');
        }
        if (method === 'GET' && body !== undefined) {
          throw new ToolInputError('GET requests must not include a body');
        }

        result = await axFetch(
          `${path}${queryString(args.query)}`,
          method as 'GET' | 'POST' | 'PUT' | 'DELETE',
          body,
        );
        break;
      }
      default:
        result = { error: `Unknown tool: ${name}` };
    }

    return JSON.stringify(result);
  } catch (error) {
    if (error instanceof ToolInputError) {
      return JSON.stringify({ error: error.message });
    }
    return JSON.stringify({ error: 'nova-ax tool call failed' });
  }
}

export function isToolErrorPayload(text: string): boolean {
  try {
    const parsed = JSON.parse(text);
    return isJsonObject(parsed) && typeof parsed.error === 'string';
  } catch {
    return false;
  }
}

function send(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendError(id: unknown, code: number, message: string): void {
  send({
    jsonrpc: '2.0',
    id,
    error: { code, message },
  });
}

async function handleLine(line: string): Promise<void> {
  let request: JsonObject;
  try {
    const parsed = JSON.parse(line);
    if (!isJsonObject(parsed)) {
      sendError(null, -32600, 'Invalid Request');
      return;
    }
    request = parsed;
  } catch {
    sendError(null, -32700, 'Parse error');
    return;
  }

  // JSON-RPC 2.0: a request without an `id` member is a Notification and the
  // server MUST NOT reply to it. Replying with `id: null` corrupts the stream.
  const isNotification = !('id' in request);
  const id = request.id ?? null;
  const method = request.method;
  const params = isJsonObject(request.params) ? request.params : {};

  if (isNotification) return;

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'nova-ax-mcp-server', version: '1.0.0' },
        },
      });
    } else if (method === 'tools/list') {
      send({
        jsonrpc: '2.0',
        id,
        result: { tools: listTools() },
      });
    } else if (method === 'tools/call') {
      const name = params.name;
      const args = params.arguments;
      if (typeof name !== 'string' || (args !== undefined && !isJsonObject(args))) {
        sendError(id, -32602, 'Invalid tools/call params');
        return;
      }
      const text = await handleTool(name, isJsonObject(args) ? args : {});
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
          ...(isToolErrorPayload(text) ? { isError: true } : {}),
        },
      });
    } else if (method === 'notifications/initialized') {
      // Notifications do not receive JSON-RPC responses.
    } else {
      sendError(id, -32601, `Unknown method: ${String(method)}`);
    }
  } catch (error) {
    process.stderr.write(
      `nova-ax MCP request failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    sendError(id, -32603, 'Internal error');
  }
}

export function startStdioServer(): void {
  const readline = createInterface({ input: process.stdin });
  readline.on('line', line => {
    void handleLine(line);
  });
}

function isMainModule(): boolean {
  const argv1 = process.argv[1];
  return argv1 !== undefined && import.meta.url === pathToFileURL(argv1).href;
}

if (isMainModule()) {
  startStdioServer();
}
