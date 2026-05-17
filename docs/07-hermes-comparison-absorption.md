# Hermes Agent vs Nova-AX: 비교 및 흡수 전략

## 시스템 비교 매트릭스

| 영역 | Hermes Agent | Nova-AX (NCO) | 차이점 |
|------|-------------|---------------|--------|
| **핵심 철학** | "성장하는 에이전트" — 단일 에이전트 자기 개선 | "AI 기업" — 멀티 에이전트 조직 협업 | Hermes=개인, Nova-AX=조직 |
| **에이전트 수** | 1 (멀티모델 스위칭) | 9 (동시 다중 에이전트) | Nova-AX가 병렬성 우위 |
| **학습 체계** | Curator 자동 스킬 생성/통합/아카이브 | Knowledge Base 저장/조회 | **Hermes 우위** — 자기 진화 |
| **메모리** | Provider 추상화 + FTS5 + 세션 리콜 | Redis + SQLite (태스크 중심) | **Hermes 우위** — 의미 기반 |
| **컨텍스트 관리** | 3단계 압축 (프루닝→보호→요약) | 없음 (세션 독립) | **Hermes 우위** — 장기 대화 |
| **스케줄링** | Pull-based tick (60초), cron 표현식 | BullMQ 큐 기반 | 상호 보완 |
| **통신 플랫폼** | 20+ (Telegram, Discord, Slack, WhatsApp, Signal...) | CLI 전용 (WebSocket) | **Hermes 대폭 우위** |
| **도구 체계** | 레지스트리 + 툴셋 그룹 + 가용성 게이팅 | 에이전트별 도구 (고정) | **Hermes 우위** — 동적 |
| **자격증명** | CredentialPool (4가지 로드밸런싱 전략) | 단일 키 per 에이전트 | **Hermes 우위** |
| **인프라 백엔드** | 7종 (Local, Docker, SSH, Modal, Daytona...) | Local only | **Hermes 우위** |
| **오케스트레이션** | 서브에이전트 스폰 (단순) | 4-Layer Commander + Mesh + Hive | **Nova-AX 대폭 우위** |
| **충돌 방지** | 없음 (단일 에이전트) | Mesh 충돌 감지 3단계 | **Nova-AX 우위** |
| **품질 검증** | 없음 (자가 검증) | Quality Layer + Gap 분석 루프 | **Nova-AX 우위** |
| **프롬프트 캐싱** | 지연 무효화 전략 (비용 최적화) | 없음 | **Hermes 우위** |
| **스킬 생태계** | 100+ 빌트인 스킬 + agentskills.io | 54+ 슬래시 커맨드 | 상호 보완 |
| **보안** | Command approval + DM pairing | 3중 게이트 (Sandbox/Command/Verification) | Nova-AX 더 엄격 |

---

## 흡수 대상: Hermes → Nova-AX 이식 기능

### Priority 1: 자기 진화 학습 시스템 (Curator)

**현재 Nova-AX 상태**: Knowledge Base 단순 저장/조회
**Hermes 방식**: Curator가 자동으로 스킬 생성 → 클러스터링 → 통합 → 클래스 레벨 스킬로 승격

**흡수 설계:**

```typescript
// src/core/curator-engine.ts (신규)
interface CuratorEngine {
  // 비활성 시간 기반 자동 실행
  tick(): Promise<void>;
  
  // 학습 루프
  consolidateSkills(): Promise<ConsolidationReport>;
  
  // 상태 전이: active → stale → archived
  transitionSkills(): void;
  
  // LLM 기반 스킬 병합
  mergeCluster(prefix: string, skills: Skill[]): Promise<UmbrellaSkill>;
}

// 스킬 저장 구조
interface Skill {
  id: string;
  name: string;
  category: string;          // 클러스터 분류
  state: "active" | "stale" | "archived" | "pinned";
  createdBy: AgentId;        // 생성 에이전트
  lastUsedAt: Date;
  useCount: number;
  content: string;           // SKILL.md 내용
  references: string[];      // 참조 문서
}
```

**Nova-AX 차별화**: 단일 에이전트가 아닌 9개 에이전트 모두가 스킬을 생성하고, Commander가 통합 큐레이션

---

### Priority 2: 멀티 플랫폼 게이트웨이

**현재 Nova-AX 상태**: CLI + WebSocket만 지원
**Hermes 방식**: 20+ 플랫폼 게이트웨이 (Telegram, Discord, Slack, WhatsApp, Signal, Email...)

**흡수 설계:**

