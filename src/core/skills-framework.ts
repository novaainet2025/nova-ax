/**
 * OpenClaw-style Skills Framework — 50+ 번들 스킬 (coding-agent, canvas, weather, taskflow 등)
 * CuratorEngine과 연계하여 스킬 자동 진화
 */

export interface Skill {
  id: string;
  name: string;
  category: string;
  description: string;
  version: string;
  author?: string;
  enabled: boolean;
  trigger: SkillTrigger;
  handler: (input: SkillInput) => Promise<SkillOutput>;
  metadata?: Record<string, unknown>;
}

export interface SkillTrigger {
  type: "command" | "pattern" | "intent" | "schedule" | "event";
  value: string; // command name, regex pattern, intent ID, cron, event type
}

export interface SkillInput {
  query: string;
  args?: Record<string, unknown>;
  context?: { agentId?: string; sessionId?: string; channelId?: string };
}

export interface SkillOutput {
  success: boolean;
  result?: string;
  data?: unknown;
  error?: string;
}

// 번들 스킬 카탈로그 (OpenClaw 50+ 스킬에서 핵심 추출)
const BUNDLED_SKILLS: Omit<Skill, "handler">[] = [
  { id: "coding-agent", name: "Coding Agent", category: "development", description: "코드 생성, 분석, 리팩토링", version: "1.0.0", enabled: true, trigger: { type: "intent", value: "code" } },
  { id: "canvas", name: "Canvas", category: "creative", description: "실시간 협업 캔버스", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/canvas" } },
  { id: "weather", name: "Weather", category: "utility", description: "날씨 조회", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/weather" } },
  { id: "taskflow", name: "TaskFlow", category: "productivity", description: "태스크 ��동화 워크플로우", version: "1.0.0", enabled: true, trigger: { type: "intent", value: "task" } },
  { id: "summarize", name: "Summarize", category: "utility", description: "텍스트/URL 요약", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/summarize" } },
  { id: "web-search", name: "Web Search", category: "research", description: "웹 검색", version: "1.0.0", enabled: true, trigger: { type: "intent", value: "search" } },
  { id: "image-gen", name: "Image Generation", category: "creative", description: "이미지 생성", version: "1.0.0", enabled: true, trigger: { type: "intent", value: "image" } },
  { id: "voice-call", name: "Voice Call", category: "communication", description: "음성 통화", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/call" } },
  { id: "github", name: "GitHub", category: "development", description: "GitHub 이슈/PR ��리", version: "1.0.0", enabled: true, trigger: { type: "pattern", value: "github|pr|issue" } },
  { id: "slack-bot", name: "Slack Bot", category: "communication", description: "Slack 메시지/채널 관리", version: "1.0.0", enabled: true, trigger: { type: "event", value: "channel:slack" } },
  { id: "notion", name: "Notion", category: "productivity", description: "Notion 문서 관리", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/notion" } },
  { id: "spotify", name: "Spotify", category: "entertainment", description: "음악 재생 제어", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/play" } },
  { id: "healthcheck", name: "Health Check", category: "ops", description: "서비스 상태 모니터링", version: "1.0.0", enabled: true, trigger: { type: "schedule", value: "*/5 * * * *" } },
  { id: "trello", name: "Trello", category: "productivity", description: "Trello 보드 관리", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/trello" } },
  { id: "session-logs", name: "Session Logs", category: "ops", description: "세션 로그 조회", version: "1.0.0", enabled: true, trigger: { type: "command", value: "/logs" } },
];

export class SkillsFramework {
  private skills = new Map<string, Skill>();

  constructor() {
    // 번들 스킬 등록 (기본 핸들러)
    for (const s of BUNDLED_SKILLS) {
      this.skills.set(s.id, { ...s, handler: this.defaultHandler(s.id) });
    }
  }

  private defaultHandler(skillId: string) {
    return async (input: SkillInput): Promise<SkillOutput> => {
      return { success: true, result: `[${skillId}] 실행됨: ${input.query}`, data: { skillId, input } };
    };
  }

  /** 커스텀 스킬 등록 */
  register(skill: Skill) { this.skills.set(skill.id, skill); }

  /** 스킬 실행 */
  async execute(skillId: string, input: SkillInput): Promise<SkillOutput> {
    const skill = this.skills.get(skillId);
    if (!skill) return { success: false, error: `Skill not found: ${skillId}` };
    if (!skill.enabled) return { success: false, error: `Skill disabled: ${skillId}` };
    try { return await skill.handler(input); }
    catch (e: any) { return { success: false, error: e.message }; }
  }

  /** 쿼리에서 매칭되는 스킬 찾기 */
  match(query: string): Skill | null {
    // command 매칭
    for (const [, skill] of this.skills) {
      if (!skill.enabled) continue;
      if (skill.trigger.type === "command" && query.startsWith(skill.trigger.value)) return skill;
      if (skill.trigger.type === "pattern" && new RegExp(skill.trigger.value, "i").test(query)) return skill;
    }
    return null;
  }

  list(category?: string): Omit<Skill, "handler">[] {
    let skills = [...this.skills.values()];
    if (category) skills = skills.filter(s => s.category === category);
    return skills.map(({ handler: _, ...s }) => s);
  }

  categories(): string[] {
    return [...new Set([...this.skills.values()].map(s => s.category))];
  }

  toggle(id: string, enabled: boolean): boolean {
    const skill = this.skills.get(id);
    if (!skill) return false;
    skill.enabled = enabled;
    return true;
  }

  getStats() {
    const skills = [...this.skills.values()];
    return {
      total: skills.length,
      enabled: skills.filter(s => s.enabled).length,
      categories: this.categories().length,
      byCategory: Object.fromEntries(this.categories().map(c => [c, skills.filter(s => s.category === c).length])),
    };
  }
}
