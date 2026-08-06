/**
 * Supreme Verification Authority
 *
 * A completion is authoritative only after six independent, deterministic
 * institutions approve the same evidence bundle. Human/LLM claims, work logs,
 * and submitter-provided scores are deliberately ignored.
 */
import Database from "better-sqlite3";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "crypto";
import { lookup } from "dns/promises";
import { readFile, realpath } from "fs/promises";
import { isIP } from "net";
import { isAbsolute, relative, resolve } from "path";
import {
  UI_AUDIT_APPROVAL_TEAM_ID,
  UI_COMPANY_DISPLAY_NAME,
  UI_INSPECTION_TEAM_DEFINITIONS,
  UI_INSPECTION_ORGANIZATION_ID,
} from "./organization-directory.js";

/** 인프라 장애 백오프 상한(ms) — 감사 판정 실패(최대 60분)와 분리한다. */
export const INFRA_BACKOFF_MAX_MS = (() => {
  const hardMaxMs = 5 * 60_000;
  const configured = Number(process.env.AX_VERIFICATION_INFRA_BACKOFF_MAX_MS || hardMaxMs);
  return Number.isFinite(configured) && configured > 0
    ? Math.min(hardMaxMs, Math.max(10_000, configured))
    : hardMaxMs;
})();

/**
 * 한 검증 지시가 NCO 작업을 새로 만들 수 있는 최대 횟수다.
 *
 * 백오프만 두면 영수증을 만들 수 없는 감사 작업이 영구 재발행되어 NCO 큐와
 * 프로바이더 한도를 소진한다. 반시드 루프의 기본 반복 상한(5회)과 동일한
 * 보수적 기본값을 쓰고, 운영자가 필요할 때만 환경변수로 1~20회 범위에서 조정한다.
 */
export const VERIFICATION_DIRECTIVE_MAX_ATTEMPTS = (() => {
  const configured = Number(process.env.AX_VERIFICATION_DIRECTIVE_MAX_ATTEMPTS || 5);
  return Number.isFinite(configured)
    ? Math.min(20, Math.max(1, Math.trunc(configured)))
    : 5;
})();

/**
 * 인프라 실패까지 포함한 절대 재시도 상한.
 *
 * 인프라 장애는 감사 판정 실패가 아니므로 일반 예산에서 면제하는데, 그 면제에
 * 상한이 없으면 NCO 가 회복되지 않는 동안 같은 지시가 영원히 큐를 두드린다.
 * 젠탑 실측(2026-08-04~05, 26시간): 지시 181개가 dispatched 2,115회·requeued 2,115회
 * — 평균 11.7회 반복이고 간격이 120→840→2,340→13,980→20,280초로 벌어지기만 했다.
 * 내 기기에서도 상한 도입 이후 생성된 지시가 attempt_count 23 까지 올라갔다.
 *
 * 면제는 유지하되 천장을 둔다. 인프라가 정말 오래 죽어 있으면 그 사실이 적체가
 * 아니라 종결로 드러나야 한다.
 */
export const VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS = (() => {
  const fallback = VERIFICATION_DIRECTIVE_MAX_ATTEMPTS * 4;
  const configured = Number(process.env.AX_VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS || fallback);
  return Number.isFinite(configured)
    ? Math.min(200, Math.max(VERIFICATION_DIRECTIVE_MAX_ATTEMPTS, Math.trunc(configured)))
    : fallback;
})();

const DIRECTIVE_RETRY_EXHAUSTED_PREFIX = "retry budget exhausted";

const INFRA_FAILURE_PATTERNS = [
  "fetch failed",
  "econnrefused",
  "econnreset",
  "etimedout",
  "socket hang up",
  "aborted due to timeout",
  "timeouterror",
  "network",
  "http undefined",
  "nco post /api/task → 429",
  "nco post /api/task → 503",
  "background_queue_backpressure",
  "nco_background_queue_high_water",
];

/** NCO 전송 계층 장애인지 판정 — 감사 판정 실패와 구분해 백오프를 다르게 준다. */
export function isInfrastructureFailure(message: string): boolean {
  const lower = message.toLowerCase();
  return INFRA_FAILURE_PATTERNS.some(pattern => lower.includes(pattern));
}

export type InstitutionId =
  | "inspection"
  | "validation"
  | "measurement"
  | "performance"
  | "optimization"
  | "goal";

export type TaskType = "software" | "blog" | "social" | "operations" | "general";

export interface EvidenceProvenance {
  kind: "direct_observation" | "ci" | "monitor" | "independent_verifier" | "self_report" | "work_log" | "llm_claim";
  producer: string;
  machineProduced: boolean;
  observedAt: string;
  evidenceHash: string;
}

export interface UiInspectionDeclaration {
  required: boolean;
  reason: string;
  provenance: EvidenceProvenance;
  /** Required on UI independent-approval submissions to bind them to the work receipt. */
  workEvidenceDigest?: string;
}

export interface VerificationSubmission {
  taskId: string;
  companyId: string;
  teamId: string;
  actorId: string;
  taskType: TaskType;
  artifact: {
    uri: string;
    expectedSha256: string;
    status: string;
    publishedAt?: string;
  };
  integrityAttestation: {
    observedSha256: string;
    provenance: EvidenceProvenance;
  };
  measurements: Array<{
    name: string;
    unit: string;
    baseline: number;
    current: number;
    target: number;
    direction: "higher_is_better" | "lower_is_better";
    sampleSize: number;
    provenance: EvidenceProvenance;
  }>;
  testRuns: Array<{
    name: string;
    exitCode: number;
    durationMs: number;
    commandHash: string;
    outputHash: string;
    provenance: EvidenceProvenance;
  }>;
  optimization: {
    regressionGuardPassed: boolean;
    evidenceHash: string;
    provenance: EvidenceProvenance;
  };
  requirements: Array<{
    id: string;
    satisfied: boolean;
    evidenceHashes: string[];
  }>;
  goalAttestation: {
    provenance: EvidenceProvenance;
  };
  /**
   * Mandatory fail-closed UI classification. It is optional at the TypeScript
   * boundary only so legacy callers receive a deterministic rejected decision
   * instead of failing before the authority can record an audit trail.
   */
  uiInspection?: UiInspectionDeclaration;
  /** Explicitly accepted but never used for a decision or score. */
  selfReportedScore?: number;
  workJournal?: string;
}

export interface ArtifactObservation {
  sha256: string;
  byteSize: number;
  visibleCharacters: number;
  contentType: string;
  statusCode: number;
  observedAt: string;
  draftSignals: string[];
}

export interface InstitutionResult {
  institution: InstitutionId;
  name: string;
  passed: boolean;
  failures: string[];
  evidenceRefs: string[];
}

export interface VerificationDecision {
  runId: string;
  status: "approved" | "rejected";
  passedInstitutions: number;
  requiredInstitutions: 6;
  results: InstitutionResult[];
  evidenceDigest: string;
  receiptId?: string;
  issuedAt?: string;
  remediationLoop?: VerificationLoopState;
}

export interface ReceiptConsumption {
  receiptId: string;
  taskId: string;
  companyId: string;
  teamId: string;
  actorId: string;
  eventId: string;
}

export interface CompletionReceiptConsumption extends ReceiptConsumption {
  uiInspectionReceiptId?: string;
}

export interface CompletionReceiptDecision {
  accepted: boolean;
  reason?: string;
  runId?: string;
  uiInspectionRequired?: boolean;
  uiInspectionRunId?: string;
}

export interface VerificationDirective {
  id: string;
  companyId: string;
  teamId: string;
  subjectTaskId: string | null;
  loopId: string;
  type: "audit_required" | "remediation";
  status: "queued" | "dispatched" | "completed" | "cancelled";
  workReportId: string;
  taskId: string | null;
  dispatchedAt: string | null;
  lastError: string | null;
  attemptCount: number;
  nextAttemptAt: string | null;
}

export const COMPANY_SCOPE_TEAM_ID = "company-scope";
/** NCO /api/task priority for audit_required and remediation directives. */
export const NCO_DIRECTIVE_PRIORITY = 10;

export interface VerificationDirectiveClient {
  createTask(
    prompt: string,
    agent?: string,
    priority?: number,
    metadata?: Record<string, unknown>
  ): Promise<{ taskId?: string; id?: string; deduplicated?: boolean }>;
  providerAssignment?(
    scopeType: "organization" | "team",
    scopeId: string,
    options?: { refresh?: boolean; taskCapabilities?: readonly string[] }
  ): Promise<{
    status: number;
    body?: {
      assignment?: {
        status?: string;
        primaryProviderId?: string | null;
        providerIds?: string[];
        /** 후보별 적격 여부와 탈락 사유. 정원 소진 판정에 쓴다. */
        candidates?: Array<{ id?: string; eligible?: boolean; reasons?: string[] }>;
      } | null;
    };
  }>;
  getTask?(taskId: string): Promise<{
    status?: string;
    task?: {
      status?: string;
      completedAt?: string;
      completed_at?: string;
      metadata?: Record<string, unknown>;
      metadataJson?: string;
      metadata_json?: string;
    };
  }>;
}

export const CAPACITY_DEFER_REASON = "provider capacity saturated; deferred before dispatch";

/** 정원 소진으로 물러날 때의 재시도 간격(ms). */
export const CAPACITY_DEFER_BACKOFF_MS = (() => {
  const configured = Number(process.env.AX_VERIFICATION_CAPACITY_DEFER_BACKOFF_MS || 60_000);
  return Number.isFinite(configured)
    ? Math.min(10 * 60_000, Math.max(10_000, Math.trunc(configured)))
    : 60_000;
})();

/**
 * 정원 소진을 이유로 지시를 미룰 수 있는 총 시간(ms).
 *
 * 이 창을 넘기면 포화가 계속되더라도 폴백으로 내보낸다. 백프레셔가 감사 자체를
 * 영구 정지시키면 안 되기 때문이다.
 */
export const CAPACITY_DEFER_WINDOW_MS = (() => {
  const configured = Number(process.env.AX_VERIFICATION_CAPACITY_DEFER_WINDOW_MS || 15 * 60_000);
  return Number.isFinite(configured)
    ? Math.min(60 * 60_000, Math.max(60_000, Math.trunc(configured)))
    : 15 * 60_000;
})();

/** 지시 유형별 요구 역량. NCO 배정 권한이 후보를 좁힐 때 쓰는 힌트다. */
export const DIRECTIVE_TASK_CAPABILITIES: Readonly<Record<string, readonly string[]>> = {
  remediation: ["code"],
  audit_required: ["review"],
};

/**
 * 지시 실행자를 NCO 배정 권한에서 조회한다.
 *
 * Nova-AX 는 provider 를 스스로 고르지 않는다 — provider-control-governance 가
 * positive pinning 을 거부하고, NCO 가 유일한 selector 다. 배정이 없거나 조회가
 * 실패하면 provider 를 비운 채 디스패치해 NCO 라우터가 살아있는 실행자를 고르게 한다.
 * 과거처럼 codex/cursor-agent 를 소스에 박으면 해당 provider 가 offline 일 때
 * 지시가 통째로 실패한다.
 */
export interface DirectiveExecutorResolution {
  /** NCO 배정이 지정한 실행자. 없으면 NCO 라우터에 위임한다. */
  executor?: string;
  /**
   * 배정이 비었고, 그 원인이 전적으로 프로바이더 정원 소진인 경우 true.
   * 정책·역량 때문에 비었을 때와 구분해야 한다 — 전자는 기다리면 풀리지만
   * 후자는 기다려도 안 풀린다.
   */
  saturated: boolean;
}

/** 배정이 비어 있고 후보 탈락 사유가 정원 소진뿐인지 판정한다. */
function isCapacitySaturated(assignment: any): boolean {
  const candidates = Array.isArray(assignment?.candidates) ? assignment.candidates : [];
  if (candidates.length === 0) return false;
  const blocked = candidates.filter((candidate: any) => candidate?.eligible !== true);
  if (blocked.length !== candidates.length) return false;
  // 한 명이라도 정원만 비면 통과할 후보가 있어야 "포화"다. 전원이 서킷 오픈이거나
  // 미등록이면 기다린다고 풀리지 않으므로 포화로 취급하지 않는다.
  return blocked.some((candidate: any) =>
    Array.isArray(candidate.reasons)
    && candidate.reasons.length > 0
    && candidate.reasons.every((reason: string) => reason === "capacity_full"));
}

async function assignmentFor(
  client: VerificationDirectiveClient,
  scopeType: "organization" | "team",
  scopeId: string,
  taskCapabilities: readonly string[],
): Promise<{ executor?: string; saturated: boolean }> {
  const response = await client.providerAssignment!(scopeType, scopeId, { taskCapabilities });
  if (response?.status !== 200) return { saturated: false };
  const assignment = response.body?.assignment;
  if (!assignment || assignment.status !== "assigned") {
    return { saturated: isCapacitySaturated(assignment) };
  }
  const primary = assignment.primaryProviderId;
  if (typeof primary === "string" && primary.length > 0) return { executor: primary, saturated: false };
  const first = Array.isArray(assignment.providerIds) ? assignment.providerIds[0] : undefined;
  return {
    executor: typeof first === "string" && first.length > 0 ? first : undefined,
    saturated: false,
  };
}

export async function resolveDirectiveExecutor(
  client: VerificationDirectiveClient,
  scopeType: "organization" | "team",
  scopeId: string,
  taskCapabilities: readonly string[],
): Promise<DirectiveExecutorResolution> {
  if (typeof client.providerAssignment !== "function") return { saturated: false };
  if (!scopeId || scopeId === COMPANY_SCOPE_TEAM_ID) return { saturated: false };
  try {
    // 1단계: 역량이 맞는 실행자를 우선한다.
    const scoped = await assignmentFor(client, scopeType, scopeId, taskCapabilities);
    if (scoped.executor) return { executor: scoped.executor, saturated: false };
    // 2단계: taskCapability 는 NCO 에서 선호가 아니라 requiredCapabilities 로 합류해
    // 후보를 탈락시킨다. review 보유자는 3개뿐이라 그들이 바쁘면 배정이 통째로
    // 비어버린다(실측: cap=review → 적격 0, cap 없음 → opencode). 팀 정책의
    // preferredCapabilities 가 이미 성격을 담고 있으므로, 역량으로 좁혀서 실패하면
    // 역량 없이 한 번 더 물어 팀 배정을 살린다.
    if (taskCapabilities.length > 0) {
      const relaxed = await assignmentFor(client, scopeType, scopeId, []);
      if (relaxed.executor) return { executor: relaxed.executor, saturated: false };
      return { saturated: relaxed.saturated };
    }
    return { saturated: scoped.saturated };
  } catch {
    // 배정 조회 실패가 지시 디스패치를 막지 않는다. NCO 라우터로 위임한다.
    return { saturated: false };
  }
}

function isNcoAuditControlPlaneTask(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const response = payload as Record<string, unknown>;
  const task = response.task && typeof response.task === "object"
    ? response.task as Record<string, unknown>
    : response;
  let metadata: Record<string, unknown> = {};
  if (task.metadata && typeof task.metadata === "object" && !Array.isArray(task.metadata)) {
    metadata = task.metadata as Record<string, unknown>;
  } else {
    const raw = typeof task.metadata_json === "string"
      ? task.metadata_json
      : typeof task.metadataJson === "string"
        ? task.metadataJson
        : "";
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          metadata = parsed as Record<string, unknown>;
        }
      } catch {
        return false;
      }
    }
  }
  if (metadata.auditControlPlane === true
    || typeof metadata.verificationDirectiveId === "string") return true;
  const workReportId = typeof metadata.workReportId === "string"
    ? metadata.workReportId
    : "";
  return workReportId.startsWith("completion_audit_task_")
    || workReportId.startsWith("remediation_vloop_");
}

export type VerificationLoopStatus = "action_required" | "resubmitted" | "completed" | "exhausted";

export interface RemediationAction {
  id: string;
  loopId: string;
  iteration: number;
  ownerCompanyId: string;
  ownerTeamId: string;
  institution: InstitutionId;
  failure: string;
  action: string;
  passCriteria: string;
  evidenceRequired: string[];
  priority: "high" | "medium" | "low";
  status: "pending" | "resolved" | "failed";
}

export interface RemediationCriterion {
  actionId: string;
  evidenceHashes: string[];
}

export interface RemediationAttempt {
  id: string;
  loopId: string;
  iteration: number;
  actorId: string;
  runId: string;
  criteria: RemediationCriterion[];
  decision: "approved" | "rejected";
  createdAt: string;
}

export interface RemediationAttemptInput {
  actorId: string;
  runId: string;
  criteria: RemediationCriterion[];
}

export interface VerificationLoopState {
  loopId: string;
  originalRunId: string;
  taskId: string;
  ownerCompanyId: string;
  ownerTeamId: string;
  actorId: string;
  status: VerificationLoopStatus;
  currentIteration: number;
  maxIterations: number;
  actions: RemediationAction[];
  attempts: RemediationAttempt[];
  latestRunId?: string;
  createdAt: string;
  updatedAt: string;
}

export class VerificationLoopError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 404 | 409,
    public readonly code: string
  ) {
    super(message);
    this.name = "VerificationLoopError";
  }
}

export interface ArtifactObserver {
  observe(uri: string): Promise<ArtifactObservation>;
}

const SHA256_RE = /^[a-f0-9]{64}$/i;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/;
const UNTRUSTED_KINDS = new Set(["self_report", "work_log", "llm_claim"]);
const FINAL_ARTIFACT_STATES = new Set(["final", "published", "deployed", "released", "verified"]);
const CONTENT_TASKS = new Set<TaskType>(["blog", "social"]);
const UI_TEST_NAME_RE = /(playwright|browser|visual|ui[-_ ]?e2e|accessibility|a11y|responsive)/i;
const UI_REQUIREMENT_ID_RE = /(ui|visual|browser|e2e|accessibility|a11y|responsive)/i;

