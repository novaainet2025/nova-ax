/**
 * Nova-AX Dashboard Server
 * 실시간 업무 보고 대시보드 API + SSE 스트림
 */

import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { AgentRegistry } from "../agents/registry";
import { join } from "path";

// ─── Types ───────────────────────────────────────────────────────────────

interface ActivityLog {
  id: string;
  timestamp: string;
  agentId: string;
  agentName: string;
  action: "task_start" | "task_complete" | "task_fail" | "discussion" | "decision" | "deploy";
  taskId?: string;
  description: string;
  result?: string;
  duration?: number;
  metadata?: Record<string, unknown>;
}

interface DashboardState {
  activeTasks: TaskState[];
  agents: AgentState[];
  recentActivity: ActivityLog[];
  kanban: KanbanState;
  metrics: SystemMetrics;
}

interface TaskState {
  id: string;
  title: string;
  assignee: string;
  status: "pending" | "running" | "review" | "done" | "failed";
  startedAt?: string;
  progress?: number;
  layer?: string;
}

interface AgentState {
  id: string;
  name: string;
  role: string;
  status: string;
  currentTask: string | null;
  score: number;
  successRate: number;
  totalTasks: number;
}

interface KanbanState {
  backlog: string[];
  todo: string[];
  inProgress: string[];
  review: string[];
  done: string[];
}

interface SystemMetrics {
  totalTasksToday: number;
  completedToday: number;
  activeAgents: number;
  avgResponseTime: number;
  uptime: number;
}

// ─── Server ──────────────────────────────────────────────────────────────

export async function createDashboardServer(registry: AgentRegistry, port = 6300) {
  const app = Fastify({ logger: false });
  const activityLog: ActivityLog[] = [];
  const sseClients: Set<any> = new Set();
  const startTime = Date.now();

  // Static files
  await app.register(fastifyStatic, {
    root: join(__dirname, "public"),
    prefix: "/",
  });

  // ── SSE (Server-Sent Events) ──

  app.get("/api/stream", (req, reply) => {
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    sseClients.add(reply.raw);
    req.raw.on("close", () => sseClients.delete(reply.raw));
  });

  function broadcast(event: string, data: unknown) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      client.write(msg);
    }
  }

  // ── Dashboard State ──

  app.get("/api/dashboard", async () => {
    const agents = registry.getAll().map((a) => {
      const m = registry.getMetrics(a.id);
      return {
        id: a.id,
        name: a.name,
        role: a.role,
        status: a.status,
        currentTask: m?.currentTask || null,
        score: a.score,
        successRate: m?.successRate || 0,
        totalTasks: m?.totalTasks || 0,
      };
    });

    const state: DashboardState = {
      activeTasks: [],
      agents,
      recentActivity: activityLog.slice(-50),
      kanban: { backlog: [], todo: [], inProgress: [], review: [], done: [] },
      metrics: {
        totalTasksToday: activityLog.filter((l) => l.action === "task_start").length,
        completedToday: activityLog.filter((l) => l.action === "task_complete").length,
        activeAgents: agents.filter((a) => a.status === "active").length,
        avgResponseTime: 0,
        uptime: Date.now() - startTime,
      },
    };

    return state;
  });

  // ── Agents ──

  app.get("/api/agents", async () => {
    return registry.getAll().map((a) => ({
      ...a,
      metrics: registry.getMetrics(a.id),
    }));
  });

  app.get("/api/agents/:id", async (req) => {
    const { id } = req.params as { id: string };
    const agent = registry.get(id);
    if (!agent) return { error: "Agent not found" };
    return { ...agent, metrics: registry.getMetrics(id) };
  });

  // ── Activity Log ──

  app.get("/api/activity", async (req) => {
    const { limit = 50, agent, action } = req.query as any;
    let logs = activityLog;
    if (agent) logs = logs.filter((l) => l.agentId === agent);
    if (action) logs = logs.filter((l) => l.action === action);
    return logs.slice(-Number(limit));
  });

  app.post("/api/activity", async (req) => {
    const log = req.body as ActivityLog;
    log.id = log.id || crypto.randomUUID();
    log.timestamp = log.timestamp || new Date().toISOString();
    activityLog.push(log);
    broadcast("activity", log);
    return { ok: true, id: log.id };
  });

  // ── Leaderboard ──

  app.get("/api/leaderboard", async () => {
    return registry.getLeaderboard();
  });

  // ── Dynamic Agent Creation ──

  app.post("/api/agents/create-expert", async (req) => {
    const config = req.body as any;
    const agent = registry.createDomainExpert({
      domain: config.domain,
      expertise: config.expertise || [],
      baseModel: config.model || "mlx",
      systemPrompt: config.systemPrompt || `You are an expert in ${config.domain}.`,
      tools: config.tools || [],
      ttl: config.ttl,
    });
    broadcast("agent_created", agent);
    return agent;
  });

  app.delete("/api/agents/:id", async (req) => {
    const { id } = req.params as { id: string };
    const ok = registry.destroyDynamicAgent(id);
    if (ok) broadcast("agent_destroyed", { id });
    return { ok };
  });

  // ── Report Generation ──

  app.get("/api/report", async (req) => {
    const { period = "today" } = req.query as any;
    const agents = registry.getAll();
    const activeCount = agents.filter((a) => a.status === "active").length;

    return {
      period,
      generatedAt: new Date().toISOString(),
      summary: {
        totalAgents: agents.length,
        activeAgents: activeCount,
        totalActivity: activityLog.length,
        taskCompletions: activityLog.filter((l) => l.action === "task_complete").length,
        taskFailures: activityLog.filter((l) => l.action === "task_fail").length,
      },
      agentPerformance: registry.getLeaderboard(),
      recentDecisions: activityLog
        .filter((l) => l.action === "decision")
        .slice(-10),
      timeline: activityLog.slice(-20),
    };
  });

  // ── Start ──

  await app.listen({ port, host: "127.0.0.1" });
  console.log(`[Nova-AX Dashboard] http://localhost:${port}`);

  return { app, broadcast, logActivity: (log: ActivityLog) => {
    log.id = log.id || crypto.randomUUID();
    log.timestamp = log.timestamp || new Date().toISOString();
    activityLog.push(log);
    broadcast("activity", log);
  }};
}
