import "dotenv/config";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import crypto from "crypto";
import { chmodSync, existsSync, mkdirSync } from "fs";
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
import { NCOClient, NCORequestError } from "./core/nco-client.js";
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
import {
  OrchestrationGovernance,
  OrchestrationGovernanceError,
  type CapabilityDecisionInput,
  type OrchestrationObservationInput,
} from "./core/orchestration-governance.js";
import {
  ProviderControlError,
  ProviderControlGovernance,
  type ProviderAssignmentEvidenceOperation,
  type ProviderAssignmentScope,
  type ProviderControlApprovalInput,
} from "./core/provider-control-governance.js";
import { InfraEngine } from "./core/infra-engine.js";
import { AutonomyEngine } from "./core/autonomy-engine.js";
import { SubagentRecoveryEngine } from "./core/subagent-recovery-engine.js";
import { CommsEngine } from "./core/comms-engine.js";
import {
  ensureKoreanUiInspectionDirectory,
  loadOrganizationDirectory,
  NCO_DIRECTORY_TIMEOUT_MS,
  type OrganizationDirectoryEntry,
} from "./core/organization-directory.js";
import {
  COMPANY_SCOPE_TEAM_ID,
  NCO_DIRECTIVE_PRIORITY,
  SupremeVerificationAuthority,
  VerificationLoopError,
  type RemediationAttemptInput,
  type VerificationSubmission,
} from "./core/verification-authority.js";
import {
  COMPLETION_ACTIONS,
  receiptActionRejectionReason,
} from "./core/verified-completion.js";
import { notifyProcessManagerReady } from "./core/process-readiness.js";

const API_TOKEN = process.env.AX_API_TOKEN;
if (!API_TOKEN) {
  console.error("  [FATAL] AX_API_TOKEN 환경변수가 설정되지 않았습니다.");
  console.error("  실행 예: AX_API_TOKEN=your-secret-token npm run dev");
  process.exit(1);
}
const SHOULD_LISTEN = process.env.AX_NO_LISTEN !== "1";
const AX_HOST = process.env.AX_HOST || "127.0.0.1";
// AX_PORT is the explicit Nova-AX setting. PORT keeps the server compatible
// with OCI/PaaS runtimes that allocate and inject their listening port.
const AX_PORT = Number(process.env.AX_PORT || process.env.PORT || 6300);
if (!Number.isInteger(AX_PORT) || AX_PORT < 1 || AX_PORT > 65535) {
  throw new Error("AX_PORT/PORT must be an integer between 1 and 65535");
}
const TEST_SCOPE_REGISTRY_UNREADY =
  !SHOULD_LISTEN
  && process.env.NODE_ENV === "test"
  && process.env.AX_TEST_SCOPE_REGISTRY_UNREADY === "1";

// ── 상호 인증 공유 시크릿 ──
const BRIDGE_SECRET = process.env.AX_NCO_SECRET || API_TOKEN;
const HAS_DEDICATED_NCO_AUTHORITY_SECRET =
  typeof process.env.AX_NCO_SECRET === "string"
  && process.env.AX_NCO_SECRET.length >= 32
  && process.env.AX_NCO_SECRET !== API_TOKEN;
const ORCHESTRATION_GOVERNANCE_SIGNING_SECRET =
  process.env.AX_ORCHESTRATION_GOVERNANCE_SECRET
  || process.env.AX_VERIFICATION_SECRET;
const HAS_DEDICATED_GOVERNANCE_SIGNING_SECRET =
  typeof ORCHESTRATION_GOVERNANCE_SIGNING_SECRET === "string"
  && ORCHESTRATION_GOVERNANCE_SIGNING_SECRET.length >= 32
  && ORCHESTRATION_GOVERNANCE_SIGNING_SECRET !== API_TOKEN;
const NCO_BASE_URL = process.env.NCO_URL || "http://localhost:6200";
const NCO_WS_URL = process.env.NCO_WS_URL || "ws://localhost:6201";
const AX_SERVICE_VERSION = "1.1.0";
const AX_REVISION = process.env.AX_REVISION
  || process.env.GITHUB_SHA
  || process.env.SOURCE_REVISION
  || "unversioned";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── A1: SQLite 영속화 ──────────────────────────────────────────

const DB_PATH = process.env.AX_DB_PATH || join(__dirname, "../db/nova-ax.db");
const DB_DIR = dirname(DB_PATH);
if (!existsSync(DB_DIR)) mkdirSync(DB_DIR, { recursive: true });

// Runtime state, audit receipts, and provider metadata must never be created
// group/world-readable. This also applies to SQLite WAL/SHM files recreated
// later in the process lifetime.
process.umask(0o077);

/**
 * DB 를 여는 첫 지점이자, 네이티브 바인딩(better-sqlite3)이 처음 dlopen 되는 지점.
 *
 * 여기서 ABI 가 안 맞으면 ERR_DLOPEN_FAILED 가 그대로 튀어나오고 프로세스가 죽는데,
 * 그 메시지만으로는 "무엇을 해야 하는지"가 드러나지 않는다. 젠탑 실측: 활성화본의
 * better_sqlite3.node 가 NODE_MODULE_VERSION 147(node 24)로 컴파일됐는데 런타임은
 * 127(node 22 toolchain)이라 부팅이 4회 실패했다. 그런데도 PM2 는 online·restarts 0
 * 으로 보고해(wait_ready 미사용) 44시간 동안 죽은 줄 몰랐다.
 *
 * 원인을 즉시 읽을 수 있는 형태로 바꾼다. 배포 경계에서 깨지는 실패라, 진단 문구
 * 하나가 몇 시간을 아낀다.
 */
function openDatabase(path: string): Database.Database {
  try {
    return new Database(path);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err?.code === "ERR_DLOPEN_FAILED" || /NODE_MODULE_VERSION/.test(String(err?.message))) {
      const wanted = /NODE_MODULE_VERSION (\d+)/.exec(String(err.message))?.[1] ?? "unknown";
      console.error(
        "[FATAL] better-sqlite3 네이티브 바인딩을 열 수 없습니다 — Node ABI 불일치.\n"
        + `  실행 중인 Node: ${process.version} (NODE_MODULE_VERSION ${process.versions.modules})\n`
        + `  모듈이 요구하는 버전: ${wanted}\n`
        + "  이 배포본의 node_modules 가 다른 Node 로 빌드됐습니다. 조치:\n"
        + "    npm rebuild better-sqlite3   또는   같은 Node 로 npm ci 재실행\n"
        + "  PM2 로 띄운다면 ecosystem 에 wait_ready: true 를 두십시오. 없으면 이 실패에도\n"
        + "  status 가 online 으로 보고돼 서비스가 죽은 것을 오래 모르게 됩니다.",
      );
    }
    throw error;
  }
}

