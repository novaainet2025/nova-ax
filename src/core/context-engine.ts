/**
 * OpenClaw-style Context Engine — 대화 컨텍스트 관리, delegate 패턴, registry
 * ContextCompressor를 확장하여 더 정교한 컨텍스트 윈도우 관리
 */

export interface ContextEntry {
  id: string;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  timestamp: string;
  tokenCount: number;
  priority: number; // 0-10, 높을수록 보존
  metadata?: { agentId?: string; toolName?: string; channelId?: string; sessionId?: string };
}

export interface ContextWindow {
  entries: ContextEntry[];
  totalTokens: number;
  maxTokens: number;
  compressionRatio: number;
}

export interface ContextDelegate {
  id: string;
  name: string;
  filter: (entry: ContextEntry) => boolean;
  transform: (entries: ContextEntry[]) => ContextEntry[];
}

export class ContextEngine {
  private windows = new Map<string, ContextWindow>();
  private delegates: ContextDelegate[] = [];
  private defaultMaxTokens = 128_000;

  /** 세션별 컨텍스트 윈도우 생성 */
  createWindow(sessionId: string, maxTokens?: number): ContextWindow {
    const window: ContextWindow = {
      entries: [],
      totalTokens: 0,
      maxTokens: maxTokens || this.defaultMaxTokens,
      compressionRatio: 1.0,
    };
    this.windows.set(sessionId, window);
    return window;
  }

  /** 메시지 추가 */
  addEntry(sessionId: string, entry: Omit<ContextEntry, "id" | "timestamp" | "tokenCount">): ContextEntry {
    let window = this.windows.get(sessionId);
    if (!window) window = this.createWindow(sessionId);

    const full: ContextEntry = {
      ...entry,
      id: `ctx_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      tokenCount: Math.ceil(entry.content.length / 4),
    };

    window.entries.push(full);
    window.totalTokens += full.tokenCount;

    // 토큰 한도 초과 시 자동 압축
    if (window.totalTokens > window.maxTokens * 0.9) {
      this.compress(sessionId);
    }

    return full;
  }

  /** 컨텍스트 압축 (3단계) */
  compress(sessionId: string): { removed: number; savedTokens: number } {
    const window = this.windows.get(sessionId);
    if (!window) return { removed: 0, savedTokens: 0 };

    const before = window.totalTokens;
    const entries = window.entries;

    // Phase 1: delegate 변환 적용
    let transformed = entries;
    for (const delegate of this.delegates) {
      const matching = transformed.filter(delegate.filter);
      if (matching.length > 0) {
        const nonMatching = transformed.filter(e => !delegate.filter(e));
        transformed = [...nonMatching, ...delegate.transform(matching)];
      }
    }

    // Phase 2: 우선순위 낮은 항목 제거 (tool results 등)
    const target = window.maxTokens * 0.7;
    transformed.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

    let tokenSum = 0;
    const kept: ContextEntry[] = [];
    for (const entry of transformed) {
      tokenSum += entry.tokenCount;
      if (tokenSum <= target || entry.priority >= 8) {
        kept.push(entry);
      }
    }

    // Phase 3: 시간순 복원
    kept.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    window.entries = kept;
    window.totalTokens = kept.reduce((sum, e) => sum + e.tokenCount, 0);
    window.compressionRatio = window.totalTokens / before;

    return { removed: entries.length - kept.length, savedTokens: before - window.totalTokens };
  }

  /** delegate 등록 (컨텍스트 변환 플러그인) */
  registerDelegate(delegate: ContextDelegate) { this.delegates.push(delegate); }

  /** 세션 컨텍스트 조회 */
  getWindow(sessionId: string): ContextWindow | undefined { return this.windows.get(sessionId); }

  /** 세션 컨텍스트 삭제 */
  clearWindow(sessionId: string) { this.windows.delete(sessionId); }

  /** 프롬프트 빌드 (최종 메시지 배열 생성) */
  buildPrompt(sessionId: string): { role: string; content: string }[] {
    const window = this.windows.get(sessionId);
    if (!window) return [];
    return window.entries.map(e => ({ role: e.role, content: e.content }));
  }

  getStats() {
    const windows = [...this.windows.values()];
    return {
      activeSessions: windows.length,
      totalTokens: windows.reduce((sum, w) => sum + w.totalTokens, 0),
      delegates: this.delegates.length,
      avgCompressionRatio: windows.length > 0 ? windows.reduce((sum, w) => sum + w.compressionRatio, 0) / windows.length : 1.0,
    };
  }
}
