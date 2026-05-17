/**
 * B12: Dynamic Tool Registry — 런타임 도구 관리
 */
export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  toolset: string;
  inputSchema: Record<string, any>;
  handler: (args: any) => Promise<any>;
  available: boolean;
  checkAvailability?: () => Promise<boolean>;
}

export class ToolRegistry {
  private tools: Map<string, ToolDefinition> = new Map();
  private toolsets: Map<string, Set<string>> = new Map();
  private availabilityCache: Map<string, { available: boolean; checkedAt: number }> = new Map();
  private cacheTTL = 30000; // 30초

  register(tool: ToolDefinition): void {
    this.tools.set(tool.id, tool);
    if (!this.toolsets.has(tool.toolset)) this.toolsets.set(tool.toolset, new Set());
    this.toolsets.get(tool.toolset)!.add(tool.id);
  }

  unregister(toolId: string): void {
    const tool = this.tools.get(toolId);
    if (tool) {
      this.toolsets.get(tool.toolset)?.delete(toolId);
      this.tools.delete(toolId);
    }
  }

  async checkAvailability(toolId: string): Promise<boolean> {
    const cached = this.availabilityCache.get(toolId);
    if (cached && Date.now() - cached.checkedAt < this.cacheTTL) return cached.available;

    const tool = this.tools.get(toolId);
    if (!tool) return false;
    const available = tool.checkAvailability ? await tool.checkAvailability() : true;
    tool.available = available;
    this.availabilityCache.set(toolId, { available, checkedAt: Date.now() });
    return available;
  }

  async callTool(toolId: string, args: any): Promise<any> {
    const tool = this.tools.get(toolId);
    if (!tool) throw new Error(`Tool ${toolId} not found`);
    if (!await this.checkAvailability(toolId)) throw new Error(`Tool ${toolId} not available`);
    return tool.handler(args);
  }

  getToolset(name: string): ToolDefinition[] {
    const ids = this.toolsets.get(name);
    if (!ids) return [];
    return [...ids].map(id => this.tools.get(id)!).filter(Boolean);
  }

  assignToolset(agentId: string, toolsetName: string): ToolDefinition[] {
    return this.getToolset(toolsetName);
  }

  listToolsets(): string[] { return Array.from(this.toolsets.keys()); }
  listAll(): ToolDefinition[] { return Array.from(this.tools.values()); }
  getStats(): { tools: number; toolsets: number } { return { tools: this.tools.size, toolsets: this.toolsets.size }; }
}
