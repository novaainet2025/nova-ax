import crypto from "node:crypto";
import Database from "better-sqlite3";
import type {
  CapabilityDecisionInput,
  PreauthorizationAttestation,
} from "./orchestration-governance.js";

export const PROVIDER_CONTROL_SCHEMA = "nova-provider-control/v1" as const;
export const PROVIDER_CONTROL_EVIDENCE_SCHEMA = "nova.provider-control.evidence.v1" as const;
export const PROVIDER_ASSIGNMENT_EVIDENCE_SCHEMA = "nova.provider-assignment.facade-evidence.v1" as const;

const INSTALL_STATUSES = new Set(["installed", "missing", "unknown"]);
const AUTH_STATUSES = new Set(["ready", "required", "expired", "unknown", "not-required"]);
const HEALTH_STATUSES = new Set([
  "ready", "busy", "quota", "auth", "unavailable", "local-ready", "unknown",
]);
const USAGE_KINDS = new Set(["quota", "credit", "activity", "local", "unknown"]);
const RUNTIME_SCOPES = new Set(["host", "wsl", "local"]);
const INSTALL_STATES = new Set(["installed", "absent", "managed"]);
const POLICY_FIELDS = new Set([
  "requiredCapabilities",
  "preferredCapabilities",
  "preferredRoles",
  "deniedProviderIds",
  "allowedCosts",
  "allowedTypes",
  "preferLocal",
  "minimumCandidates",
  "assignmentSize",
  "fallback",
  "ttlSeconds",
]);
const SECRET_KEY_PATTERN = /(password|passwd|secret|token|private.?key|credential.?value|api.?key)/i;
const SECRET_VALUE_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
  /\b(?:sk|rk|pk)-(?:live-|test-|proj-)?[A-Za-z0-9_-]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/i,
  /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|passwd|client[_-]?secret)\s*[:=]\s*[^\s,;]{6,}/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
] as const;
const SAFE_REASON_PATTERN = /^[a-z0-9][a-z0-9_.:,-]{0,299}$/;
const HASH_PATTERN = /^(?:sha256:)?[a-f0-9]{64}$/i;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;
const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export type ProviderRuntimeScope = "host" | "wsl" | "local";
export type ProviderInstallState = "installed" | "absent" | "managed";
export type ProviderHealthStatus =
  | "ready" | "busy" | "quota" | "auth" | "unavailable" | "local-ready" | "unknown";
export type ProviderAssignmentScope = "organization" | "team";

export interface ProviderControlProvider {
  id: string;
  name: string;
  enabled: boolean;
  runtimeScope: ProviderRuntimeScope;
  desiredInstallState: ProviderInstallState;
  install: {
    status: "installed" | "missing" | "unknown";
    version?: string;
    path?: string;
    latestVersion?: string;
    receiptId?: string;
  };
  auth: {
    status: "ready" | "required" | "expired" | "unknown" | "not-required";
    activeProfileId?: string;
    profileCount: number;
  };
  health: {
    status: ProviderHealthStatus;
    reason?: string;
    observedAt?: string;
  };
  usage: {
    kind: "quota" | "credit" | "activity" | "local" | "unknown";
    dayTasks?: number;
    weekTasks?: number;
    resetsAt?: string;
  };
  workflow: {
    running: number;
    queued: number;
    lastTaskAt?: string;
  };
}

export interface ProviderControlSnapshot {
  schema: typeof PROVIDER_CONTROL_SCHEMA;
  authority: "nco";
  revision: string;
  generatedAt: string;
  providers: ProviderControlProvider[];
}

export interface ProviderAssignmentPolicyInput {
  requiredCapabilities?: string[];
  preferredCapabilities?: string[];
  preferredRoles?: string[];
  deniedProviderIds?: string[];
  allowedCosts?: Array<"free" | "paid">;
  allowedTypes?: Array<"cli" | "api" | "local">;
  preferLocal?: boolean;
  minimumCandidates?: number;
  assignmentSize?: number;
  fallback?: "strict" | "relax-preferences" | "any-allowed";
  ttlSeconds?: number;
}

