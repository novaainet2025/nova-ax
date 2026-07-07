import "dotenv/config";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import crypto from "crypto";
import { existsSync, mkdirSync } from "fs";
import Database from "better-sqlite3";
import { CuratorEngine } from "./core/curator-engine.js";
import { CredentialPool } from "./core/credential-pool.js";
import { FlowEngine } from "./core/flow-engine.js";
import { MCPClient } from "./core/mcp-client.js";
import { ContextCompressor } from "./core/context-compressor.js";
import { RAGEngine } from "./core/rag-engine.js";
import { PlatformGateway } from "./core/platform-gateway.js";
import { LSPBridge } from "./core/lsp-bridge.js";
import { PromptCacheManager } from "./core/prompt-cache.js";
import { MultiBackend } from "./core/multi-backend.js";
import { ToolRegistry } from "./core/tool-registry.js";
import { NCOClient } from "./core/nco-client.js";
import { SecurityAgent } from "./agents/security-agent.js";
import { AuthBridge } from "./core/auth-bridge.js";
import { StateSyncEngine } from "./core/state-sync.js";
import { MultiChannelGateway } from "./core/channel-gateway.js";
import { WebSearchEngine } from "./core/web-search-engine.js";
import { VoiceEngine } from "./core/voice-engine.js";
import { MediaEngine } from "./core/media-engine.js";
import { PluginSystem } from "./core/plugin-system.js";
import { SkillsFramework } from "./core/skills-framework.js";
import { MemorySystem } from "./core/memory-system.js";
import { SmartRouter } from "./core/smart-router.js";
import { Observability } from "./core/observability.js";
import { MCPServer } from "./core/mcp-server.js";
import { ContextEngine } from "./core/context-engine.js";
import { ProviderRuntime } from "./core/provider-runtime.js";
import { SecurityLayer } from "./core/security-layer.js";
import { Logger } from "./core/logger.js";
import { MetricsEngine } from "./core/metrics-engine.js";
import { DBMaintenance } from "./core/db-maintenance.js";
import { HREngine } from "./core/hr-engine.js";
import { FinanceEngine } from "./core/finance-engine.js";
import { LegalEngine } from "./core/legal-engine.js";
import { MarketingEngine } from "./core/marketing-engine.js";
import { SalesEngine } from "./core/sales-engine.js";
import { SupportEngine } from "./core/support-engine.js";
import { AnalyticsEngine } from "./core/analytics-engine.js";
import { GovernanceEngine } from "./core/governance-engine.js";
import { InfraEngine } from "./core/infra-engine.js";
import { AutonomyEngine } from "./core/autonomy-engine.js";
import { CommsEngine } from "./core/comms-engine.js";

const API_TOKEN = process.env.AX_API_TOKEN;
if (!API_TOKEN) {
  console.error("  [FATAL] AX_API_TOKEN 환경변수가 설정되지 않았습니다.");
  console.error("  실행 예: AX_API_TOKEN=your-secret-token npm run dev");
  process.exit(1);
}

// ── 상호 인증 공유 시크릿 ──
const BRIDGE_SECRET = process.env.AX_NCO_SECRET || API_TOKEN;
const NCO_BASE_URL = process.env.NCO_URL || "http://localhost:6200";
const NCO_WS_URL = process.env.NCO_WS_URL || "ws://localhost:6201";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── A1: SQLite 영속화 ──────────────────────────────────────────

const DB_DIR = join(__dirname, "../db");
if (!existsSync(DB_DIR)) mkdirSync(DB_DIR, { recursive: true });

const db = new Database(join(DB_DIR, "nova-ax.db"));
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");

// 마이그레이션
db.exec(`
  CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    type TEXT NOT NULL,
    model TEXT NOT NULL,
    score INTEGER DEFAULT 80,
    layer TEXT NOT NULL,
    capabilities TEXT NOT NULL DEFAULT '[]',
    status TEXT DEFAULT 'idle',
    current_task TEXT,
    success_rate REAL DEFAULT 0,
    total_tasks INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    agent_name TEXT NOT NULL,
    action TEXT NOT NULL,
    description TEXT NOT NULL,
    result TEXT,
    duration INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_activity_timestamp ON activity_log(timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_activity_agent ON activity_log(agent_id);
`);

// ── 에이전트 시딩 ──

interface Agent {
  id: string; name: string; role: string; type: string;
  model: string; score: number; layer: string;
  capabilities: string[]; status: string;
  currentTask: string | null; successRate: number; totalTasks: number;
}

interface ActivityLog {
  id: string; timestamp: string; agentId: string; agentName: string;
  action: string; description: string; result?: string; duration?: number;
}

