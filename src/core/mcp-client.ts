/**
 * B5: MCP Client — Model Context Protocol 표준 도구 연결
 */
import { spawn, ChildProcess } from "child_process";

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

export interface MCPServer {
  id: string;
  name: string;
  command: string;
  args: string[];
  process?: ChildProcess;
  tools: MCPTool[];
  status: "connected" | "disconnected" | "error";
}

export class MCPClient {
  private servers: Map<string, MCPServer> = new Map();
  private pendingRequests: Map<string, Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timeout: NodeJS.Timeout }>> = new Map();
  private msgIdCounter = 0;
  private buffers: Map<string, string> = new Map();

  private nextId(): number { return ++this.msgIdCounter; }

  async connect(id: string, name: string, command: string, args: string[] = []): Promise<MCPServer> {
    const proc = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
    const server: MCPServer = { id, name, command, args, process: proc, tools: [], status: "connected" };

    proc.on("error", (err) => {
      server.status = "error";
      console.error(`[MCP] Process error for ${id}:`, err.message);
    });

    // JSON-RPC 메시지 스트림 파싱 (ID 기반 매칭으로 race condition 방지)
    this.pendingRequests.set(id, new Map());
    this.buffers.set(id, "");

    proc.stdout!.on("data", (data) => {
      let buffer = (this.buffers.get(id) || "") + data.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      this.buffers.set(id, buffer);

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const resp = JSON.parse(line.trim());
          const reqId = resp.id;
          const pending = this.pendingRequests.get(id);
          if (reqId != null && pending?.has(reqId)) {
            const { resolve, timeout } = pending.get(reqId)!;
            clearTimeout(timeout);
            pending.delete(reqId);
            resolve(resp);
          }
        } catch {}
      }
    });

    // Initialize MCP handshake
    const initResp = await this.sendRequest(id, proc, "initialize", { protocolVersion: "2024-11-05", capabilities: {} }, 5000);
    if (!initResp?.result) {
      server.status = "error";
      throw new Error(`MCP init failed for ${id}`);
    }

    // List tools
    try {
      const listResp = await this.sendRequest(id, proc, "tools/list", {}, 5000);
      server.tools = listResp?.result?.tools || [];
    } catch {
      server.tools = [];
    }

    this.servers.set(id, server);
    return server;
  }

  private sendRequest(serverId: string, proc: ChildProcess, method: string, params: any, timeoutMs = 30000): Promise<any> {
    const id = this.nextId();
    const msg = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    proc.stdin!.write(msg + "\n");

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.get(serverId)?.delete(id);
        reject(new Error(`MCP timeout: ${method} (${timeoutMs}ms)`));
      }, timeoutMs);
      this.pendingRequests.get(serverId)?.set(id, { resolve, reject, timeout });
    });
  }

  async callTool(serverId: string, toolName: string, args: Record<string, any>): Promise<any> {
    const server = this.servers.get(serverId);
    if (!server || !server.process) throw new Error(`Server ${serverId} not connected`);

    const resp = await this.sendRequest(serverId, server.process, "tools/call", { name: toolName, arguments: args }, 30000);
    return resp.result || resp;
  }

  disconnect(serverId: string): void {
    const server = this.servers.get(serverId);
    if (server?.process) {
      server.process.kill();
      server.status = "disconnected";
    }
    // 대기중인 요청 정리
    const pending = this.pendingRequests.get(serverId);
    if (pending) {
      for (const [, { reject, timeout }] of pending) {
        clearTimeout(timeout);
        reject(new Error("Server disconnected"));
      }
      pending.clear();
    }
    this.pendingRequests.delete(serverId);
    this.buffers.delete(serverId);
  }

  listServers(): MCPServer[] { return Array.from(this.servers.values()).map(s => ({ ...s, process: undefined })) as any; }
  listTools(serverId: string): MCPTool[] { return this.servers.get(serverId)?.tools || []; }
  getAllTools(): Array<{ server: string; tool: MCPTool }> {
    const all: Array<{ server: string; tool: MCPTool }> = [];
    for (const [id, server] of this.servers) {
      for (const tool of server.tools) all.push({ server: id, tool });
    }
    return all;
  }
}
