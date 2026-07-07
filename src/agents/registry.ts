/**
 * Nova-AX Agent Registry
 * 에이전트 동적 등록/조회/생성 시스템
 */

// ─── Types ───────────────────────────────────────────────────────────────

export type AgentRole =
  | "ceo"
  | "architect"
  | "researcher"
  | "analyst"
  | "developer"
  | "designer"
  | "reviewer"
  | "git-manager"
  | "discussion-lead"
  | "collaborator"
  | "domain-expert"
  | "docs-manager"
  | "generalist";

export type AgentType = "native" | "orchestrated" | "api" | "virtual" | "dynamic";

export type AgentStatus = "idle" | "active" | "blocked" | "failed" | "hibernating";

export interface AgentDefinition {
  id: string;
  name: string;
  role: AgentRole;
  type: AgentType;
  model: string;
  score: number;
  layer: "management" | "information" | "execution" | "quality";
  capabilities: string[];
  endpoint?: string;
  systemPrompt?: string;
  tools?: string[];
  status: AgentStatus;
  metadata?: Record<string, unknown>;
}

export interface AgentMetrics {
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  avgResponseTime: number;
  successRate: number;
  lastActiveAt: Date | null;
  currentTask: string | null;
}

export interface DynamicAgentConfig {
  domain: string;
  expertise: string[];
  baseModel: string;
  systemPrompt: string;
  tools: string[];
  ttl?: number; // 비활성 후 자동 해제 (ms)
}

// ─── Registry ────────────────────────────────────────────────────────────

export class AgentRegistry {
  private agents: Map<string, AgentDefinition> = new Map();
  private metrics: Map<string, AgentMetrics> = new Map();
  private dynamicAgents: Map<string, DynamicAgentConfig> = new Map();

  // ── Core Agents (NCO 기반 9개) ──

  loadCoreAgents(): void {
    const coreAgents: AgentDefinition[] = [
      {
        id: "claude-code",
        name: "Claude Code",
        role: "ceo",
        type: "native",
        model: "claude-opus-4-6",
        score: 95,
        layer: "management",
        capabilities: ["strategy", "decision", "delegation", "synthesis", "security"],
        status: "idle",
      },
      {
        id: "opencode",
        name: "OpenCode",
        role: "architect",
        type: "orchestrated",
        model: "gpt-oss-120b:free",
        score: 90,
        layer: "management",
        capabilities: ["architecture", "design", "planning", "analysis"],
        status: "idle",
      },
      {
        id: "nvidia",
        name: "NVIDIA NIM",
        role: "analyst",
        type: "api",
        model: "llama-3.3-nemotron",
        score: 88,
        layer: "information",
        capabilities: ["reasoning", "debugging", "logic", "optimization"],
        status: "idle",
      },
      {
        id: "gemini",
        name: "Gemini",
        role: "designer",
        type: "orchestrated",
        model: "gemini-2.5-pro",
        score: 85,
        layer: "execution",
        capabilities: ["ui-ux", "multimodal", "frontend", "visualization"],
        status: "idle",
      },
      {
        id: "codex",
        name: "Codex",
        role: "developer",
        type: "orchestrated",
        model: "codex",
        score: 83,
        layer: "execution",
        capabilities: ["code-generation", "algorithms", "testing", "automation"],
        status: "idle",
      },
      {
        id: "mlx",
        name: "MLX Local",
        role: "developer",
        type: "api",
        model: "gemma-4-26b-a4b-it",
        score: 82,
        layer: "execution",
        capabilities: ["local-inference", "korean", "fast-iteration", "embedding"],
        status: "idle",
      },
      {
        id: "cursor-agent",
        name: "Cursor Agent",
        role: "reviewer",
        type: "orchestrated",
        model: "cursor",
        score: 78,
        layer: "quality",
        capabilities: ["code-review", "bug-detection", "lsp", "refactoring"],
        status: "idle",
      },
      {
        id: "copilot",
        name: "GitHub Copilot",
        role: "researcher",
        type: "orchestrated",
        model: "claude-haiku-4.5",
        score: 75,
        layer: "information",
        capabilities: ["research", "documentation", "completion", "discovery"],
        status: "idle",
      },
      {
        id: "openrouter",
        name: "OpenRouter",
        role: "generalist",
        type: "api",
        model: "nemotron-3-super",
        score: 75,
        layer: "information",
        capabilities: ["general", "routing", "cost-efficient", "fallback"],
        status: "idle",
      },
      {
        id: "higgsfield",
        name: "Higgsfield AI",
        role: "media",
        type: "cli",
        model: "higgsfield",
        score: 70,
        layer: "media",
        capabilities: ["image-generation", "video-generation", "media", "creative"],
        status: "idle",
      },
    ];

    for (const agent of coreAgents) {
      this.register(agent);
    }
  }

  // ── Extended Agents (Nova-AX 확장) ──