const CORE_AGENTS: Agent[] = [
  { id:"claude-code", name:"Claude Code", role:"ceo", type:"native", model:"claude-opus-4-6", score:95, layer:"management", capabilities:["strategy","decision","delegation","synthesis","security"], status:"idle", currentTask:null, successRate:0.92, totalTasks:47 },
  { id:"opencode", name:"OpenCode", role:"architect", type:"orchestrated", model:"gpt-oss-120b:free", score:90, layer:"management", capabilities:["architecture","design","planning","analysis"], status:"idle", currentTask:null, successRate:0.88, totalTasks:31 },
  { id:"nvidia", name:"NVIDIA NIM", role:"analyst", type:"api", model:"llama-3.3-nemotron", score:88, layer:"information", capabilities:["reasoning","debugging","logic","optimization"], status:"idle", currentTask:null, successRate:0.85, totalTasks:22 },
  { id:"gemini", name:"Gemini", role:"designer", type:"orchestrated", model:"gemini-2.5-pro", score:85, layer:"execution", capabilities:["ui-ux","multimodal","frontend","visualization"], status:"idle", currentTask:null, successRate:0.90, totalTasks:18 },
  { id:"codex", name:"Codex", role:"developer", type:"orchestrated", model:"codex", score:83, layer:"execution", capabilities:["code-generation","algorithms","testing","automation"], status:"idle", currentTask:null, successRate:0.87, totalTasks:56 },
  { id:"mlx", name:"MLX Local", role:"developer", type:"api", model:"gemma-4-26b-a4b-it", score:82, layer:"execution", capabilities:["local-inference","korean","fast-iteration","embedding"], status:"idle", currentTask:null, successRate:0.83, totalTasks:29 },
  { id:"cursor-agent", name:"Cursor Agent", role:"reviewer", type:"orchestrated", model:"cursor", score:78, layer:"quality", capabilities:["code-review","bug-detection","lsp","refactoring"], status:"idle", currentTask:null, successRate:0.91, totalTasks:34 },
  { id:"copilot", name:"GitHub Copilot", role:"researcher", type:"orchestrated", model:"claude-haiku-4.5", score:75, layer:"information", capabilities:["research","documentation","completion","discovery"], status:"idle", currentTask:null, successRate:0.80, totalTasks:15 },
  { id:"openrouter", name:"OpenRouter", role:"generalist", type:"api", model:"nemotron-3-super", score:75, layer:"information", capabilities:["general","routing","cost-efficient","fallback"], status:"idle", currentTask:null, successRate:0.78, totalTasks:12 },
  { id:"ax-research", name:"Research Agent", role:"researcher", type:"virtual", model:"copilot+openrouter", score:80, layer:"information", capabilities:["web-search","trend-tracking","spec-monitoring","paper-analysis"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"ax-git", name:"Git Manager", role:"git-manager", type:"virtual", model:"codex", score:78, layer:"execution", capabilities:["branch-strategy","pr-management","conflict-resolution","release"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"ax-discuss", name:"Discussion Lead", role:"discussion-lead", type:"virtual", model:"claude-code+nvidia", score:88, layer:"management", capabilities:["facilitation","consensus","minutes","decision-making"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"ax-collab", name:"Collaboration Agent", role:"collaborator", type:"virtual", model:"claude-code", score:85, layer:"management", capabilities:["dependency-resolution","workload-balance","conflict-prevention"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"ax-docs", name:"Docs & Spec Agent", role:"docs-manager", type:"virtual", model:"copilot+mlx", score:77, layer:"information", capabilities:["spec-tracking","changelog-monitoring","api-review","migration-guide"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"ax-security", name:"Security Agent", role:"reviewer", type:"virtual", model:"claude-code", score:90, layer:"quality", capabilities:["vulnerability-scan","dependency-audit","code-analysis","compliance","penetration-testing"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  // ── 부서 에이전트 (10개) ──
  { id:"hr-director", name:"HR Director", role:"hr-director", type:"virtual", model:"internal", score:85, layer:"management", capabilities:["recruitment","performance-management","culture","hr-policy","team-building"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"cfo", name:"Chief Financial Officer", role:"cfo", type:"virtual", model:"internal", score:88, layer:"management", capabilities:["financial-planning","budgeting","forecasting","cost-optimization","reporting"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"legal-counsel", name:"Legal Counsel", role:"legal-counsel", type:"virtual", model:"internal", score:85, layer:"management", capabilities:["compliance","contract-review","ip-protection","risk-assessment","regulatory"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"marketing-lead", name:"Marketing Lead", role:"marketing-lead", type:"virtual", model:"internal", score:82, layer:"execution", capabilities:["campaigns","brand-strategy","content-marketing","analytics","growth"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"sales-director", name:"Sales Director", role:"sales-director", type:"virtual", model:"internal", score:83, layer:"execution", capabilities:["pipeline-management","client-relations","revenue-growth","negotiation","crm"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"support-lead", name:"Support Lead", role:"support-lead", type:"virtual", model:"internal", score:80, layer:"execution", capabilities:["customer-support","escalation","knowledge-base","satisfaction","ticketing"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"analytics-lead", name:"Analytics Lead", role:"analytics-lead", type:"virtual", model:"internal", score:84, layer:"information", capabilities:["data-analysis","bi-reporting","kpi-tracking","insights","visualization"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"governance-officer", name:"Governance Officer", role:"governance-officer", type:"virtual", model:"internal", score:86, layer:"quality", capabilities:["policy-enforcement","audit","risk-management","ethics","compliance"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"infra-engineer", name:"Infrastructure Engineer", role:"infra-engineer", type:"virtual", model:"internal", score:82, layer:"execution", capabilities:["cloud-infrastructure","devops","monitoring","security-ops","scaling"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"autonomy-controller", name:"Autonomy Controller", role:"autonomy-controller", type:"virtual", model:"internal", score:90, layer:"management", capabilities:["ai-coordination","resource-allocation","autonomy-policy","agent-oversight","decision-arbitration"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
];

// DB에서 에이전트 로드 또는 시딩
function loadAgents(): Agent[] {
  // INSERT OR IGNORE: 기존 에이전트 유지, 신규 에이전트만 추가
  const insert = db.prepare(`INSERT OR IGNORE INTO agents (id,name,role,type,model,score,layer,capabilities,status,current_task,success_rate,total_tasks) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  const tx = db.transaction(() => {
    for (const a of CORE_AGENTS) {
      insert.run(a.id, a.name, a.role, a.type, a.model, a.score, a.layer, JSON.stringify(a.capabilities), a.status, a.currentTask, a.successRate, a.totalTasks);
    }
  });
  tx();
  const rows = db.prepare("SELECT * FROM agents ORDER BY score DESC").all() as any[];
  return rows.map(r => ({
    id: r.id, name: r.name, role: r.role, type: r.type, model: r.model,
    score: r.score, layer: r.layer, capabilities: JSON.parse(r.capabilities),
    status: r.status, currentTask: r.current_task, successRate: r.success_rate, totalTasks: r.total_tasks,
  }));
}

function loadActivity(): ActivityLog[] {
  const rows = db.prepare("SELECT * FROM activity_log ORDER BY timestamp DESC LIMIT 100").all() as any[];
  return rows.map(r => ({
    id: r.id, timestamp: r.timestamp, agentId: r.agent_id, agentName: r.agent_name,
    action: r.action, description: r.description, result: r.result, duration: r.duration,
  })).reverse();
}

let agents = loadAgents();
let activityLog = loadActivity();

// DB 업데이트 헬퍼
const stmtUpdateAgent = db.prepare("UPDATE agents SET status=?, current_task=?, success_rate=?, total_tasks=?, updated_at=datetime('now') WHERE id=?");
const stmtInsertActivity = db.prepare("INSERT INTO activity_log (id,timestamp,agent_id,agent_name,action,description,result,duration) VALUES (?,?,?,?,?,?,?,?)");
const stmtInsertAgent = db.prepare("INSERT INTO agents (id,name,role,type,model,score,layer,capabilities,status,current_task,success_rate,total_tasks) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
const stmtDeleteAgent = db.prepare("DELETE FROM agents WHERE id=? AND type='dynamic'");

const startTime = Date.now();

// ── A2: NCO 인증 브릿지 + 상태 동기화 엔진 ─────────────────────

const authBridge = new AuthBridge({
  sharedSecret: BRIDGE_SECRET,
  timestampTolerance: 30_000,
  serviceId: "nova-ax",
});

const stateSync = new StateSyncEngine({
  ncoBaseUrl: NCO_BASE_URL,
  ncoWsUrl: NCO_WS_URL,
  pollIntervalMs: 10_000,
  auth: authBridge,
  onAgentUpdate: (ncoAgents: any[]) => {
    // NCO 프로바이더 상태를 AX 에이전트 상태에 실시간 반영
    for (const p of ncoAgents) {
      const agent = agents.find(a => a.id === p.id);
      if (agent) {
        const newStatus = p.ai_status || p.status || "idle";
        const newTask = p.currentTask || p.current_task || null;
        const changed = agent.status !== newStatus || agent.currentTask !== newTask;
        if (changed) {
          agent.status = newStatus;
          agent.currentTask = newTask;
          stmtUpdateAgent.run(agent.status, agent.currentTask, agent.successRate, agent.totalTasks, agent.id);
          // SSE로 즉시 브로드캐스트
          broadcast("agent_status", { id: agent.id, name: agent.name, status: newStatus, task: newTask, layer: agent.layer });
        }
      }
    }
  },
  onTaskEvent: (event: any) => {
    if (event.type?.startsWith("task:") || event.type?.startsWith("agent:")) {
      const log: ActivityLog = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        agentId: event.agentId || event.data?.assignee || event.payload?.agentId || "nco",
        agentName: event.data?.assigneeName || event.agentId || "NCO",
        action: event.type.replace(":", "_"),
        description: event.data?.prompt?.slice(0, 80) || event.payload?.output?.slice(0, 80) || event.type,
        duration: event.data?.duration || event.payload?.durationMs,
      };
      addActivity(log);
    }
  },
  onConnectionChange: (connected: boolean) => {
    console.log(`  [NCO] ${connected ? "✓ 연결됨" : "✗ 연결 끊김"} (${NCO_WS_URL})`);
  },
});

// ── D1: 엔진 인스턴스 생성 ─────────────────────────────────────

// curator는 skillsFramework가 필요. skillsFramework는 line 261에 생성되므로 forward-decl 후 link.
let curator: CuratorEngine;
const credentialPool = new CredentialPool();
const flowEngine = new FlowEngine();
const mcpClient = new MCPClient();
const compressor = new ContextCompressor();
const rag = new RAGEngine(db);
const gateway = new PlatformGateway();
const lsp = new LSPBridge();
const promptCache = new PromptCacheManager();
const multiBackend = new MultiBackend();
const toolRegistry = new ToolRegistry();
const ncoClient = new NCOClient(NCO_BASE_URL, authBridge);
const securityAgent = new SecurityAgent();

// ── OpenClaw 통합 엔진 ──
const channelGateway = new MultiChannelGateway();
const webSearch = new WebSearchEngine();
const voiceEngine = new VoiceEngine();
const mediaEngine = new MediaEngine();
const pluginSystem = new PluginSystem();
const skillsFramework = new SkillsFramework();
const memorySystem = new MemorySystem(db);
const smartRouter = new SmartRouter(db);
const observability = new Observability(db, smartRouter);
// curator: skillsFramework 주입 (자가 진화: 새 skill 생성 시 SkillsFramework에 자동 등록)
curator = new CuratorEngine(db, skillsFramework);

// NCOClient: observability hook 자동 연결 (NCO 위임 실패 시 자동 trackError)
ncoClient.setHooks({
  onError: (info) => {
    if (info.agentId) {
      observability.trackError({
        agentId: info.agentId,
        service: `nco:${info.path}`,
        severity: info.status >= 500 ? "high" : "medium",
        description: `NCO ${info.method} ${info.path} → ${info.status}`,
        rootCause: `HTTP ${info.status}`,
      });
    }
  },
  onSuccess: (info) => {
    if (info.agentId && info.durationMs > 0) {
      observability.trackSuccess({
        agentId: info.agentId,
        action: `nco:${info.path}`,
        durationMs: info.durationMs,
      });
    }
  },
});
const mcpServer = new MCPServer({ name: "nova-ax", version: "1.1.0" });
const contextEngine = new ContextEngine();
const providerRuntime = new ProviderRuntime();
const securityLayer = new SecurityLayer();

// NCO 프로바이더 프록시 연결 + 환경변수 기반 자동 설정
providerRuntime.connect(ncoClient);
webSearch.autoConfigureFromEnv();

// ── 운영 엔진 ──
const logger = new Logger("nova-ax", (process.env.AX_LOG_LEVEL as any) || "info");
const metricsEngine = new MetricsEngine();
const dbMaintenance = new DBMaintenance(db, 30);

// ── Unicorn 부서 엔진 ──
const hrEngine = new HREngine(db);
const financeEngine = new FinanceEngine(db);
const legalEngine = new LegalEngine(db);
const marketingEngine = new MarketingEngine(db);
const salesEngine = new SalesEngine(db);
const supportEngine = new SupportEngine(db);
const analyticsEngine = new AnalyticsEngine(db);
const governanceEngine = new GovernanceEngine(db);
const infraEngine = new InfraEngine(db);
const autonomyEngine = new AutonomyEngine(db);
const commsEngine = new CommsEngine(db);
try { dbMaintenance.startAutoMaintenance(6 * 3600_000); } catch (e) { console.warn("[WARN] DB maintenance scheduler failed to start:", e); }

// Curator 자동 큐레이션 시작
try { curator.startAutoTick(300000); } catch (e) { console.warn("[WARN] Curator auto-tick failed to start:", e); }

// ── Server ─────────────────────────────────────────────────────

const app = Fastify({ logger: false });

// ── CORS ──
app.addHook("onRequest", async (req, reply) => {
  const origin = req.headers.origin || "*";
  const allowed = ["http://localhost:6300","http://127.0.0.1:6300","http://localhost:3000"];
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0];
  reply.header("Access-Control-Allow-Origin", allowOrigin);
  reply.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  reply.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-NCO-Signature, X-NCO-Timestamp, X-NCO-Nonce");
  if (req.method === "OPTIONS") { reply.status(204).send(); return; }
});

// ── Rate Limiting (IP당 분당 100회) ──
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = Number(process.env.AX_RATE_LIMIT || 100);
const RATE_WINDOW = 60000; // 1분


// A3: 에러 핸들링
app.setErrorHandler((error: any, req: any, reply: any) => {
  const corId = req.headers["x-correlation-id"] as string || "";
  logger.child("http").error(`${req.method} ${req.url}: ${error.message}`, { path: req.url, statusCode: error.statusCode || 500 }, corId);
  metricsEngine.increment("ax_http_errors_total");
  const statusCode = error.statusCode || 500;
  reply.status(statusCode).send({ success: false, error: error.message, path: req.url, correlationId: corId });
});

// D2: API 인증 (public 제외)
app.addHook("onRequest", async (req, reply) => {
  // Correlation ID 주입
  const corId = (req.headers["x-correlation-id"] as string) || logger.createCorrelationId();
  reply.header("X-Correlation-ID", corId);
  metricsEngine.increment("ax_http_requests_total");
  const reqStart = Date.now();
  reply.raw.on("finish", () => metricsEngine.observe("ax_http_request_duration_ms", Date.now() - reqStart));

  // Rate Limiting
  const clientIp = req.ip || "unknown";
  // localhost/loopback은 rate limit 제외
  if (clientIp === "127.0.0.1" || clientIp === "::1" || clientIp === "::ffff:127.0.0.1") {
    // skip rate limit for local requests
  } else {
  const now = Date.now();
  const entry = rateLimitMap.get(clientIp);
  if (entry && now < entry.resetAt) {
    entry.count++;
    if (entry.count > RATE_LIMIT) {
      reply.status(429).send({ error: "Too Many Requests", retryAfter: Math.ceil((entry.resetAt - now) / 1000) });
      return;
    }
  } else {
    rateLimitMap.set(clientIp, { count: 1, resetAt: now + RATE_WINDOW });
  }
  } // end rate limit block
  const publicPaths = ["/", "/api/health", "/api/stream", "/api/statusline", "/api/sync/state", "/metrics", "/api/logs", "/api/logs/stats", "/api/metrics", "/api/db/stats"];
  if (publicPaths.some(p => req.url === p || req.url.startsWith("/?") || req.url.match(/\.(html|js|css|ico)$/))) return;

  // 인증 방법 1: Bearer 토큰
  const token = req.headers.authorization?.replace("Bearer ", "") || (req.query as any).token;
  if (token === API_TOKEN) return;

  // 인증 방법 2: HMAC 서명 (NCO → AX 서비스 간 인증)
  const ncoSig = req.headers["x-nco-signature"] as string | undefined;
  if (ncoSig) {
    const result = authBridge.verifyRequest({
      method: req.method,
      url: req.url,
      headers: req.headers as Record<string, string | undefined>,
      body: req.body,
    });
    if (result.valid) return;
    // HMAC 실패 시 명시적 거부
    reply.status(403).send({ error: "Invalid HMAC signature", detail: result.error });
    return;
  }

  // 인증 없음 — localhost는 허용, 외부는 거부
  const clientIpAuth = req.ip || "";
  const isLocal = clientIpAuth === "127.0.0.1" || clientIpAuth === "::1";
  if (!isLocal) {
    reply.status(401).send({ error: "Unauthorized", hint: "Bearer token or HMAC signature required" });
  }
});

await app.register(fastifyStatic, { root: join(__dirname, "dashboard/public"), prefix: "/" });

// ── SSE ──
const sseClients = new Set<any>();

app.get("/api/stream", (req, reply) => {
  reply.raw.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  sseClients.add(reply.raw);
  req.raw.on("close", () => sseClients.delete(reply.raw));
});

function broadcast(event: string, data: unknown) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of sseClients) { try { c.write(msg); } catch {} }
}

function addActivity(log: ActivityLog) {
  log.id = log.id || crypto.randomUUID();
  log.timestamp = log.timestamp || new Date().toISOString();
  activityLog.push(log);
  if (activityLog.length > 500) activityLog = activityLog.slice(-500);
  // DB 저장
  stmtInsertActivity.run(log.id, log.timestamp, log.agentId, log.agentName, log.action, log.description, log.result || null, log.duration || null);
  // 에이전트 상태 업데이트
  const agent = agents.find(a => a.id === log.agentId);
  if (agent) {
    if (log.action === "task_start") { agent.status = "active"; agent.currentTask = log.description; }
    else if (log.action === "task_complete") {
      agent.status = "idle"; agent.currentTask = null; agent.totalTasks++;
      // S1: 자동 스킬 생성 (Curator)
      curator.createSkill(log.agentId, log.description, log.result || "completed");
      // S3: 성과 기반 score 조정 (성공 시 +0.1, 최대 99)
      const completed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_complete").length;
      const failed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_fail").length;
      const total = completed + failed;
      if (total > 0) {
        agent.successRate = completed / total;
        // score 점진 조정: 성공률 높으면 올리고, 낮으면 내림
        const targetScore = Math.min(99, Math.max(50, Math.round(agent.successRate * 100)));
        agent.score = Math.round(agent.score * 0.9 + targetScore * 0.1); // 이동 평균
      }
    } else if (log.action === "task_fail") {
      agent.status = "idle"; agent.currentTask = null; agent.totalTasks++;
      // S3: 실패 시 score 하락
      const completed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_complete").length;
      const failed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_fail").length;
      const total = completed + failed;
      if (total > 0) {
        agent.successRate = completed / total;
        agent.score = Math.round(agent.score * 0.9 + Math.min(99, Math.round(agent.successRate * 100)) * 0.1);
      }
      // S4: 자동 재시도 — fallback 에이전트 배정
      const fallbacks: Record<string, string> = {
        "codex": "mlx", "mlx": "codex", "gemini": "codex", "cursor-agent": "mlx",
        "opencode": "claude-code", "copilot": "openrouter", "openrouter": "copilot",
        "nvidia": "mlx", "claude-code": "opencode",
      };
      const fallbackId = fallbacks[log.agentId];
      if (fallbackId) {
        const fallbackAgent = agents.find(a => a.id === fallbackId);
        if (fallbackAgent && fallbackAgent.status === "idle") {
          addActivity({
            id: crypto.randomUUID(), timestamp: new Date().toISOString(),
            agentId: "claude-code", agentName: "Claude Code",
            action: "decision",
            description: `자동 복구: ${log.agentName} 실패 → ${fallbackAgent.name}에 재배정`,
          });
          addActivity({
            id: crypto.randomUUID(), timestamp: new Date().toISOString(),
            agentId: fallbackId, agentName: fallbackAgent.name,
            action: "task_start",
            description: `[재시도] ${log.description}`,
          });
        }
      }
    }
    stmtUpdateAgent.run(agent.status, agent.currentTask, agent.successRate, agent.totalTasks, agent.id);
  }
  broadcast("activity", log);
}

// ── API Endpoints ──

// 작업 내역을 활동 로그에서 구조화
function buildWorkHistory() {
  const tasks: Record<string, { id: string; title: string; agent: string; agentName: string; status: string; startedAt?: string; completedAt?: string; duration?: number; result?: string }> = {};

  for (const log of activityLog) {
    const key = `${log.agentId}_${log.description.slice(0, 40)}`;
    if (log.action === "task_start") {
      tasks[key] = { id: log.id, title: log.description, agent: log.agentId, agentName: log.agentName, status: "running", startedAt: log.timestamp };
    } else if (log.action === "task_complete") {
      if (tasks[key]) {
        tasks[key].status = "done"; tasks[key].completedAt = log.timestamp; tasks[key].duration = log.duration; tasks[key].result = log.result;
      } else {
        tasks[key] = { id: log.id, title: log.description, agent: log.agentId, agentName: log.agentName, status: "done", completedAt: log.timestamp, duration: log.duration, result: log.result };
      }
    } else if (log.action === "task_fail") {
      if (tasks[key]) { tasks[key].status = "failed"; tasks[key].result = log.result; }
      else { tasks[key] = { id: log.id, title: log.description, agent: log.agentId, agentName: log.agentName, status: "failed", result: log.result }; }
    }
  }
  return Object.values(tasks);
}

function buildKanban() {
  const history = buildWorkHistory();
  return {
    backlog: [] as string[],
    todo: [] as string[],
    inProgress: history.filter(t => t.status === "running").map(t => `${t.agentName}: ${t.title}`),
    review: [] as string[],
    done: history.filter(t => t.status === "done").map(t => `${t.agentName}: ${t.title}`),
    failed: history.filter(t => t.status === "failed").map(t => `${t.agentName}: ${t.title}`),
  };
}

app.get("/api/dashboard", async () => ({
  agents,
  recentActivity: activityLog.slice(-100),
  workHistory: buildWorkHistory(),
  kanban: buildKanban(),
  metrics: {
    totalTasksToday: activityLog.filter(l => l.action === "task_start" || l.action === "task_complete").length,
    completedToday: activityLog.filter(l => l.action === "task_complete").length,
    failedToday: activityLog.filter(l => l.action === "task_fail").length,
    decisions: activityLog.filter(l => l.action === "decision").length,
    discussions: activityLog.filter(l => l.action === "discussion").length,
    activeAgents: agents.filter(a => a.status === "active").length,
    uptime: Date.now() - startTime,
  },
}));

app.get("/api/agents", async () => agents);
app.get("/api/agents/:id", async (req) => {
  const { id } = req.params as { id: string };
  return agents.find(a => a.id === id) || { error: "Not found" };
});

app.get("/api/activity", async (req) => {
  const { limit = 50, agent, action } = req.query as any;
  let logs = activityLog;
  if (agent) logs = logs.filter(l => l.agentId === agent);
  if (action) logs = logs.filter(l => l.action === action);
  return logs.slice(-Number(limit));
});

app.post("/api/activity", async (req) => {
  const log = req.body as ActivityLog;
  addActivity(log);
  return { ok: true, id: log.id };
});

app.post("/api/agents/create-expert", async (req, reply) => {
  const { domain, expertise } = req.body as any;
  // 입력 검증: domain은 영문/한글/숫자/공백만 허용 (경로 조작 방지)
  if (!domain || typeof domain !== "string" || domain.length > 50 || !/^[a-zA-Z0-9가-힣\s-]+$/.test(domain)) {
    reply.status(400).send({ error: "Invalid domain name (alphanumeric, Korean, spaces, hyphens only, max 50 chars)" });
    return;
  }
  const id = `ax-expert-${domain.toLowerCase().replace(/\s+/g, "-")}`;
  const agent: Agent = {
    id, name: `${domain} Expert`, role: "domain-expert", type: "dynamic",
    model: "mlx", score: 80, layer: "information",
    capabilities: expertise || [domain.toLowerCase()],
    status: "idle", currentTask: null, successRate: 0, totalTasks: 0,
  };
  agents.push(agent);
  stmtInsertAgent.run(id, agent.name, agent.role, agent.type, agent.model, agent.score, agent.layer, JSON.stringify(agent.capabilities), "idle", null, 0, 0);
  broadcast("agent_created", agent);
  addActivity({ id: crypto.randomUUID(), timestamp: new Date().toISOString(), agentId: "claude-code", agentName: "Claude Code", action: "decision", description: `전문가 생성: ${domain}` });
  return agent;
});

app.delete("/api/agents/:id", async (req) => {
  const { id } = req.params as { id: string };
  const idx = agents.findIndex(a => a.id === id && a.type === "dynamic");
  if (idx >= 0) {
    agents.splice(idx, 1);
    stmtDeleteAgent.run(id);
    broadcast("agent_destroyed", { id });
    return { ok: true };
  }
  return { ok: false };
});

app.get("/api/leaderboard", async () =>
  agents.filter(a => a.totalTasks > 0).sort((a, b) => b.successRate - a.successRate)
);

app.get("/api/report", async () => ({
  generatedAt: new Date().toISOString(),
  summary: { totalAgents: agents.length, totalActivity: activityLog.length, dbSize: existsSync(join(DB_DIR, "nova-ax.db")) ? "OK" : "MISSING" },
  leaderboard: agents.filter(a => a.totalTasks > 0).sort((a, b) => b.successRate - a.successRate).slice(0, 5),
  timeline: activityLog.slice(-10),
}));

// Statusline API — 실시간 에이전트 현황 + NCO 동기화
app.get("/api/statusline", async () => {
  const active = agents.filter(a => a.status === "active" || a.status === "busy");
  const idle = agents.filter(a => a.status === "idle");
  const failed = agents.filter(a => a.status === "failed" || a.status === "error");
  const offline = agents.filter(a => a.status === "offline");
  const total = agents.length;
  const sessionStart = new Date(startTime).toISOString();
  const completed = activityLog.filter(l => (l.action === "task_complete" || l.action === "task_completed") && l.timestamp >= sessionStart).length;
  const fails = activityLog.filter(l => (l.action === "task_fail" || l.action === "task_failed") && l.timestamp >= sessionStart).length;
  const decisions = activityLog.filter(l => l.action === "decision" && l.timestamp >= sessionStart).length;
  const lastLog = activityLog[activityLog.length - 1];
  const upMs = Date.now() - startTime;
  const upH = Math.floor(upMs / 3600000), upM = Math.floor((upMs % 3600000) / 60000);
  const upStr = upH > 0 ? `${upH}h${upM}m` : `${upM}m`;

  // 레이어별 집계
  const layers = { management: 0, information: 0, execution: 0, quality: 0 } as Record<string, number>;
  const layerActive = { management: [] as string[], information: [] as string[], execution: [] as string[], quality: [] as string[] } as Record<string, string[]>;
  for (const a of agents) {
    const l = a.layer || "information";
    layers[l] = (layers[l] || 0) + 1;
    if (a.status === "active" || a.status === "busy") {
      layerActive[l] = layerActive[l] || [];
      layerActive[l].push(a.name);
    }
  }

  // 팀별 활동 현황 (최근 30분 이내 활동 기준)
  const thirtyMinAgo = new Date(Date.now() - 30 * 60000).toISOString();
  const recentLogs = activityLog.filter(l => l.timestamp > thirtyMinAgo);
  const teamActivity = new Map<string, { agent: string; action: string; desc: string; time: string }[]>();
  for (const l of recentLogs) {
    const agent = agents.find(a => a.id === l.agentId);
    const layer = agent?.layer || "unknown";
    if (!teamActivity.has(layer)) teamActivity.set(layer, []);
    teamActivity.get(layer)!.push({ agent: l.agentName, action: l.action, desc: l.description.slice(0, 40), time: l.timestamp });
  }

  // 에이전트별 상세 상태
  const agentDetails = agents.map(a => {
    const lastActivity = activityLog.filter(l => l.agentId === a.id).slice(-1)[0];
    return {
      id: a.id, name: a.name, role: a.role, layer: a.layer,
      status: a.status, score: a.score,
      currentTask: a.currentTask,
      lastAction: lastActivity ? `${lastActivity.action}: ${lastActivity.description.slice(0, 40)}` : null,
      lastActiveAt: lastActivity?.timestamp || null,
    };
  });

  // NCO 동기화 상태
  const sync = stateSync.getState();

  // 팀 활동 요약 (레이어별)
  const layerLabels: Record<string, string> = { management: "경영", information: "정보", execution: "실행", quality: "품질" };
  const layerColors: Record<string, string> = { management: "\x1b[35m", information: "\x1b[34m", execution: "\x1b[33m", quality: "\x1b[32m" };

  // 활성 에이전트 상세 표시
  let activeDetail: string;
  if (active.length > 0) {
    activeDetail = active.map(a => {
      const task = a.currentTask ? `: ${a.currentTask.slice(0, 20)}` : "";
      return `${a.name}(${a.role}${task})`;
    }).join(" ");
  } else {
    activeDetail = "전원 대기";
  }

  // 최근 활동
  const lastAct = lastLog ? `${lastLog.agentName} → ${lastLog.action.replace("task_","").replace("_"," ")}: ${lastLog.description.slice(0,40)}` : "없음";

  // 팀별 라인 구성
  const teamLines: string[] = [];
  for (const [layer, label] of Object.entries(layerLabels)) {
    const color = layerColors[layer] || "\x1b[90m";
    const count = layers[layer] || 0;
    const activeNames = layerActive[layer] || [];
    const recentTeam = teamActivity.get(layer) || [];
    const activeStr = activeNames.length > 0 ? ` ●${activeNames.join(",")}` : "";
    const recentStr = recentTeam.length > 0 ? ` (${recentTeam.length}건)` : "";
    teamLines.push(`${color}${label}${count}${activeStr}${recentStr}\x1b[0m`);
  }

  const lines = [
    `\x1b[1m\x1b[36mAX\x1b[0m \x1b[32m●${active.length}\x1b[0m \x1b[90m○${idle.length}\x1b[0m${offline.length > 0 ? ` \x1b[90m⊘${offline.length}\x1b[0m` : ""}${failed.length > 0 ? ` \x1b[31m✗${failed.length}\x1b[0m` : ""} \x1b[90m(${total}명)\x1b[0m │ \x1b[32m${completed}완료\x1b[0m${fails > 0 ? ` \x1b[31m${fails}실패\x1b[0m` : ""} \x1b[90m${decisions}결정\x1b[0m │ \x1b[90m${upStr}\x1b[0m │ NCO:${sync.ncoConnected ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m"} DB:\x1b[32m✓\x1b[0m`,
    ` ${teamLines.join(" ")} │ \x1b[36m${activeDetail}\x1b[0m`,
    ` \x1b[90m최근:\x1b[0m ${lastAct}`,
  ];

  return {
    text: lines.join("\n"),
    active: active.length, idle: idle.length, failed: failed.length, offline: offline.length, total,
    completedToday: completed, failedToday: fails, decisions, uptime: upStr,
    layers,
    layerActivity: Object.fromEntries([...teamActivity.entries()].map(([k, v]) => [k, v.length])),
    activeAgents: active.map(a => ({ id: a.id, name: a.name, role: a.role, layer: a.layer, task: a.currentTask })),
    agentDetails,
    ncoSync: sync,
    lastAction: lastAct,
  };
});

// ── D1: 엔진 API ──
app.get("/api/engines/curator/stats", async () => curator.getStats());
app.get("/api/engines/curator/skills", async (req) => curator.getAllSkills((req.query as any).state));
app.post("/api/engines/curator/consolidate", async () => curator.consolidate());
app.get("/api/engines/flows", async () => flowEngine.getAll().map(f => ({ id: f.id, name: f.name, status: f.status, nodes: f.nodes.length })));
app.post("/api/engines/flows", async (req) => { const { name, nodes } = req.body as any; return flowEngine.create(name, nodes || []); });
app.get("/api/engines/rag/stats", async () => rag.getStats());
app.post("/api/engines/rag/ingest", async (req) => { const { source, content } = req.body as any; return { ok: true, chunks: rag.ingest(source, content) }; });
app.get("/api/engines/rag/search", async (req) => { const { q, limit } = req.query as any; return rag.search(q || "", Number(limit) || 5); });
app.get("/api/engines/mcp/servers", async () => mcpClient.listServers());
app.get("/api/engines/mcp/tools", async () => mcpClient.getAllTools());
app.get("/api/engines/credentials/stats", async () => credentialPool.getAllStats());
app.get("/api/engines/tools", async () => ({ tools: toolRegistry.listAll().length, toolsets: toolRegistry.listToolsets() }));
app.get("/api/engines/cache/metrics", async () => promptCache.getMetrics());
app.get("/api/engines/backends", async () => multiBackend.listSessions());
app.get("/api/engines/gateway/platforms", async () => gateway.listPlatforms());

// ── Sync & Auth API ──
app.get("/api/sync/state", async () => ({
  sync: stateSync.getState(),
  ncoUrl: NCO_BASE_URL,
  authEnabled: true,
  serviceId: "nova-ax",
}));

app.post("/api/sync/force", async () => {
  stateSync.stop();
  await stateSync.start();
  return { ok: true, state: stateSync.getState() };
});

// NCO가 AX에 이벤트를 push하는 엔드포인트 (HMAC 인증 필수)
app.post("/api/sync/push", async (req) => {
  const events = (req.body as any)?.events;
  if (!Array.isArray(events)) return { ok: false, error: "events must be an array" };
  for (const event of events) {
    if (event.type?.startsWith("task:") || event.type?.startsWith("agent:")) {
      const log: ActivityLog = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        agentId: event.agentId || "nco",
        agentName: event.agentName || "NCO",
        action: event.type.replace(":", "_"),
        description: event.description?.slice(0, 80) || event.type,
        duration: event.duration,
      };
      addActivity(log);
    }
  }
  return { ok: true, processed: events.length };
});

// ── OpenClaw 통합 API ──

// Channels
app.get("/api/engines/channels", async () => channelGateway.getStats());
app.get("/api/engines/channels/list", async () => channelGateway.listChannels());
app.get("/api/engines/channels/types", async () => channelGateway.supportedTypes());
app.post("/api/engines/channels/create", async (req) => { const { type, token, webhookUrl } = req.body as any; return channelGateway.createAdapter({ type, token, webhookUrl }); });
app.post("/api/engines/channels/send", async (req) => { const { channelId, target, message } = req.body as any; return channelGateway.send(channelId, target, message); });
app.post("/api/engines/channels/broadcast", async (req) => { const { message } = req.body as any; return channelGateway.broadcast(message); });

// Web Search
app.get("/api/engines/search/stats", async () => webSearch.getStats());
app.get("/api/engines/search/providers", async () => webSearch.listProviders());
app.get("/api/engines/search", async (req) => { const { q, limit } = req.query as any; return webSearch.search(q || "", { limit: Number(limit) || 5 }); });
app.get("/api/engines/search/all", async (req) => { const { q, limit } = req.query as any; return webSearch.searchAll(q || "", { limit: Number(limit) || 10 }); });

// Voice
app.get("/api/engines/voice/stats", async () => voiceEngine.getStats());
app.get("/api/engines/voice/providers", async () => voiceEngine.listProviders());
app.post("/api/engines/voice/tts", async (req) => { const { text, voice, model } = req.body as any; const r = await voiceEngine.synthesize({ text, voice, model }); return { ok: true, format: r.format, provider: r.provider, size: (r.audioBuffer as ArrayBuffer).byteLength }; });

// Media
app.get("/api/engines/media/stats", async () => mediaEngine.getStats());
app.get("/api/engines/media/jobs", async (req) => { const { type, limit } = req.query as any; return mediaEngine.getJobs(type, Number(limit) || 20); });
app.post("/api/engines/media/image", async (req) => { const { prompt, width, height, model } = req.body as any; return mediaEngine.generateImage(prompt, { width, height, model }); });
app.post("/api/engines/media/video", async (req) => { const { prompt, durationSec } = req.body as any; return mediaEngine.generateVideo(prompt, { durationSec }); });

// Plugins
app.get("/api/engines/plugins/stats", async () => pluginSystem.getStats());
app.get("/api/engines/plugins", async (req) => { const { status } = req.query as any; return pluginSystem.list(status); });
app.post("/api/engines/plugins/register", async (req) => pluginSystem.register(req.body as any));
app.post("/api/engines/plugins/:id/activate", async (req) => pluginSystem.activate((req.params as any).id));
app.post("/api/engines/plugins/:id/deactivate", async (req) => pluginSystem.deactivate((req.params as any).id));

// Skills
app.get("/api/engines/skills/stats", async () => skillsFramework.getStats());
app.get("/api/engines/skills", async (req) => { const { category } = req.query as any; return skillsFramework.list(category); });
app.get("/api/engines/skills/categories", async () => skillsFramework.categories());
app.post("/api/engines/skills/execute", async (req) => { const { skillId, query, args } = req.body as any; return skillsFramework.execute(skillId, { query, args }); });
app.post("/api/engines/skills/match", async (req) => { const { query } = req.body as any; const skill = skillsFramework.match(query); return skill ? { id: skill.id, name: skill.name } : { match: null }; });

// Memory
app.get("/api/engines/memory/stats", async () => memorySystem.getStats());
app.post("/api/engines/memory/store", async (req) => { const { content, type, tags, importance } = req.body as any; return { id: memorySystem.store({ content, type: type || "knowledge", tags: tags || [], importance: importance || 0.5, source: "api" }) }; });
app.post("/api/engines/memory/recall", async (req) => { const { query, types, limit } = req.body as any; return memorySystem.recall({ query, types, limit }); });
app.post("/api/engines/memory/recall-embedding", async (req) => { const { query, limit } = req.body as any; return memorySystem.recallWithEmbedding(query, limit); });
app.post("/api/engines/memory/reindex", async () => memorySystem.reindexEmbeddings());
app.delete("/api/engines/memory/:id", async (req) => ({ ok: memorySystem.forget((req.params as any).id) }));
app.post("/api/engines/memory/cleanup", async () => ({ removed: memorySystem.cleanup() }));

// Smart Router (capability+success_rate+load+score 가중치 기반 agent 선택 + errors→router 피드백)
app.post("/api/engines/router/select", async (req) => smartRouter.select(req.body as any || {}));
app.post("/api/engines/router/penalize", async (req) => { const { agentId, reason } = req.body as any; return smartRouter.penalize(agentId, reason || "unspecified"); });
app.post("/api/engines/router/reward", async (req) => { const { agentId } = req.body as any; return smartRouter.reward(agentId); });
app.get("/api/engines/router/stats", async () => smartRouter.getStats());
app.post("/api/engines/router/select-by-task", async (req) => { const { text, capabilities } = req.body as any; return smartRouter.selectByTaskKeywords(text || "", capabilities); });
app.get("/api/engines/router/infer-dept", async (req) => { const text = (req.query as any).text || ""; return { department: smartRouter.inferDepartment(text) }; });

// Memory embedding (OpenAI fallback 지원)
app.post("/api/engines/memory/embed-async", async (req) => { const { id, content } = req.body as any; return memorySystem.computeAndStoreEmbeddingAsync(id, content); });

// Observability (errors → router 자동 피드백 루프)
app.post("/api/engines/observability/track-error", async (req) => observability.trackError(req.body as any));
app.post("/api/engines/observability/track-success", async (req) => observability.trackSuccess(req.body as any));
app.post("/api/engines/observability/resolve/:incidentId", async (req) => ({ ok: observability.resolveIncident((req.params as any).incidentId, (req.body as any)?.resolution) }));
app.get("/api/engines/observability/stats", async () => observability.getStats());

// MCP Server
app.get("/api/engines/mcp-server/stats", async () => mcpServer.getStats());
app.get("/api/engines/mcp-server/tools", async () => mcpServer.listTools());
app.post("/api/engines/mcp-server/rpc", async (req) => mcpServer.handleRequest(req.body as any));

// Context Engine
app.get("/api/engines/context/stats", async () => contextEngine.getStats());
app.post("/api/engines/context/create", async (req) => { const { sessionId, maxTokens } = req.body as any; return contextEngine.createWindow(sessionId, maxTokens); });
app.post("/api/engines/context/add", async (req) => { const { sessionId, role, content, priority } = req.body as any; return contextEngine.addEntry(sessionId, { role, content, priority: priority || 5 }); });
app.get("/api/engines/context/:sessionId", async (req) => contextEngine.getWindow((req.params as any).sessionId) || { error: "Not found" });
app.post("/api/engines/context/:sessionId/compress", async (req) => contextEngine.compress((req.params as any).sessionId));

// Provider Runtime
app.get("/api/engines/providers/stats", async () => providerRuntime.getStats());
app.get("/api/engines/providers/list", async () => providerRuntime.listProviders());

// Security Layer
app.get("/api/engines/security-layer/stats", async () => securityLayer.getStats());
app.get("/api/engines/security-layer/policies", async () => securityLayer.listPolicies());
app.get("/api/engines/security-layer/audit", async (req) => { const { limit, severity } = req.query as any; return securityLayer.getAuditLog(Number(limit) || 50, severity); });
app.post("/api/engines/security-layer/evaluate", async (req) => securityLayer.evaluate(req.body as any));

// ── 운영 API (로깅/메트릭/DB) ──
app.get("/api/logs", async (req) => {
  const { limit, level, module: mod } = req.query as any;
  return logger.getRecent(Number(limit) || 50, level, mod);
});
app.get("/api/logs/stats", async () => logger.getStats());

app.get("/metrics", async (_req, reply) => {
  // 시스템 메트릭 업데이트
  const stats = await import("fs").then(fs => {
    try { return fs.statSync(join(__dirname, "../db/nova-ax.db")).size; } catch { return 0; }
  });
  metricsEngine.updateSystemMetrics({
    agents: agents.length,
    activeAgents: agents.filter(a => a.status === "active").length,
    engines: 25,
    completedTasks: activityLog.filter(l => l.action === "task_complete").length,
    failedTasks: activityLog.filter(l => l.action === "task_fail").length,
    memoryEntries: memorySystem.getStats().totalMemories,
    skills: skillsFramework.getStats().total,
    activePlugins: pluginSystem.getStats().active,
    connectedChannels: channelGateway.getStats().connected,
    ncoSyncTotal: stateSync.getState().totalSynced,
    securityBlocked: securityLayer.getStats().blockedActions,
    dbSizeBytes: stats,
  });
  reply.header("Content-Type", "text/plain; version=0.0.4");
  return metricsEngine.toPrometheus();
});
app.get("/api/metrics", async () => metricsEngine.toJSON());

app.get("/api/db/stats", async () => dbMaintenance.getStats());
app.post("/api/db/maintenance", async () => dbMaintenance.run());

// ── Security Agent API (인증 필요) ──
app.get("/api/security/scan", async () => {
  const report = await securityAgent.scan(join(__dirname, ".."));
  return report;
});
app.get("/api/security/score", async () => {
  return securityAgent.quickScore(join(__dirname, ".."));
});

// Health
app.get("/api/health", async () => ({
  healthy: true, version: "1.1.0", agents: agents.length, db: "sqlite", uptime: Date.now() - startTime, ncoSync: stateSync.getState(),
  engines: { curator: curator.getStats(), rag: rag.getStats(), flows: flowEngine.getAll().length, mcp: mcpClient.listServers().length, cache: promptCache.getMetrics(), tools: toolRegistry.listAll().length, channels: channelGateway.getStats(), webSearch: webSearch.getStats(), voice: voiceEngine.getStats(), media: mediaEngine.getStats(), plugins: pluginSystem.getStats(), skills: skillsFramework.getStats(), memory: memorySystem.getStats(), mcpServer: mcpServer.getStats(), context: contextEngine.getStats(), providers: providerRuntime.getStats(), securityLayer: securityLayer.getStats() },
}));

// ── Graceful Shutdown ──
async function shutdown(signal: string) {
  logger.child("shutdown").info(`${signal} received, graceful shutdown starting...`);

  // 1. 새 요청 거부
  // 2. 엔진 정지
  curator.stop(); lsp.stopAll(); authBridge.stop(); stateSync.stop(); dbMaintenance.stop();

  // 3. SSE 클라이언트 종료
  for (const c of sseClients) { try { c.end(); } catch {} }

  // 4. 최종 DB 유지보수 + 종료
  try { dbMaintenance.run(); } catch {}
  db.close();

  // 5. HTTP 서버 종료
  await app.close();
  logger.child("shutdown").info("Shutdown complete");
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// ── Unicorn 부서 API 라우트 ──
app.get("/api/engines/hr/stats", async () => hrEngine.getStats());
app.get("/api/engines/hr/headcount", async () => hrEngine.getHeadcount());
app.get("/api/engines/hr/burnout", async () => hrEngine.detectBurnout());
app.post("/api/engines/hr/register", async (req) => { const { agentId, name, role, department } = req.body as any; return hrEngine.registerEmployee(agentId, name, role, department); });
app.post("/api/engines/hr/review", async (req) => { const { agentId, reviewer, score, period, feedback } = req.body as any; return hrEngine.conductReview(agentId, reviewer, score, period, feedback); });
app.get("/api/engines/finance/stats", async () => financeEngine.getStats());
app.get("/api/engines/finance/report", async (req) => financeEngine.generateFinancialReport((req.query as any).period));
app.post("/api/engines/finance/cost", async (req) => { const { agentId, model, tokensInput, tokensOutput, costUsd } = req.body as any; return { id: financeEngine.recordCost(agentId, model, tokensInput, tokensOutput, costUsd) }; });
app.post("/api/engines/finance/budget", async (req) => { const { department, period, allocated } = req.body as any; financeEngine.setBudget(department, period, allocated); return { ok: true }; });
app.get("/api/engines/legal/stats", async () => legalEngine.getStats());
app.get("/api/engines/legal/compliance", async (req) => legalEngine.getComplianceReport(Number((req.query as any).days) || 30));
app.get("/api/engines/legal/risks", async () => legalEngine.getRiskMatrix());
app.post("/api/engines/legal/check", async (req) => { const { type, target, checkedBy } = req.body as any; return legalEngine.checkCompliance(type, target, checkedBy); });
app.get("/api/engines/marketing/stats", async () => marketingEngine.getStats());
app.post("/api/engines/marketing/campaign", async (req) => { const { name, type, channel, audience, budget, startDate, endDate } = req.body as any; return { id: marketingEngine.createCampaign(name, type, channel, audience, budget, startDate, endDate) }; });
app.get("/api/engines/sales/stats", async () => salesEngine.getStats());
app.get("/api/engines/sales/pipeline", async () => salesEngine.getPipelineValue());
app.post("/api/engines/sales/lead", async (req) => { const { name, source } = req.body as any; return { id: salesEngine.createLead(name, source) }; });
app.post("/api/engines/sales/deal", async (req) => { const { leadId, title, value, owner, closeDate } = req.body as any; return { id: salesEngine.createDeal(leadId, title, value, owner, closeDate) }; });
app.get("/api/engines/support/stats", async () => supportEngine.getStats());
app.get("/api/engines/support/sla", async () => supportEngine.checkSLACompliance());
app.post("/api/engines/support/ticket", async (req) => { const { subject, description, priority } = req.body as any; return { id: supportEngine.createTicket(subject, description, priority) }; });
app.get("/api/engines/support/faq/search", async (req) => supportEngine.searchFAQ((req.query as any).q || ""));
app.get("/api/engines/analytics/stats", async () => analyticsEngine.getStats());
app.get("/api/engines/analytics/kpi", async () => analyticsEngine.getKPISummary());
app.post("/api/engines/analytics/metric", async (req) => { const { name, value, unit } = req.body as any; analyticsEngine.recordMetric(name, value, unit); return { ok: true }; });
app.get("/api/engines/governance/stats", async () => governanceEngine.getStats());
app.get("/api/engines/governance/compliance", async () => ({ score: governanceEngine.getComplianceScore() }));
app.get("/api/engines/governance/audit", async (req) => governanceEngine.getAuditTrail(req.query as any));
app.post("/api/engines/governance/policy", async (req) => { const { name, category, rules } = req.body as any; return { id: governanceEngine.createPolicy(name, category, rules) }; });
app.get("/api/engines/infra/stats", async () => infraEngine.getStats());
app.get("/api/engines/infra/incidents", async () => infraEngine.getActiveIncidents());
app.post("/api/engines/infra/incident", async (req) => { const { service, severity, description } = req.body as any; return { id: infraEngine.reportIncident(service, severity, description) }; });
app.get("/api/engines/autonomy/stats", async () => autonomyEngine.getStats());
app.get("/api/engines/autonomy/level", async () => autonomyEngine.getAutonomyLevel());
app.post("/api/engines/autonomy/goal", async (req) => { const { title, description, priority, deadline } = req.body as any; return { id: autonomyEngine.setGoal(title, description, priority, deadline) }; });

// ── Communications 부서 엔진 ──
app.get("/api/engines/comms/stats", async () => commsEngine.getStats());
// Announcements
app.get("/api/engines/comms/announcements", async (req) => {
  const { audience, priority, pinned, activeOnly, limit } = req.query as any;
  return commsEngine.getAnnouncements({ audience, priority, pinned: pinned !== undefined ? pinned === "true" : undefined, activeOnly: activeOnly === "true", limit: limit ? Number(limit) : undefined });
});
app.post("/api/engines/comms/announcements", async (req) => {
  const { title, content, author, priority, audience, pinned, expiresAt } = req.body as any;
  return { id: commsEngine.createAnnouncement(title, content, author, { priority, audience, pinned, expiresAt }) };
});
app.post("/api/engines/comms/announcements/:id/read", async (req) => {
  const { agentId } = req.body as any;
  return { ok: commsEngine.markRead((req.params as any).id, agentId) };
});
app.post("/api/engines/comms/announcements/:id/pin", async (req) => {
  const { pinned } = req.body as any;
  return { ok: commsEngine.pinAnnouncement((req.params as any).id, pinned !== false) };
});
app.delete("/api/engines/comms/announcements/:id", async (req) => ({ ok: commsEngine.deleteAnnouncement((req.params as any).id) }));
app.post("/api/engines/comms/broadcast", async (req) => {
  const { message, author } = req.body as any;
  return { id: commsEngine.broadcast(message, author) };
});
app.get("/api/engines/comms/unread/:agentId", async (req) => commsEngine.getUnread((req.params as any).agentId));
// Meetings
app.get("/api/engines/comms/meetings", async (req) => {
  const { status, organizer, from, to, limit } = req.query as any;
  return commsEngine.getMeetings({ status, organizer, from, to, limit: limit ? Number(limit) : undefined });
});
app.get("/api/engines/comms/meetings/upcoming", async (req) => {
  const { hours } = req.query as any;
  return commsEngine.getUpcomingMeetings(hours ? Number(hours) : 24);
});
app.post("/api/engines/comms/meetings", async (req) => {
  const { title, organizer, scheduledAt, description, participants, durationMin, location, agenda } = req.body as any;
  return { id: commsEngine.scheduleMeeting(title, organizer, scheduledAt, { description, participants, durationMin, location, agenda }) };
});
app.post("/api/engines/comms/meetings/:id/participant", async (req) => {
  const { agentId } = req.body as any;
  return { ok: commsEngine.addParticipant((req.params as any).id, agentId) };
});
app.post("/api/engines/comms/meetings/:id/start", async (req) => ({ ok: commsEngine.startMeeting((req.params as any).id) }));
app.post("/api/engines/comms/meetings/:id/complete", async (req) => {
  const { notes } = req.body as any;
  return { ok: commsEngine.completeMeeting((req.params as any).id, notes || "") };
});
app.post("/api/engines/comms/meetings/:id/cancel", async (req) => ({ ok: commsEngine.cancelMeeting((req.params as any).id) }));
// Newsletters
app.get("/api/engines/comms/newsletters", async (req) => {
  const { status, audience, limit } = req.query as any;
  return commsEngine.getNewsletters({ status, audience, limit: limit ? Number(limit) : undefined });
});
app.post("/api/engines/comms/newsletters", async (req) => {
  const { title, content, author, audience, tags, draft } = req.body as any;
  return { id: commsEngine.createNewsletter(title, content, author, { audience, tags, draft }) };
});
app.post("/api/engines/comms/newsletters/:id/send", async (req) => ({ ok: commsEngine.sendNewsletter((req.params as any).id) }));
app.post("/api/engines/comms/newsletters/:id/archive", async (req) => ({ ok: commsEngine.archiveNewsletter((req.params as any).id) }));
app.post("/api/engines/comms/newsletters/:id/open", async (req) => { commsEngine.recordOpen((req.params as any).id); return { ok: true }; });
// 팀 알림
app.post("/api/engines/comms/notify", async (req) => {
  const { targetAgentId, message, fromAgent } = req.body as any;
  return { id: commsEngine.notify(targetAgentId, message, fromAgent) };
});

// ── Start ──

await app.listen({ port: Number(process.env.AX_PORT || 6300), host: process.env.AX_HOST || "127.0.0.1" });
try { stateSync.start(); } catch (e) { console.warn("[WARN] StateSync start failed (NCO may be offline):", (e as Error).message); }

// ── Phase 2: 자율 운영 엔진 활성화 ──
try {
  autonomyEngine.start24x7Loop(60_000); // 1분 간격 heartbeat
  curator.startAutoTick(300_000); // 5분 간격 스킬 큐레이션
  logger.child("autonomy").info(`Autonomy engine activated (level: ${autonomyEngine.getAutonomyLevel().label})`);
} catch (e) {
  console.warn("[WARN] Phase 2 engine activation partially failed:", (e as Error).message);
}

// ── S2: 자체 문서 RAG 자동 인제스트 ──
async function selfIngestDocs() {
  const docsDir = join(__dirname, "../docs");
  if (!existsSync(docsDir)) return;
  const { readdirSync, readFileSync } = await import("fs");
  const files = readdirSync(docsDir).filter(f => f.endsWith(".md"));
  let ingested = 0;
  for (const file of files) {
    const content = readFileSync(join(docsDir, file), "utf-8");
    const existing = rag.search(file.replace(".md", ""), 1);
    if (existing.length === 0) { // 아직 인제스트 안 된 파일만
      rag.ingest(file, content);
      ingested++;
    }
  }
  if (ingested > 0) {
    console.log(`  [RAG] ${ingested}개 문서 자동 인제스트 완료`);
    addActivity({ id: crypto.randomUUID(), timestamp: new Date().toISOString(), agentId: "ax-docs", agentName: "Docs & Spec Agent", action: "task_complete", description: `자체 문서 ${ingested}개 RAG 인제스트`, result: `${files.length}개 MD 파일 → 벡터 검색 가능` });
  }
}

// ── S5: 시작 시 자가 진단 ──
async function selfDiagnose() {
  const issues: string[] = [];
  // DB 체크
  const agentCount = (db.prepare("SELECT COUNT(*) as c FROM agents").get() as any).c;
  if (agentCount < 14) issues.push(`에이전트 ${agentCount}/14 (부족)`);
  // NCO 체크
  try { const r = await fetch("http://localhost:6200/api/health"); if (!r.ok) issues.push("NCO 연결 실패"); } catch { issues.push("NCO 미실행"); }
  // 스킬 체크
  const skills = curator.getStats();
  // RAG 체크
  const ragStats = rag.getStats();

  console.log("  [진단] 에이전트: " + agentCount + " | 스킬: " + skills.total + " | RAG: " + ragStats.totalChunks + "청크");
  if (issues.length > 0) console.log("  [진단] 이슈:", issues.join(", "));
  else console.log("  [진단] 모든 시스템 정상");
}

// 시작 시 자동 실행
await selfIngestDocs();
await selfDiagnose();

const skillStats = curator.getStats();
const ragStats = rag.getStats();
console.log("\n  ╔════════════════════════════════════════════════╗");
console.log("  ║   Nova-AX v1.1.0 (Self-Evolving)              ║");
console.log("  ║   http://localhost:6300                        ║");
console.log("  ║   Agents: " + agents.length + " | DB: SQLite | SSE: active      ║");
console.log("  ║   Skills: " + skillStats.total + " | RAG: " + ragStats.totalChunks + " chunks              ║");
console.log("  ║   Auto: Curator + Score + Fallback + RAG       ║");
console.log("  ╚════════════════════════════════════════════════╝\n");
