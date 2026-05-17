import crypto from "crypto";
/**
 * B2: Credential Pool — 다중 API 키 로드밸런싱
 */
export interface PooledCredential {
  id: string;
  provider: string;
  apiKey: string;
  priority: number;
  strategy: "fill-first" | "round-robin" | "random" | "least-used";
  requestCount: number;
  exhaustedUntil: number | null;
  lastError: string | null;
}

const COOLDOWN: Record<number, number> = { 401: 300000, 429: 3600000, 402: 3600000 };

export class CredentialPool {
  // API 키 마스킹 (로깅/디버깅 시 안전)
  private maskKey(key: string): string {
    if (key.length <= 8) return "****";
    return key.slice(0, 4) + "..." + key.slice(-4);
  }
  private pools: Map<string, PooledCredential[]> = new Map();
  private rrIndex: Map<string, number> = new Map();

  addCredential(provider: string, apiKey: string, priority = 0, strategy: PooledCredential["strategy"] = "fill-first"): void {
    if (!this.pools.has(provider)) this.pools.set(provider, []);
    this.pools.get(provider)!.push({ id: `${provider}_${crypto.randomUUID().slice(0,8)}`, provider, apiKey, priority, strategy, requestCount: 0, exhaustedUntil: null, lastError: null });
  }

  acquire(provider: string): string | null {
    const pool = this.pools.get(provider);
    if (!pool || pool.length === 0) return null;
    const available = pool.filter(c => !c.exhaustedUntil || Date.now() > c.exhaustedUntil);
    if (available.length === 0) return null;

    const strategy = available[0].strategy;
    let selected: PooledCredential;

    switch (strategy) {
      case "round-robin": {
        const idx = (this.rrIndex.get(provider) || 0) % available.length;
        selected = available[idx];
        this.rrIndex.set(provider, idx + 1);
        break;
      }
      case "random":
        selected = available[Math.floor(Math.random() * available.length)];
        break;
      case "least-used":
        selected = available.sort((a, b) => a.requestCount - b.requestCount)[0];
        break;
      default: // fill-first
        selected = available.sort((a, b) => b.priority - a.priority)[0];
    }

    selected.requestCount++;
    return selected.apiKey;
  }

  markExhausted(provider: string, apiKey: string, errorCode: number): void {
    const pool = this.pools.get(provider);
    if (!pool) return;
    const cred = pool.find(c => c.apiKey === apiKey);
    if (!cred) return;
    const cooldown = COOLDOWN[errorCode] || 3600000;
    cred.exhaustedUntil = Date.now() + cooldown;
    cred.lastError = `${errorCode} at ${new Date().toISOString()} key=${this.maskKey(apiKey)}`;
  }

  recover(provider: string): number {
    const pool = this.pools.get(provider);
    if (!pool) return 0;
    let recovered = 0;
    for (const c of pool) {
      if (c.exhaustedUntil && Date.now() > c.exhaustedUntil) {
        c.exhaustedUntil = null;
        c.lastError = null;
        recovered++;
      }
    }
    return recovered;
  }

  getStats(provider: string): { total: number; available: number; exhausted: number } {
    const pool = this.pools.get(provider) || [];
    const exhausted = pool.filter(c => c.exhaustedUntil && Date.now() < c.exhaustedUntil).length;
    return { total: pool.length, available: pool.length - exhausted, exhausted };
  }

  getAllStats(): Record<string, { total: number; available: number; exhausted: number; keys: string[] }> {
    const result: Record<string, any> = {};
    for (const [provider, pool] of this.pools) {
      result[provider] = {
        ...this.getStats(provider),
        keys: pool.map(c => c.apiKey.length > 8
          ? c.apiKey.slice(0, 4) + "****" + c.apiKey.slice(-4)
          : "****"),
      };
    }
    return result;
  }
}