const db = openDatabase(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
if (DB_PATH !== ":memory:") {
  for (const path of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) {
    if (existsSync(path)) chmodSync(path, 0o600);
  }
}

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
    department TEXT,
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

// CREATE TABLE IF NOT EXISTS does not evolve existing databases.
const agentColumns = new Set(
  (db.prepare("PRAGMA table_info(agents)").all() as Array<{ name: string }>).map(column => column.name)
);
if (!agentColumns.has("department")) db.exec("ALTER TABLE agents ADD COLUMN department TEXT");

const activityColumns = new Set(
  (db.prepare("PRAGMA table_info(activity_log)").all() as Array<{ name: string }>).map(column => column.name)
);
for (const [name, type] of [
  ["task_id", "TEXT"],
  ["company_id", "TEXT"],
  ["team_id", "TEXT"],
  ["receipt_id", "TEXT"],
  ["metadata_json", "TEXT DEFAULT '{}'"],
] as const) {
  if (!activityColumns.has(name)) db.exec(`ALTER TABLE activity_log ADD COLUMN ${name} ${type}`);
}

// ── 에이전트 시딩 ──

interface Agent {
  id: string; name: string; role: string; type: string;
  model: string; score: number; layer: string;
  capabilities: string[]; status: string;
  currentTask: string | null; successRate: number; totalTasks: number;
  department?: string;
}

interface ActivityLog {
  id: string; timestamp: string; agentId: string; agentName: string;
  action: string; description: string; result?: string; duration?: number;
  taskId?: string; companyId?: string; teamId?: string; receiptId?: string;
  metadata?: Record<string, unknown>;
}

const CORE_AGENTS: Agent[] = [
  { id:"claude-code", name:"Claude Code", role:"ceo", type:"native", model:"claude-opus-4-6", score:95, layer:"management", capabilities:["strategy","decision","delegation","synthesis","security"], status:"idle", currentTask:null, successRate:0.92, totalTasks:47 },
  { id:"opencode", name:"OpenCode", role:"architect", type:"orchestrated", model:"gpt-oss-120b:free", score:90, layer:"management", capabilities:["architecture","design","planning","analysis"], status:"idle", currentTask:null, successRate:0.88, totalTasks:31 },
  { id:"nvidia", name:"NVIDIA NIM", role:"analyst", type:"api", model:"llama-3.3-nemotron", score:88, layer:"information", capabilities:["reasoning","debugging","logic","optimization"], status:"idle", currentTask:null, successRate:0.85, totalTasks:22 },
  { id:"gemini", name:"Gemini", role:"designer", type:"orchestrated", model:"gemini-2.5-pro", score:85, layer:"execution", capabilities:["ui-ux","multimodal","frontend","visualization"], status:"idle", currentTask:null, successRate:0.90, totalTasks:18 },
  { id:"codex", name:"Codex", role:"developer", type:"orchestrated", model:"codex", score:83, layer:"execution", capabilities:["code-generation","algorithms","testing","automation"], status:"idle", currentTask:null, successRate:0.87, totalTasks:56 },
  { id:"mlx", name:"MLX Local", role:"developer", type:"api", model:"gemma-4-26b-a4b-it", score:82, layer:"execution", capabilities:["local-inference","korean","fast-iteration","embedding"], status:"idle", currentTask:null, successRate:0.83, totalTasks:29 },
  { id:"ollama", name:"Ollama Local", role:"routine-worker", type:"local", model:"qwen3:30b-a3b", score:72, layer:"execution", capabilities:["local-inference","free","simple-text","summarization","text-classification","formatting","repetitive-tasks"], status:"idle", currentTask:null, successRate:0.82, totalTasks:0 },
  { id:"cursor-agent", name:"Cursor Agent", role:"reviewer", type:"orchestrated", model:"cursor", score:78, layer:"quality", capabilities:["code-review","bug-detection","lsp","refactoring"], status:"idle", currentTask:null, successRate:0.91, totalTasks:34 },
  { id:"copilot", name:"GitHub Copilot", role:"researcher", type:"orchestrated", model:"claude-haiku-4.5", score:75, layer:"information", capabilities:["research","documentation","completion","discovery"], status:"idle", currentTask:null, successRate:0.80, totalTasks:15 },
  { id:"openrouter", name:"OpenRouter", role:"generalist", type:"api", model:"nemotron-3-super", score:75, layer:"information", capabilities:["general","routing","cost-efficient","fallback"], status:"idle", currentTask:null, successRate:0.78, totalTasks:12 },
  { id:"openai", name:"OpenAI", role:"generalist", type:"api", model:"gpt-5.6", score:90, layer:"information", capabilities:["reasoning","general","logic","coding"], status:"idle", currentTask:null, successRate:0.95, totalTasks:10 },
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
  // ── 독립 검증기관 + 최고 지휘관 ──
  { id:"supreme-verification-commander", name:"Supreme Verification Commander", role:"supreme-verification-commander", type:"virtual", model:"deterministic", score:0, layer:"management", capabilities:["final-approval","receipt-signing","false-report-blocking","cross-institution-command"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"inspection-authority", name:"검사기관", role:"inspection-authority", type:"virtual", model:"deterministic", score:0, layer:"quality", capabilities:["artifact-inspection","draft-detection","direct-observation"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"validation-authority", name:"검증기관", role:"validation-authority", type:"virtual", model:"deterministic", score:0, layer:"quality", capabilities:["integrity-validation","independent-attestation","hash-verification"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"measurement-authority", name:"실측기관", role:"measurement-authority", type:"virtual", model:"deterministic", score:0, layer:"quality", capabilities:["machine-measurement","freshness-check","sample-validation"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"performance-test-authority", name:"성능테스트기관", role:"performance-test-authority", type:"virtual", model:"deterministic", score:0, layer:"quality", capabilities:["test-execution-proof","exit-code-check","performance-validation"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"optimization-authority", name:"최적화기관", role:"optimization-authority", type:"virtual", model:"deterministic", score:0, layer:"quality", capabilities:["baseline-comparison","regression-gate","optimization-proof"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
  { id:"goal-achievement-authority", name:"목표달성 체크기관", role:"goal-achievement-authority", type:"virtual", model:"deterministic", score:0, layer:"quality", capabilities:["requirement-coverage","goal-evidence-linking","acceptance-gate"], status:"idle", currentTask:null, successRate:0, totalTasks:0 },
];

// Every department inferred by SmartRouter must have at least one explicit owner.
// Keep this mapping separate from display metadata so existing seed rows can be
// backfilled safely during additive migrations.
const CORE_AGENT_DEPARTMENTS: Record<string, string> = {
  "claude-code": "governance",
  opencode: "engineering",
  nvidia: "engineering",
  gemini: "engineering",
  codex: "engineering",
  mlx: "engineering",
  "cursor-agent": "quality",
  copilot: "research",
  openrouter: "engineering",
  openai: "engineering",
  "ax-research": "research",
  "ax-git": "engineering",
  "ax-discuss": "comms",
  "ax-collab": "comms",
  "ax-docs": "docs",
  "ax-security": "security",
  "hr-director": "hr",
  cfo: "finance",
  "legal-counsel": "legal",
  "marketing-lead": "marketing",
  "sales-director": "sales",
  "support-lead": "support",
  "analytics-lead": "analytics",
  "governance-officer": "governance",
  "infra-engineer": "infra",
  "autonomy-controller": "autonomy",
  "supreme-verification-commander": "governance",
  "inspection-authority": "quality",
  "validation-authority": "quality",
  "measurement-authority": "quality",
  "performance-test-authority": "quality",
  "optimization-authority": "quality",
  "goal-achievement-authority": "quality",
};

// DB에서 에이전트 로드 또는 시딩
function loadAgents(): Agent[] {
  // INSERT OR IGNORE: 기존 에이전트 유지, 신규 에이전트만 추가
  const insert = db.prepare(`INSERT OR IGNORE INTO agents (id,name,role,type,model,score,layer,capabilities,status,current_task,success_rate,total_tasks,department) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const backfillDepartment = db.prepare("UPDATE agents SET department=? WHERE id=? AND (department IS NULL OR department='')");
  const tx = db.transaction(() => {
    for (const a of CORE_AGENTS) {
      const department = CORE_AGENT_DEPARTMENTS[a.id] ?? a.department ?? null;
      insert.run(a.id, a.name, a.role, a.type, a.model, a.score, a.layer, JSON.stringify(a.capabilities), a.status, a.currentTask, a.successRate, a.totalTasks, department);
      if (department) backfillDepartment.run(department, a.id);
    }
  });
  tx();
  const rows = db.prepare("SELECT * FROM agents ORDER BY score DESC").all() as any[];
  return rows.map(r => ({
    id: r.id, name: r.name, role: r.role, type: r.type, model: r.model,
    score: r.score, layer: r.layer, capabilities: JSON.parse(r.capabilities),
    status: r.status, currentTask: r.current_task, successRate: r.success_rate, totalTasks: r.total_tasks,
    department: r.department || undefined,
  }));
}

function loadActivity(): ActivityLog[] {
  const rows = db.prepare("SELECT * FROM activity_log ORDER BY timestamp DESC LIMIT 100").all() as any[];
  return rows.map(r => ({
    id: r.id, timestamp: r.timestamp, agentId: r.agent_id, agentName: r.agent_name,
    action: r.action, description: r.description, result: r.result, duration: r.duration,
    taskId: r.task_id || undefined, companyId: r.company_id || undefined,
    teamId: r.team_id || undefined, receiptId: r.receipt_id || undefined,
    metadata: r.metadata_json ? JSON.parse(r.metadata_json) : undefined,
  })).reverse();
}

let agents = loadAgents();
let activityLog = loadActivity();

/**
 * 실패한 에이전트를 대신할 유휴 에이전트를 역량 교집합으로 고른다.
 * 고정 fallback 표는 provider 가 늘거나(openclaw) 사라질 때(mlx·gemini) 즉시 죽는다.
 * 동점이면 score 우선, 그다음 성공률 순.
 */
function pickFallbackAgent(failed: Agent): Agent | null {
  const wanted = new Set(failed.capabilities ?? []);
  const scored = agents
    .filter(candidate => candidate.id !== failed.id && candidate.status === "idle")
    .map(candidate => ({
      candidate,
      overlap: (candidate.capabilities ?? []).filter(capability => wanted.has(capability)).length,
    }))
    .filter(entry => entry.overlap > 0)
    .sort((left, right) =>
      right.overlap - left.overlap
      || right.candidate.score - left.candidate.score
      || right.candidate.successRate - left.candidate.successRate);
  return scored[0]?.candidate ?? null;
}

// DB 업데이트 헬퍼
const stmtUpdateAgent = db.prepare("UPDATE agents SET status=?, current_task=?, success_rate=?, total_tasks=?, updated_at=datetime('now') WHERE id=?");
const stmtInsertActivity = db.prepare(`
  INSERT INTO activity_log (
    id,timestamp,agent_id,agent_name,action,description,result,duration,
    task_id,company_id,team_id,receipt_id,metadata_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
`);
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
        taskId: event.taskId || event.data?.taskId || event.payload?.taskId,
        companyId: event.companyId || event.data?.companyId || event.payload?.companyId,
        teamId: event.teamId || event.data?.teamId || event.payload?.teamId,
        receiptId: event.receiptId || event.data?.receiptId || event.payload?.receiptId,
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
const mcpServer = new MCPServer({ name: "nova-ax", version: AX_SERVICE_VERSION });
const contextEngine = new ContextEngine();
const providerRuntime = new ProviderRuntime();
const securityLayer = new SecurityLayer();

// NCO 프로바이더 프록시 연결 + 환경변수 기반 자동 설정
providerRuntime.connect(ncoClient);
webSearch.autoConfigureFromEnv();

/** NCO provider 를 그대로 위임받는 에이전트 타입. 내부 virtual 에이전트와 구분한다. */
const NCO_BACKED_AGENT_TYPES = new Set(["orchestrated", "api", "local", "native", "cli"]);

/**
 * 에이전트 로스터를 NCO 프로바이더 레지스트리로 동기화한다.
 *
 * CORE_AGENTS 는 부팅 seed 일 뿐이고, 실제로 작업을 받을 수 있는 실행자 명단은 NCO 가
 * 정한다. seed 에만 존재하던 mlx·gemini·nvidia 는 NCO 에 등록이 없어 배정될 수 없고,
 * 반대로 NCO 에 등록된 openclaw 는 seed 에 없어 로스터에서 누락돼 있었다.
 * virtual 부서 에이전트(ax-*, hr-director 등)는 NCO provider 가 아니므로 건드리지 않는다.
 */
async function syncAgentRosterFromNco(): Promise<{
  registered: number; added: number; markedOffline: number; restored: number;
}> {
  const providers = await providerRuntime.listProviders();
  if (providers.length === 0) {
    return { registered: 0, added: 0, markedOffline: 0, restored: 0 };
  }
  const live = new Map(providers.map(provider => [provider.id, provider]));
  const updateProfile = db.prepare(
    "UPDATE agents SET name=?, role=?, model=?, score=?, capabilities=?, updated_at=datetime('now') WHERE id=?",
  );
  const updateStatus = db.prepare(
    "UPDATE agents SET status=?, updated_at=datetime('now') WHERE id=?",
  );
  let added = 0;
  let markedOffline = 0;
  let restored = 0;

  const tx = db.transaction(() => {
    for (const [id, provider] of live) {
      const known = agents.find(agent => agent.id === id);
      const unavailable = provider.enabled === false
        || provider.status === "offline"
        || provider.status === "disabled";
      const capabilities = JSON.stringify(provider.capabilities ?? []);
      if (!known) {
        stmtInsertAgent.run(
          id, provider.name || id, provider.role || "generalist",
          provider.type || "orchestrated", provider.model || id,
          provider.score ?? 50, "execution", capabilities,
          unavailable ? "offline" : "idle", null, 0, 0,
        );
        added++;
        continue;
      }
      updateProfile.run(
        provider.name || known.name, provider.role || known.role,
        provider.model || known.model, provider.score ?? known.score,
        capabilities, id,
      );
      // 실행 중(active)이거나 검증 반려로 격리된(review) 에이전트의 상태는 덮지 않는다.
      // provider 헬스는 분 단위로 플랩하는데, 그 플랩이 격리를 해제해 버리면 반려된
      // 실행자가 아무 조치 없이 배정 후보로 되돌아온다. 죽은 실행자만 배제하고,
      // 살아 돌아오면 다시 배정 대상으로 복귀시킨다.
      const protectedStatus = known.status === "active" || known.status === "review";
      if (unavailable && known.status !== "offline" && !protectedStatus) {
        updateStatus.run("offline", id);
        markedOffline++;
      } else if (!unavailable && known.status === "offline") {
        updateStatus.run("idle", id);
        restored++;
      }
    }
    // NCO 가 더 이상 모르는 provider 계열 에이전트는 배정 후보에서 제외한다.
    for (const agent of agents) {
      if (live.has(agent.id)) continue;
      if (!NCO_BACKED_AGENT_TYPES.has(agent.type)) continue;
      if (agent.status === "offline") continue;
      updateStatus.run("offline", agent.id);
      markedOffline++;
    }
  });
  tx();
  agents = loadAgents();
  return { registered: live.size, added, markedOffline, restored };
}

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
const orchestrationGovernance = new OrchestrationGovernance(db, {
  // Construction performs the additive schema migration. The route boundary
  // below refuses to issue receipts unless a distinct signing key is configured.
  secret: ORCHESTRATION_GOVERNANCE_SIGNING_SECRET || BRIDGE_SECRET!,
});
const providerControlGovernance = new ProviderControlGovernance(
  db,
  ORCHESTRATION_GOVERNANCE_SIGNING_SECRET
    || crypto.createHash("sha256").update("provider-control-signing-disabled").digest("hex"),
);
const verificationAuthority = new SupremeVerificationAuthority(db, {
  secret: process.env.AX_VERIFICATION_SECRET || BRIDGE_SECRET!,
  allowedRoots: [
    join(__dirname, ".."),
    ...(process.env.AX_VERIFICATION_ROOTS || "").split(":").filter(Boolean),
  ],
  autoStartRemediation: process.env.AX_REMEDIATION_AUTO_START !== "0",
  remediationMaxIterations: Number(process.env.AX_REMEDIATION_MAX_ITERATIONS || 5),
  requireActiveScope: SHOULD_LISTEN,
});
let verificationScopeTimer: NodeJS.Timeout | null = null;
let verificationDirectiveTimer: NodeJS.Timeout | null = null;
let verificationScopesReady = !SHOULD_LISTEN && !TEST_SCOPE_REGISTRY_UNREADY;
let verificationScopesLastSyncedAt: string | null = null;
let verificationScopeCoverage = {
  complete: verificationScopesReady,
  expectedActiveScopes: 0,
  registeredActiveScopes: 0,
  missingScopes: [] as string[],
  unexpectedScopes: [] as string[],
  error: null as string | null,
};
let organizationDirectory: OrganizationDirectoryEntry[] = [];
async function refreshOrganizationDirectory(ensure = false): Promise<OrganizationDirectoryEntry[]> {
  try {
    organizationDirectory = ensure
      ? await ensureKoreanUiInspectionDirectory(NCO_BASE_URL)
      : await loadOrganizationDirectory(NCO_BASE_URL);
  } catch (error) {
    if (!ensure) throw error;
    organizationDirectory = await loadOrganizationDirectory(NCO_BASE_URL);
  }
  return organizationDirectory;
}

/**
 * 조회 요청 경로에서 NCO를 기다리지 않기 위한 비차단 갱신.
 * NCO가 포화되면 디렉터리 fetch가 8초 abort 한계까지 걸리는데, 이를 요청 안에서
 * await 하면 NCO 장애가 그대로 Nova-AX API 장애로 전파된다(전 요청 8초 정체).
 * 따라서 요청은 마지막으로 알려진 스냅샷을 즉시 반환하고, 갱신은 뒤에서 1건만 돈다.
 */
let organizationDirectoryRefreshInFlight: Promise<unknown> | null = null;
function scheduleOrganizationDirectoryRefresh(ensure = false): void {
  if (organizationDirectoryRefreshInFlight) return;
  organizationDirectoryRefreshInFlight = refreshOrganizationDirectory(ensure)
    .catch(error => {
      logger.child("verification").warn(
        `Background organization directory refresh failed: ${(error as Error).message}`
      );
    })
    .finally(() => { organizationDirectoryRefreshInFlight = null; });
}
async function syncVerificationScopesFromNco(): Promise<{ synced: number; active: number }> {
  verificationScopesReady = false;
  try {
  const [orgRes, teamRes] = await Promise.all([
    fetch(`${NCO_BASE_URL}/api/organizations`, { signal: AbortSignal.timeout(NCO_DIRECTORY_TIMEOUT_MS) }).catch(() => null),
    fetch(`${NCO_BASE_URL}/api/teams`, { signal: AbortSignal.timeout(NCO_DIRECTORY_TIMEOUT_MS) }).catch(() => null)
  ]);

  if (!orgRes?.ok) throw new Error(`NCO organizations returned HTTP ${orgRes?.status}`);
  if (!teamRes?.ok) throw new Error(`NCO teams returned HTTP ${teamRes?.status}`);
  const teamPayload = await teamRes.json() as any;
  const teams = Array.isArray(teamPayload?.teams) ? teamPayload.teams : [];

  const orgPayload = await orgRes.json() as any;
  const orgs = Array.isArray(orgPayload?.organizations) ? orgPayload.organizations : [];
  if (orgs.length === 0) throw new Error("NCO organization registry is empty");
  const validId = (value: unknown): value is string =>
    typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(value);
  const organizationIds = new Set<string>();
  for (const organization of orgs) {
    if (
      !validId(organization?.id)
      || typeof organization?.name !== "string"
      || organization.name.trim().length === 0
    ) {
      throw new Error("NCO organization registry contains an invalid organization");
    }
    if (organizationIds.has(organization.id)) {
      throw new Error(`NCO organization registry contains duplicate id: ${organization.id}`);
    }
    organizationIds.add(organization.id);
  }
  const organizationActive = new Map(
    orgs.map((organization: any) => [organization.id, organization.isActive !== false])
  );

  const teamIds = new Set<string>();
  const scopes: Array<{
    companyId: string;
    teamId: string;
    teamName: string;
    active: boolean;
    source: string;
  }> = teams.map((team: any) => {
    const companyId = team.organizationId || "org_nova-ax";
    if (
      !validId(team?.id)
      || typeof team?.name !== "string"
      || team.name.trim().length === 0
    ) {
      throw new Error("NCO team registry contains an invalid team");
    }
    if (teamIds.has(team.id)) {
      throw new Error(`NCO team registry contains duplicate id: ${team.id}`);
    }
    if (!organizationIds.has(companyId)) {
      throw new Error(`NCO team ${team.id} references an unknown organization: ${companyId}`);
    }
    teamIds.add(team.id);
    return {
      companyId,
      teamId: team.id,
      teamName: team.name,
      active:
        team.isActive !== false
        && organizationActive.get(companyId) === true,
      source: "nco",
    };
  });

  for (const org of orgs) {
    if (org.isActive !== false) {
      scopes.push({
        companyId: org.id,
        teamId: COMPANY_SCOPE_TEAM_ID,
        teamName: org.name,
        active: org.isActive !== false,
        source: "nco"
      });
    }
  }

  const outcome = verificationAuthority.syncScopes(scopes);
  verificationScopeCoverage = {
    ...verificationAuthority.getScopeRegistryCoverage(
      scopes
        .filter(scope => scope.active)
        .map(scope => ({ companyId: scope.companyId, teamId: scope.teamId }))
    ),
    error: null,
  };
  verificationScopesReady = verificationScopeCoverage.complete
    && outcome.active === verificationScopeCoverage.expectedActiveScopes;
  if (!verificationScopesReady) {
    throw new Error(
      `verification scope registry incomplete: expected=${
        verificationScopeCoverage.expectedActiveScopes
      }, registered=${verificationScopeCoverage.registeredActiveScopes}, missing=${
        verificationScopeCoverage.missingScopes.join(",") || "none"
      }, unexpected=${verificationScopeCoverage.unexpectedScopes.join(",") || "none"}`
    );
  }
  verificationScopesLastSyncedAt = new Date().toISOString();
  return outcome;
  } catch (error) {
    verificationScopeCoverage = {
      ...verificationScopeCoverage,
      complete: false,
      error: error instanceof Error ? error.message : String(error),
    };
    throw error;
  }
}
const infraEngine = new InfraEngine(db);
const autonomyEngine = new AutonomyEngine(db);
const recoveryEngine = new SubagentRecoveryEngine(db, ncoClient);
const commsEngine = new CommsEngine(db);
if (SHOULD_LISTEN) {
  try { dbMaintenance.startAutoMaintenance(6 * 3600_000); } catch (e) { console.warn("[WARN] DB maintenance scheduler failed to start:", e); }

  // Curator 자동 큐레이션 시작
  try { curator.startAutoTick(300000); } catch (e) { console.warn("[WARN] Curator auto-tick failed to start:", e); }
}

// ── Server ─────────────────────────────────────────────────────

const app = Fastify({ logger: false });
// A successful service-to-service HMAC is remembered only for this request.
// Bearer/local access remains useful for ordinary APIs but cannot impersonate NCO authority.
const ncoAuthenticatedRequests = new WeakSet<object>();
let runtimeTimersStopped = false;
function stopRuntimeTimers(): void {
  if (runtimeTimersStopped) return;
  runtimeTimersStopped = true;
  curator.stop();
  lsp.stopAll();
  authBridge.stop();
  stateSync.stop();
  dbMaintenance.stop();
  autonomyEngine.stop();
  recoveryEngine.stop();
  if (verificationScopeTimer) {
    clearInterval(verificationScopeTimer);
    verificationScopeTimer = null;
  }
  if (verificationDirectiveTimer) {
    clearInterval(verificationDirectiveTimer);
    verificationDirectiveTimer = null;
  }
}
app.addHook("onClose", async () => {
  stopRuntimeTimers();
});

// ── CORS ──
app.addHook("onRequest", async (req, reply) => {
  const origin = req.headers.origin;
  const configuredOrigins = (process.env.AX_CORS_ORIGINS || "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);
  const allowed = new Set([
    `http://localhost:${AX_PORT}`,
    `http://127.0.0.1:${AX_PORT}`,
    `http://${AX_HOST}:${AX_PORT}`,
    "http://localhost:3000",
    ...configuredOrigins,
  ]);
  if (origin && allowed.has(origin)) reply.header("Access-Control-Allow-Origin", origin);
  reply.header("Vary", "Origin");
  reply.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  reply.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-NCO-Signature, X-NCO-Timestamp, X-NCO-Nonce");
  if (req.method === "OPTIONS") { reply.status(204).send(); return; }
});

// ── Rate Limiting (IP당 분당 100회) ──
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = Number(process.env.AX_RATE_LIMIT || 100);
if (!Number.isInteger(RATE_LIMIT) || RATE_LIMIT < 1) {
  throw new Error("AX_RATE_LIMIT must be a positive integer");
}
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
// HMAC 검증은 JSON body 파싱 뒤에 수행해야 송신자가 서명한 body와 동일한 payload를 사용한다.
app.addHook("preValidation", async (req, reply) => {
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
  const publicPaths = ["/", "/health", "/api/health", "/api/capabilities", "/api/stream", "/api/statusline", "/api/sync/state", "/metrics", "/api/logs", "/api/logs/stats", "/api/metrics", "/api/db/stats"];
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
    if (result.valid) {
      if (HAS_DEDICATED_NCO_AUTHORITY_SECRET) ncoAuthenticatedRequests.add(req);
      return;
    }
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

type MutationBodyRequirement = {
  strings?: readonly string[];
  numbers?: readonly string[];
  arrays?: readonly string[];
};

// Fail at the HTTP boundary instead of leaking TypeError/SQLite constraint
// failures as 5xx responses. Keys use Fastify's route template, so dynamic
// IDs remain covered without duplicating path parsing logic.
const MUTATION_BODY_REQUIREMENTS: Record<string, MutationBodyRequirement> = {
  "/api/activity": { strings: ["agentId", "agentName", "action", "description"] },
  "/api/agents/create-expert": { strings: ["domain"] },
  "/api/engines/flows": { strings: ["name"] },
  "/api/engines/rag/ingest": { strings: ["source", "content"] },
  "/api/sync/push": { arrays: ["events"] },
  "/api/engines/channels/create": { strings: ["type"] },
  "/api/engines/channels/send": { strings: ["channelId", "target", "message"] },
  "/api/engines/channels/broadcast": { strings: ["message"] },
  "/api/engines/voice/tts": { strings: ["text"] },
  "/api/engines/media/image": { strings: ["prompt"] },
  "/api/engines/media/video": { strings: ["prompt"] },
  "/api/engines/plugins/register": {
    strings: ["id", "name", "version", "description", "type"],
    arrays: ["capabilities"],
  },
  "/api/engines/skills/execute": { strings: ["skillId", "query"] },
  "/api/engines/skills/match": { strings: ["query"] },
  "/api/engines/memory/store": { strings: ["content"] },
  "/api/engines/memory/recall-embedding": { strings: ["query"] },
  "/api/engines/router/penalize": { strings: ["agentId"] },
  "/api/engines/router/reward": { strings: ["agentId"] },
  "/api/engines/router/select-by-task": { strings: ["text"] },
  "/api/engines/memory/embed-async": { strings: ["id", "content"] },
  "/api/engines/observability/track-error": { strings: ["agentId", "service", "description"] },
  "/api/engines/observability/track-success": { strings: ["agentId"] },
  "/api/engines/context/create": { strings: ["sessionId"] },
  "/api/engines/context/add": { strings: ["sessionId", "role", "content"] },
  "/api/engines/security-layer/evaluate": { strings: ["action", "actor"] },
  "/api/engines/hr/register": { strings: ["agentId", "name", "role", "department"] },
  "/api/engines/hr/review": {
    strings: ["agentId", "reviewer", "period"],
    numbers: ["score"],
  },
  "/api/engines/finance/cost": {
    strings: ["agentId", "model"],
    numbers: ["tokensInput", "tokensOutput", "costUsd"],
  },
  "/api/engines/finance/budget": {
    strings: ["department", "period"],
    numbers: ["allocated"],
  },
  "/api/engines/legal/check": { strings: ["type", "target", "checkedBy"] },
  "/api/engines/marketing/campaign": { strings: ["name", "type", "channel"] },
  "/api/engines/sales/lead": { strings: ["name", "source"] },
  "/api/engines/sales/deal": {
    strings: ["leadId", "title", "owner"],
    numbers: ["value"],
  },
  "/api/engines/support/ticket": { strings: ["subject", "description", "priority"] },
  "/api/engines/analytics/metric": {
    strings: ["name", "unit"],
    numbers: ["value"],
  },
  "/api/engines/governance/policy": {
    strings: ["name", "category"],
    arrays: ["rules"],
  },
  "/api/governance/orchestrations/decisions": {
    strings: [
      "idempotencyKey",
      "runId",
      "taskId",
      "capabilityProfileId",
      "profileHash",
      "operation",
    ],
  },
  "/api/governance/orchestrations/:runId/events": {
    strings: ["idempotencyKey", "taskId", "profileHash", "eventType", "source"],
  },
  "/api/governance/provider-assignments/reconcile": {
    strings: ["scopeType", "scopeId"],
  },
  "/api/provider-control/approvals": {
    strings: [
      "idempotencyKey",
      "runId",
      "taskId",
      "capabilityProfileId",
      "profileHash",
      "action",
      "providerId",
      "policyHash",
    ],
  },
  "/api/verification/loops": { strings: ["runId"] },
  "/api/engines/infra/incident": { strings: ["service", "severity", "description"] },
  "/api/engines/autonomy/goal": {
    strings: ["title", "description"],
    numbers: ["priority"],
  },
  "/api/engines/comms/announcements": { strings: ["title", "content", "author"] },
  "/api/engines/comms/announcements/:id/read": { strings: ["agentId"] },
  "/api/engines/comms/broadcast": { strings: ["message", "author"] },
  "/api/engines/comms/meetings": { strings: ["title", "organizer", "scheduledAt"] },
  "/api/engines/comms/meetings/:id/participant": { strings: ["agentId"] },
  "/api/engines/comms/newsletters": { strings: ["title", "content", "author"] },
  "/api/engines/comms/notify": { strings: ["targetAgentId", "message", "fromAgent"] },
};

app.addHook("preValidation", async (req, reply) => {
  if (req.method !== "POST") return;
  const routeUrl = req.routeOptions.url;
  if (!routeUrl) return;
  const requirement = MUTATION_BODY_REQUIREMENTS[routeUrl];
  if (!requirement) return;

  const body = req.body;
  const objectBody = body && typeof body === "object" && !Array.isArray(body)
    ? body as Record<string, unknown>
    : {};
  const invalidFields = [
    ...(requirement.strings || []).filter(field =>
      typeof objectBody[field] !== "string" || (objectBody[field] as string).trim().length === 0
    ),
    ...(requirement.numbers || []).filter(field =>
      typeof objectBody[field] !== "number" || !Number.isFinite(objectBody[field] as number)
    ),
    ...(requirement.arrays || []).filter(field => !Array.isArray(objectBody[field])),
  ];
  if (invalidFields.length > 0) {
    return reply.status(400).send({
      ok: false,
      error: "Invalid request body",
      invalidFields: [...new Set(invalidFields)],
    });
  }
});

await app.register(fastifyStatic, { root: join(__dirname, "dashboard/public"), prefix: "/" });

// ── SSE ──
const sseClients = new Set<any>();

app.get("/api/stream", (req, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  // Flush an initial SSE comment so clients observe a connected stream even
  // when no application event is currently being broadcast.
  reply.raw.write(": connected\n\n");
  sseClients.add(reply.raw);
  req.raw.on("close", () => sseClients.delete(reply.raw));
});

function broadcast(event: string, data: unknown) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of sseClients) { try { c.write(msg); } catch {} }
}

const isVerifiedCompletion = (log: ActivityLog) => log.action === "task_complete" && Boolean(log.receiptId);

function persistActivity(log: ActivityLog): void {
  activityLog.push(log);
  if (activityLog.length > 500) activityLog = activityLog.slice(-500);
  stmtInsertActivity.run(
    log.id, log.timestamp, log.agentId, log.agentName, log.action, log.description,
    log.result || null, log.duration || null, log.taskId || null, log.companyId || null,
    log.teamId || null, log.receiptId || null, JSON.stringify(log.metadata || {})
  );
}

function addActivity(log: ActivityLog): { accepted: boolean; id: string; reason?: string } {
  log.id = log.id || crypto.randomUUID();
  log.timestamp = log.timestamp || new Date().toISOString();

  const invalidReceiptActionReason = receiptActionRejectionReason(log.action, log.receiptId);
  if (invalidReceiptActionReason) {
    const quarantined: ActivityLog = {
      ...log,
      action: "verification_rejected",
      result: invalidReceiptActionReason,
      metadata: { ...(log.metadata || {}), originalAction: log.action, quarantined: true },
    };
    persistActivity(quarantined);
    broadcast("verification_rejected", quarantined);
    return { accepted: false, id: log.id, reason: invalidReceiptActionReason };
  }

    if (COMPLETION_ACTIONS.has(log.action)) {
      const missing = [
        !log.taskId ? "taskId" : "",
        !log.companyId ? "companyId" : "",
        !log.teamId ? "teamId" : "",
        !log.receiptId ? "receiptId" : "",
      ].filter(Boolean);
      let reason = !verificationScopesReady
        ? "verification scope registry is not ready"
        : missing.length > 0
          ? `verified completion requires ${missing.join(", ")}`
          : "";
      if (!reason && db.prepare("SELECT 1 FROM activity_log WHERE id=?").get(log.id)) {
        reason = "activity event already exists";
      }
      if (!reason) {
        const uiInspectionReceiptId =
          typeof log.metadata?.uiInspectionReceiptId === "string"
            ? log.metadata.uiInspectionReceiptId
            : undefined;
        const consumed = verificationAuthority.consumeCompletionReceipts({
          receiptId: log.receiptId!,
          taskId: log.taskId!,
          companyId: log.companyId!,
          teamId: log.teamId!,
          actorId: log.agentId,
          eventId: log.id,
          uiInspectionReceiptId,
        });
        if (!consumed.accepted) {
          reason = consumed.reason || "verification receipt rejected";
        } else {
          log.metadata = {
            ...(log.metadata || {}),
            verificationRunId: consumed.runId,
            uiInspectionRequired: consumed.uiInspectionRequired,
            ...(consumed.uiInspectionRunId
              ? { uiInspectionRunId: consumed.uiInspectionRunId }
              : {}),
          };
        }
      }

      if (reason) {
      verificationAuthority.recordRejectedCompletion({
        receiptId: log.receiptId, taskId: log.taskId || "missing",
        companyId: log.companyId || "missing", teamId: log.teamId || "missing",
        actorId: log.agentId || "missing", eventId: log.id, reason,
      });
    }
    if (reason) {
      const quarantined: ActivityLog = {
        ...log,
        action: "verification_rejected",
        result: reason,
        metadata: { ...(log.metadata || {}), originalAction: log.action, quarantined: true },
      };
      persistActivity(quarantined);
      const rejectedAgent = agents.find(a => a.id === log.agentId);
      if (rejectedAgent) {
        rejectedAgent.status = "review";
        rejectedAgent.currentTask = `[검증 반려] ${log.description}`;
        stmtUpdateAgent.run(
          rejectedAgent.status, rejectedAgent.currentTask,
          rejectedAgent.successRate, rejectedAgent.totalTasks, rejectedAgent.id
        );
      }
      broadcast("verification_rejected", quarantined);
      return { accepted: false, id: log.id, reason };
    }
    // Every accepted completion is normalized to the one score-bearing action.
    log.action = "task_complete";
  }

  persistActivity(log);
  // 에이전트 상태 업데이트
  const agent = agents.find(a => a.id === log.agentId);
  if (agent) {
    if (log.action === "task_start") { agent.status = "active"; agent.currentTask = log.description; }
    else if (log.action === "task_complete") {
      agent.status = "idle"; agent.currentTask = null; agent.totalTasks++;
      // S1: 자동 스킬 생성 (Curator)
      curator.createSkill(log.agentId, log.description, log.result || "completed");
      // Only consumed verification receipts can increase completion metrics.
      const completed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_complete" && l.receiptId).length;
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
      const completed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_complete" && l.receiptId).length;
      const failed = activityLog.filter(l => l.agentId === agent.id && l.action === "task_fail").length;
      const total = completed + failed;
      if (total > 0) {
        agent.successRate = completed / total;
        agent.score = Math.round(agent.score * 0.9 + Math.min(99, Math.round(agent.successRate * 100)) * 0.1);
      }
      // S4: 자동 재시도 — 역량이 겹치는 유휴 에이전트로 동적 재배정.
      // 과거의 고정 fallback 표는 mlx·gemini·nvidia·openrouter 처럼 NCO 에 등록조차
      // 없는 id 를 가리켜 대부분의 실패에서 재배정이 아예 일어나지 않았다.
      const fallbackAgent = pickFallbackAgent(agent);
      if (fallbackAgent) {
        addActivity({
          id: crypto.randomUUID(), timestamp: new Date().toISOString(),
          agentId: "claude-code", agentName: "Claude Code",
          action: "decision",
          description: `자동 복구: ${log.agentName} 실패 → ${fallbackAgent.name}에 재배정`,
        });
        addActivity({
          id: crypto.randomUUID(), timestamp: new Date().toISOString(),
          agentId: fallbackAgent.id, agentName: fallbackAgent.name,
          action: "task_start",
          description: `[재시도] ${log.description}`,
        });
      }
    }
    stmtUpdateAgent.run(agent.status, agent.currentTask, agent.successRate, agent.totalTasks, agent.id);
  }
  broadcast("activity", log);
  return { accepted: true, id: log.id };
}

// ── API Endpoints ──

function verifiedAgentViews(): Array<Agent & { capabilityScore: number; verifiedScore: number }> {
  const rows = db.prepare(`
    SELECT v.actor_id actorId, COUNT(*) attempts,
      SUM(CASE WHEN v.status='approved' THEN 1 ELSE 0 END) approved,
      COUNT(c.id) verifiedCompletions
    FROM verification_runs v
    LEFT JOIN verification_receipts r ON r.run_id=v.id
    LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
    GROUP BY v.actor_id
  `).all() as any[];
  const byActor = new Map(rows.map(row => [row.actorId, row]));
  return agents.map(agent => {
    const evidence = byActor.get(agent.id);
    const verifiedScore = evidence?.attempts
      ? Math.round((Number(evidence.verifiedCompletions || 0) / Number(evidence.attempts)) * 100)
      : 0;
    return {
      ...agent,
      capabilityScore: agent.score,
      score: verifiedScore,
      verifiedScore,
      successRate: verifiedScore / 100,
      totalTasks: Number(evidence?.verifiedCompletions || 0),
    };
  });
}

// 작업 내역을 활동 로그에서 구조화
function buildWorkHistory() {
  const tasks: Record<string, { id: string; title: string; agent: string; agentName: string; status: string; startedAt?: string; completedAt?: string; duration?: number; result?: string }> = {};

  for (const log of activityLog) {
    const key = log.taskId || `${log.agentId}_${log.description.slice(0, 40)}`;
    if (log.action === "task_start") {
      tasks[key] = { id: log.id, title: log.description, agent: log.agentId, agentName: log.agentName, status: "running", startedAt: log.timestamp };
    } else if (log.action === "task_complete" && log.receiptId) {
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

app.get("/api/dashboard", async () => {
  if (organizationDirectory.length === 0) {
    // NCO 왕복을 요청 안에서 기다리지 않는다 — 대시보드는 즉시 응답하고 갱신은 뒤에서 돈다.
    scheduleOrganizationDirectoryRefresh(false);
  }
  return {
    agents: verifiedAgentViews(),
    organizations: organizationDirectory,
    recentActivity: activityLog.slice(-100),
    workHistory: buildWorkHistory(),
    kanban: buildKanban(),
    verification: verificationAuthority.getOversight({ limit: 10 }),
    recovery: recoveryEngine.getStatus(),
    metrics: {
      totalTasksToday: activityLog.filter(l => l.action === "task_start" || isVerifiedCompletion(l)).length,
      completedToday: activityLog.filter(isVerifiedCompletion).length,
      failedToday: activityLog.filter(l => l.action === "task_fail").length,
      decisions: activityLog.filter(l => l.action === "decision").length,
      discussions: activityLog.filter(l => l.action === "discussion").length,
      activeAgents: agents.filter(a => a.status === "active").length,
      uptime: Date.now() - startTime,
    },
  };
});

app.get("/api/organization-directory", async () => {
  try {
    return { organizations: await refreshOrganizationDirectory(false), stale: false };
  } catch (error) {
    // NCO 포화 시에도 마지막 스냅샷을 돌려주되, 신선하지 않음을 명시한다.
    return {
      organizations: organizationDirectory,
      stale: true,
      error: (error as Error).message,
    };
  }
});
app.post("/api/organization-directory/sync", async () => {
  const organizations = await refreshOrganizationDirectory(true);
  const scopes = await syncVerificationScopesFromNco();
  return { organizations, scopes };
});

app.get("/api/agents", async () => verifiedAgentViews());
app.get("/api/agents/:id", async (req, reply) => {
  const { id } = req.params as { id: string };
  const agent = verifiedAgentViews().find(a => a.id === id);
  if (!agent) return reply.status(404).send({ error: "Agent not found" });
  return agent;
});

app.get("/api/activity", async (req) => {
  const { limit = 50, agent, action } = req.query as any;
  let logs = activityLog;
  if (agent) logs = logs.filter(l => l.agentId === agent);
  if (action) logs = logs.filter(l => l.action === action);
  return logs.slice(-Number(limit));
});

app.post("/api/activity", async (req, reply) => {
  const log = req.body as ActivityLog;
  if (!log || [log.agentId, log.agentName, log.action, log.description].some(
    value => typeof value !== "string" || value.trim().length === 0
  )) {
    reply.status(400);
    return { ok: false, error: "agentId, agentName, action, and description are required" };
  }
  const outcome = addActivity(log);
  if (!outcome.accepted) {
    reply.status(409);
    return { ok: false, id: outcome.id, status: "verification_rejected", error: outcome.reason };
  }
  return { ok: true, id: outcome.id, status: log.action };
});

app.post("/api/agents/create-expert", async (req, reply) => {
  const { domain, expertise } = req.body as any;
  // 입력 검증: domain은 영문/한글/숫자/공백만 허용 (경로 조작 방지)
  if (!domain || typeof domain !== "string" || domain.length > 50 || !/^[a-zA-Z0-9가-힣\s-]+$/.test(domain)) {
    reply.status(400).send({ error: "Invalid domain name (alphanumeric, Korean, spaces, hyphens only, max 50 chars)" });
    return;
  }
  if (expertise !== undefined && (
    !Array.isArray(expertise)
    || expertise.some(item => typeof item !== "string" || item.trim().length === 0)
  )) {
    return reply.status(400).send({ error: "expertise must be an array of non-empty strings" });
  }
  const id = `ax-expert-${domain.toLowerCase().replace(/\s+/g, "-")}`;
  if (agents.some(existing => existing.id === id)) {
    return reply.status(409).send({ error: "Expert already exists", id });
  }
  const agent: Agent = {
    id, name: `${domain} Expert`, role: "domain-expert", type: "dynamic",
    model: "mlx", score: 80, layer: "information",
    capabilities: expertise || [domain.toLowerCase()],
    status: "idle", currentTask: null, successRate: 0, totalTasks: 0,
  };
  stmtInsertAgent.run(id, agent.name, agent.role, agent.type, agent.model, agent.score, agent.layer, JSON.stringify(agent.capabilities), "idle", null, 0, 0);
  agents.push(agent);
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
  verifiedAgentViews().filter(a => a.totalTasks > 0).sort((a, b) => b.verifiedScore - a.verifiedScore)
);

app.get("/api/report", async () => ({
  generatedAt: new Date().toISOString(),
  summary: { totalAgents: agents.length, totalActivity: activityLog.length, dbSize: existsSync(join(DB_DIR, "nova-ax.db")) ? "OK" : "MISSING", recoveryCases: recoveryEngine.getStatus().total_cases },
  leaderboard: verifiedAgentViews().filter(a => a.totalTasks > 0).sort((a, b) => b.verifiedScore - a.verifiedScore).slice(0, 5),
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
  const completed = activityLog.filter(l => isVerifiedCompletion(l) && l.timestamp >= sessionStart).length;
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
  const agentDetails = verifiedAgentViews().map(a => {
    const lastActivity = activityLog.filter(l => l.agentId === a.id).slice(-1)[0];
    return {
      id: a.id, name: a.name, role: a.role, layer: a.layer,
      status: a.status, score: a.verifiedScore, capabilityScore: a.capabilityScore,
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
app.post("/api/engines/voice/tts", async (req, reply) => {
  const { text, voice, model } = req.body as any;
  if (voiceEngine.listProviders().tts.length === 0) {
    reply.status(503);
    return { ok: false, error: "TTS provider is not configured" };
  }
  try {
    const r = await voiceEngine.synthesize({ text, voice, model });
    return { ok: true, format: r.format, provider: r.provider, size: (r.audioBuffer as ArrayBuffer).byteLength };
  } catch {
    reply.status(502);
    return { ok: false, error: "TTS provider request failed" };
  }
});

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

/**
 * 게이지를 현재 상태로 갱신한다.
 *
 * 예전에는 이 갱신이 /metrics 핸들러 안에만 있어서 /api/metrics 는 아무도 갱신하지
 * 않은 값을 그대로 돌려줬다. 결과적으로 /api/health 는 에이전트 33개를 말하는데
 * /api/metrics 는 0을 말하는 상태가 됐다(kangNote 교차검증에서 확인). 두 표면이
 * 같은 사실을 말하도록 갱신을 공유한다.
 */
async function refreshSystemMetrics(): Promise<void> {
  const dbSizeBytes = await import("fs").then(fs => {
    // DB_PATH 를 쓴다. 예전의 join(__dirname, "../db/nova-ax.db") 는 AX_DB_PATH 를
    // 무시해서, 파일이 없으면 조용히 0 을 보고하고(kangNote) 저장소에 옛 사본이
    // 남아 있으면 살아있는 DB 가 아닌 그 사본의 크기를 보고했다(macStudio 실측:
    // 334,487,552 B 보고 vs 실제 128,901,120 B). 0 보다 틀린 값이 더 위험하다.
    try { return fs.statSync(DB_PATH).size; } catch { return 0; }
  });
  metricsEngine.updateSystemMetrics({
    agents: agents.length,
    activeAgents: agents.filter(a => a.status === "active").length,
    engines: 25,
    completedTasks: activityLog.filter(isVerifiedCompletion).length,
    failedTasks: activityLog.filter(l => l.action === "task_fail").length,
    memoryEntries: memorySystem.getStats().totalMemories,
    skills: skillsFramework.getStats().total,
    activePlugins: pluginSystem.getStats().active,
    connectedChannels: channelGateway.getStats().connected,
    ncoSyncTotal: stateSync.getState().totalSynced,
    securityBlocked: securityLayer.getStats().blockedActions,
    dbSizeBytes,
  });
}

app.get("/metrics", async (_req, reply) => {
  await refreshSystemMetrics();
  reply.header("Content-Type", "text/plain; version=0.0.4");
  return metricsEngine.toPrometheus();
});
app.get("/api/metrics", async () => {
  await refreshSystemMetrics();
  return metricsEngine.toJSON();
});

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

// Health must stay a bounded liveness/readiness summary. Full verification
// ledgers are available from /api/verification/oversight and can grow without
// bound as runs, loops, actions, and directives accumulate.
app.get("/api/health", async () => {
  const verification = verificationAuthority.getOversight();
  return {
    status: "ready",
    healthy: true,
    service: "nova-ax",
    version: AX_SERVICE_VERSION,
    revision: AX_REVISION,
    agents: agents.length,
    db: "sqlite",
    uptime: Date.now() - startTime,
    ncoSync: stateSync.getState(),
    engines: {
      curator: curator.getStats(),
      rag: rag.getStats(),
      flows: flowEngine.getAll().length,
      mcp: mcpClient.listServers().length,
      cache: promptCache.getMetrics(),
      tools: toolRegistry.listAll().length,
      channels: channelGateway.getStats(),
      webSearch: webSearch.getStats(),
      voice: voiceEngine.getStats(),
      media: mediaEngine.getStats(),
      plugins: pluginSystem.getStats(),
      skills: skillsFramework.getStats(),
      memory: memorySystem.getStats(),
      mcpServer: mcpServer.getStats(),
      context: contextEngine.getStats(),
      providers: providerRuntime.getStats(),
      securityLayer: securityLayer.getStats(),
      verification: {
        commander: verification.commander,
        topPriority: verification.topPriority,
        policy: verification.policy,
        totals: verification.totals,
        runtime: {
          scopeRegistryReady: verificationScopesReady,
          scopeRegistryLastSyncedAt: verificationScopesLastSyncedAt,
          scopeRegistryCoverage: verificationScopeCoverage,
          enforcementActive: verificationScopesReady
            && verificationScopeCoverage.complete,
        },
        enforcement: verification.enforcement,
      },
      recovery: recoveryEngine.getStatus(),
    },
  };
});

/**
 * /health 별칭.
 *
 * NCO 를 비롯한 플릿의 다른 서비스는 /health 에 헬스를 둔다. 외부 모니터가
 * 관례대로 /health 를 때리면 404 를 받고 서비스가 죽은 것으로 오인한다
 * (kangNote 실측). 같은 본문을 돌려주는 얇은 별칭으로 맞춘다.
 */
app.get("/health", async (req, reply) => {
  const response = await app.inject({ method: "GET", url: "/api/health" });
  reply.status(response.statusCode);
  return response.json();
});

/**
 * 엔진 요약. /api/health 의 engines 블록과 같은 내용을 독립 경로로도 준다 —
 * ax_engines_* MCP 도구가 있어 이 경로를 기대하기 쉬운데 404 였다.
 */
app.get("/api/engines", async () => {
  const health = await app.inject({ method: "GET", url: "/api/health" });
  return { engines: health.json().engines };
});

app.get("/api/capabilities", async () => ({
  service: "nova-ax",
  protocol: "nova-suite-service/v1",
  capabilities: ["governance-receipt-v1", "signed-preauthorization-v1"],
}));

function providerControlSigningReady(reply: any): boolean {
  if (HAS_DEDICATED_GOVERNANCE_SIGNING_SECRET) return true;
  reply.status(503).send({
    error: "A dedicated governance receipt signing secret is required",
    code: "GOVERNANCE_SIGNING_SECRET_REQUIRED",
  });
  return false;
}

function providerAuthorityReady(reply: any): boolean {
  if (!providerControlSigningReady(reply)) return false;
  if (HAS_DEDICATED_NCO_AUTHORITY_SECRET) return true;
  reply.status(503).send({
    error: "A dedicated AX_NCO_SECRET is required for NCO provider authority",
    code: "NCO_AUTHORITY_SECRET_REQUIRED",
  });
  return false;
}

function providerFacadeResponse(body: unknown, governanceEvidence: Record<string, unknown>) {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    return { ...(body as Record<string, unknown>), governanceEvidence };
  }
  return { result: body, governanceEvidence };
}

function providerControlRouteError(error: unknown, reply: any) {
  if (error instanceof ProviderControlError) {
    return reply.status(error.statusCode).send({ error: error.message, code: error.code });
  }
  if (error instanceof NCORequestError) {
    const body = error.body && typeof error.body === "object"
      ? error.body
      : { error: "nco_provider_assignment_request_failed", detail: error.body };
    return reply.status(error.status).send(body);
  }
  throw error;
}

function providerScope(params: unknown): { scopeType: ProviderAssignmentScope; scopeId: string } {
  const values = params as { scopeType?: unknown; scopeId?: unknown };
  return providerControlGovernance.validateScope(values.scopeType, values.scopeId);
}

function taskCapabilitiesFromQuery(query: unknown): string[] {
  const values = query && typeof query === "object" ? query as Record<string, unknown> : {};
  return providerControlGovernance.validateTaskCapabilities(
    values.taskCapability ?? values.taskCapabilities,
  );
}

function assignmentEvidence(
  operation: ProviderAssignmentEvidenceOperation,
  scopeType: ProviderAssignmentScope,
  scopeId: string,
  ncoStatus: number,
  responseBody: unknown,
  requestBody?: unknown,
) {
  return providerControlGovernance.recordAssignmentEvidence({
    operation,
    scopeType,
    scopeId,
    ncoStatus,
    requestBody,
    responseBody,
  });
}

// NCO owns the provider registry snapshot. Nova-AX validates and signs the
// exact secretless snapshot without deriving provider state or selecting a provider.
app.get("/api/provider-control", async (_req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const snapshot = providerControlGovernance.validateSnapshot(await ncoClient.providerControl());
    providerControlGovernance.recordSnapshotEvidence(snapshot);
    return snapshot;
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.get("/api/provider-control/evidence", async (req, reply) => {
  try {
    const revision = (req.query as { revision?: string }).revision;
    const evidence = providerControlGovernance.getSnapshotEvidence(revision);
    if (!evidence) {
      return reply.status(404).send({ error: "provider_control_evidence_not_found" });
    }
    return evidence;
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.get("/api/governance/provider-assignments/:scopeType/:scopeId/policy", async (req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const scope = providerScope(req.params);
    const body = await ncoClient.providerPolicy(scope.scopeType, scope.scopeId);
    const evidence = assignmentEvidence(
      "policy_read", scope.scopeType, scope.scopeId, 200, body,
    );
    return providerFacadeResponse(body, evidence);
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.get("/api/governance/provider-assignments/:scopeType/:scopeId/policy/effective", async (req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const scope = providerScope(req.params);
    const taskCapabilities = taskCapabilitiesFromQuery(req.query);
    const body = await ncoClient.providerPolicyEffective(
      scope.scopeType,
      scope.scopeId,
      taskCapabilities,
    );
    const evidence = assignmentEvidence(
      "policy_read",
      scope.scopeType,
      scope.scopeId,
      200,
      body,
      { taskCapabilities },
    );
    return providerFacadeResponse(body, evidence);
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.put("/api/governance/provider-assignments/:scopeType/:scopeId/policy", async (req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const scope = providerScope(req.params);
    const policy = providerControlGovernance.validatePolicyInput(req.body);
    const body = await ncoClient.updateProviderPolicy(
      scope.scopeType,
      scope.scopeId,
      policy as Record<string, unknown>,
    );
    const evidence = assignmentEvidence(
      "policy_update", scope.scopeType, scope.scopeId, 200, body, policy,
    );
    return providerFacadeResponse(body, evidence);
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.get("/api/governance/provider-assignments/:scopeType/:scopeId/assignment", async (req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const scope = providerScope(req.params);
    const query = req.query as { refresh?: string };
    if (query.refresh !== undefined && query.refresh !== "0" && query.refresh !== "1") {
      throw new ProviderControlError("refresh must be 0 or 1", "INVALID_REFRESH", 400);
    }
    const taskCapabilities = taskCapabilitiesFromQuery(query);
    const refresh = query.refresh === "1";
    const result = await ncoClient.providerAssignment(scope.scopeType, scope.scopeId, {
      refresh,
      taskCapabilities,
    });
    const evidence = assignmentEvidence(
      "assignment_read",
      scope.scopeType,
      scope.scopeId,
      result.status,
      result.body,
      { refresh, taskCapabilities },
    );
    return reply.status(result.status).send(providerFacadeResponse(result.body, evidence));
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.post("/api/governance/provider-assignments/reconcile", async (req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const normalizedRequest = providerControlGovernance.validateReconcileInput(req.body);
    const result = await ncoClient.reconcileProviderAssignment(normalizedRequest);
    const evidence = assignmentEvidence(
      "assignment_reconcile",
      normalizedRequest.scopeType,
      normalizedRequest.scopeId,
      result.status,
      result.body,
      normalizedRequest,
    );
    return reply.status(result.status).send(providerFacadeResponse(result.body, evidence));
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.get("/api/governance/provider-assignments/:scopeType/:scopeId/evidence", async (req, reply) => {
  try {
    const scope = providerScope(req.params);
    return {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      evidence: providerControlGovernance.getAssignmentEvidence(scope.scopeType, scope.scopeId),
    };
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.get("/api/governance/provider-assignments/receipts/:assignmentId", async (req, reply) => {
  try {
    if (!providerAuthorityReady(reply)) return;
    const assignmentId = (req.params as { assignmentId: string }).assignmentId;
    const body = await ncoClient.providerAssignmentDetail(assignmentId);
    const assignment = body && typeof body === "object"
      ? (body as Record<string, any>).assignment
      : null;
    const scope = providerControlGovernance.validateScope(
      assignment?.scopeType,
      assignment?.scopeId,
    );
    const evidence = assignmentEvidence(
      "assignment_events_read", scope.scopeType, scope.scopeId, 200, body, { assignmentId },
    );
    return providerFacadeResponse(body, evidence);
  } catch (error) {
    return providerControlRouteError(error, reply);
  }
});

app.post("/api/provider-control/approvals", async (req, reply) => {
  try {
    if (!providerControlSigningReady(reply)) return;
    const input = req.body as ProviderControlApprovalInput;
    if (input.preauthorization && !HAS_DEDICATED_NCO_AUTHORITY_SECRET) {
      return reply.status(503).send({
        error: "A dedicated AX_NCO_SECRET is required for NCO authority",
        code: "NCO_AUTHORITY_SECRET_REQUIRED",
      });
    }
    if (input.preauthorization && !ncoAuthenticatedRequests.has(req)) {
      return reply.status(403).send({
        error: "NCO HMAC authentication is required for preauthorization attestations",
        code: "NCO_HMAC_REQUIRED",
      });
    }
    return orchestrationGovernance.decide(
      providerControlGovernance.approvalDecisionInput(input),
    );
  } catch (error) {
    if (error instanceof OrchestrationGovernanceError) {
      return reply.status(error.statusCode).send({ error: error.message, code: error.code });
    }
    return providerControlRouteError(error, reply);
  }
});

// ── Graceful Shutdown ──
async function shutdown(signal: string) {
  logger.child("shutdown").info(`${signal} received, graceful shutdown starting...`);

  // 1. 새 요청 거부
  // 2. 엔진 정지
  stopRuntimeTimers();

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
// Nova-AX observes and signs policy state; NCO HTTP remains the sole execution authority.
app.post("/api/governance/orchestrations/decisions", async (req, reply) => {
  try {
    const input = req.body as CapabilityDecisionInput;
    if (!HAS_DEDICATED_GOVERNANCE_SIGNING_SECRET) {
      return reply.status(503).send({
        error: "A dedicated governance receipt signing secret is required",
        code: "GOVERNANCE_SIGNING_SECRET_REQUIRED",
      });
    }
    if (input.preauthorization && !HAS_DEDICATED_NCO_AUTHORITY_SECRET) {
      return reply.status(503).send({
        error: "A dedicated AX_NCO_SECRET is required for NCO authority",
        code: "NCO_AUTHORITY_SECRET_REQUIRED",
      });
    }
    if (input.preauthorization && !ncoAuthenticatedRequests.has(req)) {
      return reply.status(403).send({
        error: "NCO HMAC authentication is required for preauthorization attestations",
        code: "NCO_HMAC_REQUIRED",
      });
    }
    return orchestrationGovernance.decide(input);
  } catch (error) {
    if (error instanceof OrchestrationGovernanceError) {
      return reply.status(error.statusCode).send({ error: error.message, code: error.code });
    }
    throw error;
  }
});
app.post("/api/governance/orchestrations/:runId/events", async (req, reply) => {
  try {
    const { runId } = req.params as { runId: string };
    const input = req.body as Omit<OrchestrationObservationInput, "runId">;
    if (input.source === "nco-http" && !HAS_DEDICATED_NCO_AUTHORITY_SECRET) {
      return reply.status(503).send({
        error: "A dedicated AX_NCO_SECRET is required for NCO authority",
        code: "NCO_AUTHORITY_SECRET_REQUIRED",
      });
    }
    if (input.source === "nco-http" && !ncoAuthenticatedRequests.has(req)) {
      return reply.status(403).send({
        error: "NCO HMAC authentication is required for authoritative observations",
        code: "NCO_HMAC_REQUIRED",
      });
    }
    return orchestrationGovernance.observe({
      ...input,
      runId,
    });
  } catch (error) {
    if (error instanceof OrchestrationGovernanceError) {
      return reply.status(error.statusCode).send({ error: error.message, code: error.code });
    }
    throw error;
  }
});
app.get("/api/governance/orchestrations/:runId/gate", async (req, reply) => {
  try {
    return orchestrationGovernance.getGate((req.params as { runId: string }).runId);
  } catch (error) {
    if (error instanceof OrchestrationGovernanceError) {
      return reply.status(error.statusCode).send({ error: error.message, code: error.code });
    }
    throw error;
  }
});
// Supreme Verification Commander — all six institutions must approve.
app.get("/api/verification/institutions", async () => verificationAuthority.getInstitutions());
app.get("/api/verification/policies", async () => verificationAuthority.getPolicies());
app.post("/api/verification/runs", async (req) =>
  verificationAuthority.submit(req.body as VerificationSubmission)
);
app.get("/api/verification/runs/:id", async (req, reply) => {
  const run = verificationAuthority.getRun((req.params as any).id);
  if (!run) {
    reply.status(404);
    return { error: "Verification run not found" };
  }
  return run;
});
app.get("/api/verification/oversight", async (req) => {
  const { companyId, teamId, limit } = req.query as any;
  const oversight = verificationAuthority.getOversight({
    companyId, teamId, limit: limit ? Number(limit) : undefined,
  });
  return {
    ...oversight,
    runtime: {
      scopeRegistryReady: verificationScopesReady,
      scopeRegistryLastSyncedAt: verificationScopesLastSyncedAt,
      scopeRegistryCoverage: verificationScopeCoverage,
      enforcementActive:
        verificationScopesReady
        && (oversight as any).enforcement?.coverageComplete === true,
    },
  };
});
app.post("/api/verification/scopes/sync", async () => {
  return syncVerificationScopesFromNco();
});
app.post("/api/verification/directives/dispatch", async (req) => {
  const requested = Number((req.body as any)?.limit || process.env.AX_VERIFICATION_DISPATCH_BATCH || 5);
  return verificationAuthority.dispatchDirectives(ncoClient, {
    limit: requested,
    projectDir: join(__dirname, ".."),
  });
});
app.post("/api/verification/loops", async (req, reply) => {
  const { runId, maxIterations } = (req.body || {}) as any;
  try {
    return verificationAuthority.createLoop(runId, maxIterations);
  } catch (error) {
    if (error instanceof VerificationLoopError) {
      return reply.status(error.statusCode).send({ error: error.message, code: error.code });
    }
    throw error;
  }
});
app.get("/api/verification/loops", async (req) => {
  const { companyId, teamId } = req.query as any;
  return verificationAuthority.listLoops(companyId, teamId);
});
app.get("/api/verification/loops/:id", async (req, reply) => {
  const loop = verificationAuthority.getLoop((req.params as any).id);
  if (!loop) {
    reply.status(404);
    return { error: "Loop not found" };
  }
  return loop;
});
app.post("/api/verification/loops/:id/attempts", async (req, reply) => {
  try {
    return verificationAuthority.submitAttempt(
      (req.params as any).id,
      (req.body || {}) as RemediationAttemptInput
    );
  } catch (error) {
    if (error instanceof VerificationLoopError) {
      return reply.status(error.statusCode).send({ error: error.message, code: error.code });
    }
    throw error;
  }
});
app.get("/api/engines/infra/stats", async () => infraEngine.getStats());
app.get("/api/engines/infra/incidents", async () => infraEngine.getActiveIncidents());
app.post("/api/engines/infra/incident", async (req) => { const { service, severity, description } = req.body as any; return { id: infraEngine.reportIncident(service, severity, description) }; });
app.get("/api/engines/autonomy/stats", async () => autonomyEngine.getStats());
app.get("/api/engines/autonomy/level", async () => autonomyEngine.getAutonomyLevel());
app.post("/api/engines/autonomy/goal", async (req) => { const { title, description, priority, deadline } = req.body as any; return { id: autonomyEngine.setGoal(title, description, priority, deadline) }; });

// ── Recovery Engine ──
app.get("/api/engines/recovery/policy", async () => recoveryEngine.getPolicy());
app.get("/api/engines/recovery/status", async () => recoveryEngine.getStatus());
app.get("/api/engines/recovery/cases", async () => recoveryEngine.getCases());
app.get("/api/engines/recovery/attempts", async () => recoveryEngine.getAttempts());
app.post("/api/engines/recovery/run", async () => { await recoveryEngine.tick(); return { ok: true }; });
app.post("/api/engines/recovery/:id/retry-now", async (req, reply) => {
  try {
    return await recoveryEngine.retryNow((req.params as any).id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Recovery retry failed";
    if (message === "Case not found") return reply.status(404).send({ error: message });
    if (message === "Case already resolved") return reply.status(409).send({ error: message });
    throw error;
  }
});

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

export { app };

if (SHOULD_LISTEN) {
await app.listen({ port: AX_PORT, host: AX_HOST });
notifyProcessManagerReady();
try { stateSync.start(); } catch (e) { console.warn("[WARN] StateSync start failed (NCO may be offline):", (e as Error).message); }
try { recoveryEngine.start(30_000); } catch (e) {
  console.warn("[WARN] Recovery engine failed to start:", (e as Error).message);
}
try {
  const roster = await syncAgentRosterFromNco();
  logger.child("providers").info(
    `Agent roster synced from NCO (registered=${roster.registered} added=${roster.added} `
    + `offline=${roster.markedOffline} restored=${roster.restored})`,
  );
} catch (e) {
  console.warn("[WARN] Agent roster sync failed (NCO may be offline):", (e as Error).message);
}
try {
  const directory = await refreshOrganizationDirectory(true);
  logger.child("verification").info(`Korean organization directory ready (${directory.length} companies)`);
} catch (e) {
  console.warn("[WARN] Korean organization directory sync failed:", (e as Error).message);
}
try {
  const scopeSync = await syncVerificationScopesFromNco();
  logger.child("verification").info(`Verification scopes synced (${scopeSync.active}/${scopeSync.synced} active)`);
} catch (e) {
  console.warn("[WARN] Verification scope sync failed:", (e as Error).message);
}
const verificationPolicies = verificationAuthority.getPolicies();
const verificationTopPriority = verificationPolicies.topPriority as {
  mission: string;
  ncoPriority: number;
};
commsEngine.createAnnouncement(
  "Supreme Verification Commander Policy",
  `[최우선 목표] ${verificationTopPriority.mission}\n\n`
  + `NCO directive priority=${NCO_DIRECTIVE_PRIORITY}. `
  + "통과 전 완료·점수 반영 금지. 모든 활성 회사·팀 작업 보고 의무 수신 및 6/6 감사 통과가 최우선이다.",
  "Supreme Verification Commander",
  {
    priority: "urgent",
    audience: "all",
    pinned: true,
    expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
  }
);
verificationScopeTimer = setInterval(() => {
  // provider 헬스는 분 단위로 뒤집힌다. 로스터를 같이 갱신해야 죽은 실행자가
  // 계속 배정 후보로 남거나, 살아난 실행자가 offline 으로 묶여 있지 않는다.
  void syncAgentRosterFromNco()
    .catch(error => logger.child("providers").warn(`Agent roster sync failed: ${error.message}`))
    .then(() => refreshOrganizationDirectory(true))
    .then(() => syncVerificationScopesFromNco())
    .catch(error => logger.child("verification").warn(`Verification scope sync failed: ${error.message}`));
}, 5 * 60_000);

const dispatchVerificationDirectives = async () => {
  const outcome = await verificationAuthority.dispatchDirectives(ncoClient, {
    limit: Number(process.env.AX_VERIFICATION_DISPATCH_BATCH || 5),
    projectDir: join(__dirname, ".."),
  });
  const { dispatched, errors } = outcome;
    if (dispatched > 0) {
      logger.child("verification").info(`Dispatched ${dispatched} verification directives to NCO (${errors} errors)`);
      commsEngine.createAnnouncement(
        "Supreme Verification Commander Directive",
        `[최우선 목표] 모든 회사·팀의 작업 보고 의무 수신 및 6/6 감사 통과는 필수. 미통과 시 완료·점수 반영 불가.\n\n${dispatched} new verification directives have been dispatched to NCO teams/organizations.`,
        "Supreme Verification Commander",
        { priority: "urgent", audience: "all", pinned: true, expiresAt: new Date(Date.now() + 86400000).toISOString() }
      );
    }
  return outcome;
};
try {
  await dispatchVerificationDirectives();
} catch (error) {
  logger.child("verification").warn(`Initial directive dispatch failed: ${(error as Error).message}`);
}
verificationDirectiveTimer = setInterval(() => {
  void dispatchVerificationDirectives().catch(error => {
    logger.child("verification").warn(`Directive dispatch failed: ${error.message}`);
  });
}, (() => {
  const configured = Number(process.env.AX_VERIFICATION_DISPATCH_INTERVAL_MS || 60_000);
  return Number.isFinite(configured) ? Math.max(10_000, configured) : 60_000;
})());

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
    addActivity({ id: crypto.randomUUID(), timestamp: new Date().toISOString(), agentId: "ax-docs", agentName: "Docs & Spec Agent", action: "system_event", description: `자체 문서 ${ingested}개 RAG 인제스트`, result: `${files.length}개 MD 파일 → 벡터 검색 가능` });
  }
}

// ── S5: 시작 시 자가 진단 ──
async function selfDiagnose() {
  const issues: string[] = [];
  // DB 체크
  const agentCount = (db.prepare("SELECT COUNT(*) as c FROM agents").get() as any).c;
  if (agentCount < CORE_AGENTS.length) issues.push(`에이전트 ${agentCount}/${CORE_AGENTS.length} (부족)`);
  // NCO 체크
  try {
    const r = await fetch(`${NCO_BASE_URL.replace(/\/+$/, "")}/api/health`, {
      signal: AbortSignal.timeout(NCO_DIRECTORY_TIMEOUT_MS),
    });
    if (!r.ok) issues.push("NCO 연결 실패");
  } catch { issues.push("NCO 미실행"); }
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
console.log("  ║   " + `http://${AX_HOST}:${AX_PORT}`.padEnd(44) + "║");
console.log("  ║   Agents: " + agents.length + " | DB: SQLite | SSE: active      ║");
console.log("  ║   Skills: " + skillStats.total + " | RAG: " + ragStats.totalChunks + " chunks              ║");
console.log("  ║   Auto: Curator + Score + Fallback + RAG       ║");
console.log("  ╚════════════════════════════════════════════════╝\n");
}
