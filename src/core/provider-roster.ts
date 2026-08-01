import type { ProviderRegistrySnapshot } from "./provider-runtime.js";

export type ProviderRosterLayer = "management" | "information" | "execution" | "quality";

export interface ProviderRosterAgent {
  id: string;
  name: string;
  role: string;
  type: string;
  model: string;
  score: number;
  layer: ProviderRosterLayer;
  capabilities: string[];
  status: string;
  currentTask: string | null;
  successRate: number;
  totalTasks: number;
  department?: string;
}

export interface ProviderRosterChange {
  type: "added" | "updated" | "removed";
  agent: ProviderRosterAgent;
  previous?: ProviderRosterAgent;
}

export interface ProviderRosterReconciliation {
  agents: ProviderRosterAgent[];
  changes: ProviderRosterChange[];
  conflicts: Array<{ id: string; protectedType: string }>;
}

type ParsedProvider = {
  id: string;
  name?: string;
  role?: string;
  model?: string | null;
  score?: number;
  enabled?: boolean;
  capabilities: string[];
  status?: string;
  currentTask: string | null;
  loaded?: boolean;
  layer?: ProviderRosterLayer;
  departments: string[];
};

export interface ProviderRosterRegistrySource {
  invalidate(): void;
  getProviderRegistrySnapshot(force?: boolean): Promise<ProviderRegistrySnapshot | null>;
}

export type ProviderRosterSnapshotApplier = (
  snapshot: ProviderRegistrySnapshot,
) => void | Promise<void>;

/**
 * Serializes startup/manual/event refreshes and applies each committed
 * Registry v2 revision at most once. Events received during an HTTP request
 * advance the epoch, forcing one more ETag-aware read before completion.
 */
export class ProviderRosterSyncCoordinator {
  private inFlight: Promise<boolean> | null = null;
  private invalidationEpoch = 0;
  private appliedRevision: string | null = null;

  constructor(
    private readonly source: ProviderRosterRegistrySource,
    private readonly applySnapshot: ProviderRosterSnapshotApplier,
  ) {}

  refresh(force = false): Promise<boolean> {
    if (this.inFlight) return this.inFlight;

    const refresh = this.runRefresh(force).finally(() => {
      if (this.inFlight === refresh) this.inFlight = null;
    });
    this.inFlight = refresh;
    return refresh;
  }

  invalidateAndRefresh(): Promise<boolean> {
    this.source.invalidate();
    this.invalidationEpoch++;
    return this.refresh(true);
  }

  getAppliedRevision(): string | null {
    return this.appliedRevision;
  }

  private async runRefresh(force: boolean): Promise<boolean> {
    let applied = false;
    let forceNext = force;

    while (true) {
      const epoch = this.invalidationEpoch;
      const snapshot = await this.source.getProviderRegistrySnapshot(forceNext);
      if (epoch !== this.invalidationEpoch) {
        forceNext = true;
        continue;
      }
      if (snapshot && snapshot.revision !== this.appliedRevision) {
        await this.applySnapshot(snapshot);
        this.appliedRevision = snapshot.revision;
        applied = true;
      }
      return applied;
    }
  }
}

/** Rows with these types are owned by the NCO provider roster. */
const MANAGED_PROVIDER_TYPES = new Set([
  "native",
  "orchestrated",
  "api",
  "local",
  "nco-provider",
]);

const LAYERS = new Set<ProviderRosterLayer>([
  "management",
  "information",
  "execution",
  "quality",
]);

export function isManagedProviderAgent(agent: Pick<ProviderRosterAgent, "type">): boolean {
  return MANAGED_PROVIDER_TYPES.has(agent.type);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`${label} must be a string`);
  const normalized = value.trim();
  return normalized || undefined;
}

function optionalBoolean(value: unknown, label: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") throw new Error(`${label} must be a boolean`);
  return value;
}

function stringArray(value: unknown, label: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(item => typeof item !== "string")) {
    throw new Error(`${label} must be an array of strings`);
  }
  return [...new Set(value.map(item => item.trim()).filter(Boolean))].sort();
}

function parseProvider(value: unknown, index: number): ParsedProvider {
  const provider = record(value, `providers[${index}]`);
  const id = optionalString(provider.id, `providers[${index}].id`);
  if (!id) throw new Error(`providers[${index}].id is required`);

  const runtime = provider.runtime === undefined
    ? undefined
    : record(provider.runtime, `providers[${index}].runtime`);
  const routing = provider.routing === undefined
    ? undefined
    : record(provider.routing, `providers[${index}].routing`);
  const rawScore = provider.score;
  if (rawScore !== undefined && (typeof rawScore !== "number" || !Number.isFinite(rawScore))) {
    throw new Error(`providers[${index}].score must be a finite number`);
  }
  if (provider.model !== undefined && provider.model !== null && typeof provider.model !== "string") {
    throw new Error(`providers[${index}].model must be a string or null`);
  }

  const explicitLayer = optionalString(provider.layer, `providers[${index}].layer`);
  if (explicitLayer && !LAYERS.has(explicitLayer as ProviderRosterLayer)) {
    throw new Error(`providers[${index}].layer is invalid`);
  }

  return {
    id,
    name: optionalString(provider.name ?? provider.displayName, `providers[${index}].name`),
    role: optionalString(provider.role, `providers[${index}].role`),
    model: provider.model as string | null | undefined,
    score: rawScore as number | undefined,
    enabled: optionalBoolean(provider.enabled, `providers[${index}].enabled`),
    capabilities: stringArray(provider.capabilities, `providers[${index}].capabilities`),
    status: optionalString(provider.ai_status ?? provider.status, `providers[${index}].status`),
    currentTask: optionalString(
      provider.currentTask ?? provider.current_task,
      `providers[${index}].currentTask`,
    ) ?? null,
    loaded: optionalBoolean(runtime?.loaded, `providers[${index}].runtime.loaded`),
    layer: explicitLayer as ProviderRosterLayer | undefined,
    departments: stringArray(
      provider.departments ?? routing?.departments,
      `providers[${index}].routing.departments`,
    ),
  };
}