export type ProviderAssignmentEvidenceOperation =
  | "policy_read"
  | "policy_update"
  | "assignment_read"
  | "assignment_reconcile"
  | "assignment_events_read";

export interface ProviderAssignmentEvidenceInput {
  operation: ProviderAssignmentEvidenceOperation;
  scopeType: ProviderAssignmentScope;
  scopeId: string;
  ncoStatus: number;
  requestBody?: unknown;
  responseBody: unknown;
}

export const PROVIDER_CONTROL_ACTIONS = [
  "provider_create",
  "provider_update",
  "provider_delete",
  "provider_install",
  "provider_account_switch",
] as const;

export type ProviderControlAction = typeof PROVIDER_CONTROL_ACTIONS[number];

export interface ProviderControlApprovalInput {
  idempotencyKey: string;
  runId: string;
  taskId: string;
  capabilityProfileId: string;
  profileHash: string;
  action: ProviderControlAction;
  providerId: string;
  companyId?: string;
  teamId?: string;
  policyHash: string;
  keychainRefHash?: string;
  preauthorization?: PreauthorizationAttestation;
}

export class ProviderControlError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ProviderControlError";
  }
}

type JsonRecord = Record<string, any>;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, nested]) => nested !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonical(nested)]),
    );
  }
  return value;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(canonical(value));
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function assertNoSecrets(value: unknown, location = "providerControl"): void {
  if (typeof value === "string") {
    if (SECRET_VALUE_PATTERNS.some(pattern => pattern.test(value))) {
      throw new ProviderControlError(
        `Secret-like value rejected at ${location}`,
        "SECRET_VALUE_REJECTED",
        400,
      );
    }
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      throw new ProviderControlError(
        `Secret-bearing field rejected at ${location}.${key}`,
        "SECRET_FIELD_REJECTED",
        400,
      );
    }
    assertNoSecrets(child, `${location}.${key}`);
  }
}

function safeReason(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !SAFE_REASON_PATTERN.test(value)) {
    throw new ProviderControlError(
      `${field} must be a canonical reason code`,
      "UNSAFE_REASON_VALUE",
      502,
    );
  }
  return value;
}

function canonicalProviderId(value: unknown, field: string): string {
  if (typeof value !== "string" || !PROVIDER_ID_PATTERN.test(value)) {
    throw new ProviderControlError(`${field} is not canonical`, "INVALID_PROVIDER_ID", 502);
  }
  return value;
}

function identifier(value: unknown, field: string, max = 200): string {
  if (
    typeof value !== "string"
    || value.length === 0
    || value.length > max
    || !IDENTIFIER_PATTERN.test(value)
  ) {
    throw new ProviderControlError(`${field} is invalid`, "INVALID_IDENTIFIER", 400);
  }
  return value;
}

function boundedString(value: unknown, field: string, max = 500): string {
  if (typeof value !== "string" || value.length === 0 || value.length > max) {
    throw new ProviderControlError(`${field} is invalid`, "INVALID_STRING", 400);
  }
  return value;
}

function hash(value: unknown, field: string): string {
  if (typeof value !== "string" || !HASH_PATTERN.test(value)) {
    throw new ProviderControlError(`${field} must be a SHA-256 digest`, "INVALID_HASH", 400);
  }
  return value.toLowerCase().replace(/^sha256:/, "");
}

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new ProviderControlError(`${field} must be a non-negative integer`, "INVALID_INTEGER", 400);
  }
  return value;
}

function iso(value: unknown, field: string): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new ProviderControlError(`${field} must be an ISO timestamp`, "INVALID_TIMESTAMP", 400);
  }
  return new Date(value).toISOString();
}

