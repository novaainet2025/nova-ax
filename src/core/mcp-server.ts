/**
 * OpenClaw-style MCP Server — Nova-AX를 MCP 서버로도 노출
 * JSON-RPC 2.0 프로토콜, tool listing, tool execution
 */

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (params: Record<string, unknown>) => Promise<unknown>;
}

export interface MCPServerConfig {
  name: string;
  version: string;
  capabilities: string[];
}

export class MCPServer {
  private tools = new Map<string, MCPTool>();
  private config: MCPServerConfig;
  private requestLog: { id: string; method: string; timestamp: string; success: boolean }[] = [];

  constructor(config?: Partial<MCPServerConfig>) {
    this.config = {
      name: config?.name || "nova-ax-mcp",
      version: config?.version || "1.0.0",
      capabilities: config?.capabilities || ["tools", "resources"],
    };
    this.registerBuiltinTools();
  }

  private registerBuiltinTools() {
    // Nova-AX 내장 도구들을 MCP로 노출
    this.registerTool({
      name: "ax_agent_list",
      description: "List all Nova-AX agents with their status and capabilities",
      inputSchema: { type: "object", properties: { layer: { type: "string", description: "Filter by layer (management/information/execution/quality)" } } },
      handler: async () => ({ note: "Connected via Nova-AX API" }),
    });

    this.registerTool({
      name: "ax_task_create",
      description: "Create a new task and assign to an agent",
      inputSchema: { type: "object", properties: { prompt: { type: "string" }, agent: { type: "string" } }, required: ["prompt"] },
      handler: async (params) => ({ taskCreated: true, prompt: params.prompt, agent: params.agent }),
    });

    this.registerTool({
      name: "ax_search",
      description: "Search Nova-AX knowledge base (RAG)",
      inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] },
      handler: async (params) => ({ searching: params.query }),
    });

    this.registerTool({
      name: "ax_web_search",
      description: "Search the web via configured providers",
      inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] },
      handler: async (params) => ({ searching: params.query }),
    });

    this.registerTool({
      name: "ax_channel_send",
      description: "Send a message to a connected channel",
      inputSchema: { type: "object", properties: { channel: { type: "string" }, target: { type: "string" }, message: { type: "string" } }, required: ["channel", "message"] },
      handler: async (params) => ({ sent: true, channel: params.channel }),
    });

    this.registerTool({
      name: "ax_memory_store",
      description: "Store a memory entry",
      inputSchema: { type: "object", properties: { content: { type: "string" }, type: { type: "string" }, tags: { type: "array", items: { type: "string" } } }, required: ["content"] },
      handler: async (params) => ({ stored: true, content: params.content }),
    });

    this.registerTool({
      name: "ax_memory_recall",
      description: "Recall memories by query",
      inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "number" } }, required: ["query"] },
      handler: async (params) => ({ recalling: params.query }),
    });
  }

  /** 도구 등록 */
  registerTool(tool: MCPTool) { this.tools.set(tool.name, tool); }

  /** 도구 제거 */
  unregisterTool(name: string) { this.tools.delete(name); }

  /** JSON-RPC 2.0 요청 처리 */
  async handleRequest(request: { id?: string | number; method: string; params?: Record<string, unknown> }): Promise<unknown> {
    const logEntry = { id: String(request.id || ""), method: request.method, timestamp: new Date().toISOString(), success: false };

    try {
      let result: unknown;

      switch (request.method) {
        case "initialize":
          result = { protocolVersion: "2024-11-05", serverInfo: this.config, capabilities: { tools: {} } };
          break;
        case "tools/list":
          result = { tools: [...this.tools.values()].map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) };
          break;
        case "tools/call": {
          const name = request.params?.name as string;
          const tool = this.tools.get(name);
          if (!tool) throw new Error(`Tool not found: ${name}`);
          const output = await tool.handler((request.params?.arguments as Record<string, unknown>) || {});
          result = { content: [{ type: "text", text: JSON.stringify(output) }] };
          break;
        }
        default:
          throw new Error(`Unknown method: ${request.method}`);
      }

      logEntry.success = true;
      this.requestLog.push(logEntry);
      if (this.requestLog.length > 200) this.requestLog = this.requestLog.slice(-100);
      return { jsonrpc: "2.0", id: request.id, result };
    } catch (e: any) {
      this.requestLog.push(logEntry);
      return { jsonrpc: "2.0", id: request.id, error: { code: -32603, message: e.message } };
    }
  }

  listTools() { return [...this.tools.values()].map(t => ({ name: t.name, description: t.description })); }

  getStats() {
    return {
      serverName: this.config.name,
      version: this.config.version,
      totalTools: this.tools.size,
      totalRequests: this.requestLog.length,
      successRate: this.requestLog.length > 0 ? this.requestLog.filter(r => r.success).length / this.requestLog.length : 0,
    };
  }
}
