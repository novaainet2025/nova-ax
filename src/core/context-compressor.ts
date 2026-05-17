/**
 * B6: Context Compressor — 3단계 컨텍스트 압축
 */
export interface Message { role: string; content: string; toolCalls?: any[]; }

export class ContextCompressor {
  private maxTokens: number;

  constructor(maxTokens = 100000) { this.maxTokens = maxTokens; }

  compress(messages: Message[], budget: number): { compressed: Message[]; summary: string; saved: number } {
    const original = this.estimateTokens(messages);
    if (original <= budget) return { compressed: messages, summary: "", saved: 0 };

    // Phase 1: 도구 결과 프루닝
    let result = this.pruneToolResults(messages);

    // Phase 2: 보호 영역 식별 (처음 2개 + 마지막 5개)
    const head = result.slice(0, 2);
    const tail = result.slice(-5);
    const middle = result.slice(2, -5);

    // Phase 3: 중간 구간 요약
    const summary = this.summarizeMiddle(middle);
    const summaryMsg: Message = { role: "system", content: `[Context Summary]\n${summary}` };

    const compressed = [...head, summaryMsg, ...tail];
    const saved = original - this.estimateTokens(compressed);

    // Anti-thrashing: 10% 미만 절약 시 원본 유지
    if (saved / original < 0.1) return { compressed: messages, summary: "", saved: 0 };

    return { compressed, summary, saved };
  }

  private pruneToolResults(messages: Message[]): Message[] {
    return messages.map(m => {
      if (m.role === "tool" && m.content.length > 500) {
        return { ...m, content: m.content.slice(0, 200) + "\n...[truncated]..." + m.content.slice(-100) };
      }
      return m;
    });
  }

  private summarizeMiddle(messages: Message[]): string {
    if (messages.length === 0) return "No middle context.";
    const actions = messages.filter(m => m.role === "assistant").map(m => m.content.slice(0, 80));
    return `Completed ${messages.length} exchanges:\n${actions.slice(0, 10).map(a => `- ${a}`).join("\n")}`;
  }

  private estimateTokens(messages: Message[]): number {
    return messages.reduce((sum, m) => sum + Math.ceil(m.content.length / 4), 0);
  }
}