const INSTITUTIONS: ReadonlyArray<{ id: InstitutionId; name: string; mandate: string }> = [
  { id: "inspection", name: "검사기관", mandate: "산출물을 직접 열어 존재·상태·내용·해시를 검사" },
  { id: "validation", name: "검증기관", mandate: "실측 해시와 독립 증명의 무결성·독립성을 검증" },
  { id: "measurement", name: "실측기관", mandate: "신선한 기계 실측값·표본·목표 달성을 검증" },
  { id: "performance", name: "성능테스트기관", mandate: "실행된 테스트의 종료코드·시간·출력 증거를 검증" },
  { id: "optimization", name: "최적화기관", mandate: "기준선 대비 개선과 무회귀를 검증" },
  { id: "goal", name: "목표달성 체크기관", mandate: "모든 요구사항과 실제 증거의 연결을 검증" },
];

interface StoredVerificationRun {
  id: string;
  sequence: number;
  taskId: string;
  companyId: string;
  teamId: string;
  actorId: string;
  taskType: TaskType;
  status: "approved" | "rejected";
  passedInstitutions: number;
  evidenceDigest: string;
  evidenceSummary: Record<string, unknown>;
  results: InstitutionResult[];
  createdAt: string;
}

const INSTITUTION_ORDER = new Map(INSTITUTIONS.map((institution, index) => [institution.id, index]));
const REMEDIATION_PRIORITY: Record<InstitutionId, "high" | "medium" | "low"> = {
  inspection: "high",
  validation: "high",
  measurement: "medium",
  performance: "high",
  optimization: "medium",
  goal: "high",
};

const REMEDIATION_GUIDANCE: Record<InstitutionId, {
  action: string;
  evidenceRequired: string[];
}> = {
  inspection: {
    action: "Correct the directly observed artifact, publication state, content floor, or artifact hash.",
    evidenceRequired: ["directly observed artifact SHA-256", "new inspection result evidence reference"],
  },
  validation: {
    action: "Replace invalid, stale, dependent, or mismatched integrity attestation evidence.",
    evidenceRequired: ["independent integrity attestation SHA-256", "new validation result evidence reference"],
  },
  measurement: {
    action: "Produce a fresh machine measurement that meets the declared target with a valid sample.",
    evidenceRequired: ["machine-produced measurement SHA-256", "new measurement result evidence reference"],
  },
  performance: {
    action: "Run the required test suite successfully with valid command, output, and duration evidence.",
    evidenceRequired: ["test output SHA-256", "new performance result evidence reference"],
  },
  optimization: {
    action: "Remove the measured regression and pass the regression guard against the declared baseline.",
    evidenceRequired: ["optimization or regression-guard SHA-256", "new optimization result evidence reference"],
  },
  goal: {
    action: "Satisfy every failed requirement and bind each requirement to actual evidence.",
    evidenceRequired: ["requirement evidence SHA-256", "new goal result evidence reference"],
  },
};

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value as any).digest("hex");
}

function stableEvidenceDigest(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(normalize);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>)
          .filter(([key]) => key !== "workJournal" && key !== "selfReportedScore")
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, child]) => [key, normalize(child)])
      );
    }
    return input;
  };
  return sha256(JSON.stringify(normalize(value)));
}

function isWithin(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === "::1" || normalized === "::" || normalized.startsWith("fe80:")
    || normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  const ipv4 = mapped || (isIP(normalized) === 4 ? normalized : "");
  if (!ipv4) return false;
  const octets = ipv4.split(".").map(Number);
  return octets[0] === 10
    || octets[0] === 127
    || octets[0] === 0
    || (octets[0] === 169 && octets[1] === 254)
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168)
    || (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127);
}

async function assertPublicHttpUrl(uri: string): Promise<void> {
  const url = new URL(uri);
  if (url.username || url.password) throw new Error("artifact URL credentials are not allowed");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("artifact URL uses a blocked port");
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(item => isPrivateAddress(item.address))) {
    throw new Error("artifact URL resolves to a private or reserved address");
  }
}

export class DirectArtifactObserver implements ArtifactObserver {
  constructor(
    private readonly allowedRoots: string[] = [process.cwd()],
    private readonly maxBytes = 2_000_000
  ) {}

  async observe(uri: string): Promise<ArtifactObservation> {
    let body: Buffer;
    let contentType = "application/octet-stream";
    let statusCode = 200;

    if (/^https?:\/\//i.test(uri)) {
      let target = uri;
      let response: Response | undefined;
      for (let redirectCount = 0; redirectCount <= 3; redirectCount++) {
        await assertPublicHttpUrl(target);
        response = await fetch(target, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(8_000),
          headers: { "User-Agent": "Nova-AX-Verification/1.0" },
        });
        if (response.status < 300 || response.status >= 400) break;
        const location = response.headers.get("location");
        if (!location || redirectCount === 3) throw new Error("artifact has an invalid redirect chain");
        target = new URL(location, target).toString();
      }
      if (!response) throw new Error("artifact request did not produce a response");
      statusCode = response.status;
      if (!response.ok) throw new Error(`artifact HTTP status ${response.status}`);
      const declaredSize = Number(response.headers.get("content-length") || 0);
      if (declaredSize > this.maxBytes) throw new Error(`artifact exceeds ${this.maxBytes} bytes`);
      if (!response.body) throw new Error("artifact response body is missing");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > this.maxBytes) {
          await reader.cancel();
          throw new Error(`artifact exceeds ${this.maxBytes} bytes`);
        }
        chunks.push(value);
      }
      body = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)) as any);
      contentType = response.headers.get("content-type") || contentType;
    } else {
      const filePath = uri.startsWith("file:") ? new URL(uri) : resolve(uri);
      const resolvedPath = await realpath(filePath);
      const allowed = await Promise.all(this.allowedRoots.map(root => realpath(resolve(root))));
      if (!allowed.some(root => isWithin(root, resolvedPath))) {
        throw new Error("artifact path is outside approved verification roots");
      }
      body = await readFile(resolvedPath);
    }

    if (body.byteLength === 0) throw new Error("artifact is empty");
    if (body.byteLength > this.maxBytes) throw new Error(`artifact exceeds ${this.maxBytes} bytes`);

    const raw = body.toString("utf8");
    const primaryContent =
      raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
      || raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
      || raw;
    const visible = primaryContent
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const draftSurface = `${raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ""} ${visible.slice(0, 240)}`;
    const draftSignals = [
      /\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i.test(draftSurface) ? "draft-marker" : "",
      /(?:임시\s*저장|작성\s*중|준비\s*중)/i.test(draftSurface) ? "korean-draft-marker" : "",
      /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(raw) ? "noindex" : "",
    ].filter(Boolean);

    return {
      sha256: sha256(body),
      byteSize: body.byteLength,
      visibleCharacters: visible.length,
      contentType,
      statusCode,
      observedAt: new Date().toISOString(),
      draftSignals,
    };
  }
}

export class SupremeVerificationAuthority {
  private readonly observer: ArtifactObserver;
  private readonly secret: string;
  private readonly maxEvidenceAgeMs: number;
  private readonly autoStartRemediation: boolean;
  private readonly remediationMaxIterations: number;
  private readonly requireActiveScope: boolean;