```typescript
// src/gateway/platform-registry.ts (신규)
interface PlatformAdapter {
  id: string;
  name: string;
  connect(): Promise<void>;
  sendMessage(channel: string, content: string): Promise<void>;
  onMessage(handler: MessageHandler): void;
  disconnect(): Promise<void>;
}

// 지원 플랫폼 (Phase 순서)
const PLATFORMS = {
  phase1: ["telegram", "discord", "slack"],      // 핵심
  phase2: ["email", "webhook", "api-server"],    // 확장
  phase3: ["whatsapp", "signal", "matrix"],      // 고급
};
```

**Nova-AX 차별화**: 메시지 수신 → Smart Router 자동 분류 → Commander 위임 → 결과를 원본 플랫폼으로 자동 회신

---

### Priority 3: 컨텍스트 압축 ���진

**현재 Nova-AX 상태**: 세션 독립 (긴 대화 불가)
**Hermes 방식**: 3단계 압축 (도구 결과 프루닝 → 보호 영역 → 구조화 요��)

**흡수 설계:**

```typescript
// src/core/context-compressor.ts (신규)
interface ContextCompressor {
  // 보호 영역 정의
  protectedHead: number;     // 시스템 프롬프트 + 초기 교환
  protectedTail: number;     // 최근 N 토큰

  // 3단계 압축
  pruneToolResults(messages: Message[]): Message[];
  identifyProtectedRegions(messages: Message[]): Region[];
  summarizeMiddle(messages: Message[], budget: number): Summary;
  
  // 반복 요약 (이전 요약 + 새 턴)
  incrementalUpdate(prevSummary: Summary, newTurns: Message[]): Summary;
  
  // Anti-thrashing: 10% 미만 절약 시 스킵
  shouldCompress(savings: number): boolean;
}
```

**Nova-AX 차별화**: 에이전트별 독립 컨텍스트 + 공유 요약 메모리. Commander가 하위 에이전트에게 압축된 컨텍스트를 전달.

---

### Priority 4: Credential Pool (다중 키 로드밸런싱)

**현재 Nova-AX 상태**: 에이전트당 단일 API 키
**Hermes 방식**: 4가지 전략 (Fill First, Round Robin, Random, Least Used) + 자동 쿨다운

**흡수 설계:**

```typescript
// src/core/credential-pool.ts (신규)
interface CredentialPool {
  strategy: "fill-first" | "round-robin" | "random" | "least-used";
  credentials: PooledCredential[];
  
  // 자동 선택
  acquire(provider: string): Promise<Credential>;
  
  // 실패 시 쿨다운
  markExhausted(credId: string, errorCode: number): void;
  
  // 자동 회복
  recover(): void;
  
  // OAuth 토큰 리프레시
  refresh(credId: string): Promise<void>;
}

// 쿨다운 정책
const COOLDOWN = {
  401: 5 * 60 * 1000,    // 5분
  429: 60 * 60 * 1000,   // 1���간
  402: 60 * 60 * 1000,   // 1시간
  default: 60 * 60 * 1000,
};
```

**Nova-AX 차별화**: 에이전트 9개 × 다중 키 = 대규모 병렬 실행 시 키 고갈 방지

---

### Priority 5: 동적 도구 레지스트리

**현재 Nova-AX 상태**: 에이전트별 고정 도구
**Hermes 방식**: 자기 등록 + AST 파싱 발견 + 툴셋 그룹 + 가용성 게이팅

**흡수 설계:**

```typescript
// src/core/tool-registry.ts (신규)
interface ToolRegistry {
  // 동적 등록
  register(tool: ToolDefinition): void;
  
  // 툴셋 그룹핑
  createToolset(name: string, tools: string[]): void;
  
  // 가용성 체크 (30초 캐시)
  checkAvailability(toolId: string): Promise<boolean>;
  
  // 에이전트별 동적 할당
  assignToolset(agentId: string, toolsetName: string): void;
  
  // MCP 서버 동적 연결
  connectMCP(serverUrl: string): Promise<Tool[]>;
}
```

**Nova-AX 차별화**: Commander가 태스크 분석 후 필요한 툴셋을 동적으로 에이전트에 할당

---

### Priority 6: 프롬프트 캐싱 전략

**현재 Nova-AX 상태**: 캐싱 미구현
**Hermes 방식**: 지연 무효화 — 캐시 유지 위해 스킬/메모리 변경을 다음 턴으로 지연

**흡수 설계:**

```typescript
// src/core/prompt-cache.ts (신규)
interface PromptCacheManager {
  // 캐시 키 생성 (시스템 프롬프트 + 도구 정의 해시)
  computeCacheKey(agent: Agent): string;
  
  // 지연 무효화 큐
  deferInvalidation(reason: string): void;
  
  // 즉시 무효화 (--now 플래그)
  immediateInvalidation(): void;
  
  // 비용 추적
  trackCacheHits(): CacheMetrics;
}
```

---

