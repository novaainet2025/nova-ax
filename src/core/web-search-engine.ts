/**
 * OpenClaw-style Web Search Engine — DuckDuckGo, Brave, Exa, SearXNG, Tavily, Perplexity
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  timestamp?: string;
}

export interface SearchProvider {
  id: string;
  name: string;
  enabled: boolean;
  search(query: string, options?: SearchOptions): Promise<SearchResult[]>;
}

export interface SearchOptions {
  limit?: number;
  language?: string;
  region?: string;
  timeRange?: "day" | "week" | "month" | "year";
  safeSearch?: boolean;
}

export class WebSearchEngine {
  private providers = new Map<string, SearchProvider>();
  private cache = new Map<string, { results: SearchResult[]; expiresAt: number }>();
  private readonly CACHE_TTL = 300_000; // 5분

  registerProvider(provider: SearchProvider) {
    this.providers.set(provider.id, provider);
  }

  constructor() {
    // 기본 프로바이더 등록 (DuckDuckGo HTML 파서 기반)
    this.registerProvider({
      id: "duckduckgo",
      name: "DuckDuckGo",
      enabled: true,
      async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
        try {
          const limit = options?.limit || 5;
          const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
          if (!res.ok) return [];
          const html = await res.text();
          const results: SearchResult[] = [];
          const regex = /<a rel="nofollow" class="result__a" href="([^"]+)"[^>]*>(.+?)<\/a>[\s\S]*?<a class="result__snippet"[^>]*>(.+?)<\/a>/g;
          let match;
          while ((match = regex.exec(html)) && results.length < limit) {
            results.push({ url: match[1], title: match[2].replace(/<[^>]+>/g, ""), snippet: match[3].replace(/<[^>]+>/g, ""), source: "duckduckgo" });
          }
          return results;
        } catch { return []; }
      },
    });
  }

  /** 환경변수 기반 프로바이더 자동 활성화 */
  autoConfigureFromEnv() {
    const brave = process.env.BRAVE_API_KEY;
    if (brave) {
      this.registerProvider({
        id: "brave", name: "Brave Search", enabled: true,
        async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
          const limit = options?.limit || 5;
          const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`, {
            headers: { "X-Subscription-Token": brave, Accept: "application/json" },
          });
          if (!res.ok) return [];
          const data = await res.json() as any;
          return (data.web?.results || []).slice(0, limit).map((r: any) => ({
            title: r.title, url: r.url, snippet: r.description, source: "brave",
          }));
        },
      });
    }

    const tavily = process.env.TAVILY_API_KEY;
    if (tavily) {
      this.registerProvider({
        id: "tavily", name: "Tavily", enabled: true,
        async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
          const res = await fetch("https://api.tavily.com/search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ api_key: tavily, query, max_results: options?.limit || 5 }),
          });
          if (!res.ok) return [];
          const data = await res.json() as any;
          return (data.results || []).map((r: any) => ({
            title: r.title, url: r.url, snippet: r.content?.slice(0, 200), source: "tavily",
          }));
        },
      });
    }
  }

  async search(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    // 캐시 확인
    const cacheKey = `${query}:${JSON.stringify(options || {})}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.results;

    // 활성 프로바이더에서 검색 (첫 번째 성공 반환)
    for (const [, provider] of this.providers) {
      if (!provider.enabled) continue;
      try {
        const results = await provider.search(query, options);
        if (results.length > 0) {
          this.cache.set(cacheKey, { results, expiresAt: Date.now() + this.CACHE_TTL });
          return results;
        }
      } catch { continue; }
    }
    return [];
  }

  /** 모든 프로바이더에서 병렬 검색 후 합산 */
  async searchAll(query: string, options?: SearchOptions): Promise<SearchResult[]> {
    const all = await Promise.allSettled(
      [...this.providers.values()].filter(p => p.enabled).map(p => p.search(query, options))
    );
    const results: SearchResult[] = [];
    for (const r of all) {
      if (r.status === "fulfilled") results.push(...r.value);
    }
    // 중복 URL 제거
    const seen = new Set<string>();
    return results.filter(r => { if (seen.has(r.url)) return false; seen.add(r.url); return true; });
  }

  listProviders() {
    return [...this.providers.values()].map(p => ({ id: p.id, name: p.name, enabled: p.enabled }));
  }

  getStats() {
    return {
      providers: this.providers.size,
      enabledProviders: [...this.providers.values()].filter(p => p.enabled).length,
      cacheSize: this.cache.size,
    };
  }
}