  loadExtendedAgents(): void {
    const extended: AgentDefinition[] = [
      {
        id: "ax-research",
        name: "Research Agent",
        role: "researcher",
        type: "virtual",
        model: "copilot + openrouter",
        score: 80,
        layer: "information",
        capabilities: ["web-search", "paper-analysis", "trend-tracking", "spec-monitoring"],
        tools: ["nco-search", "nco-search-github", "nco-search-hf", "nco-search-wiki"],
        status: "idle",
      },
      {
        id: "ax-git",
        name: "Git Manager",
        role: "git-manager",
        type: "virtual",
        model: "codex",
        score: 78,
        layer: "execution",
        capabilities: ["branch-strategy", "pr-management", "conflict-resolution", "release"],
        tools: ["git", "gh"],
        status: "idle",
      },
      {
        id: "ax-discuss",
        name: "Discussion Lead",
        role: "discussion-lead",
        type: "virtual",
        model: "claude-code + nvidia",
        score: 88,
        layer: "management",
        capabilities: ["facilitation", "consensus", "minutes", "decision-making"],
        tools: ["nco-discussion", "nco-consensus"],
        status: "idle",
      },
      {
        id: "ax-collab",
        name: "Collaboration Agent",
        role: "collaborator",
        type: "virtual",
        model: "claude-code",
        score: 85,
        layer: "management",
        capabilities: ["dependency-resolution", "workload-balance", "conflict-prevention"],
        tools: ["nco-mesh", "nco-kanban"],
        status: "idle",
      },
      {
        id: "ax-docs",
        name: "Docs & Spec Agent",
        role: "docs-manager",
        type: "virtual",
        model: "copilot + mlx",
        score: 77,
        layer: "information",
        capabilities: ["spec-tracking", "changelog-monitoring", "api-review", "migration-guide"],
        tools: ["nco-search-npm", "nco-search-pypi", "nco-search-github", "nco-learn"],
        status: "idle",
      },
    ];

    for (const agent of extended) {
      this.register(agent);
    }
  }

  // ── Dynamic Agent Factory ──

  createDomainExpert(config: DynamicAgentConfig): AgentDefinition {
    const id = `ax-expert-${config.domain.toLowerCase().replace(/\s+/g, "-")}`;

    const agent: AgentDefinition = {
      id,
      name: `${config.domain} Expert`,
      role: "domain-expert",
      type: "dynamic",
      model: config.baseModel,
      score: 80,
      layer: "information",
      capabilities: config.expertise,
      systemPrompt: config.systemPrompt,
      tools: config.tools,
      status: "idle",
      metadata: { ttl: config.ttl || 3600000, createdAt: new Date().toISOString() },
    };

    this.register(agent);
    this.dynamicAgents.set(id, config);
    return agent;
  }

  destroyDynamicAgent(id: string): boolean {
    if (!this.dynamicAgents.has(id)) return false;
    this.agents.delete(id);
    this.metrics.delete(id);
    this.dynamicAgents.delete(id);
    return true;
  }

  // ── CRUD ──

  register(agent: AgentDefinition): void {
    this.agents.set(agent.id, agent);
    if (!this.metrics.has(agent.id)) {
      this.metrics.set(agent.id, {
        totalTasks: 0,
        completedTasks: 0,
        failedTasks: 0,
        avgResponseTime: 0,
        successRate: 0,
        lastActiveAt: null,
        currentTask: null,
      });
    }
  }

  get(id: string): AgentDefinition | undefined {
    return this.agents.get(id);
  }

  getAll(): AgentDefinition[] {
    return Array.from(this.agents.values());
  }

  getByRole(role: AgentRole): AgentDefinition[] {
    return this.getAll().filter((a) => a.role === role);
  }

  getByLayer(layer: AgentDefinition["layer"]): AgentDefinition[] {
    return this.getAll().filter((a) => a.layer === layer);
  }

  getByCapability(cap: string): AgentDefinition[] {
    return this.getAll().filter((a) => a.capabilities.includes(cap));
  }

  getAvailable(): AgentDefinition[] {
    return this.getAll().filter((a) => a.status === "idle");
  }

  // ── Metrics ──

  updateStatus(id: string, status: AgentStatus, currentTask?: string): void {
    const agent = this.agents.get(id);
    if (agent) agent.status = status;

    const m = this.metrics.get(id);
    if (m) {
      m.currentTask = currentTask || null;
      if (status === "active") m.lastActiveAt = new Date();
    }
  }

  recordCompletion(id: string, durationMs: number, success: boolean): void {
    const m = this.metrics.get(id);
    if (!m) return;

    m.totalTasks++;
    if (success) m.completedTasks++;
    else m.failedTasks++;

    m.avgResponseTime =
      (m.avgResponseTime * (m.totalTasks - 1) + durationMs) / m.totalTasks;
    m.successRate = m.completedTasks / m.totalTasks;
    m.currentTask = null;

    const agent = this.agents.get(id);
    if (agent) agent.status = "idle";
  }

  getMetrics(id: string): AgentMetrics | undefined {
    return this.metrics.get(id);
  }

  getAllMetrics(): Map<string, AgentMetrics> {
    return this.metrics;
  }

  // ── Leaderboard ──

  getLeaderboard(): Array<{ agent: AgentDefinition; metrics: AgentMetrics }> {
    return this.getAll()
      .map((agent) => ({ agent, metrics: this.metrics.get(agent.id)! }))
      .filter((x) => x.metrics.totalTasks > 0)
      .sort((a, b) => b.metrics.successRate - a.metrics.successRate);
  }
}
