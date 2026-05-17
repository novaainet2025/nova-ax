/**
 * OpenClaw-style Plugin System — 외부 플러그인 로딩, sandbox, activation boundary
 */

export interface Plugin {
  id: string;
  name: string;
  version: string;
  author?: string;
  description: string;
  type: "code" | "bundle" | "skill" | "mcp";
  status: "active" | "inactive" | "error" | "loading";
  capabilities: string[];
  config?: Record<string, unknown>;
  loadedAt?: string;
  error?: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author?: string;
  description: string;
  type: "code" | "bundle" | "skill" | "mcp";
  capabilities: string[];
  entryPoint?: string;
  dependencies?: string[];
  permissions?: string[];
  config?: Record<string, unknown>;
}

export interface PluginSandbox {
  allowedPaths: string[];
  allowedCommands: string[];
  maxMemoryMB: number;
  timeoutMs: number;
  networkAccess: boolean;
}

export class PluginSystem {
  private plugins = new Map<string, Plugin>();
  private manifests = new Map<string, PluginManifest>();
  private defaultSandbox: PluginSandbox = {
    allowedPaths: [],
    allowedCommands: ["node", "npx"],
    maxMemoryMB: 256,
    timeoutMs: 30_000,
    networkAccess: false,
  };

  /** 플러그인 매니페스트 등록 */
  register(manifest: PluginManifest): Plugin {
    const plugin: Plugin = {
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      author: manifest.author,
      description: manifest.description,
      type: manifest.type,
      status: "inactive",
      capabilities: manifest.capabilities,
      config: manifest.config,
    };
    this.plugins.set(manifest.id, plugin);
    this.manifests.set(manifest.id, manifest);
    return plugin;
  }

  /** 플러그인 활성화 */
  async activate(id: string): Promise<{ ok: boolean; error?: string }> {
    const plugin = this.plugins.get(id);
    if (!plugin) return { ok: false, error: "Plugin not found" };

    try {
      plugin.status = "loading";
      // 의존성 확인
      const manifest = this.manifests.get(id)!;
      if (manifest.dependencies) {
        for (const dep of manifest.dependencies) {
          const depPlugin = this.plugins.get(dep);
          if (!depPlugin || depPlugin.status !== "active") {
            throw new Error(`Dependency not active: ${dep}`);
          }
        }
      }
      plugin.status = "active";
      plugin.loadedAt = new Date().toISOString();
      return { ok: true };
    } catch (e: any) {
      plugin.status = "error";
      plugin.error = e.message;
      return { ok: false, error: e.message };
    }
  }

  /** 플러그인 비활성화 */
  deactivate(id: string): { ok: boolean } {
    const plugin = this.plugins.get(id);
    if (!plugin) return { ok: false };
    plugin.status = "inactive";
    return { ok: true };
  }

  /** 플러그인 제거 */
  unregister(id: string): { ok: boolean } {
    this.plugins.delete(id);
    this.manifests.delete(id);
    return { ok: true };
  }

  /** capability 기반 플러그인 검색 */
  findByCapability(capability: string): Plugin[] {
    return [...this.plugins.values()].filter(p => p.status === "active" && p.capabilities.includes(capability));
  }

  list(status?: string): Plugin[] {
    let plugins = [...this.plugins.values()];
    if (status) plugins = plugins.filter(p => p.status === status);
    return plugins;
  }

  getSandbox(): PluginSandbox { return { ...this.defaultSandbox }; }
  setSandbox(sandbox: Partial<PluginSandbox>) { Object.assign(this.defaultSandbox, sandbox); }

  getStats() {
    const plugins = [...this.plugins.values()];
    return {
      total: plugins.length,
      active: plugins.filter(p => p.status === "active").length,
      inactive: plugins.filter(p => p.status === "inactive").length,
      error: plugins.filter(p => p.status === "error").length,
      byType: {
        code: plugins.filter(p => p.type === "code").length,
        bundle: plugins.filter(p => p.type === "bundle").length,
        skill: plugins.filter(p => p.type === "skill").length,
        mcp: plugins.filter(p => p.type === "mcp").length,
      },
    };
  }
}