function stringArray(value: unknown, field: string, max = 100): string[] {
  if (!Array.isArray(value) || value.length > max) {
    throw new ProviderControlError(`${field} must be an array`, "INVALID_ARRAY", 400);
  }
  return value.map((entry, index) => boundedString(entry, `${field}[${index}]`, 80));
}

function assignmentSummary(body: unknown): {
  assignmentId: string | null;
  assignmentStatus: string | null;
  assignmentReason: string | null;
  primaryProviderId: string | null;
  providerIds: string[];
  candidateExclusions: Array<{ providerId: string; reasons: string[] }>;
} {
  const envelope = record(body);
  const assignment = record(envelope.assignment);
  const candidates = Array.isArray(assignment.candidates) ? assignment.candidates : [];
  const assignmentId = assignment.assignmentId === undefined
    ? null
    : identifier(assignment.assignmentId, "assignment.assignmentId", 200);
  const assignmentReason = safeReason(assignment.reason, "assignment.reason");
  const primaryProviderId = assignment.primaryProviderId === null
    || assignment.primaryProviderId === undefined
    ? null
    : canonicalProviderId(assignment.primaryProviderId, "assignment.primaryProviderId");
  return {
    assignmentId,
    assignmentStatus: typeof assignment.status === "string" ? assignment.status : null,
    assignmentReason,
    primaryProviderId,
    providerIds: Array.isArray(assignment.providerIds)
      ? assignment.providerIds.map((entry: unknown, index: number) =>
        canonicalProviderId(entry, `assignment.providerIds[${index}]`)
      )
      : [],
    candidateExclusions: candidates.flatMap((candidate: unknown) => {
      const row = record(candidate);
      if (row.eligible !== false || typeof row.id !== "string") return [];
      return [{
        providerId: canonicalProviderId(row.id, "assignment.candidate.id"),
        reasons: Array.isArray(row.reasons)
          ? row.reasons
            .map((entry: unknown, index: number) => {
              const reason = safeReason(entry, `assignment.candidate.reasons[${index}]`);
              if (!reason) {
                throw new ProviderControlError(
                  "Candidate exclusion reason is required",
                  "UNSAFE_REASON_VALUE",
                  502,
                );
              }
              return reason;
            })
          : [],
      }];
    }),
  };
}

function semanticProviderSnapshot(snapshot: ProviderControlSnapshot): unknown {
  return {
    ...snapshot,
    generatedAt: undefined,
    providers: snapshot.providers.map(provider => ({
      ...provider,
      health: { ...provider.health, observedAt: undefined },
    })),
  };
}

function evidenceSafeProviderSnapshot(snapshot: ProviderControlSnapshot): unknown {
  return {
    schema: snapshot.schema,
    authority: snapshot.authority,
    revision: snapshot.revision,
    generatedAt: snapshot.generatedAt,
    providers: snapshot.providers.map(provider => ({
      id: provider.id,
      enabled: provider.enabled,
      runtimeScope: provider.runtimeScope,
      desiredInstallState: provider.desiredInstallState,
      install: { status: provider.install.status },
      auth: { status: provider.auth.status, profileCount: provider.auth.profileCount },
      health: { status: provider.health.status },
      usage: {
        kind: provider.usage.kind,
        ...(provider.usage.dayTasks === undefined ? {} : { dayTasks: provider.usage.dayTasks }),
        ...(provider.usage.weekTasks === undefined ? {} : { weekTasks: provider.usage.weekTasks }),
      },
      workflow: {
        running: provider.workflow.running,
        queued: provider.workflow.queued,
      },
    })),
  };
}

export class ProviderControlGovernance {
  private readonly maxSnapshotAgeMs: number;