### Priority 7: 멀티 인프라 백엔드

**현재 Nova-AX 상태**: 로컬 실행만 지원
**Hermes 방식**: Local, Docker, SSH, Singularity, Modal, Daytona, Vercel Sandbox

**흡수 설계:**

```typescript
// src/backends/backend-registry.ts (신규)
interface ExecutionBackend {
  id: string;
  type: "local" | "docker" | "ssh" | "modal" | "daytona" | "cloud-run";
  
  spawn(config: BackendConfig): Promise<Session>;
  execute(session: Session, command: string): Promise<Result>;
  terminate(session: Session): Promise<void>;
  
  // 하이버네이션 (Modal/Daytona)
  hibernate(session: Session): Promise<void>;
  wake(session: Session): Promise<void>;
}
```

**Nova-AX 차별화**: 에이전트별 다른 백엔드 배정 가능. 
- Type A (Claude Code): Local
- Type B (Codex 등): Docker 격리
- Type C (API): Cloud Run/Modal

---

## 흡수 후 Nova-AX 확장 아키텍처

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        NOVA-AX EXPANDED SYSTEM                           │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌─── Gateway Layer (NEW from Hermes) ───────────────────────────────��  │
│  │ Telegram │ Discord │ Slack │ Email │ Webhook │ API Server         │  │
│  └────────────────────────────┬────────────────────────────────────��─┘  │
│                               │                                          ��
│  ┌─── Intelligence Layer ─────▼──────────────────────────────────���───┐  │
│  │ Smart Router │ Prompt Cache │ Context Compressor │ Credential Pool│  │
│  └────────────────────────────┬──────────────────────────────────────┘  │
│                               │                                          │
│  ┌─── Orchestration Layer ────▼──────────────────────────────────────┐  │
│  │ Commander (4-Layer) │ Mesh │ Hive │ Discussion │ Consensus        │  │
│  └────────���───────────────────┬─────��──────────────────────────────���─┘  │
│                               │                                          │
│  ���─── Execution Layer ────────▼──────────────────────────────────────┐  │
│  │ Tool Registry (Dynamic) │ Backend Registry │ Agent Manager         │  │
│  │ 9 Agents × Multiple Backends × Dynamic Toolsets                    │  ��
│  └────────────────��───────────┬───────────────────────────────────���──┘  │
│                               │                                          │
��  ┌─── Learning Layer (NEW from Hermes) ──────────────────────────────┐  │
│  │ Curator Engine │ Skill Store │ Memory Provider │ Knowledge Base    │  │
│  │ Auto-consolidation │ Class-level skills │ Cross-session recall     │  │
│  └───────────────────────────────────��───────────────────────────────┘  │
│                                                                          │
│  ┌─── Infrastructure Layer (NEW from Hermes) ────────────────────────┐  │
│  │ Local │ Docker │ SSH │ Modal │ Daytona │ Cloud Run                 │  │
│  └───────────────────────────────────────────────────────────────────��  │
│                                                                          │
└───���─────────────────────────────────────────────────────────────────────┘
```

## 구현 우선순위 로드맵

| 순위 | 기능 | 복잡도 | 효과 | 구현 예상 |
|------|------|--------|------|----------|
| **P1** | Curator (자기 진화) | High | 핵심 — 유니콘 필수 조건 | 신규 모듈 |
| **P2** | Credential Pool | Medium | 병렬 실행 안정성 대폭 향상 | 기존 config 확장 |
| **P3** | Context Compressor | Medium | 장기 태스크 품질 향상 | 신규 모듈 |
| **P4** | Gateway (Telegram) | Medium | 외부 접점 확보 | 신규 모듈 |
| **P5** | Tool Registry (동적) | Medium | 에이전트 유연성 | 기존 agent-tools 확장 |
| **P6** | Prompt Cache | Low | 비용 30-40% 절감 | 기존 호출 래핑 |
| **P7** | Multi-Backend | High | 확장성 핵심 | 신규 모듈 |

## Nova-AX 고유 강점 (유지/강화)

Hermes에 없는 Nova-AX만의 차별점:

1. **멀티 에이전트 동시 오케스트레이션** — 9개 AI가 실제 협업
2. **4-Layer 계층 실행** — 전략 → 조사 → 구현 → 검증 파이프라인
3. **Mesh 충돌 감지** — 병렬 작업 시 파일/태스크 충돌 자동 방지
4. **Gap 분석 100% 루프** — 완벽해질 때까지 자동 반복
5. **Hive Mode** — 전원 동시 응답 + Commander 합성
6. **3중 보안 게이트** — 에이전트별 격리 + 명령 허용 + 검증
7. **Leaderboard 기반 성과 관리** — 에이전트 품질 실시간 추적