  constructor(
    private readonly db: Database.Database,
    options: {
      secret: string;
      observer?: ArtifactObserver;
      maxEvidenceAgeMs?: number;
      allowedRoots?: string[];
      autoStartRemediation?: boolean;
      remediationMaxIterations?: number;
      requireActiveScope?: boolean;
    }
  ) {
    if (!options.secret || options.secret.length < 16) {
      throw new Error("verification secret must be at least 16 characters");
    }
    this.secret = options.secret;
    this.observer = options.observer || new DirectArtifactObserver(options.allowedRoots);
    this.maxEvidenceAgeMs = options.maxEvidenceAgeMs || 24 * 60 * 60 * 1000;
    this.autoStartRemediation = options.autoStartRemediation !== false;
    this.remediationMaxIterations = options.remediationMaxIterations ?? 5;
    this.requireActiveScope = options.requireActiveScope === true;
    if (
      !Number.isInteger(this.remediationMaxIterations)
      || this.remediationMaxIterations < 1
      || this.remediationMaxIterations > 20
    ) {
      throw new Error("remediationMaxIterations must be an integer between 1 and 20");
    }
    this.migrate();
    if (this.autoStartRemediation) this.reconcileRemediationLoops();
    this.reconcileActiveLoopDirectives();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS verification_runs (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        task_type TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('approved','rejected')),
        passed_institutions INTEGER NOT NULL,
        evidence_digest TEXT NOT NULL,
        evidence_summary_json TEXT NOT NULL,
        results_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verification_receipts (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL UNIQUE,
        task_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        evidence_digest TEXT NOT NULL,
        issued_at TEXT NOT NULL,
        signature TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verification_receipt_consumptions (
        id TEXT PRIMARY KEY,
        receipt_id TEXT NOT NULL UNIQUE,
        event_id TEXT NOT NULL UNIQUE,
        consumed_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verification_audit (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        run_id TEXT,
        receipt_id TEXT,
        task_id TEXT,
        company_id TEXT,
        team_id TEXT,
        actor_id TEXT,
        details_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verification_scopes (
        company_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        team_name TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        source TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        PRIMARY KEY (company_id, team_id)
      );
      CREATE INDEX IF NOT EXISTS idx_verification_runs_scope
        ON verification_runs(company_id, team_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_verification_runs_status
        ON verification_runs(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_verification_audit_task
        ON verification_audit(task_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS verification_loops (
        id TEXT PRIMARY KEY,
        original_run_id TEXT NOT NULL UNIQUE,
        task_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        source_actor_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('action_required','resubmitted','completed','exhausted')),
        current_iteration INTEGER NOT NULL CHECK(current_iteration BETWEEN 1 AND 20),
        max_iterations INTEGER NOT NULL CHECK(max_iterations BETWEEN 1 AND 20),
        latest_run_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verification_remediations (
        id TEXT PRIMARY KEY,
        loop_id TEXT NOT NULL,
        iteration INTEGER NOT NULL,
        owner_company_id TEXT NOT NULL,
        owner_team_id TEXT NOT NULL,
        institution TEXT NOT NULL,
        failure TEXT NOT NULL,
        action TEXT NOT NULL,
        pass_criteria TEXT NOT NULL,
        evidence_required_json TEXT NOT NULL,
        priority TEXT NOT NULL CHECK(priority IN ('high','medium','low')),
        status TEXT NOT NULL CHECK(status IN ('pending','resolved','failed')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(loop_id, iteration, institution, failure)
      );
      CREATE TABLE IF NOT EXISTS verification_loop_attempts (
        id TEXT PRIMARY KEY,
        loop_id TEXT NOT NULL,
        iteration INTEGER NOT NULL,
        actor_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        criteria_json TEXT NOT NULL,
        decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
        created_at TEXT NOT NULL,
        UNIQUE(loop_id, iteration)
      );
      CREATE TABLE IF NOT EXISTS verification_directives (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        team_id TEXT NOT NULL,
        subject_task_id TEXT,
        loop_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('audit_required','remediation')),
        status TEXT NOT NULL CHECK(status IN ('queued','dispatched','completed','cancelled')),
        work_report_id TEXT NOT NULL UNIQUE,
        task_id TEXT,
        dispatched_at TEXT,
        last_error TEXT,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        next_attempt_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    this.migrateLegacyRemediationSchema();
    this.migrateAttemptSchema();
    this.migrateDirectiveSchema();
    this.normalizeDuplicateActiveLoops();
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_verification_loops_active
        ON verification_loops(company_id, team_id)
        WHERE status IN ('action_required','resubmitted');
      CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_loops_one_active_scope
        ON verification_loops(task_id, company_id, team_id, source_actor_id)
        WHERE status IN ('action_required','resubmitted');
      CREATE INDEX IF NOT EXISTS idx_verification_remediations_pending
        ON verification_remediations(loop_id, iteration)
        WHERE status='pending';
      CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_directives_scope_audit
        ON verification_directives(company_id, team_id, type)
        WHERE status IN ('queued', 'dispatched')
          AND type='audit_required' AND subject_task_id IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_directives_task_audit
        ON verification_directives(subject_task_id, type)
        WHERE status IN ('queued', 'dispatched')
          AND type='audit_required' AND subject_task_id IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_directives_remediation
        ON verification_directives(company_id, team_id, loop_id, type)
        WHERE status IN ('queued', 'dispatched') AND type='remediation';
      CREATE INDEX IF NOT EXISTS idx_verification_directives_dispatch
        ON verification_directives(status, next_attempt_at, created_at);
    `);
  }

  private migrateDirectiveSchema(): void {
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(verification_directives)").all() as Array<{ name: string }>)
        .map(column => column.name)
    );
    if (!columns.has("attempt_count")) {
      this.db.exec(
        "ALTER TABLE verification_directives ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0"
      );
    }
    if (!columns.has("next_attempt_at")) {
      this.db.exec("ALTER TABLE verification_directives ADD COLUMN next_attempt_at TEXT");
    }
    if (!columns.has("subject_task_id")) {
      this.db.exec("ALTER TABLE verification_directives ADD COLUMN subject_task_id TEXT");
    }
    // The legacy index allowed only one active audit for an entire scope. That
    // silently dropped later work reports. Scope audits and per-task audits now
    // have separate deduplication keys.
    this.db.exec("DROP INDEX IF EXISTS idx_verification_directives_active");
  }

  private migrateLegacyRemediationSchema(): void {
    const loopColumns = new Set(
      (this.db.prepare("PRAGMA table_info(verification_loops)").all() as Array<{ name: string }>)
        .map(column => column.name)
    );
    const actionColumns = new Set(
      (this.db.prepare("PRAGMA table_info(verification_remediations)").all() as Array<{ name: string }>)
        .map(column => column.name)
    );
    const currentLoopSchema = ["source_actor_id", "current_iteration"].every(column => loopColumns.has(column));
    const currentActionSchema = [
      "iteration", "owner_company_id", "owner_team_id", "evidence_required_json",
    ].every(column => actionColumns.has(column));
    if (currentLoopSchema && currentActionSchema) return;

    const legacyLoops = this.db.prepare("SELECT * FROM verification_loops").all() as any[];
    const legacyActions = this.db.prepare("SELECT * FROM verification_remediations").all() as any[];
    const loopIterations = new Map<string, number>();

    const migrate = this.db.transaction(() => {
      this.db.exec(`
        DROP INDEX IF EXISTS idx_verification_loops_active;
        DROP INDEX IF EXISTS idx_verification_remediations_pending;
        DROP TABLE IF EXISTS verification_loops_v2;
        DROP TABLE IF EXISTS verification_remediations_v2;
        CREATE TABLE verification_loops_v2 (
          id TEXT PRIMARY KEY,
          original_run_id TEXT NOT NULL UNIQUE,
          task_id TEXT NOT NULL,
          company_id TEXT NOT NULL,
          team_id TEXT NOT NULL,
          source_actor_id TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('action_required','resubmitted','completed','exhausted')),
          current_iteration INTEGER NOT NULL CHECK(current_iteration BETWEEN 1 AND 20),
          max_iterations INTEGER NOT NULL CHECK(max_iterations BETWEEN 1 AND 20),
          latest_run_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE verification_remediations_v2 (
          id TEXT PRIMARY KEY,
          loop_id TEXT NOT NULL,
          iteration INTEGER NOT NULL,
          owner_company_id TEXT NOT NULL,
          owner_team_id TEXT NOT NULL,
          institution TEXT NOT NULL,
          failure TEXT NOT NULL,
          action TEXT NOT NULL,
          pass_criteria TEXT NOT NULL,
          evidence_required_json TEXT NOT NULL,
          priority TEXT NOT NULL CHECK(priority IN ('high','medium','low')),
          status TEXT NOT NULL CHECK(status IN ('pending','resolved','failed')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(loop_id, iteration, institution, failure)
        );
      `);
      const insertLoop = this.db.prepare(`
        INSERT INTO verification_loops_v2 (
          id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
          current_iteration,max_iterations,latest_run_id,created_at,updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `);
      for (const row of legacyLoops) {
        const currentIteration = Math.min(Math.max(Number(row.current_iteration ?? row.iteration ?? 1), 1), 20);
        const maxIterations = Math.min(Math.max(Number(row.max_iterations ?? 5), 1), 20);
        const sourceRun = this.db.prepare("SELECT actor_id FROM verification_runs WHERE id=?")
          .get(row.original_run_id) as { actor_id?: string } | undefined;
        const status: VerificationLoopStatus =
          row.status === "approved" || row.status === "completed"
            ? "completed"
            : row.status === "exhausted"
              ? "exhausted"
              : row.status === "resubmitted"
                ? "resubmitted"
                : "action_required";
        loopIterations.set(row.id, currentIteration);
        insertLoop.run(
          row.id, row.original_run_id, row.task_id, row.company_id, row.team_id,
          row.source_actor_id || sourceRun?.actor_id || "", status, currentIteration,
          maxIterations, row.latest_run_id || null, row.created_at, row.updated_at
        );
      }

      const insertAction = this.db.prepare(`
        INSERT OR IGNORE INTO verification_remediations_v2 (
          id,loop_id,iteration,owner_company_id,owner_team_id,institution,failure,
          action,pass_criteria,evidence_required_json,priority,status,created_at,updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `);
      for (const row of legacyActions) {
        let evidenceRequired: string[];
        try {
          const parsed = JSON.parse(row.evidence_required_json || "null");
          evidenceRequired = Array.isArray(parsed)
            ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0)
            : [];
        } catch {
          evidenceRequired = [];
        }
        if (evidenceRequired.length === 0 && typeof row.evidence_required === "string") {
          evidenceRequired = [row.evidence_required];
        }
        insertAction.run(
          row.id, row.loop_id, Number(row.iteration || loopIterations.get(row.loop_id) || 1),
          row.owner_company_id || row.company_id, row.owner_team_id || row.team_id,
          row.institution, row.failure, row.action, row.pass_criteria,
          JSON.stringify(evidenceRequired), row.priority, row.status, row.created_at, row.updated_at
        );
      }

      this.db.exec(`
        DROP TABLE verification_remediations;
        DROP TABLE verification_loops;
        ALTER TABLE verification_remediations_v2 RENAME TO verification_remediations;
        ALTER TABLE verification_loops_v2 RENAME TO verification_loops;
        CREATE INDEX idx_verification_loops_active
          ON verification_loops(company_id, team_id)
          WHERE status IN ('action_required','resubmitted');
        CREATE INDEX idx_verification_remediations_pending
          ON verification_remediations(loop_id, iteration)
          WHERE status='pending';
      `);
    });
    migrate();
    this.audit("remediation_schema_migrated", {
      details: { loops: legacyLoops.length, actions: legacyActions.length },
    });
  }

  private normalizeDuplicateActiveLoops(): void {
    const duplicates = this.db.prepare(`
      SELECT older.id
      FROM verification_loops older
      WHERE older.status IN ('action_required','resubmitted')
        AND EXISTS (
          SELECT 1
          FROM verification_loops newer
          WHERE newer.task_id=older.task_id
            AND newer.company_id=older.company_id
            AND newer.team_id=older.team_id
            AND newer.source_actor_id=older.source_actor_id
            AND newer.status IN ('action_required','resubmitted')
            AND (
              newer.updated_at>older.updated_at
              OR (newer.updated_at=older.updated_at AND newer.rowid>older.rowid)
            )
        )
      ORDER BY older.updated_at, older.rowid
    `).all() as Array<{ id: string }>;
    if (duplicates.length === 0) return;
    const now = new Date().toISOString();
    this.db.transaction(() => {
      const exhaustLoop = this.db.prepare(`
        UPDATE verification_loops SET status='exhausted', updated_at=? WHERE id=?
      `);
      const failActions = this.db.prepare(`
        UPDATE verification_remediations
        SET status='failed', updated_at=?
        WHERE loop_id=? AND status='pending'
      `);
      for (const duplicate of duplicates) {
        exhaustLoop.run(now, duplicate.id);
        failActions.run(now, duplicate.id);
        this.audit("remediation_duplicate_closed", {
          details: {
            loopId: duplicate.id,
            reason: "database migration retained only the newest active loop for this binding",
          },
        });
      }
    })();
  }

  private migrateAttemptSchema(): void {
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(verification_loop_attempts)").all() as Array<{ name: string }>)
        .map(column => column.name)
    );
    const hasGlobalRunUniqueness = (
      this.db.prepare("PRAGMA index_list(verification_loop_attempts)").all() as Array<{
        name: string;
        unique: number;
      }>
    ).some(index => {
      if (!index.unique) return false;
      const rawIndexColumns = this.db
        .prepare(`PRAGMA index_info("${index.name.replaceAll('"', '""')}")`)
        .all() as unknown as Array<{ name: string }>;
      const indexColumns = rawIndexColumns.map(column => column.name);
      return indexColumns.length === 1 && indexColumns[0] === "run_id";
    });
    const requiredColumns = [
      "id", "loop_id", "iteration", "actor_id", "run_id",
      "criteria_json", "decision", "created_at",
    ];
    if (requiredColumns.every(column => columns.has(column)) && hasGlobalRunUniqueness) return;

    const legacyAttempts = this.db.prepare("SELECT * FROM verification_loop_attempts ORDER BY rowid")
      .all() as any[];
    const migrate = this.db.transaction(() => {
      this.db.exec(`
        DROP TABLE IF EXISTS verification_loop_attempts_v2;
        CREATE TABLE verification_loop_attempts_v2 (
          id TEXT PRIMARY KEY,
          loop_id TEXT NOT NULL,
          iteration INTEGER NOT NULL,
          actor_id TEXT NOT NULL,
          run_id TEXT NOT NULL,
          criteria_json TEXT NOT NULL,
          decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
          created_at TEXT NOT NULL,
          UNIQUE(run_id),
          UNIQUE(loop_id, iteration)
        );
      `);
      const insert = this.db.prepare(`
        INSERT OR IGNORE INTO verification_loop_attempts_v2 (
          id,loop_id,iteration,actor_id,run_id,criteria_json,decision,created_at
        ) VALUES (?,?,?,?,?,?,?,?)
      `);
      for (const row of legacyAttempts) {
        const run = this.storedRun(row.run_id);
        if (!row.id || !row.loop_id || !row.run_id) continue;
        insert.run(
          row.id,
          row.loop_id,
          Math.min(Math.max(Number(row.iteration || 1), 1), 20),
          row.actor_id || run?.actorId || "",
          row.run_id,
          typeof row.criteria_json === "string" ? row.criteria_json : "[]",
          row.decision === "approved" || run?.status === "approved" ? "approved" : "rejected",
          row.created_at || new Date().toISOString()
        );
      }
      this.db.exec(`
        DROP TABLE verification_loop_attempts;
        ALTER TABLE verification_loop_attempts_v2 RENAME TO verification_loop_attempts;
      `);
    });
    migrate();
    const preservedAttemptRow = this.db
      .prepare("SELECT COUNT(*) count FROM verification_loop_attempts")
      .get() as unknown as { count: number };
    const preservedAttemptCount = preservedAttemptRow.count;
    this.audit("remediation_attempt_schema_migrated", {
      details: {
        attemptsRead: legacyAttempts.length,
        attemptsPreserved: preservedAttemptCount,
        globalRunUniqueness: true,
      },
    });
  }

  getInstitutions(): ReadonlyArray<{ id: InstitutionId; name: string; mandate: string }> {
    return INSTITUTIONS;
  }

  getPolicies(): Record<string, unknown> {
    return {
      topPriority: {
        rank: 1,
        absolute: true,
        mission: "전 조직 감사 준수는 절대 최우선 규정이다. 모든 현재·미래 활성 회사와 팀의 모든 작업 보고를 수신하고 의무 감사하여 6/6 통과시킨다.",
        allActiveCompanyAndTeamWorkReportsRequired: true,
        auditMandatory: true,
        sixOfSixPassIsPrimaryGoal: true,
        noCompletionOrScoreBeforePass: true,
        uiWorkRequiresUiInspectionCompanyPass: true,
        uiCompanyName: UI_COMPANY_DISPLAY_NAME,
        ncoPriority: NCO_DIRECTIVE_PRIORITY,
      },
      decision: "all-six-must-pass",
      failClosed: true,
      trustedEvidenceKinds: ["direct_observation", "ci", "monitor", "independent_verifier"],
      rejectedEvidenceKinds: [...UNTRUSTED_KINDS],
      maxEvidenceAgeHours: this.maxEvidenceAgeMs / 3_600_000,
      content: {
        finalStates: [...FINAL_ARTIFACT_STATES],
        blogMinimumVisibleCharacters: 1200,
        socialMinimumVisibleCharacters: 80,
        draftOrNoindex: "blocked",
        liveHttpArtifactRequired: true,
      },
      receipt: { singleUse: true, boundTo: ["taskId", "companyId", "teamId", "actorId", "evidenceDigest"] },
      completion: {
        activeScopeRequired: this.requireActiveScope,
        everyWorkReportRequiresTaskBoundReceipt: true,
        missingReceiptQueuesPriorityAudit: true,
        activeRemediationLoopMustBeCompleted: true,
        scoreRequiresConsumedReceipt: true,
        uiClassification: "mandatory, independently produced, and bound into the signed evidence digest",
        uiWorkRequiresAtomicReceiptBundle: true,
        uiApprovalCompanyId: UI_INSPECTION_ORGANIZATION_ID,
        uiCompanyName: UI_COMPANY_DISPLAY_NAME,
        uiApprovalTeamId: UI_AUDIT_APPROVAL_TEAM_ID,
        uiCompanyRequiredTeams: UI_INSPECTION_TEAM_DEFINITIONS.map(team => ({
          id: team.id,
          name: team.name,
        })),
        uiDesignAndInspectionCoverage: [
          "기능·정보구조",
          "UI·비주얼 시스템",
          "UX·사용성",
          "AX·에이전트 경험",
          "AI 상호작용",
          "기능 E2E",
          "가독성·디자인",
          "접근성·사용성",
          "독립 감사 승인",
        ],
        uiApprovalActorMustDifferFromWorkActor: true,
        uiApprovalMustBindWorkEvidenceDigest: true,
        partialReceiptConsumption: "blocked",
      },
      remediationLoop: {
        engine: "anti-seed-remediation-loop",
        autoStartOnRejectedAudit: this.autoStartRemediation,
        source: "rejected verification runs only",
        states: ["action_required", "resubmitted", "completed", "exhausted"],
        iterations: { default: this.remediationMaxIterations, minimum: 1, maximum: 20 },
        attemptUniqueness: ["runId globally", "loopId+iteration"],
        binding: ["taskId", "companyId", "teamId", "actorId", "chronologically newer run"],
        criteriaEvidence: "each SHA-256 must exist in the new run's same-institution evidenceRefs",
        resolution: "only the new verification institution result can resolve an action",
        completion: "only a later 6/6 approved verification run completes a loop",
        receiptBoundary: "loops never issue, replace, or consume completion receipts",
      },
      selfReportedScore: "ignored",
      workJournal: "ignored",
      complianceDenominator: "all active synchronized company/team scopes",
      companyScopeTeamId: COMPANY_SCOPE_TEAM_ID,
      directiveDelivery: {
        target: "NCO /api/task",
        ncoPriority: NCO_DIRECTIVE_PRIORITY,
        directiveOrder: ["remediation", "audit_required"],
        boundedBatchDefault: 5,
        retry: "exponential backoff; infrastructure failures maximum 5 minutes; audit-state failures maximum 1 hour",
        terminalWithoutReceipt: "automatically requeued; never abandoned",
        satisfaction: "only strict 6/6 Nova-AX evidence can complete a directive",
      },
    };
  }

  syncScopes(scopes: Array<{
    companyId: string;
    teamId: string;
    teamName: string;
    active: boolean;
    source?: string;
  }>): { synced: number; active: number } {
    const valid = scopes.filter(scope =>
      this.validId(scope.companyId)
      && this.validId(scope.teamId)
      && typeof scope.teamName === "string"
      && scope.teamName.trim().length > 0
    );
    const syncedAt = new Date().toISOString();
    const sources = [...new Set(valid.map(scope => scope.source || "nco"))];
    const update = this.db.transaction(() => {
      for (const source of sources) {
        this.db.prepare("UPDATE verification_scopes SET active=0 WHERE source=?").run(source);
      }
      const upsert = this.db.prepare(`
        INSERT INTO verification_scopes (
          company_id,team_id,team_name,active,source,last_seen_at
        ) VALUES (?,?,?,?,?,?)
        ON CONFLICT(company_id,team_id) DO UPDATE SET
          team_name=excluded.team_name,
          active=excluded.active,
          source=excluded.source,
          last_seen_at=excluded.last_seen_at
      `);
      for (const scope of valid) {
        upsert.run(
          scope.companyId, scope.teamId, scope.teamName,
          scope.active ? 1 : 0, scope.source || "nco", syncedAt
        );
      }

      // Sync audit directives for active scopes
      const activeScopes = valid.filter(s => s.active);

      // Check strict compliance for active scopes
      const complianceCheck = this.db.prepare(`
        WITH task_latest AS (
          SELECT company_id, team_id, task_id, status,
            ROW_NUMBER() OVER (PARTITION BY company_id, team_id, task_id ORDER BY created_at DESC, rowid DESC) AS position
          FROM verification_runs
          WHERE created_at > datetime('now','-30 days')
        ),
        resolved AS (
          SELECT company_id, team_id, COUNT(*) as verified_tasks,
            SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) as unresolved_failures
          FROM task_latest
          WHERE position=1
          GROUP BY company_id, team_id
        )
        SELECT company_id, team_id, verified_tasks, unresolved_failures
        FROM resolved
      `).all() as any[];

      const complianceMap = new Map(
        complianceCheck.map(row => [`${row.company_id}:${row.team_id}`, row])
      );

      const insertDirective = this.db.prepare(`
        INSERT OR IGNORE INTO verification_directives (
          id, company_id, team_id, loop_id, type, status, work_report_id, created_at, updated_at
        ) VALUES (?, ?, ?, '', 'audit_required', 'queued', ?, ?, ?)
      `);

      const reopenDirective = this.db.prepare(`
        UPDATE verification_directives
        SET status='queued', task_id=NULL, dispatched_at=NULL, last_error=NULL,
          attempt_count=0, next_attempt_at=NULL, updated_at=?
        WHERE work_report_id=? AND status IN ('completed','cancelled')
          AND COALESCE(last_error, '') NOT LIKE '${DIRECTIVE_RETRY_EXHAUSTED_PREFIX}%'
      `);

      const closeDirective = this.db.prepare(`
        UPDATE verification_directives
        SET status=?, next_attempt_at=NULL, updated_at=?
        WHERE type='audit_required' AND status IN ('queued', 'dispatched')
          AND subject_task_id IS NULL
          AND company_id=? AND team_id=?
      `);

      for (const scope of valid) {
        if (!scope.active) {
          closeDirective.run("cancelled", syncedAt, scope.companyId, scope.teamId);
          continue;
        }
        const comp = complianceMap.get(`${scope.companyId}:${scope.teamId}`) as any;
        const isCompliant = comp && comp.verified_tasks > 0 && comp.unresolved_failures === 0;

        if (!isCompliant) {
          const workReportId = `audit_req_${scope.companyId}_${scope.teamId}`;
          const inserted = insertDirective.run(
            `vdir_${randomUUID()}`, scope.companyId, scope.teamId, workReportId, syncedAt, syncedAt
          );
          if (inserted.changes === 0) reopenDirective.run(syncedAt, workReportId);
        } else {
          // Only actual strict 6/6 evidence satisfies an audit directive.
          closeDirective.run("completed", syncedAt, scope.companyId, scope.teamId);
        }
      }

      // Also cancel any open audit_required directives for scopes that are now inactive across the board
      this.db.prepare(`
        UPDATE verification_directives
        SET status='cancelled', next_attempt_at=NULL, updated_at=?
        WHERE type='audit_required' AND status IN ('queued', 'dispatched')
        AND (company_id || ':' || team_id) NOT IN (SELECT company_id || ':' || team_id FROM verification_scopes WHERE active=1)
      `).run(syncedAt);
    });
    update();
    this.audit("scope_sync", {
      details: { synced: valid.length, active: valid.filter(scope => scope.active).length, sources },
    });
    return { synced: valid.length, active: valid.filter(scope => scope.active).length };
  }

  getScopeRegistryCoverage(expectedActiveScopes: Array<{
    companyId: string;
    teamId: string;
  }>): {
    complete: boolean;
    expectedActiveScopes: number;
    registeredActiveScopes: number;
    missingScopes: string[];
    unexpectedScopes: string[];
  } {
    const expected = new Set(
      expectedActiveScopes.map(scope => `${scope.companyId}:${scope.teamId}`)
    );
    const registered = new Set(
      (this.db.prepare(`
        SELECT company_id, team_id
        FROM verification_scopes
        WHERE active=1 AND source='nco'
      `).all() as Array<{ company_id: string; team_id: string }>)
        .map(scope => `${scope.company_id}:${scope.team_id}`)
    );
    const missingScopes = [...expected].filter(scope => !registered.has(scope)).sort();
    const unexpectedScopes = [...registered].filter(scope => !expected.has(scope)).sort();
    return {
      complete: expected.size > 0
        && missingScopes.length === 0
        && unexpectedScopes.length === 0,
      expectedActiveScopes: expected.size,
      registeredActiveScopes: registered.size,
      missingScopes,
      unexpectedScopes,
    };
  }

  private queueCompletionAuditDirective(input: {
    taskId: string;
    companyId: string;
    teamId: string;
    reason: string;
  }): boolean {
    if (
      !this.validId(input.taskId)
      || !this.validId(input.companyId)
      || !this.validId(input.teamId)
      || !this.db.prepare(`
        SELECT 1 FROM verification_scopes
        WHERE company_id=? AND team_id=? AND active=1
      `).get(input.companyId, input.teamId)
    ) {
      return false;
    }
    const now = new Date().toISOString();
    const workReportId = `completion_audit_${input.taskId}`;
    const queued = this.db.transaction(() => {
      const inserted = this.db.prepare(`
        INSERT OR IGNORE INTO verification_directives (
          id, company_id, team_id, subject_task_id, loop_id, type, status,
          work_report_id, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, '', 'audit_required', 'queued', ?, ?, ?, ?)
      `).run(
        `vdir_${randomUUID()}`,
        input.companyId,
        input.teamId,
        input.taskId,
        workReportId,
        input.reason.slice(0, 1_000),
        now,
        now
      );
      if (inserted.changes > 0) return true;
      const reopened = this.db.prepare(`
        UPDATE verification_directives
        SET status='queued', task_id=NULL, dispatched_at=NULL,
          last_error=?, next_attempt_at=NULL, updated_at=?
        WHERE work_report_id=? AND status IN ('completed','cancelled')
          AND COALESCE(last_error, '') NOT LIKE '${DIRECTIVE_RETRY_EXHAUSTED_PREFIX}%'
      `).run(input.reason.slice(0, 1_000), now, workReportId);
      return reopened.changes > 0;
    })();
    if (queued) {
      this.audit("completion_audit_queued", {
        taskId: input.taskId,
        companyId: input.companyId,
        teamId: input.teamId,
        details: { priority: NCO_DIRECTIVE_PRIORITY, reason: input.reason },
      });
    }
    return queued;
  }

  private queueRemediationDirective(input: {
    loopId: string;
    companyId: string;
    teamId: string;
    iteration: number;
  }, now: string): void {
    const workReportId = `remediation_${input.loopId}_${input.iteration}`;
    const active = this.db.prepare(`
      SELECT id FROM verification_directives
      WHERE company_id=? AND team_id=? AND loop_id=? AND type='remediation'
        AND status IN ('queued','dispatched')
      LIMIT 1
    `).get(input.companyId, input.teamId, input.loopId) as { id: string } | undefined;
    if (active) {
      this.db.prepare(`
        UPDATE verification_directives
        SET status='queued', work_report_id=?, task_id=NULL, dispatched_at=NULL,
          last_error=NULL, attempt_count=0, next_attempt_at=NULL, updated_at=?
        WHERE id=?
      `).run(workReportId, now, active.id);
      return;
    }
    this.db.prepare(`
      INSERT INTO verification_directives (
        id,company_id,team_id,loop_id,type,status,work_report_id,created_at,updated_at
      ) VALUES (?,?,?,?, 'remediation','queued',?,?,?)
    `).run(
      `vdir_${randomUUID()}`, input.companyId, input.teamId, input.loopId,
      workReportId, now, now
    );
  }

  private reconcileActiveLoopDirectives(): void {
    const loops = this.db.prepare(`
      SELECT id, company_id, team_id, current_iteration
      FROM verification_loops
      WHERE status IN ('action_required','resubmitted')
      ORDER BY created_at, id
    `).all() as Array<{
      id: string;
      company_id: string;
      team_id: string;
      current_iteration: number;
    }>;
    const now = new Date().toISOString();
    const reconcile = this.db.transaction(() => {
      const hasActiveDirective = this.db.prepare(`
        SELECT 1 FROM verification_directives
        WHERE loop_id=? AND type='remediation'
          AND (
            status IN ('queued','dispatched')
            OR (
              status='cancelled'
              AND COALESCE(last_error, '') LIKE '${DIRECTIVE_RETRY_EXHAUSTED_PREFIX}%'
            )
          )
      `);
      for (const loop of loops) {
        if (hasActiveDirective.get(loop.id)) continue;
        this.queueRemediationDirective({
          companyId: loop.company_id,
          teamId: loop.team_id,
          loopId: loop.id,
          iteration: Number(loop.current_iteration),
        }, now);
      }
    });
    reconcile();
  }

  private closeRemediationDirective(
    loopId: string,
    status: "completed" | "cancelled",
    now: string,
    lastError: string | null = null
  ): void {
    this.db.prepare(`
      UPDATE verification_directives
      SET status=?, last_error=?, next_attempt_at=NULL, updated_at=?
      WHERE loop_id=? AND type='remediation' AND status IN ('queued','dispatched')
    `).run(status, lastError, now, loopId);
  }

  /**
   * Self-heal task-specific audit_required directives that were falsely closed
   * by legacy scope-wide completion (another same-scope task's consumed receipt).
   * Only reopens active-scope completed directives that still lack a consumed
   * approved receipt bound to their own subject_task_id/company_id/team_id.
   */
  private reconcileFalselyCompletedTaskAuditDirectives(): number {
    const reason = "task-specific audit_required completed without a consumed approved receipt for this subject task; requeued for self-healing";
    const rows = this.db.prepare(`
      SELECT d.id, d.company_id, d.team_id, d.subject_task_id, d.task_id, d.type
      FROM verification_directives d
      JOIN verification_scopes s
        ON s.company_id=d.company_id AND s.team_id=d.team_id AND s.active=1
      WHERE d.type='audit_required'
        AND d.status='completed'
        AND d.subject_task_id IS NOT NULL
        AND TRIM(d.subject_task_id)!=''
        AND NOT EXISTS (
          SELECT 1
          FROM verification_receipts r
          JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
          JOIN verification_runs v ON v.id=r.run_id
          WHERE r.task_id=d.subject_task_id
            AND r.company_id=d.company_id
            AND r.team_id=d.team_id
            AND v.status='approved'
        )
      ORDER BY d.updated_at, d.id
      LIMIT 100
    `).all() as Array<{
      id: string;
      company_id: string;
      team_id: string;
      subject_task_id: string;
      task_id: string | null;
      type: string;
    }>;
    if (rows.length === 0) return 0;

    let requeued = 0;
    const now = new Date().toISOString();
    const reopen = this.db.prepare(`
      UPDATE verification_directives
      SET status='queued', task_id=NULL, dispatched_at=NULL,
        next_attempt_at=NULL, attempt_count=0, last_error=?, updated_at=?
      WHERE id=? AND status='completed'
        AND subject_task_id IS NOT NULL AND TRIM(subject_task_id)!=''
        AND EXISTS (
          SELECT 1
          FROM verification_scopes s
          WHERE s.company_id=verification_directives.company_id
            AND s.team_id=verification_directives.team_id
            AND s.active=1
        )
        AND NOT EXISTS (
          SELECT 1
          FROM verification_receipts r
          JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
          JOIN verification_runs v ON v.id=r.run_id
          WHERE r.task_id=verification_directives.subject_task_id
            AND r.company_id=verification_directives.company_id
            AND r.team_id=verification_directives.team_id
            AND v.status='approved'
        )
    `);
    const heal = this.db.transaction(() => {
      for (const row of rows) {
        const updated = reopen.run(reason.slice(0, 1_000), now, row.id);
        if (updated.changes === 0) continue;
        this.audit("task_audit_false_completion_requeued", {
          taskId: row.subject_task_id,
          companyId: row.company_id,
          teamId: row.team_id,
          details: {
            directiveId: row.id,
            directiveType: row.type,
            subjectTaskId: row.subject_task_id,
            priorNcoTaskId: row.task_id,
            reason,
          },
        });
        requeued++;
      }
    });
    heal();
    if (requeued > 0) {
      this.audit("task_audit_false_completion_reconcile", {
        details: {
          scanned: rows.length,
          requeued,
          reason,
        },
      });
    }
    return requeued;
  }

  private exhaustDirective(
    row: {
      id: string;
      company_id: string;
      team_id: string;
      subject_task_id: string | null;
      type: string;
      task_id?: string | null;
    },
    attemptCount: number,
    reason: string
  ): boolean {
    const now = new Date().toISOString();
    const lastError = `${DIRECTIVE_RETRY_EXHAUSTED_PREFIX} after ${attemptCount} attempts: ${reason}`
      .slice(0, 1_000);
    const updated = this.db.prepare(`
      UPDATE verification_directives
      SET status='cancelled', next_attempt_at=NULL, last_error=?, updated_at=?
      WHERE id=? AND status IN ('queued','dispatched')
    `).run(lastError, now, row.id);
    if (updated.changes === 0) return false;
    this.audit("directive_retry_exhausted", {
      taskId: row.subject_task_id || undefined,
      companyId: row.company_id,
      teamId: row.team_id,
      details: {
        directiveId: row.id,
        directiveType: row.type,
        priorNcoTaskId: row.task_id || undefined,
        attemptCount,
        maxAttempts: VERIFICATION_DIRECTIVE_MAX_ATTEMPTS,
        reason,
      },
    });
    return true;
  }

  private async reconcileDispatchedDirectives(
    client: VerificationDirectiveClient
  ): Promise<{ requeued: number; exhausted: number }> {
    if (!client.getTask) return { requeued: 0, exhausted: 0 };
    const rows = this.db.prepare(`
      SELECT id, task_id, company_id, team_id, subject_task_id, type,
        attempt_count, dispatched_at
      FROM verification_directives
      WHERE status='dispatched'
        AND (next_attempt_at IS NULL OR next_attempt_at<=?)
      ORDER BY dispatched_at, id
      LIMIT 100
    `).all(new Date().toISOString()) as Array<{
      id: string;
      task_id: string | null;
      company_id: string;
      team_id: string;
      subject_task_id: string | null;
      type: string;
      attempt_count: number;
      dispatched_at: string | null;
    }>;
    const terminal = new Set([
      "completed", "failed", "timed_out", "cancelled", "lease_expired",
    ]);
    let requeued = 0;
    let exhausted = 0;
    for (const row of rows) {
      const dispatchedAt = Date.parse(row.dispatched_at || "");
      const ageMs = Number.isFinite(dispatchedAt) ? Date.now() - dispatchedAt : Infinity;
      let reason = "";
      try {
        if (!row.task_id) {
          reason = "dispatched directive has no NCO task id";
        } else {
          const response = await client.getTask(row.task_id);
          const task = response?.task || response;
          const status = String(task?.status || "").toLowerCase();
          if (terminal.has(status)) {
            if (status === "completed" && ageMs < 60_000) continue;
            reason = status === "completed"
              ? "NCO audit task completed without a consumed 6/6 receipt"
              : `NCO audit task ended as ${status}`;
          } else if (ageMs >= 45 * 60_000) {
            reason = `NCO audit task remained ${status || "unknown"} beyond 45 minutes`;
          }
        }
      } catch (error) {
        if (ageMs < 5 * 60_000) continue;
        const statusError = `NCO audit task status unavailable: ${
          error instanceof Error ? error.message : String(error)
        }`;
        // 상태를 읽지 못했다고 원래 task_id를 버리고 새 작업을 만들면 동일 감사 작업이
        // 중복 실행된다. 기존 dispatched 결박을 보존하고 상태 조회만 지수 백오프한다.
        const attemptCount = Math.max(1, Number(row.attempt_count || 0));
        const backoffMs = Math.min(
          INFRA_BACKOFF_MAX_MS,
          30_000 * (2 ** Math.min(attemptCount - 1, 4))
        );
        const now = new Date();
        this.db.prepare(`
          UPDATE verification_directives
          SET last_error=?, next_attempt_at=?, updated_at=?
          WHERE id=? AND status='dispatched'
        `).run(
          statusError.slice(0, 1_000),
          new Date(now.getTime() + backoffMs).toISOString(),
          now.toISOString(),
          row.id
        );
        this.audit("directive_status_check_failed", {
          taskId: row.subject_task_id || undefined,
          companyId: row.company_id,
          teamId: row.team_id,
          details: {
            directiveId: row.id,
            directiveType: row.type,
            ncoTaskId: row.task_id,
            retryAt: new Date(now.getTime() + backoffMs).toISOString(),
            error: statusError,
          },
        });
        continue;
      }
      if (!reason) continue;

      const attemptCount = Math.max(1, Number(row.attempt_count || 0));
      if (attemptCount >= VERIFICATION_DIRECTIVE_MAX_ATTEMPTS) {
        if (this.exhaustDirective(row, attemptCount, reason)) exhausted++;
        continue;
      }
      // 상태 조회 자체가 실패한 경우는 감사 판정 실패가 아니라 전송 계층 장애다.
      // 오래된 directive도 인프라 복구 후 5분 안에 다시 확인할 수 있게 상한을 분리한다.
      const backoffMs = isInfrastructureFailure(reason)
        ? Math.min(INFRA_BACKOFF_MAX_MS, 30_000 * (2 ** Math.min(attemptCount - 1, 4)))
        : Math.min(
          60 * 60_000,
          60_000 * (2 ** Math.min(attemptCount - 1, 6))
        );
      const now = new Date();
      const updated = this.db.prepare(`
        UPDATE verification_directives
        SET status='queued', task_id=NULL, dispatched_at=NULL, last_error=?,
          next_attempt_at=?, updated_at=?
        WHERE id=? AND status='dispatched'
      `).run(
        reason.slice(0, 1_000),
        new Date(now.getTime() + backoffMs).toISOString(),
        now.toISOString(),
        row.id
      );
      if (updated.changes === 0) continue;
      this.audit("directive_requeued", {
        taskId: row.subject_task_id || undefined,
        companyId: row.company_id,
        teamId: row.team_id,
        details: {
          directiveId: row.id,
          directiveType: row.type,
          priorNcoTaskId: row.task_id,
          reason,
          retryAt: new Date(now.getTime() + backoffMs).toISOString(),
        },
      });
      requeued++;
    }
    return { requeued, exhausted };
  }

  async dispatchDirectives(
    client: VerificationDirectiveClient,
    options: { limit?: number; projectDir?: string } = {}
  ): Promise<{
    selected: number;
    dispatched: number;
    errors: number;
    requeued: number;
    exhausted: number;
    pruned: number;
    capacityDeferred: number;
    directiveIds: string[];
  }> {
    const falselyCompletedRequeued = this.reconcileFalselyCompletedTaskAuditDirectives();
    const reconciled = await this.reconcileDispatchedDirectives(client);
    const requeued = falselyCompletedRequeued + reconciled.requeued;
    const requestedLimit = Number(options.limit ?? 5);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 50)
      : 5;
    const projectDir = options.projectDir || process.cwd();
    const rows = this.db.prepare(`
      SELECT d.*, l.task_id AS verification_task_id,
        l.current_iteration AS current_iteration, l.status AS loop_status
      FROM verification_directives d
      LEFT JOIN verification_loops l ON l.id=d.loop_id
      WHERE d.status='queued'
        AND (d.next_attempt_at IS NULL OR d.next_attempt_at<=?)
        AND (
          d.type='audit_required'
          OR l.status IN ('action_required','resubmitted')
        )
      ORDER BY
        CASE d.type WHEN 'remediation' THEN 0 ELSE 1 END,
        d.created_at,
        d.id
      LIMIT ?
    `).all(new Date().toISOString(), limit) as any[];
    let dispatched = 0;
    let errors = 0;
    let exhausted = reconciled.exhausted;
    let pruned = 0;
    let capacityDeferred = 0;
    const directiveIds: string[] = [];
    for (const row of rows) {
      directiveIds.push(row.id);
      const priorAttemptCount = Math.max(0, Number(row.attempt_count || 0));
      const priorError = String(row.last_error || "");
      // 업그레이드 전에 이미 예산을 넘긴 queued 적체도 새 NCO 작업을 한 번 더
      // 만들지 않는다. 단, task를 만들지 못한 순수 전송 장애는 저빈도 복구를 계속한다.
      // 인프라 실패는 일반 예산에서 면제하되, 절대 상한은 넘기지 못한다. 면제에
      // 천장이 없으면 NCO 가 죽어 있는 동안 같은 지시가 영원히 재발송된다.
      if (priorAttemptCount >= VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS
        || (priorAttemptCount >= VERIFICATION_DIRECTIVE_MAX_ATTEMPTS
          && !isInfrastructureFailure(priorError))) {
        if (this.exhaustDirective(
          row,
          priorAttemptCount,
          priorError || "dispatch retry budget reached before task creation"
        )) exhausted++;
        continue;
      }
      const companyScope = row.team_id === COMPANY_SCOPE_TEAM_ID;
      const subjectTaskId = typeof row.subject_task_id === "string"
        ? row.subject_task_id
        : "";
      // Legacy NCO releases could recursively send an audit worker itself
      // through the organization completion gate.  Never dispatch another
      // 6/6 audit for that control-plane subject: it cannot produce business
      // evidence and creates an unbounded reviewing/directive chain.
      if (row.type === "audit_required" && subjectTaskId && client.getTask) {
        try {
          const subject = await client.getTask(subjectTaskId);
          if (isNcoAuditControlPlaneTask(subject)) {
            const now = new Date().toISOString();
            const reason = "invalid nested audit-control subject; directive pruned";
            const updated = this.db.prepare(`
              UPDATE verification_directives
              SET status='cancelled', next_attempt_at=NULL, last_error=?, updated_at=?
              WHERE id=? AND status='queued'
            `).run(reason, now, row.id);
            if (updated.changes > 0) {
              this.audit("nested_audit_directive_pruned", {
                taskId: subjectTaskId,
                companyId: row.company_id,
                teamId: row.team_id,
                details: { directiveId: row.id, reason },
              });
              pruned++;
            }
            continue;
          }
        } catch {
          // Preserve the existing dispatch/backoff behavior when NCO status
          // lookup itself is unavailable; createTask owns transport errors.
        }
      }
      const actions = row.type === "remediation"
        ? (this.db.prepare(`
            SELECT institution, failure, action, pass_criteria, evidence_required_json
            FROM verification_remediations
            WHERE loop_id=? AND iteration=? AND status='pending'
            ORDER BY institution, failure
          `).all(row.loop_id, row.current_iteration) as any[])
        : [];
      const actionText = actions.length > 0
        ? actions.map(action => {
            let evidenceRequired: string[] = [];
            try {
              const parsed = JSON.parse(action.evidence_required_json);
              if (Array.isArray(parsed)) {
                evidenceRequired = parsed.filter(
                  (item): item is string => typeof item === "string" && item.length > 0
                );
              }
            } catch {
              evidenceRequired = [];
            }
            return `- ${action.institution}: ${action.action}\n`
              + `  통과기준: ${action.pass_criteria}\n`
              + `  필요증거: ${evidenceRequired.join(", ") || "독립 검증 증거"}`;
          }).join("\n")
        : "- 현재 회사/팀 범위의 실제 작업 결과를 수집하고 6개 검증기관에 제출한다.";
      const prompt = [
        "[컨텍스트]",
        `Nova-AX 최고 검증 지휘관의 ${row.type === "remediation" ? "반시드 교정" : "정기 감사"} 지시다.`,
        `회사=${row.company_id}, 범위=${companyScope ? "회사 자체" : row.team_id}`,
        subjectTaskId ? `감사 대상 원본 작업=${subjectTaskId}` : "",
        row.verification_task_id ? `검증 작업=${row.verification_task_id}, 루프=${row.loop_id}, 반복=${row.current_iteration}` : "",
        "[목표]",
        "최우선 목표: 모든 회사·팀의 작업 보고 의무 수신 및 6/6 감사 통과.",
        "실제 산출물과 독립적인 기계 증거를 Nova-AX 6개 기관에 제출하고, 6/6 승인 영수증을 받아 완료 이벤트에 결박한다.",
        "[제약]",
        "자가보고, 작업일지, LLM 주장, 자체 점수만으로 통과를 주장하지 않는다. 미통과 상태를 완료로 보고하지 않는다.",
        "[조치]",
        actionText,
        "[출력형식]",
        "검증 runId, 기관별 판정, receiptId(승인 시), 남은 실패와 증거 경로를 포함한 감사 보고.",
        subjectTaskId
          ? `승인 후 NCO POST /api/tasks/${subjectTaskId}/verification에 receiptId와 actorId를 제출해 원본 작업을 최종 완료한다.`
          : "승인 후 Nova-AX POST /api/activity에 action을 정확히 task_complete로 두고, 승인 영수증에 결박된 정확한 taskId/companyId/teamId/receiptId, 영수증 actorId와 동일한 agentId, 고유 id와 description을 제출해 영수증을 소비한다. activity 응답의 id를 보고한다.",
        "[검증기준]",
        "Nova-AX의 새 검증 실행이 6/6 approved이고, 열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다.",
      ].filter(Boolean).join("\n");
      try {
        const metadata: Record<string, unknown> = {
          projectDir,
          workReportId: row.work_report_id,
          workflowIntent: "routine",
          workflowStage: "verification",
          allowProviderFailover: true,
          organizationId: row.company_id,
          subjectKind: companyScope ? "organization" : "team",
          subjectId: companyScope ? row.company_id : row.team_id,
          verificationDirectiveId: row.id,
          verificationLoopId: row.loop_id || undefined,
          auditControlPlane: true,
          scoreEligible: false,
          localNetworkAccess: true,
          subjectTaskId: subjectTaskId || undefined,
        };
        if (!companyScope) metadata.teamId = row.team_id;
        const taskCapabilities = DIRECTIVE_TASK_CAPABILITIES[row.type]
          ?? DIRECTIVE_TASK_CAPABILITIES.audit_required;
        const resolution = await resolveDirectiveExecutor(
          client,
          companyScope ? "organization" : "team",
          companyScope ? row.company_id : row.team_id,
          taskCapabilities,
        );
        const executor = resolution.executor;
        // 정원 소진으로 배정이 비었는데도 라우터 폴백으로 밀어 넣으면, 그 작업이
        // 다시 정원을 먹어 다음 배정을 막는다. 실측: 유효 리스를 쥔 running 작업이
        // 전부 이 감사 지시들이었고 배정 성공률이 20% 로 떨어졌다. 창 안에서는
        // 물러나서 정원이 풀릴 시간을 준다. 창 밖이면 감사가 영구 정지하지 않도록
        // 폴백으로 내보낸다(fail-open).
        if (!executor && resolution.saturated && this.withinCapacityDeferWindow(row)) {
          const retryAt = new Date(Date.now() + CAPACITY_DEFER_BACKOFF_MS).toISOString();
          this.db.prepare(`
            UPDATE verification_directives
            SET next_attempt_at=?, last_error=?, updated_at=?
            WHERE id=? AND status='queued'
          `).run(retryAt, CAPACITY_DEFER_REASON, new Date().toISOString(), row.id);
          this.audit("directive_capacity_deferred", {
            companyId: row.company_id,
            teamId: row.team_id,
            details: { directiveId: row.id, directiveType: row.type, retryAt },
          });
          capacityDeferred++;
          continue;
        }
        metadata.providerAssignmentCapabilities = [...taskCapabilities];
        metadata.providerAssignmentExecutor = executor ?? null;
        metadata.providerAssignmentSaturated = resolution.saturated;
        const response = await client.createTask(
          prompt,
          executor,
          NCO_DIRECTIVE_PRIORITY,
          metadata
        );
        const taskId = response?.taskId || response?.id;
        if (!taskId) throw new Error("NCO task response did not include a task id");
        const now = new Date().toISOString();
        this.db.prepare(`
          UPDATE verification_directives
          SET status='dispatched', task_id=?, dispatched_at=?, last_error=NULL,
            attempt_count=attempt_count+1, next_attempt_at=NULL, updated_at=?
          WHERE id=? AND status='queued'
        `).run(taskId, now, now, row.id);
        this.audit("directive_dispatched", {
          taskId: row.verification_task_id || undefined,
          companyId: row.company_id,
          teamId: row.team_id,
          details: {
            directiveId: row.id,
            directiveType: row.type,
            ncoTaskId: taskId,
            deduplicated: response.deduplicated === true,
          },
        });
        dispatched++;
      } catch (error) {
        const attemptCount = Number(row.attempt_count || 0) + 1;
        const message = error instanceof Error ? error.message : String(error);
        if (attemptCount >= VERIFICATION_DIRECTIVE_ABSOLUTE_MAX_ATTEMPTS
          || (!isInfrastructureFailure(message)
            && attemptCount >= VERIFICATION_DIRECTIVE_MAX_ATTEMPTS)) {
          if (this.exhaustDirective(row, attemptCount, message)) exhausted++;
          errors++;
          continue;
        }
        // NCO 다운/포화로 인한 전송 실패는 감사 판정 실패가 아니다. 같은 곡선으로
        // 백오프하면 몇 번의 인프라 장애만으로 지시가 1시간씩 잠겨 적체된다.
        const backoffMs = isInfrastructureFailure(message)
          ? Math.min(INFRA_BACKOFF_MAX_MS, 30_000 * (2 ** Math.min(attemptCount - 1, 4)))
          : Math.min(60 * 60_000, 60_000 * (2 ** Math.min(attemptCount - 1, 6)));
        const now = new Date();
        this.db.prepare(`
          UPDATE verification_directives
          SET last_error=?, attempt_count=?, next_attempt_at=?, updated_at=?
          WHERE id=? AND status='queued'
        `).run(
          message.slice(0, 1_000),
          attemptCount,
          new Date(now.getTime() + backoffMs).toISOString(),
          now.toISOString(),
          row.id
        );
        this.audit("directive_dispatch_failed", {
          taskId: row.verification_task_id || undefined,
          companyId: row.company_id,
          teamId: row.team_id,
          details: { directiveId: row.id, directiveType: row.type, attemptCount, error: message },
        });
        errors++;
      }
    }
    return {
      selected: rows.length, dispatched, errors, requeued, exhausted, pruned,
      capacityDeferred, directiveIds,
    };
  }

  /**
   * 이 지시가 아직 정원 소진을 이유로 물러날 수 있는 창 안에 있는지 판정한다.
   * 기준점은 지시 생성 시각이다 — 물러날 때마다 갱신되는 값을 쓰면 포화가 지속되는
   * 한 창이 영원히 리셋되어 감사가 정지한다.
   */
  private withinCapacityDeferWindow(row: { created_at?: string }): boolean {
    const createdAt = Date.parse(String(row.created_at ?? ""));
    if (!Number.isFinite(createdAt)) return false;
    return Date.now() - createdAt < CAPACITY_DEFER_WINDOW_MS;
  }

  private validId(value: unknown): value is string {
    return typeof value === "string" && ID_RE.test(value);
  }

  private provenanceFailures(provenance: EvidenceProvenance | undefined, actorId: string): string[] {
    const failures: string[] = [];
    if (!provenance) return ["provenance is required"];
    if (UNTRUSTED_KINDS.has(provenance.kind)) failures.push(`untrusted provenance kind: ${provenance.kind}`);
    if (!provenance.machineProduced) failures.push("evidence is not machine-produced");
    if (!provenance.producer || provenance.producer === actorId) failures.push("evidence is not independently produced");
    if (!SHA256_RE.test(provenance.evidenceHash || "")) failures.push("invalid evidence hash");
    const observed = Date.parse(provenance.observedAt);
    const age = Date.now() - observed;
    if (!Number.isFinite(observed)) failures.push("invalid observedAt");
    else {
      if (age > this.maxEvidenceAgeMs) failures.push("evidence is stale");
      if (age < -5 * 60 * 1000) failures.push("evidence timestamp is in the future");
    }
    return failures;
  }

  private result(institution: InstitutionId, failures: string[], evidenceRefs: string[]): InstitutionResult {
    const definition = INSTITUTIONS.find(item => item.id === institution)!;
    return {
      institution,
      name: definition.name,
      passed: failures.length === 0,
      failures: [...new Set(failures)],
      evidenceRefs: [...new Set(evidenceRefs.filter(ref => SHA256_RE.test(ref)))],
    };
  }

  async submit(submission: VerificationSubmission): Promise<VerificationDecision> {
    const runId = `vrun_${randomUUID()}`;
    const createdAt = new Date().toISOString();
    const evidenceDigest = stableEvidenceDigest(submission);
    let observation: ArtifactObservation | null = null;
    let observationError = "";
    try {
      observation = await this.observer.observe(submission?.artifact?.uri || "");
    } catch (error) {
      observationError = error instanceof Error ? error.message : String(error);
    }

    const identityFailures: string[] = [];
    for (const [field, value] of [
      ["taskId", submission?.taskId],
      ["companyId", submission?.companyId],
      ["teamId", submission?.teamId],
      ["actorId", submission?.actorId],
    ] as const) {
      if (!this.validId(value)) identityFailures.push(`${field} is invalid`);
    }

    const inspectionFailures = [...identityFailures];
    const inspectionRefs: string[] = [];
    if (!observation) inspectionFailures.push(`artifact observation failed: ${observationError || "unknown"}`);
    else {
      inspectionRefs.push(observation.sha256);
      if (observation.statusCode < 200 || observation.statusCode >= 300) inspectionFailures.push("artifact is not reachable");
      if (observation.byteSize <= 0) inspectionFailures.push("artifact is empty");
      if (observation.draftSignals.length > 0) inspectionFailures.push(...observation.draftSignals);
      if (submission?.artifact?.expectedSha256 !== observation.sha256) inspectionFailures.push("artifact hash mismatch");
    }
    if (!FINAL_ARTIFACT_STATES.has(String(submission?.artifact?.status || "").toLowerCase())) {
      inspectionFailures.push("artifact is not in a final state");
    }
    if (CONTENT_TASKS.has(submission?.taskType)) {
      if (!/^https?:\/\//i.test(submission?.artifact?.uri || "")) inspectionFailures.push("published content requires a live HTTP artifact");
      const minChars = submission.taskType === "blog" ? 1200 : 80;
      if (!observation || observation.visibleCharacters < minChars) {
        inspectionFailures.push(`content is below the ${minChars}-character quality floor`);
      }
      const publishedAt = Date.parse(submission?.artifact?.publishedAt || "");
      if (!Number.isFinite(publishedAt) || publishedAt > Date.now() + 5 * 60 * 1000) {
        inspectionFailures.push("valid publish proof is required");
      }
    }

    const uiInspection = submission?.uiInspection;
    const uiClassificationFailures: string[] = [];
    if (!uiInspection || typeof uiInspection.required !== "boolean") {
      uiClassificationFailures.push("mandatory UI inspection classification is missing");
    } else {
      if (typeof uiInspection.reason !== "string" || uiInspection.reason.trim().length < 4) {
        uiClassificationFailures.push("UI inspection classification reason is required");
      }
      uiClassificationFailures.push(
        ...this.provenanceFailures(uiInspection.provenance, submission?.actorId)
          .map(item => `UI inspection classification: ${item}`)
      );
    }
    const artifactSignalsUi = CONTENT_TASKS.has(submission?.taskType)
      || /^text\/html\b/i.test(observation?.contentType || "")
      || /\.html?(?:$|[?#])/i.test(submission?.artifact?.uri || "");
    if (artifactSignalsUi && uiInspection?.required !== true) {
      uiClassificationFailures.push("observed UI artifact cannot be classified as non-UI");
    }
    const isUiApprovalScope =
      submission?.companyId === UI_INSPECTION_ORGANIZATION_ID
      && submission?.teamId === UI_AUDIT_APPROVAL_TEAM_ID;
    if (isUiApprovalScope && uiInspection?.required !== true) {
      uiClassificationFailures.push("UI independent approval scope requires UI classification");
    }
    if (
      isUiApprovalScope
      && !SHA256_RE.test(uiInspection?.workEvidenceDigest || "")
    ) {
      uiClassificationFailures.push("UI independent approval must bind the work evidence digest");
    }

    const validationFailures = [...identityFailures];
    validationFailures.push(...this.provenanceFailures(submission?.integrityAttestation?.provenance, submission?.actorId));
    validationFailures.push(...uiClassificationFailures);
    if (!observation || submission?.integrityAttestation?.observedSha256 !== observation.sha256) {
      validationFailures.push("independent attestation does not match the observed artifact");
    }

    const measurementFailures = [...identityFailures];
    if (!Array.isArray(submission?.measurements) || submission.measurements.length === 0) {
      measurementFailures.push("at least one measured KPI is required");
    } else {
      for (const metric of submission.measurements) {
        measurementFailures.push(...this.provenanceFailures(metric.provenance, submission.actorId).map(item => `${metric.name || "metric"}: ${item}`));
        if (![metric.baseline, metric.current, metric.target, metric.sampleSize].every(Number.isFinite)) {
          measurementFailures.push(`${metric.name || "metric"}: non-finite measurement`);
        }
        if (metric.sampleSize < 1) measurementFailures.push(`${metric.name || "metric"}: sampleSize must be positive`);
        const targetMet = metric.direction === "higher_is_better"
          ? metric.current >= metric.target
          : metric.direction === "lower_is_better"
            ? metric.current <= metric.target
            : false;
        if (!targetMet) measurementFailures.push(`${metric.name || "metric"}: target not met`);
      }
    }

    const performanceFailures = [...identityFailures];
    if (!Array.isArray(submission?.testRuns) || submission.testRuns.length === 0) {
      performanceFailures.push("at least one executed test is required");
    } else {
      for (const test of submission.testRuns) {
        performanceFailures.push(...this.provenanceFailures(test.provenance, submission.actorId).map(item => `${test.name || "test"}: ${item}`));
        if (test.exitCode !== 0) performanceFailures.push(`${test.name || "test"}: exitCode ${test.exitCode}`);
        if (!Number.isFinite(test.durationMs) || test.durationMs <= 0) performanceFailures.push(`${test.name || "test"}: invalid duration`);
        if (!SHA256_RE.test(test.commandHash || "")) performanceFailures.push(`${test.name || "test"}: invalid command hash`);
        if (!SHA256_RE.test(test.outputHash || "")) performanceFailures.push(`${test.name || "test"}: invalid output hash`);
      }
      if (
        isUiApprovalScope
        && !submission.testRuns.some(test => UI_TEST_NAME_RE.test(test.name || ""))
      ) {
        performanceFailures.push("UI independent approval requires browser or visual test evidence");
      }
    }

    const optimizationFailures = [...identityFailures];
    optimizationFailures.push(...this.provenanceFailures(submission?.optimization?.provenance, submission?.actorId));
    if (!submission?.optimization?.regressionGuardPassed) optimizationFailures.push("regression guard did not pass");
    if (!SHA256_RE.test(submission?.optimization?.evidenceHash || "")) optimizationFailures.push("invalid optimization evidence hash");
    if (!Array.isArray(submission?.measurements) || submission.measurements.length === 0) {
      optimizationFailures.push("optimization requires baseline measurements");
    } else {
      let improved = false;
      for (const metric of submission.measurements) {
        const delta = metric.direction === "higher_is_better"
          ? metric.current - metric.baseline
          : metric.baseline - metric.current;
        if (delta < 0) optimizationFailures.push(`${metric.name || "metric"}: regression detected`);
        if (delta > 0) improved = true;
      }
      if (!improved) optimizationFailures.push("no measured improvement over baseline");
    }

    const goalFailures = [...identityFailures];
    goalFailures.push(...this.provenanceFailures(submission?.goalAttestation?.provenance, submission?.actorId));
    if (!Array.isArray(submission?.requirements) || submission.requirements.length === 0) {
      goalFailures.push("at least one requirement is required");
    } else {
      for (const requirement of submission.requirements) {
        if (!this.validId(requirement.id)) goalFailures.push("requirement id is invalid");
        if (!requirement.satisfied) goalFailures.push(`${requirement.id || "requirement"} is not satisfied`);
        if (!Array.isArray(requirement.evidenceHashes) || requirement.evidenceHashes.length === 0) {
          goalFailures.push(`${requirement.id || "requirement"} has no evidence`);
        } else if (requirement.evidenceHashes.some(hash => !SHA256_RE.test(hash))) {
          goalFailures.push(`${requirement.id || "requirement"} has an invalid evidence hash`);
        }
      }
      if (
        isUiApprovalScope
        && !submission.requirements.some(requirement =>
          UI_REQUIREMENT_ID_RE.test(requirement.id || "")
        )
      ) {
        goalFailures.push("UI independent approval requires a UI-specific requirement");
      }
    }

    const results = [
      this.result("inspection", inspectionFailures, inspectionRefs),
      this.result("validation", validationFailures, [submission?.integrityAttestation?.observedSha256]),
      this.result("measurement", measurementFailures, submission?.measurements?.map(item => item.provenance?.evidenceHash) || []),
      this.result("performance", performanceFailures, submission?.testRuns?.map(item => item.outputHash) || []),
      this.result("optimization", optimizationFailures, [submission?.optimization?.evidenceHash]),
      this.result("goal", goalFailures, submission?.requirements?.flatMap(item => item.evidenceHashes) || []),
    ];
    const passedInstitutions = results.filter(item => item.passed).length;
    const status: "approved" | "rejected" = passedInstitutions === 6 ? "approved" : "rejected";

    const evidenceSummary = {
      artifact: observation,
      claimedArtifactHash: submission?.artifact?.expectedSha256 || null,
      measurementEvidence: submission?.measurements?.map(item => item.provenance?.evidenceHash).filter(Boolean) || [],
      testEvidence: submission?.testRuns?.map(item => item.outputHash).filter(Boolean) || [],
      requirementEvidence: submission?.requirements?.flatMap(item => item.evidenceHashes).filter(Boolean) || [],
      uiInspection: uiInspection
        ? {
            required: uiInspection.required,
            reason: uiInspection.reason,
            provenance: uiInspection.provenance,
            artifactSignalsUi,
            workEvidenceDigest: uiInspection.workEvidenceDigest || null,
          }
        : null,
      ignoredClaims: {
        selfReportedScorePresent: Number.isFinite(submission?.selfReportedScore),
        workJournalPresent: typeof submission?.workJournal === "string" && submission.workJournal.length > 0,
      },
    };

    let receiptId: string | undefined;
    let issuedAt: string | undefined;
    let remediationLoop: VerificationLoopState | undefined;
    this.db.transaction(() => {
      this.db.prepare(`
        INSERT INTO verification_runs (
          id,task_id,company_id,team_id,actor_id,task_type,status,passed_institutions,
          evidence_digest,evidence_summary_json,results_json,created_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        runId, submission?.taskId || "", submission?.companyId || "", submission?.teamId || "",
        submission?.actorId || "", submission?.taskType || "general", status, passedInstitutions,
        evidenceDigest, JSON.stringify(evidenceSummary), JSON.stringify(results), createdAt
      );

      if (status === "approved") {
        receiptId = `vrcpt_${randomUUID()}`;
        issuedAt = createdAt;
        const signature = this.signReceipt({
          receiptId, runId, taskId: submission.taskId, companyId: submission.companyId,
          teamId: submission.teamId, actorId: submission.actorId, evidenceDigest, issuedAt,
        });
        this.db.prepare(`
          INSERT INTO verification_receipts (
            id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at,signature
          ) VALUES (?,?,?,?,?,?,?,?,?)
        `).run(
          receiptId, runId, submission.taskId, submission.companyId, submission.teamId,
          submission.actorId, evidenceDigest, issuedAt, signature
        );
        const scopeState = this.db.prepare(`
          WITH task_latest AS (
            SELECT task_id, status,
              ROW_NUMBER() OVER (
                PARTITION BY task_id ORDER BY created_at DESC, rowid DESC
              ) AS position
            FROM verification_runs
            WHERE company_id=? AND team_id=?
              AND created_at > datetime('now','-30 days')
          )
          SELECT COUNT(*) verified_tasks,
            SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) unresolved_failures
          FROM task_latest
          WHERE position=1
        `).get(submission.companyId, submission.teamId) as any;
        if (scopeState.verified_tasks > 0 && Number(scopeState.unresolved_failures || 0) === 0) {
          this.db.prepare(`
            UPDATE verification_directives
            SET status='completed', next_attempt_at=NULL, updated_at=?
            WHERE company_id=? AND team_id=? AND type='audit_required'
              AND (subject_task_id IS NULL OR TRIM(subject_task_id)='')
              AND status IN ('queued','dispatched')
          `).run(createdAt, submission.companyId, submission.teamId);
        }
      }
      this.audit(status === "approved" ? "verification_approved" : "verification_rejected", {
        runId, receiptId, taskId: submission?.taskId, companyId: submission?.companyId,
        teamId: submission?.teamId, actorId: submission?.actorId,
        details: { passedInstitutions, requiredInstitutions: 6, evidenceDigest },
      });
      if (status === "rejected" && this.autoStartRemediation) {
        remediationLoop = this.ensureRemediationLoop(runId);
      }
    })();
    return {
      runId, status, passedInstitutions, requiredInstitutions: 6,
      results, evidenceDigest, receiptId, issuedAt, remediationLoop,
    };
  }

  private receiptRow(receiptId: string): any {
    return this.db.prepare(`
      SELECT r.*, v.status AS run_status, v.evidence_summary_json
      FROM verification_receipts r JOIN verification_runs v ON v.id=r.run_id
      WHERE r.id=?
    `).get(receiptId) as any;
  }

  private receiptSignatureIsValid(row: any): boolean {
    const expected = this.signReceipt({
      receiptId: row.id, runId: row.run_id, taskId: row.task_id,
      companyId: row.company_id, teamId: row.team_id, actorId: row.actor_id,
      evidenceDigest: row.evidence_digest, issuedAt: row.issued_at,
    });
    const actualBuffer = Buffer.from(String(row.signature));
    const expectedBuffer = Buffer.from(expected);
    return actualBuffer.length === expectedBuffer.length
      && timingSafeEqual(actualBuffer as any, expectedBuffer as any);
  }

  private receiptUiClassification(
    row: any
  ): { required: boolean; workEvidenceDigest?: string } | null {
    try {
      const summary = JSON.parse(String(row.evidence_summary_json || "{}"));
      if (typeof summary?.uiInspection?.required !== "boolean") return null;
      return {
        required: summary.uiInspection.required,
        ...(typeof summary.uiInspection.workEvidenceDigest === "string"
          ? { workEvidenceDigest: summary.uiInspection.workEvidenceDigest }
          : {}),
      };
    } catch {
      return null;
    }
  }

  private activeLoopId(row: any): string | null {
    const activeLoop = this.db.prepare(`
      SELECT id FROM verification_loops
      WHERE task_id=? AND company_id=? AND team_id=? AND source_actor_id=?
        AND status IN ('action_required','resubmitted')
      LIMIT 1
    `).get(row.task_id, row.company_id, row.team_id, row.actor_id) as
      | { id: string }
      | undefined;
    return activeLoop?.id || null;
  }

  consumeReceipt(input: ReceiptConsumption): CompletionReceiptDecision {
    return this.consumeCompletionReceipts(input);
  }

  consumeCompletionReceipts(
    input: CompletionReceiptConsumption
  ): CompletionReceiptDecision {
    const primary = this.receiptRow(input.receiptId);
    let uiReceipt: any;
    let uiInspectionRequired = false;
    let reason = "";

    if (!primary) reason = "verification receipt not found";
    else if (primary.run_status !== "approved") reason = "verification run is not approved";
    else if (
      primary.task_id !== input.taskId
      || primary.company_id !== input.companyId
      || primary.team_id !== input.teamId
      || primary.actor_id !== input.actorId
    ) reason = "verification receipt subject mismatch";
    else if (!this.receiptSignatureIsValid(primary)) {
      reason = "verification receipt signature is invalid";
    } else if (
      this.requireActiveScope
      && !this.db.prepare(`
        SELECT 1 FROM verification_scopes
        WHERE company_id=? AND team_id=? AND active=1
      `).get(primary.company_id, primary.team_id)
    ) {
      reason = "verification receipt scope is not active in the synchronized registry";
    } else {
      const classification = this.receiptUiClassification(primary);
      if (classification === null) {
        reason = "verification receipt lacks mandatory UI inspection classification";
      } else {
        uiInspectionRequired = classification.required;
      }
    }

    if (!reason) {
      const activeLoopId = this.activeLoopId(primary);
      if (activeLoopId) {
        reason = `active remediation loop must be completed before receipt consumption: ${activeLoopId}`;
      }
    }

    if (!reason && uiInspectionRequired) {
      if (!input.uiInspectionReceiptId) {
        reason = "UI work requires an independent UI inspection receipt";
      } else if (input.uiInspectionReceiptId === input.receiptId) {
        reason = "UI inspection receipt must be separate from the work receipt";
      } else {
        uiReceipt = this.receiptRow(input.uiInspectionReceiptId);
        if (!uiReceipt) reason = "UI inspection receipt not found";
        else if (uiReceipt.run_status !== "approved") {
          reason = "UI inspection verification run is not approved";
        } else if (uiReceipt.task_id !== input.taskId) {
          reason = "UI inspection receipt task mismatch";
        } else if (
          uiReceipt.company_id !== UI_INSPECTION_ORGANIZATION_ID
          || uiReceipt.team_id !== UI_AUDIT_APPROVAL_TEAM_ID
        ) {
          reason = "UI inspection receipt must be issued by the UI independent audit approval team";
        } else if (uiReceipt.actor_id === input.actorId) {
          reason = "UI inspection receipt must be produced by an independent actor";
        } else if (this.receiptUiClassification(uiReceipt)?.required !== true) {
          reason = "UI inspection receipt is not bound to a UI-required verification";
        } else if (
          this.receiptUiClassification(uiReceipt)?.workEvidenceDigest
          !== primary.evidence_digest
        ) {
          reason = "UI inspection receipt is not bound to the work evidence digest";
        } else if (!this.receiptSignatureIsValid(uiReceipt)) {
          reason = "UI inspection receipt signature is invalid";
        } else if (
          this.requireActiveScope
          && !this.db.prepare(`
            SELECT 1 FROM verification_scopes
            WHERE company_id=? AND team_id=? AND active=1
          `).get(uiReceipt.company_id, uiReceipt.team_id)
        ) {
          reason = "UI inspection approval scope is not active in the synchronized registry";
        } else {
          const activeUiLoopId = this.activeLoopId(uiReceipt);
          if (activeUiLoopId) {
            reason = `active UI remediation loop must be completed before receipt consumption: ${activeUiLoopId}`;
          }
        }
      }
    } else if (!reason && input.uiInspectionReceiptId) {
      reason = "non-UI work must not attach a UI inspection receipt";
    }

    const receiptIds = [
      input.receiptId,
      ...(uiReceipt ? [String(uiReceipt.id)] : []),
    ];
    if (!reason) {
      const consumed = this.db.prepare(`
        SELECT receipt_id FROM verification_receipt_consumptions
        WHERE receipt_id IN (${receiptIds.map(() => "?").join(",")})
        LIMIT 1
      `).get(...receiptIds) as { receipt_id: string } | undefined;
      if (consumed) {
        reason = consumed.receipt_id === input.receiptId
          ? "verification receipt has already been consumed"
          : "UI inspection receipt has already been consumed";
      }
    }

    if (!reason) {
      try {
        this.db.transaction(() => {
          const alreadyConsumed = this.db.prepare(`
            SELECT receipt_id FROM verification_receipt_consumptions
            WHERE receipt_id IN (${receiptIds.map(() => "?").join(",")})
            LIMIT 1
          `).get(...receiptIds) as { receipt_id: string } | undefined;
          if (alreadyConsumed) throw new Error("receipt already consumed");
          const consumedAt = new Date().toISOString();
          this.db.prepare(`
            INSERT INTO verification_receipt_consumptions (id,receipt_id,event_id,consumed_at)
            VALUES (?,?,?,?)
          `).run(`vuse_${randomUUID()}`, input.receiptId, input.eventId, consumedAt);
          if (uiReceipt) {
            this.db.prepare(`
              INSERT INTO verification_receipt_consumptions (id,receipt_id,event_id,consumed_at)
              VALUES (?,?,?,?)
            `).run(
              `vuse_${randomUUID()}`,
              uiReceipt.id,
              `${input.eventId}:ui`,
              consumedAt
            );
          }
          this.db.prepare(`
            UPDATE verification_directives
            SET status='completed', next_attempt_at=NULL, last_error=NULL, updated_at=?
            WHERE type='audit_required'
              AND subject_task_id=?
              AND company_id=?
              AND team_id=?
              AND status IN ('queued','dispatched')
          `).run(
            consumedAt,
            input.taskId,
            input.companyId,
            input.teamId
          );
        })();
      } catch {
        reason = "completion receipt bundle could not be consumed atomically";
      }
    }

    this.audit(reason ? "completion_rejected" : "completion_accepted", {
      receiptId: input.receiptId, runId: primary?.run_id, taskId: input.taskId,
      companyId: input.companyId, teamId: input.teamId, actorId: input.actorId,
      details: {
        eventId: input.eventId,
        uiInspectionRequired,
        uiInspectionReceiptId: input.uiInspectionReceiptId,
        uiInspectionRunId: uiReceipt?.run_id,
        reason: reason || undefined,
        atomicBundle: true,
      },
    });
    if (uiReceipt) {
      this.audit(reason ? "ui_completion_rejected" : "ui_completion_accepted", {
        receiptId: uiReceipt.id, runId: uiReceipt.run_id, taskId: input.taskId,
        companyId: uiReceipt.company_id, teamId: uiReceipt.team_id,
        actorId: uiReceipt.actor_id,
        details: {
          eventId: `${input.eventId}:ui`,
          workReceiptId: input.receiptId,
          workActorId: input.actorId,
          reason: reason || undefined,
          atomicBundle: true,
        },
      });
    }
    return reason
      ? { accepted: false, reason, uiInspectionRequired }
      : {
          accepted: true,
          runId: primary.run_id,
          uiInspectionRequired,
          uiInspectionRunId: uiReceipt?.run_id,
        };
  }

  recordRejectedCompletion(input: Omit<ReceiptConsumption, "receiptId"> & { receiptId?: string; reason: string }): void {
    const directiveQueued = this.queueCompletionAuditDirective({
      taskId: input.taskId,
      companyId: input.companyId,
      teamId: input.teamId,
      reason: input.reason,
    });
    this.audit("completion_rejected", {
      receiptId: input.receiptId, taskId: input.taskId, companyId: input.companyId,
      teamId: input.teamId, actorId: input.actorId,
      details: {
        eventId: input.eventId,
        reason: input.reason,
        directiveQueued,
        priority: directiveQueued ? NCO_DIRECTIVE_PRIORITY : undefined,
      },
    });
  }

  private storedRun(runId: string): StoredVerificationRun | null {
    const row = this.db.prepare("SELECT rowid AS sequence, * FROM verification_runs WHERE id=?")
      .get(runId) as any;
    if (!row) return null;
    return {
      id: row.id,
      sequence: Number(row.sequence),
      taskId: row.task_id,
      companyId: row.company_id,
      teamId: row.team_id,
      actorId: row.actor_id,
      taskType: row.task_type,
      status: row.status,
      passedInstitutions: Number(row.passed_institutions),
      evidenceDigest: row.evidence_digest,
      evidenceSummary: JSON.parse(row.evidence_summary_json),
      results: JSON.parse(row.results_json),
      createdAt: row.created_at,
    };
  }

  getRun(runId: string): Record<string, unknown> | null {
    const run = this.storedRun(runId);
    return run ? { ...run, requiredInstitutions: 6 } : null;
  }

  getOversight(filters: { companyId?: string; teamId?: string; limit?: number } = {}): Record<string, unknown> {
    let where = "WHERE 1=1";
    let receiptWhere = "WHERE 1=1";
    let loopWhere = "WHERE 1=1";
    let actionWhere = "WHERE r.status='pending' AND l.status IN ('action_required','resubmitted')";
    const params: Array<string | number> = [];
    const receiptParams: string[] = [];
    const loopParams: string[] = [];
    const actionParams: string[] = [];
    if (filters.companyId) {
      where += " AND company_id=?";
      receiptWhere += " AND r.company_id=?";
      loopWhere += " AND company_id=?";
      actionWhere += " AND l.company_id=?";
      params.push(filters.companyId);
      receiptParams.push(filters.companyId);
      loopParams.push(filters.companyId);
      actionParams.push(filters.companyId);
    }
    if (filters.teamId) {
      where += " AND team_id=?";
      receiptWhere += " AND r.team_id=?";
      loopWhere += " AND team_id=?";
      actionWhere += " AND l.team_id=?";
      params.push(filters.teamId);
      receiptParams.push(filters.teamId);
      loopParams.push(filters.teamId);
      actionParams.push(filters.teamId);
    }
    const limit = Math.min(Math.max(filters.limit || 50, 1), 200);
    const summary = this.db.prepare(`
      SELECT COUNT(*) total,
        SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) approved,
        SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) rejected
      FROM verification_runs ${where}
    `).get(...params) as any;
    const scopes = this.db.prepare(`
      SELECT company_id companyId, team_id teamId, COUNT(*) total,
        SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) approved,
        SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) rejected
      FROM verification_runs ${where}
      GROUP BY company_id, team_id ORDER BY rejected DESC, total DESC
    `).all(...params);
    const historicalRejectedRuns = this.db.prepare(`
      SELECT id runId, task_id taskId, company_id companyId, team_id teamId,
        actor_id actorId, passed_institutions passedInstitutions, created_at createdAt
      FROM verification_runs ${where} AND status='rejected'
      ORDER BY created_at DESC LIMIT ?
    `).all(...params, limit);
    const failures = this.db.prepare(`
      WITH task_latest AS (
        SELECT id, task_id, company_id, team_id, actor_id, passed_institutions, created_at, status,
          ROW_NUMBER() OVER (
            PARTITION BY company_id, team_id, task_id
            ORDER BY created_at DESC, rowid DESC
          ) AS position
        FROM verification_runs
        ${where.replace('WHERE 1=1', 'WHERE 1=1')}
      )
      SELECT id runId, task_id taskId, company_id companyId, team_id teamId,
        actor_id actorId, passed_institutions passedInstitutions, created_at createdAt
      FROM task_latest
      WHERE position=1 AND status='rejected'
      ORDER BY created_at DESC LIMIT ?
    `).all(...params, limit);
    const scopeSummary = this.db.prepare(`
      WITH task_latest AS (
        SELECT company_id, team_id, task_id, status,
          ROW_NUMBER() OVER (
            PARTITION BY company_id, team_id, task_id
            ORDER BY created_at DESC, rowid DESC
          ) AS position
        FROM verification_runs
        WHERE created_at > datetime('now','-30 days')
      ),
      resolved AS (
        SELECT company_id, team_id, COUNT(*) verified_tasks,
          SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) unresolved_failures
        FROM task_latest
        WHERE position=1
        GROUP BY company_id, team_id
      )
      SELECT COUNT(*) activeScopes,
        SUM(CASE
          WHEN resolved.verified_tasks > 0 AND resolved.unresolved_failures=0
          THEN 1 ELSE 0 END
        ) compliantScopes,
        SUM(CASE
          WHEN resolved.verified_tasks IS NULL OR resolved.unresolved_failures>0
          THEN 1 ELSE 0 END
        ) unverifiedScopes,
        SUM(CASE
          WHEN resolved.unresolved_failures>0 THEN 1 ELSE 0 END
        ) failedScopes
      FROM verification_scopes scopes
      LEFT JOIN resolved
        ON resolved.company_id=scopes.company_id
        AND resolved.team_id=scopes.team_id
      ${where.replaceAll("company_id", "scopes.company_id").replaceAll("team_id", "scopes.team_id")}
        AND scopes.active=1
    `).get(...params) as any;
    const unverifiedScopes = this.db.prepare(`
      WITH task_latest AS (
        SELECT company_id, team_id, task_id, status,
          ROW_NUMBER() OVER (
            PARTITION BY company_id, team_id, task_id
            ORDER BY created_at DESC, rowid DESC
          ) AS position
        FROM verification_runs
        WHERE created_at > datetime('now','-30 days')
      ),
      resolved AS (
        SELECT company_id, team_id, COUNT(*) verified_tasks,
          SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) unresolved_failures
        FROM task_latest
        WHERE position=1
        GROUP BY company_id, team_id
      )
      SELECT scopes.company_id companyId, scopes.team_id teamId,
        scopes.team_name teamName,
        CASE WHEN scopes.team_id='company-scope' THEN 'company' ELSE 'team' END scopeType,
        CASE
          WHEN resolved.verified_tasks IS NULL THEN NULL
          WHEN resolved.unresolved_failures>0 THEN 'rejected'
          ELSE 'approved'
        END latestStatus,
        COALESCE(resolved.unresolved_failures, 0) unresolvedFailures,
        scopes.last_seen_at lastSeenAt
      FROM verification_scopes scopes
      LEFT JOIN resolved
        ON resolved.company_id=scopes.company_id
        AND resolved.team_id=scopes.team_id
      ${where.replaceAll("company_id", "scopes.company_id").replaceAll("team_id", "scopes.team_id")}
        AND scopes.active=1
        AND (
          resolved.verified_tasks IS NULL
          OR resolved.unresolved_failures>0
        )
      ORDER BY scopes.company_id, scopes.team_name
      LIMIT ?
    `).all(...params, limit);
    const enforcementCoverage = this.db.prepare(`
      WITH task_latest AS (
        SELECT company_id, team_id, task_id, status,
          ROW_NUMBER() OVER (
            PARTITION BY company_id, team_id, task_id
            ORDER BY created_at DESC, rowid DESC
          ) AS position
        FROM verification_runs
        WHERE created_at > datetime('now','-30 days')
      ),
      resolved AS (
        SELECT company_id, team_id, COUNT(*) verified_tasks,
          SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) unresolved_failures
        FROM task_latest
        WHERE position=1
        GROUP BY company_id, team_id
      ),
      unresolved_scopes AS (
        SELECT scopes.company_id, scopes.team_id
        FROM verification_scopes scopes
        LEFT JOIN resolved
          ON resolved.company_id=scopes.company_id
          AND resolved.team_id=scopes.team_id
        ${where.replaceAll("company_id", "scopes.company_id").replaceAll("team_id", "scopes.team_id")}
          AND scopes.active=1
          AND (
            resolved.verified_tasks IS NULL
            OR resolved.unresolved_failures>0
          )
      )
      SELECT COUNT(*) unverified,
        SUM(CASE WHEN
          EXISTS (
            SELECT 1 FROM verification_directives d
            WHERE d.company_id=u.company_id AND d.team_id=u.team_id
              AND d.status IN ('queued','dispatched')
          )
          OR EXISTS (
            SELECT 1 FROM verification_loops l
            WHERE l.company_id=u.company_id AND l.team_id=u.team_id
              AND l.status IN ('action_required','resubmitted')
          )
          THEN 1 ELSE 0 END
        ) covered,
        SUM(CASE WHEN
          NOT EXISTS (
            SELECT 1 FROM verification_directives d
            WHERE d.company_id=u.company_id AND d.team_id=u.team_id
              AND d.status IN ('queued','dispatched')
          )
          AND NOT EXISTS (
            SELECT 1 FROM verification_loops l
            WHERE l.company_id=u.company_id AND l.team_id=u.team_id
              AND l.status IN ('action_required','resubmitted')
          )
          THEN 1 ELSE 0 END
        ) uncovered
      FROM unresolved_scopes u
    `).get(...params) as any;
    const consumed = (this.db.prepare(`
      SELECT COUNT(*) count
      FROM verification_receipt_consumptions c
      JOIN verification_receipts r ON r.id=c.receipt_id
      ${receiptWhere}
    `).get(...receiptParams) as any).count;
    const remediationSummary = this.db.prepare(`
      SELECT COUNT(*) total,
        SUM(CASE WHEN status IN ('action_required','resubmitted') THEN 1 ELSE 0 END) active,
        SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,
        SUM(CASE WHEN status='exhausted' THEN 1 ELSE 0 END) exhausted
      FROM verification_loops ${loopWhere}
    `).get(...loopParams) as any;
    const remediationLoops = this.listLoops(filters.companyId, filters.teamId).slice(0, limit);
    const nextActions = (this.db.prepare(`
      SELECT r.*
      FROM verification_remediations r
      JOIN verification_loops l ON l.id=r.loop_id
      ${actionWhere}
      ORDER BY l.updated_at DESC, r.iteration, r.institution, r.failure
      LIMIT ?
    `).all(...actionParams, limit) as any[]).map(row => this.mapAction(row));

    const directives = this.db.prepare(`
      SELECT id, company_id as companyId, team_id as teamId,
        subject_task_id as subjectTaskId, loop_id as loopId,
        type, status, work_report_id as workReportId, task_id as taskId,
        dispatched_at as dispatchedAt, last_error as lastError,
        attempt_count as attemptCount, next_attempt_at as nextAttemptAt,
        CASE WHEN team_id='company-scope' THEN 'company' ELSE 'team' END scopeType
      FROM verification_directives
      WHERE 1=1
      ${filters.companyId ? 'AND company_id=?' : ''}
      ${filters.teamId ? 'AND team_id=?' : ''}
      ORDER BY created_at DESC
      LIMIT ?
    `).all(...(filters.companyId ? [filters.companyId] : []), ...(filters.teamId ? [filters.teamId] : []), limit);
    const directiveSummary = this.db.prepare(`
      SELECT
        SUM(CASE WHEN status='queued' THEN 1 ELSE 0 END) queued,
        SUM(CASE WHEN status='dispatched' THEN 1 ELSE 0 END) dispatched,
        SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) completed,
        SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) cancelled,
        SUM(CASE WHEN status='cancelled'
          AND COALESCE(last_error, '') LIKE '${DIRECTIVE_RETRY_EXHAUSTED_PREFIX}%'
          THEN 1 ELSE 0 END) exhausted
      FROM verification_directives
      WHERE 1=1
      ${filters.companyId ? 'AND company_id=?' : ''}
      ${filters.teamId ? 'AND team_id=?' : ''}
    `).get(
      ...(filters.companyId ? [filters.companyId] : []),
      ...(filters.teamId ? [filters.teamId] : [])
    ) as any;

    return {
      commander: "Supreme Verification Commander",
      topPriority: {
        rank: 1,
        absolute: true,
        rule: "전 조직 감사 준수 — 6/6 통과 전 완료·점수 반영 금지",
        ncoPriority: NCO_DIRECTIVE_PRIORITY,
      },
      institutions: INSTITUTIONS,
      policy: "6/6 unanimous approval per task; any unresolved task failure makes the scope non-compliant",
      totals: {
        total: summary.total || 0,
        approved: summary.approved || 0,
        rejected: summary.rejected || 0,
        pending: 0,
        consumedReceipts: consumed,
        activeScopes: scopeSummary.activeScopes || 0,
        compliantScopes: scopeSummary.compliantScopes || 0,
        unverifiedScopes: scopeSummary.unverifiedScopes || 0,
        failedScopes: scopeSummary.failedScopes || 0,
        activeRemediationLoops: remediationSummary.active || 0,
        completedRemediationLoops: remediationSummary.completed || 0,
        exhaustedRemediationLoops: remediationSummary.exhausted || 0,
        queuedDirectives: directiveSummary.queued || 0,
        dispatchedDirectives: directiveSummary.dispatched || 0,
        completedDirectives: directiveSummary.completed || 0,
        cancelledDirectives: directiveSummary.cancelled || 0,
        exhaustedDirectives: directiveSummary.exhausted || 0,
      },
      scopes,
      historicalRejectedRuns,
      failureQueue: failures,
      unverifiedScopeQueue: unverifiedScopes,
      remediationLoops,
      nextActions,
      directives,
      enforcement: {
        mandatory: true,
        failClosed: true,
        priority: NCO_DIRECTIVE_PRIORITY,
        unverifiedScopes: enforcementCoverage.unverified || 0,
        coveredByDirectiveOrLoop: enforcementCoverage.covered || 0,
        uncoveredScopes: enforcementCoverage.uncovered || 0,
        coverageComplete: (enforcementCoverage.uncovered || 0) === 0,
      },
    };
  }

  private rejectRemediation(
    stage: "start" | "attempt",
    message: string,
    statusCode: 400 | 404 | 409,
    code: string,
    details: Record<string, unknown>,
    binding: {
      runId?: string;
      taskId?: string;
      companyId?: string;
      teamId?: string;
      actorId?: string;
    } = {}
  ): VerificationLoopError {
    this.audit("remediation_reject", {
      ...binding,
      details: { stage, code, message, ...details },
    });
    return new VerificationLoopError(message, statusCode, code);
  }

  private createActions(
    loopId: string,
    iteration: number,
    ownerCompanyId: string,
    ownerTeamId: string,
    results: InstitutionResult[]
  ): RemediationAction[] {
    const failedResults = results
      .filter(result => !result.passed)
      .sort((left, right) =>
        (INSTITUTION_ORDER.get(left.institution) ?? 99)
        - (INSTITUTION_ORDER.get(right.institution) ?? 99)
      );
    const actions: RemediationAction[] = [];
    for (const result of failedResults) {
      const failures = result.failures.length > 0
        ? [...new Set(result.failures)]
        : [`${result.institution} institution did not pass`];
      for (const failure of failures) {
        const guidance = REMEDIATION_GUIDANCE[result.institution];
        const idSeed = [loopId, iteration, result.institution, failure].join("\n");
        actions.push({
          id: `vaction_${sha256(idSeed).slice(0, 32)}`,
          loopId,
          iteration,
          ownerCompanyId,
          ownerTeamId,
          institution: result.institution,
          failure,
          action: `${guidance.action} Reported failure: ${failure}`,
          passCriteria:
            `A later verification run for the same task must return passed=true for ${result.institution}; `
            + "the new institution decision, not a company claim, resolves this action.",
          evidenceRequired: [...guidance.evidenceRequired],
          priority: REMEDIATION_PRIORITY[result.institution],
          status: "pending",
        });
      }
    }
    return actions;
  }

  private insertActions(actions: RemediationAction[], now: string): void {
    const insert = this.db.prepare(`
      INSERT INTO verification_remediations (
        id,loop_id,iteration,owner_company_id,owner_team_id,institution,failure,
        action,pass_criteria,evidence_required_json,priority,status,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)
    `);
    for (const action of actions) {
      insert.run(
        action.id, action.loopId, action.iteration, action.ownerCompanyId,
        action.ownerTeamId, action.institution, action.failure, action.action,
        action.passCriteria, JSON.stringify(action.evidenceRequired), action.priority, now, now
      );
    }
  }

  private activeLoopForRun(run: StoredVerificationRun): VerificationLoopState | null {
    const row = this.db.prepare(`
      SELECT id FROM verification_loops
      WHERE task_id=? AND company_id=? AND team_id=? AND source_actor_id=?
        AND status IN ('action_required','resubmitted')
      ORDER BY updated_at DESC, created_at DESC, id
      LIMIT 1
    `).get(run.taskId, run.companyId, run.teamId, run.actorId) as { id: string } | undefined;
    return row ? this.getLoop(row.id) : null;
  }

  private loopForSource(runId: string): VerificationLoopState | null {
    const row = this.db.prepare("SELECT id FROM verification_loops WHERE original_run_id=?")
      .get(runId) as { id: string } | undefined;
    return row ? this.getLoop(row.id) : null;
  }

  private ensureRemediationLoop(runId: string): VerificationLoopState | undefined {
    const run = this.storedRun(runId);
    if (!run || run.status !== "rejected") return undefined;
    const existing = this.loopForSource(runId);
    if (existing) return existing;
    const bindingIsValid = [run.taskId, run.companyId, run.teamId, run.actorId]
      .every(value => this.validId(value));
    if (!bindingIsValid) {
      this.rejectRemediation(
        "start",
        "rejected verification run has an invalid task/company/team/actor binding",
        409,
        "SOURCE_BINDING_INVALID",
        { runId },
        {
          runId,
          taskId: run.taskId,
          companyId: run.companyId,
          teamId: run.teamId,
          actorId: run.actorId,
        }
      );
      return undefined;
    }
    const active = this.activeLoopForRun(run);
    if (active) return active;
    try {
      return this.createLoop(runId, this.remediationMaxIterations);
    } catch (error) {
      if (
        error instanceof VerificationLoopError
        && (error.code === "ACTIVE_LOOP_ALREADY_EXISTS" || error.code === "LOOP_ALREADY_EXISTS")
      ) {
        const concurrent = this.loopForSource(runId) || this.activeLoopForRun(run);
        if (concurrent) return concurrent;
      }
      throw error;
    }
  }

  reconcileRemediationLoops(limit = 1_000): {
    started: number;
    alreadyActive: number;
    skipped: number;
    loopIds: string[];
  } {
    if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) {
      throw new Error("remediation reconciliation limit must be an integer between 1 and 10000");
    }
    const rows = this.db.prepare(`
      SELECT v.id
      FROM verification_runs v
      WHERE v.status='rejected'
        AND NOT EXISTS (
          SELECT 1 FROM verification_runs newer
          WHERE newer.task_id=v.task_id
            AND newer.company_id=v.company_id
            AND newer.team_id=v.team_id
            AND newer.actor_id=v.actor_id
            AND newer.rowid>v.rowid
        )
      ORDER BY v.rowid
      LIMIT ?
    `).all(limit) as Array<{ id: string }>;
    let started = 0;
    let alreadyActive = 0;
    let skipped = 0;
    const loopIds: string[] = [];
    for (const row of rows) {
      const run = this.storedRun(row.id);
      const existingForSource = this.loopForSource(row.id);
      if (existingForSource) {
        loopIds.push(existingForSource.loopId);
        if (existingForSource.status === "action_required" || existingForSource.status === "resubmitted") {
          alreadyActive++;
        } else {
          skipped++;
        }
        continue;
      }
      const before = run ? this.activeLoopForRun(run) : null;
      const loop = this.ensureRemediationLoop(row.id);
      if (!loop) {
        skipped++;
        continue;
      }
      loopIds.push(loop.loopId);
      if (before) alreadyActive++;
      else started++;
    }
    return { started, alreadyActive, skipped, loopIds };
  }

  createLoop(runId: string, maxIterations = this.remediationMaxIterations): VerificationLoopState {
    if (!this.validId(runId)) {
      throw this.rejectRemediation("start", "runId is invalid", 400, "INVALID_RUN_ID", { runId });
    }
    if (!Number.isInteger(maxIterations) || maxIterations < 1 || maxIterations > 20) {
      throw this.rejectRemediation(
        "start", "maxIterations must be an integer between 1 and 20",
        400, "INVALID_MAX_ITERATIONS", { runId, maxIterations }
      );
    }
    const run = this.storedRun(runId);
    if (!run) {
      throw this.rejectRemediation(
        "start", "verification run not found", 404, "RUN_NOT_FOUND", { runId }
      );
    }
    const binding = {
      runId,
      taskId: run.taskId,
      companyId: run.companyId,
      teamId: run.teamId,
      actorId: run.actorId,
    };
    if (run.status !== "rejected") {
      throw this.rejectRemediation(
        "start", "only a rejected verification run can start a remediation loop",
        409, "SOURCE_RUN_APPROVED", { runId }, binding
      );
    }
    if (![run.taskId, run.companyId, run.teamId, run.actorId].every(value => this.validId(value))) {
      throw this.rejectRemediation(
        "start",
        "rejected verification run has an invalid task/company/team/actor binding",
        409,
        "SOURCE_BINDING_INVALID",
        { runId },
        binding
      );
    }
    const existing = this.db.prepare("SELECT id FROM verification_loops WHERE original_run_id=?")
      .get(runId) as { id: string } | undefined;
    if (existing) {
      throw this.rejectRemediation(
        "start", "a remediation loop already exists for this verification run",
        409, "LOOP_ALREADY_EXISTS", { runId, loopId: existing.id }, binding
      );
    }
    const active = this.activeLoopForRun(run);
    if (active) {
      throw this.rejectRemediation(
        "start",
        "an active remediation loop already owns this task/company/team/actor scope",
        409,
        "ACTIVE_LOOP_ALREADY_EXISTS",
        { runId, loopId: active.loopId },
        binding
      );
    }

    const loopId = `vloop_${randomUUID()}`;
    const now = new Date().toISOString();
    const actions = this.createActions(loopId, 1, run.companyId, run.teamId, run.results);
    if (actions.length === 0) {
      throw this.rejectRemediation(
        "start", "rejected verification run has no failing institution result",
        409, "SOURCE_FAILURES_MISSING", { runId }, binding
      );
    }
    try {
      this.db.transaction(() => {
        this.db.prepare(`
          INSERT INTO verification_loops (
            id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
            current_iteration,max_iterations,latest_run_id,created_at,updated_at
          ) VALUES (?,?,?,?,?,?,'action_required',1,?,NULL,?,?)
        `).run(
          loopId, runId, run.taskId, run.companyId, run.teamId,
          run.actorId, maxIterations, now, now
        );
        this.insertActions(actions, now);
        this.queueRemediationDirective({
          loopId,
          companyId: run.companyId,
          teamId: run.teamId,
          iteration: 1,
        }, now);
        this.audit("remediation_start", {
          ...binding,
          details: { loopId, currentIteration: 1, maxIterations, actionCount: actions.length },
        });
      })();
    } catch (error) {
      if (String((error as any)?.code || "").startsWith("SQLITE_CONSTRAINT")) {
        throw this.rejectRemediation(
          "start", "a remediation loop already exists for this verification run",
          409, "LOOP_ALREADY_EXISTS", { runId }, binding
        );
      }
      throw error;
    }
    return this.getLoop(loopId)!;
  }

  private mapAction(row: any): RemediationAction {
    let evidenceRequired: string[] = [];
    try {
      const parsed = JSON.parse(row.evidence_required_json);
      if (Array.isArray(parsed)) {
        evidenceRequired = parsed.filter(
          (item): item is string => typeof item === "string" && item.length > 0
        );
      }
    } catch {
      evidenceRequired = [];
    }
    return {
      id: row.id,
      loopId: row.loop_id,
      iteration: Number(row.iteration),
      ownerCompanyId: row.owner_company_id,
      ownerTeamId: row.owner_team_id,
      institution: row.institution,
      failure: row.failure,
      action: row.action,
      passCriteria: row.pass_criteria,
      evidenceRequired,
      priority: row.priority,
      status: row.status,
    };
  }

  getLoop(loopId: string): VerificationLoopState | null {
    const row = this.db.prepare("SELECT * FROM verification_loops WHERE id=?").get(loopId) as any;
    if (!row) return null;
    const actions = (this.db.prepare(`
      SELECT * FROM verification_remediations
      WHERE loop_id=?
      ORDER BY iteration, institution, failure, id
    `).all(loopId) as any[]).map(action => this.mapAction(action));
    const attempts = (this.db.prepare(`
      SELECT * FROM verification_loop_attempts
      WHERE loop_id=?
      ORDER BY iteration, created_at, id
    `).all(loopId) as any[]).map((attempt): RemediationAttempt => ({
      id: attempt.id,
      loopId: attempt.loop_id,
      iteration: Number(attempt.iteration),
      actorId: attempt.actor_id,
      runId: attempt.run_id,
      criteria: JSON.parse(attempt.criteria_json),
      decision: attempt.decision,
      createdAt: attempt.created_at,
    }));
    return {
      loopId: row.id,
      originalRunId: row.original_run_id,
      taskId: row.task_id,
      ownerCompanyId: row.company_id,
      ownerTeamId: row.team_id,
      actorId: row.source_actor_id,
      status: row.status,
      currentIteration: Number(row.current_iteration),
      maxIterations: Number(row.max_iterations),
      latestRunId: row.latest_run_id || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      actions,
      attempts,
    };
  }

  listLoops(companyId?: string, teamId?: string): VerificationLoopState[] {
    let query = "SELECT id FROM verification_loops WHERE 1=1";
    const params: string[] = [];
    if (companyId) {
      query += " AND company_id=?";
      params.push(companyId);
    }
    if (teamId) {
      query += " AND team_id=?";
      params.push(teamId);
    }
    query += " ORDER BY updated_at DESC, created_at DESC, id";
    const rows = this.db.prepare(query).all(...params) as Array<{ id: string }>;
    return rows.map(row => this.getLoop(row.id)!);
  }

  submitAttempt(loopId: string, input: RemediationAttemptInput): VerificationLoopState {
    const loop = this.getLoop(loopId);
    if (!loop) {
      throw this.rejectRemediation(
        "attempt", "remediation loop not found", 404, "LOOP_NOT_FOUND", { loopId }
      );
    }
    const binding = {
      taskId: loop.taskId,
      companyId: loop.ownerCompanyId,
      teamId: loop.ownerTeamId,
      actorId: typeof input?.actorId === "string" ? input.actorId : undefined,
    };
    if (loop.status === "completed" || loop.status === "exhausted") {
      throw this.rejectRemediation(
        "attempt", `remediation loop is ${loop.status} and cannot be reused`,
        409, "LOOP_TERMINAL", { loopId, status: loop.status }, binding
      );
    }
    if (loop.status !== "action_required") {
      throw this.rejectRemediation(
        "attempt", "remediation loop is already resubmitted",
        409, "LOOP_RESUBMITTED", { loopId, status: loop.status }, binding
      );
    }
    if (!this.validId(input?.actorId)) {
      throw this.rejectRemediation(
        "attempt", "actorId is invalid", 400, "INVALID_ACTOR_ID", { loopId }, binding
      );
    }
    if (!this.validId(input?.runId)) {
      throw this.rejectRemediation(
        "attempt", "runId is invalid", 400, "INVALID_RUN_ID", { loopId }, binding
      );
    }
    const duplicate = this.db.prepare(`
      SELECT id, loop_id loopId FROM verification_loop_attempts
      WHERE run_id=? OR (loop_id=? AND iteration=?)
    `).get(input.runId, loopId, loop.currentIteration) as {
      id: string;
      loopId: string;
    } | undefined;
    if (duplicate) {
      const duplicateCode = duplicate.loopId === loopId
        ? "DUPLICATE_ATTEMPT"
        : "RUN_ALREADY_USED";
      throw this.rejectRemediation(
        "attempt",
        duplicateCode === "RUN_ALREADY_USED"
          ? "verification run has already been used by another remediation loop"
          : "duplicate remediation attempt for this run or iteration",
        409,
        duplicateCode,
        {
          loopId,
          runId: input.runId,
          currentIteration: loop.currentIteration,
          attemptId: duplicate.id,
          existingLoopId: duplicate.loopId,
        },
        binding
      );
    }
    const newRun = this.storedRun(input.runId);
    if (!newRun) {
      throw this.rejectRemediation(
        "attempt", "verification run not found", 404, "RUN_NOT_FOUND",
        { loopId, runId: input.runId }, binding
      );
    }
    const previousRun = this.storedRun(loop.latestRunId || loop.originalRunId);
    if (!previousRun) {
      throw this.rejectRemediation(
        "attempt", "remediation loop source run is missing", 409, "SOURCE_RUN_MISSING",
        { loopId, originalRunId: loop.originalRunId }, binding
      );
    }
    if (
      newRun.taskId !== loop.taskId
      || newRun.companyId !== loop.ownerCompanyId
      || newRun.teamId !== loop.ownerTeamId
    ) {
      throw this.rejectRemediation(
        "attempt", "verification run task or company/team scope does not match the loop",
        409, "RUN_SCOPE_MISMATCH",
        {
          loopId,
          runId: newRun.id,
          expectedTaskId: loop.taskId,
          actualTaskId: newRun.taskId,
          expectedCompanyId: loop.ownerCompanyId,
          actualCompanyId: newRun.companyId,
          expectedTeamId: loop.ownerTeamId,
          actualTeamId: newRun.teamId,
        },
        binding
      );
    }
    if (input.actorId !== loop.actorId || newRun.actorId !== input.actorId) {
      throw this.rejectRemediation(
        "attempt", "actorId must match both the source loop actor and the new verification run actor",
        409, "ACTOR_MISMATCH",
        {
          loopId,
          runId: newRun.id,
          sourceActorId: loop.actorId,
          submittedActorId: input.actorId,
          runActorId: newRun.actorId,
        },
        binding
      );
    }
    if (
      newRun.sequence <= previousRun.sequence
      || Date.parse(newRun.createdAt) < Date.parse(previousRun.createdAt)
    ) {
      throw this.rejectRemediation(
        "attempt", "verification run must be chronologically newer than the source or previous attempt",
        409, "RUN_NOT_NEWER",
        {
          loopId,
          runId: newRun.id,
          previousRunId: previousRun.id,
          newRunSequence: newRun.sequence,
          previousRunSequence: previousRun.sequence,
        },
        binding
      );
    }

    const pendingActions = loop.actions.filter(
      action => action.iteration === loop.currentIteration && action.status === "pending"
    );
    if (pendingActions.length === 0) {
      throw this.rejectRemediation(
        "attempt", "current remediation iteration has no pending actions",
        409, "PENDING_ACTIONS_MISSING",
        { loopId, currentIteration: loop.currentIteration }, binding
      );
    }
    if (!Array.isArray(input.criteria)) {
      throw this.rejectRemediation(
        "attempt", "criteria must be an array with one entry per pending action",
        400, "INVALID_CRITERIA", { loopId }, binding
      );
    }

    const actionById = new Map(pendingActions.map(action => [action.id, action]));
    const criteriaById = new Map<string, RemediationCriterion>();
    for (const criterion of input.criteria) {
      if (!criterion || typeof criterion.actionId !== "string" || !actionById.has(criterion.actionId)) {
        throw this.rejectRemediation(
          "attempt", "criteria contains an action outside the current loop iteration",
          400, "CRITERIA_ACTION_MISMATCH",
          { loopId, actionId: criterion?.actionId }, binding
        );
      }
      if (criteriaById.has(criterion.actionId)) {
        throw this.rejectRemediation(
          "attempt", "criteria contains a duplicate actionId",
          409, "DUPLICATE_CRITERION",
          { loopId, actionId: criterion.actionId }, binding
        );
      }
      if (
        !Array.isArray(criterion.evidenceHashes)
        || criterion.evidenceHashes.length === 0
        || criterion.evidenceHashes.some(hash => typeof hash !== "string" || !SHA256_RE.test(hash))
      ) {
        throw this.rejectRemediation(
          "attempt", "each criterion requires one or more SHA-256 evidenceHashes",
          400, "INVALID_CRITERIA_EVIDENCE",
          { loopId, actionId: criterion.actionId }, binding
        );
      }
      criteriaById.set(criterion.actionId, {
        actionId: criterion.actionId,
        evidenceHashes: [...new Set(criterion.evidenceHashes.map(hash => hash.toLowerCase()))],
      });
    }
    const missingActions = pendingActions.filter(action => !criteriaById.has(action.id));
    if (missingActions.length > 0 || criteriaById.size !== pendingActions.length) {
      throw this.rejectRemediation(
        "attempt", "criteria must cover every pending action exactly once",
        400, "INCOMPLETE_CRITERIA",
        { loopId, missingActionIds: missingActions.map(action => action.id) }, binding
      );
    }

    const resultByInstitution = new Map(
      newRun.results.map(result => [result.institution, result])
    );
    const normalizedCriteria = pendingActions.map(action => criteriaById.get(action.id)!);
    for (const criterion of normalizedCriteria) {
      const action = actionById.get(criterion.actionId)!;
      const result = resultByInstitution.get(action.institution);
      const evidenceRefs = new Set(
        (result?.evidenceRefs || []).filter(ref => SHA256_RE.test(ref)).map(ref => ref.toLowerCase())
      );
      const missingEvidence = criterion.evidenceHashes.filter(hash => !evidenceRefs.has(hash));
      if (!result || missingEvidence.length > 0) {
        throw this.rejectRemediation(
          "attempt",
          "criterion evidence must exist in the new run's same-institution evidenceRefs",
          409,
          "EVIDENCE_NOT_LINKED",
          {
            loopId,
            runId: newRun.id,
            actionId: action.id,
            institution: action.institution,
            missingEvidence,
          },
          binding
        );
      }
    }

    const institutionSet = new Set(newRun.results.map(result => result.institution));
    const completedByDecision =
      newRun.status === "approved"
      && newRun.passedInstitutions === 6
      && institutionSet.size === 6
      && INSTITUTIONS.every(institution =>
        newRun.results.some(result => result.institution === institution.id && result.passed)
      );
    const nextActions = completedByDecision || loop.currentIteration >= loop.maxIterations
      ? []
      : this.createActions(
        loopId,
        loop.currentIteration + 1,
        loop.ownerCompanyId,
        loop.ownerTeamId,
        newRun.results
      );
    if (!completedByDecision && loop.currentIteration < loop.maxIterations && nextActions.length === 0) {
      throw this.rejectRemediation(
        "attempt", "rejected verification run has no failing institution result",
        409, "ATTEMPT_FAILURES_MISSING", { loopId, runId: newRun.id }, binding
      );
    }

    const attemptId = `vattempt_${randomUUID()}`;
    const now = new Date().toISOString();
    try {
      this.db.transaction(() => {
        this.db.prepare(`
          INSERT INTO verification_loop_attempts (
            id,loop_id,iteration,actor_id,run_id,criteria_json,decision,created_at
          ) VALUES (?,?,?,?,?,?,?,?)
        `).run(
          attemptId, loopId, loop.currentIteration, input.actorId, newRun.id,
          JSON.stringify(normalizedCriteria), newRun.status, now
        );
        this.db.prepare(`
          UPDATE verification_loops
          SET latest_run_id=?, status='resubmitted', updated_at=?
          WHERE id=?
        `).run(newRun.id, now, loopId);
        this.audit("remediation_attempt", {
          runId: newRun.id,
          taskId: loop.taskId,
          companyId: loop.ownerCompanyId,
          teamId: loop.ownerTeamId,
          actorId: input.actorId,
          details: { loopId, attemptId, iteration: loop.currentIteration },
        });

        const updateAction = this.db.prepare(`
          UPDATE verification_remediations SET status=?, updated_at=? WHERE id=?
        `);
        for (const action of pendingActions) {
          const result = resultByInstitution.get(action.institution);
          updateAction.run(result?.passed ? "resolved" : "failed", now, action.id);
        }

        if (completedByDecision) {
          this.db.prepare(`
            UPDATE verification_loops SET status='completed', updated_at=? WHERE id=?
          `).run(now, loopId);
          this.closeRemediationDirective(loopId, "completed", now);
          this.audit("remediation_complete", {
            runId: newRun.id,
            taskId: loop.taskId,
            companyId: loop.ownerCompanyId,
            teamId: loop.ownerTeamId,
            actorId: input.actorId,
            details: {
              loopId,
              attemptId,
              iteration: loop.currentIteration,
              decision: "6/6 approved",
              receiptPolicy: "unchanged; loop issued no receipt",
            },
          });
          return;
        }

        this.audit("remediation_reject", {
          runId: newRun.id,
          taskId: loop.taskId,
          companyId: loop.ownerCompanyId,
          teamId: loop.ownerTeamId,
          actorId: input.actorId,
          details: {
            stage: "decision",
            loopId,
            attemptId,
            iteration: loop.currentIteration,
            passedInstitutions: newRun.passedInstitutions,
          },
        });
        if (loop.currentIteration >= loop.maxIterations) {
          this.db.prepare(`
            UPDATE verification_loops SET status='exhausted', updated_at=? WHERE id=?
          `).run(now, loopId);
          this.closeRemediationDirective(
            loopId,
            "cancelled",
            now,
            "remediation loop exhausted without 6/6 approval"
          );
          this.audit("remediation_exhausted", {
            runId: newRun.id,
            taskId: loop.taskId,
            companyId: loop.ownerCompanyId,
            teamId: loop.ownerTeamId,
            actorId: input.actorId,
            details: { loopId, attemptId, iteration: loop.currentIteration, maxIterations: loop.maxIterations },
          });
          return;
        }

        const nextIteration = loop.currentIteration + 1;
        this.insertActions(nextActions, now);
        this.db.prepare(`
          UPDATE verification_loops
          SET status='action_required', current_iteration=?, updated_at=?
          WHERE id=?
        `).run(nextIteration, now, loopId);
        this.queueRemediationDirective({
          loopId,
          companyId: loop.ownerCompanyId,
          teamId: loop.ownerTeamId,
          iteration: nextIteration,
        }, now);
        this.audit("remediation_continue", {
          runId: newRun.id,
          taskId: loop.taskId,
          companyId: loop.ownerCompanyId,
          teamId: loop.ownerTeamId,
          actorId: input.actorId,
          details: {
            loopId,
            attemptId,
            previousIteration: loop.currentIteration,
            currentIteration: nextIteration,
            actionCount: nextActions.length,
          },
        });
      })();
    } catch (error) {
      if (error instanceof VerificationLoopError) throw error;
      if (String((error as any)?.code || "").startsWith("SQLITE_CONSTRAINT")) {
        throw this.rejectRemediation(
          "attempt", "duplicate remediation attempt for this run or iteration",
          409, "DUPLICATE_ATTEMPT",
          { loopId, runId: newRun.id, currentIteration: loop.currentIteration },
          binding
        );
      }
      throw error;
    }
    return this.getLoop(loopId)!;
  }
  private signReceipt(payload: {
    receiptId: string; runId: string; taskId: string; companyId: string;
    teamId: string; actorId: string; evidenceDigest: string; issuedAt: string;
  }): string {
    const canonical = [
      payload.receiptId, payload.runId, payload.taskId, payload.companyId,
      payload.teamId, payload.actorId, payload.evidenceDigest, payload.issuedAt,
    ].join("\n");
    return createHmac("sha256", this.secret).update(canonical).digest("hex");
  }

  private audit(eventType: string, input: {
    runId?: string; receiptId?: string; taskId?: string; companyId?: string;
    teamId?: string; actorId?: string; details: Record<string, unknown>;
  }): void {
    this.db.prepare(`
      INSERT INTO verification_audit (
        id,event_type,run_id,receipt_id,task_id,company_id,team_id,actor_id,details_json,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?)
    `).run(
      `vaud_${randomUUID()}`, eventType, input.runId || null, input.receiptId || null,
      input.taskId || null, input.companyId || null, input.teamId || null,
      input.actorId || null, JSON.stringify(input.details), new Date().toISOString()
    );
  }

}