  constructor(
    private readonly db: Database.Database,
    private readonly secret: string,
    options: { maxSnapshotAgeMs?: number } = {},
  ) {
    if (secret.length < 32) {
      throw new Error("Provider control signing secret must be at least 32 characters");
    }
    this.maxSnapshotAgeMs = options.maxSnapshotAgeMs ?? 180_000;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS provider_control_evidence (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        revision TEXT NOT NULL UNIQUE,
        snapshot_digest TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        receipt_json TEXT NOT NULL,
        receipt_digest TEXT NOT NULL,
        signature TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_provider_control_evidence_created
        ON provider_control_evidence(sequence DESC);

      CREATE TABLE IF NOT EXISTS provider_assignment_facade_evidence (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        evidence_key TEXT NOT NULL UNIQUE,
        operation TEXT NOT NULL,
        scope_type TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        request_digest TEXT NOT NULL,
        response_digest TEXT NOT NULL,
        receipt_json TEXT NOT NULL,
        receipt_digest TEXT NOT NULL,
        signature TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_provider_assignment_evidence_scope
        ON provider_assignment_facade_evidence(scope_type, scope_id, sequence DESC);
    `);
  }

  validateSnapshot(value: unknown): ProviderControlSnapshot {
    assertNoSecrets(value);
    const snapshot = record(value);
    if (
      snapshot.schema !== PROVIDER_CONTROL_SCHEMA
      || snapshot.authority !== "nco"
      || typeof snapshot.revision !== "string"
      || snapshot.revision.length < 8
      || !Array.isArray(snapshot.providers)
    ) {
      throw new ProviderControlError(
        "NCO provider-control response does not satisfy nova-provider-control/v1",
        "INVALID_PROVIDER_CONTROL_SNAPSHOT",
        502,
      );
    }
    const generatedAt = iso(snapshot.generatedAt, "generatedAt");
    const age = Date.now() - Date.parse(generatedAt);
    if (age < -30_000 || age > this.maxSnapshotAgeMs) {
      throw new ProviderControlError("NCO provider-control snapshot is stale", "STALE_SNAPSHOT", 503);
    }
    const seen = new Set<string>();
    for (const [index, rawProvider] of snapshot.providers.entries()) {
      const provider = record(rawProvider);
      const providerId = identifier(provider.id, `providers[${index}].id`);
      if (!PROVIDER_ID_PATTERN.test(providerId)) {
        throw new ProviderControlError(
          "Provider ID is not canonical",
          "INVALID_PROVIDER_ID",
          502,
        );
      }
      if (seen.has(providerId)) {
        throw new ProviderControlError("Duplicate canonical provider ID", "DUPLICATE_PROVIDER", 502);
      }
      seen.add(providerId);
      boundedString(provider.name, `providers[${index}].name`, 200);
      if (
        typeof provider.enabled !== "boolean"
        || !RUNTIME_SCOPES.has(provider.runtimeScope)
        || !INSTALL_STATES.has(provider.desiredInstallState)
        || !INSTALL_STATUSES.has(provider.install?.status)
        || !AUTH_STATUSES.has(provider.auth?.status)
        || !HEALTH_STATUSES.has(provider.health?.status)
        || !USAGE_KINDS.has(provider.usage?.kind)
      ) {
        throw new ProviderControlError("Invalid provider state", "INVALID_PROVIDER_STATE", 502);
      }
      nonNegativeInteger(provider.auth.profileCount, `providers[${index}].auth.profileCount`);
      nonNegativeInteger(provider.workflow.running, `providers[${index}].workflow.running`);
      nonNegativeInteger(provider.workflow.queued, `providers[${index}].workflow.queued`);
      safeReason(provider.health.reason, `providers[${index}].health.reason`);
    }
    return value as ProviderControlSnapshot;
  }

  recordSnapshotEvidence(snapshotInput: unknown): Record<string, unknown> {
    const snapshot = this.validateSnapshot(snapshotInput);
    const snapshotJson = stableStringify(evidenceSafeProviderSnapshot(snapshot));
    // NCO may re-emit the same state revision with a newer observation time.
    // The receipt binds the revision's semantic state, not transport timestamps.
    const snapshotDigest = sha256(stableStringify(semanticProviderSnapshot(snapshot)));
    const existing = this.db.prepare(`
      SELECT snapshot_digest, receipt_json, receipt_digest, signature
      FROM provider_control_evidence WHERE revision=?
    `).get(snapshot.revision) as {
      snapshot_digest: string;
      receipt_json: string;
      receipt_digest: string;
      signature: string;
    } | undefined;
    if (existing) {
      if (existing.snapshot_digest !== snapshotDigest) {
        throw new ProviderControlError(
          "NCO reused a provider-control revision for different content",
          "REVISION_CONFLICT",
          409,
        );
      }
      return {
        receipt: JSON.parse(existing.receipt_json),
        receiptDigest: existing.receipt_digest,
        signature: existing.signature,
        replayed: true,
      };
    }
    const receipt = {
      schema: PROVIDER_CONTROL_EVIDENCE_SCHEMA,
      receiptId: `pc_${crypto.randomUUID()}`,
      authority: "nco",
      snapshotRevision: snapshot.revision,
      snapshotDigest,
      providerCount: snapshot.providers.length,
      createdAt: new Date().toISOString(),
      executionAuthorized: false,
    } as const;
    return this.persistSnapshotEvidence(snapshot, snapshotJson, snapshotDigest, receipt);
  }

  getSnapshotEvidence(revisionInput?: string): Record<string, unknown> | null {
    const row = revisionInput
      ? this.db.prepare(`
          SELECT receipt_json, receipt_digest, signature
          FROM provider_control_evidence WHERE revision=?
        `).get(identifier(revisionInput, "revision", 300))
      : this.db.prepare(`
          SELECT receipt_json, receipt_digest, signature
          FROM provider_control_evidence ORDER BY sequence DESC LIMIT 1
        `).get();
    if (!row) return null;
    const typed = row as { receipt_json: string; receipt_digest: string; signature: string };
    return {
      receipt: JSON.parse(typed.receipt_json),
      receiptDigest: typed.receipt_digest,
      signature: typed.signature,
    };
  }

  validatePolicyInput(value: unknown): ProviderAssignmentPolicyInput {
    assertNoSecrets(value, "providerPolicy");
    const policy = record(value);
    const keys = Object.keys(policy);
    if (keys.length === 0 || keys.some(key => !POLICY_FIELDS.has(key))) {
      throw new ProviderControlError(
        "Provider policy must contain only NCO provider-assignment fields",
        "INVALID_PROVIDER_POLICY",
        400,
      );
    }
    for (const field of [
      "requiredCapabilities", "preferredCapabilities", "preferredRoles", "deniedProviderIds",
    ] as const) {
      if (policy[field] !== undefined) stringArray(policy[field], field);
    }
    if (
      Array.isArray(policy.deniedProviderIds)
      && policy.deniedProviderIds.some((providerId: unknown) =>
        typeof providerId !== "string" || !PROVIDER_ID_PATTERN.test(providerId)
      )
    ) {
      throw new ProviderControlError("Invalid deniedProviderIds", "INVALID_PROVIDER_POLICY", 400);
    }
    if (
      policy.allowedCosts !== undefined
      && (!Array.isArray(policy.allowedCosts)
        || policy.allowedCosts.length > 2
        || policy.allowedCosts.some((value: unknown) => !new Set(["free", "paid"]).has(String(value))))
    ) {
      throw new ProviderControlError("Invalid allowedCosts", "INVALID_PROVIDER_POLICY", 400);
    }
    if (
      policy.allowedTypes !== undefined
      && (!Array.isArray(policy.allowedTypes)
        || policy.allowedTypes.length > 3
        || policy.allowedTypes.some((value: unknown) => !new Set(["cli", "api", "local"]).has(String(value))))
    ) {
      throw new ProviderControlError("Invalid allowedTypes", "INVALID_PROVIDER_POLICY", 400);
    }
    if (policy.preferLocal !== undefined && typeof policy.preferLocal !== "boolean") {
      throw new ProviderControlError("Invalid preferLocal", "INVALID_PROVIDER_POLICY", 400);
    }
    for (const [field, min, max] of [
      ["minimumCandidates", 1, 100],
      ["assignmentSize", 1, 100],
      ["ttlSeconds", 5, 86_400],
    ] as const) {
      const value = policy[field];
      if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
        throw new ProviderControlError(`Invalid ${field}`, "INVALID_PROVIDER_POLICY", 400);
      }
    }
    if (
      policy.fallback !== undefined
      && !new Set(["strict", "relax-preferences", "any-allowed"]).has(policy.fallback)
    ) {
      throw new ProviderControlError("Invalid fallback", "INVALID_PROVIDER_POLICY", 400);
    }
    return value as ProviderAssignmentPolicyInput;
  }

  validateReconcileInput(value: unknown): {
    scopeType: ProviderAssignmentScope;
    scopeId: string;
    taskCapabilities: string[];
  } {
    assertNoSecrets(value, "providerAssignmentReconcile");
    const input = record(value);
    const keys = Object.keys(input);
    if (keys.some(key => !new Set(["scopeType", "scopeId", "taskCapabilities"]).has(key))) {
      throw new ProviderControlError(
        "Reconcile request contains unsupported fields",
        "INVALID_RECONCILE_REQUEST",
        400,
      );
    }
    const scope = this.validateScope(input.scopeType, input.scopeId);
    return {
      ...scope,
      taskCapabilities: this.validateTaskCapabilities(input.taskCapabilities),
    };
  }

  validateScope(scopeTypeInput: unknown, scopeIdInput: unknown): {
    scopeType: ProviderAssignmentScope;
    scopeId: string;
  } {
    if (scopeTypeInput !== "organization" && scopeTypeInput !== "team") {
      throw new ProviderControlError("Invalid provider assignment scope", "INVALID_SCOPE", 400);
    }
    return {
      scopeType: scopeTypeInput,
      scopeId: identifier(scopeIdInput, "scopeId", 160),
    };
  }

  validateTaskCapabilities(value: unknown): string[] {
    if (value === undefined || value === null || value === "") return [];
    const entries = Array.isArray(value) ? value : [value];
    return [...new Set(stringArray(entries, "taskCapabilities"))];
  }

  recordAssignmentEvidence(input: ProviderAssignmentEvidenceInput): Record<string, unknown> {
    assertNoSecrets(input, "providerAssignmentEvidence");
    const { scopeType, scopeId } = this.validateScope(input.scopeType, input.scopeId);
    if (!Number.isInteger(input.ncoStatus) || input.ncoStatus < 100 || input.ncoStatus > 599) {
      throw new ProviderControlError("Invalid NCO response status", "INVALID_NCO_STATUS", 500);
    }
    const requestDigest = sha256(stableStringify(input.requestBody ?? null));
    const responseDigest = sha256(stableStringify(input.responseBody));
    const summary = assignmentSummary(input.responseBody);
    const evidenceKey = sha256(stableStringify({
      operation: input.operation,
      scopeType,
      scopeId,
      ncoStatus: input.ncoStatus,
      requestDigest,
      responseDigest,
    }));
    const existing = this.db.prepare(`
      SELECT receipt_json, receipt_digest, signature
      FROM provider_assignment_facade_evidence WHERE evidence_key=?
    `).get(evidenceKey) as {
      receipt_json: string;
      receipt_digest: string;
      signature: string;
    } | undefined;
    if (existing) {
      return {
        receipt: JSON.parse(existing.receipt_json),
        receiptDigest: existing.receipt_digest,
        signature: existing.signature,
        replayed: true,
      };
    }
    const receipt = {
      schema: PROVIDER_ASSIGNMENT_EVIDENCE_SCHEMA,
      receiptId: `pa_${crypto.randomUUID()}`,
      authority: "nco",
      operation: input.operation,
      scopeType,
      scopeId,
      ncoStatus: input.ncoStatus,
      requestDigest,
      responseDigest,
      ...summary,
      createdAt: new Date().toISOString(),
      executionAuthorized: false,
    } as const;
    const receiptJson = stableStringify(receipt);
    const receiptDigest = sha256(receiptJson);
    const signature = this.sign(receiptDigest);
    this.db.prepare(`
      INSERT INTO provider_assignment_facade_evidence (
        evidence_key, operation, scope_type, scope_id,
        request_digest, response_digest, receipt_json,
        receipt_digest, signature, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      evidenceKey,
      input.operation,
      scopeType,
      scopeId,
      requestDigest,
      responseDigest,
      receiptJson,
      receiptDigest,
      signature,
      receipt.createdAt,
    );
    return { receipt, receiptDigest, signature, replayed: false };
  }

  getAssignmentEvidence(scopeTypeInput: unknown, scopeIdInput: unknown): Record<string, unknown>[] {
    const { scopeType, scopeId } = this.validateScope(scopeTypeInput, scopeIdInput);
    const rows = this.db.prepare(`
      SELECT receipt_json, receipt_digest, signature
      FROM provider_assignment_facade_evidence
      WHERE scope_type=? AND scope_id=?
      ORDER BY sequence DESC LIMIT 100
    `).all(scopeType, scopeId) as Array<{
      receipt_json: string;
      receipt_digest: string;
      signature: string;
    }>;
    return rows.map(row => ({
      receipt: JSON.parse(row.receipt_json),
      receiptDigest: row.receipt_digest,
      signature: row.signature,
    }));
  }

  approvalDecisionInput(input: ProviderControlApprovalInput): CapabilityDecisionInput {
    assertNoSecrets(input);
    if (!PROVIDER_CONTROL_ACTIONS.includes(input.action)) {
      throw new ProviderControlError("Unsupported provider control action", "INVALID_ACTION", 400);
    }
    const providerId = identifier(input.providerId, "providerId");
    const companyId = input.companyId === undefined
      ? null
      : identifier(input.companyId, "companyId");
    const teamId = input.teamId === undefined ? null : identifier(input.teamId, "teamId");
    const policyHash = hash(input.policyHash, "policyHash");
    const keychainRefHash = input.keychainRefHash === undefined
      ? null
      : hash(input.keychainRefHash, "keychainRefHash");
    if (input.action === "provider_account_switch" && !keychainRefHash) {
      throw new ProviderControlError(
        "provider_account_switch requires keychainRefHash",
        "KEYCHAIN_REFERENCE_REQUIRED",
        400,
      );
    }
    return {
      idempotencyKey: identifier(input.idempotencyKey, "idempotencyKey"),
      runId: identifier(input.runId, "runId"),
      taskId: identifier(input.taskId, "taskId"),
      capabilityProfileId: identifier(input.capabilityProfileId, "capabilityProfileId"),
      profileHash: hash(input.profileHash, "profileHash"),
      operation: input.action,
      target: stableStringify({ providerId, companyId, teamId, policyHash, keychainRefHash }),
      origin: "nco-provider-control",
      preauthorization: input.preauthorization,
    };
  }

  private persistSnapshotEvidence(
    snapshot: ProviderControlSnapshot,
    snapshotJson: string,
    snapshotDigest: string,
    receipt: Record<string, unknown>,
  ): Record<string, unknown> {
    const receiptJson = stableStringify(receipt);
    const receiptDigest = sha256(receiptJson);
    const signature = this.sign(receiptDigest);
    this.db.prepare(`
      INSERT INTO provider_control_evidence (
        revision, snapshot_digest, snapshot_json, receipt_json,
        receipt_digest, signature, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      snapshot.revision,
      snapshotDigest,
      snapshotJson,
      receiptJson,
      receiptDigest,
      signature,
      receipt.createdAt,
    );
    return { receipt, receiptDigest, signature, replayed: false };
  }

  private sign(receiptDigest: string): string {
    return crypto.createHmac("sha256", this.secret).update(receiptDigest).digest("hex");
  }
}
