/**
 * B10: Prompt Cache Manager — 비용 절감
 */
import crypto from "crypto";

interface CacheEntry {
  key: string;
  response: string;
  tokens: number;
  createdAt: number;
  hits: number;
}

export class PromptCacheManager {
  private cache: Map<string, CacheEntry> = new Map();
  private maxSize: number;
  private ttl: number;
  private totalHits = 0;
  private totalMisses = 0;

  constructor(maxSize = 100, ttlMs = 300000) { // 5분 TTL (Anthropic 캐시 윈도우)
    this.maxSize = maxSize;
    this.ttl = ttlMs;
  }

  computeKey(systemPrompt: string, tools: string[], recentMessages: string): string {
    const input = `${systemPrompt}|${tools.sort().join(",")}|${recentMessages}`;
    return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
  }

  get(key: string): string | null {
    const entry = this.cache.get(key);
    if (!entry) { this.totalMisses++; return null; }
    if (Date.now() - entry.createdAt > this.ttl) {
      this.cache.delete(key);
      this.totalMisses++;
      return null;
    }
    entry.hits++;
    this.totalHits++;
    return entry.response;
  }

  set(key: string, response: string, tokens: number): void {
    if (this.cache.size >= this.maxSize) {
      // LRU: 가장 오래된 엔트리 삭제
      const oldest = [...this.cache.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
      if (oldest) this.cache.delete(oldest[0]);
    }
    this.cache.set(key, { key, response, tokens, createdAt: Date.now(), hits: 0 });
  }

  // 지연 무효화 (Hermes 패턴)
  deferInvalidation(key: string): void {
    // 다음 턴에서 무효화 — 현재 턴은 캐시 유지
    setTimeout(() => this.cache.delete(key), 0);
  }

  invalidateAll(): void { this.cache.clear(); }

  getMetrics(): { size: number; hits: number; misses: number; hitRate: number; savedTokens: number } {
    const total = this.totalHits + this.totalMisses;
    const savedTokens = [...this.cache.values()].reduce((sum, e) => sum + e.tokens * e.hits, 0);
    return { size: this.cache.size, hits: this.totalHits, misses: this.totalMisses, hitRate: total > 0 ? this.totalHits / total : 0, savedTokens };
  }
}