function inferLayer(provider: ParsedProvider, previous?: ProviderRosterAgent): ProviderRosterLayer {
  if (provider.layer) return provider.layer;
  if (provider.departments.includes("management")) return "management";
  if (provider.departments.includes("quality")) return "quality";
  if (provider.departments.includes("information")) return "information";
  if (provider.departments.includes("execution")) return "execution";

  const role = provider.role?.toLowerCase() ?? "";
  if (/commander|manager|architect|lead|director|chief|ceo/.test(role)) return "management";
  if (/review|validat|verif|quality|security|audit/.test(role)) return "quality";
  if (/research|analyst|information|generalist/.test(role)) return "information";
  return previous?.layer ?? "execution";
}

function inferDepartment(
  provider: ParsedProvider,
  layer: ProviderRosterLayer,
  previous?: ProviderRosterAgent,
): string | undefined {
  const previousDepartment = previous?.department?.trim() || undefined;
  // Department assignment is durable company/team state. Registry routing may
  // choose it for a new provider, but must not silently move an existing row.
  if (previousDepartment) return previousDepartment;
  if (provider.departments.includes(layer)) return layer;
  return provider.departments[0];
}

function toRosterAgent(provider: ParsedProvider, previous?: ProviderRosterAgent): ProviderRosterAgent {
  const unavailable = provider.enabled === false || provider.loaded === false;
  const layer = inferLayer(provider, previous);
  return {
    id: provider.id,
    name: provider.name ?? provider.id,
    role: provider.role ?? "provider",
    type: "nco-provider",
    model: provider.model ?? previous?.model ?? "unknown",
    score: provider.score ?? previous?.score ?? 0,
    layer,
    capabilities: provider.capabilities,
    status: unavailable ? "offline" : provider.status ?? "unknown",
    currentTask: unavailable ? null : provider.currentTask,
    successRate: previous?.successRate ?? 0,
    totalTasks: previous?.totalTasks ?? 0,
    department: inferDepartment(provider, layer, previous),
  };
}

function agentsEqual(left: ProviderRosterAgent, right: ProviderRosterAgent): boolean {
  return left.id === right.id
    && left.name === right.name
    && left.role === right.role
    && left.type === right.type
    && left.model === right.model
    && left.score === right.score
    && left.layer === right.layer
    && left.status === right.status
    && left.currentTask === right.currentTask
    && left.successRate === right.successRate
    && left.totalTasks === right.totalTasks
    && left.department === right.department
    && left.capabilities.length === right.capabilities.length
    && left.capabilities.every((capability, index) => capability === right.capabilities[index]);
}

/**
 * Reconcile a complete, authoritative NCO provider response with Nova's roster.
 *
 * This function is deliberately side-effect free. Callers can persist all
 * returned changes in one transaction before replacing their in-memory roster.
 */
export function reconcileProviderRoster(
  currentAgents: readonly ProviderRosterAgent[],
  authoritativeProviders: readonly unknown[],
): ProviderRosterReconciliation {
  const providers = new Map<string, ParsedProvider>();
  for (const [index, value] of authoritativeProviders.entries()) {
    const provider = parseProvider(value, index);
    if (providers.has(provider.id)) throw new Error(`duplicate provider id: ${provider.id}`);
    providers.set(provider.id, provider);
  }

  const nextAgents: ProviderRosterAgent[] = [];
  const changes: ProviderRosterChange[] = [];
  const protectedIds = new Map<string, string>();

  for (const current of currentAgents) {
    if (!isManagedProviderAgent(current)) {
      nextAgents.push(current);
      protectedIds.set(current.id, current.type);
      continue;
    }

    const provider = providers.get(current.id);
    if (!provider) {
      changes.push({ type: "removed", agent: current });
      continue;
    }

    providers.delete(current.id);
    const reconciled = toRosterAgent(provider, current);
    nextAgents.push(reconciled);
    if (!agentsEqual(current, reconciled)) {
      changes.push({ type: "updated", agent: reconciled, previous: current });
    }
  }

  const conflicts: Array<{ id: string; protectedType: string }> = [];
  for (const provider of [...providers.values()].sort((left, right) => left.id.localeCompare(right.id))) {
    const protectedType = protectedIds.get(provider.id);
    if (protectedType) {
      conflicts.push({ id: provider.id, protectedType });
      continue;
    }
    const agent = toRosterAgent(provider);
    nextAgents.push(agent);
    changes.push({ type: "added", agent });
  }

  return { agents: nextAgents, changes, conflicts };
}
