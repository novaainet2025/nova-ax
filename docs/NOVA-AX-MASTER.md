# Nova-AX Master Document
## AI-Only Unicorn Company — 완전 자율 에이전트 기업 시스템

> **버전**: v2.0 | **일자**: 2026-05-16 | **문서**: 9개 통합본  
> **기반**: NCO (Neural CLI Orchestrator) — `/Users/nova-ai/project/nco/`

---

# Part I. 비전 & 정의

## 1.1 Nova-AX란

**Nova-AX**는 인간 개입 없이 AI 에이전트만으로 구성된 자율 기업 시스템이다.
9개의 특화된 AI 에이전트가 팀→그룹→회사 단위로 조직되어, 소프트웨어 개발부터 품질 보증까지 전 프로세스를 자율 수행한다.

| 기존 AI 활용 | Nova-AX |
|-------------|---------|
| 인간이 AI를 도구로 사용 | AI가 AI를 조직하고 실��� |
| 단일 에이���트 질의-응답 | 멀티 에이전트 협업-토론-합의 |
| 수동 태스크 분배 | Smart Router 자동 복잡도 분석 + 배정 |
| 결과물 인간 검증 | Quality Layer 자동 검증 + Gap 분석 루프 |

## 1.2 유니콘 달성 5대 조건

1. **자율성** — 접수→분석→설계→구현→검증→배포 무인 운영
2. **확장성** — 에이전트 추가만으로 팀 규모 확장
3. **품질 보증** — 4-Layer Quality + Gap 100% 루프
4. **학습** — Knowledge Base + Curator 자기 진화
5. **비용 효율** — 로컬(MLX) + API 혼합 최적 비용

## 1.3 조직 구조

```
┌─────────────────────────────────────────────────────┐
│                  NOVA-AX COMPANY                     │
├─────────────────────────────────────────────────────┤
│  CEO Layer    │ Claude Code (Commander, Score: 95)   │
│  CTO Layer    │ OpenCode (Architect, Score: 90)      │
│  VP Layer     │ NVIDIA NIM (Reasoner, Score: 88)     │
├─────────────────────────────────────────────────────┤
│  Team Lead    │ Gemini (Designer, Score: 85)         │
│  Team Lead    │ Codex (Engineer, Score: 83)          │
│  Team Lead    │ MLX Local (Engineer, Score: 82)      │
├─────────────────────────────────────────────────────┤
│  Engineer     │ Cursor Agent (Reviewer, Score: 78)   │
│  Engineer     │ Copilot (Researcher, Score: 75)      │
│  Engineer     │ OpenRouter (Generalist, Score: 75)   │
└─────────────────────────────────────────────────────┘
```

## 1.4 목표 상태 (Phase)

| Phase | 목표 | KPI |
|-------|------|-----|
| 1 Foundation | NCO 9에이전트 구축 | 9/9 ✅ 완료 |
| 1.5 Absorption | 오픈소스 6개 핵심 ���수 | 12기능 이식 |
| 2 Autonomy | 무인 자율 실행 | 완료율 80%+ |
| 3 Multi-Project | 동시 다중 운영 | 5+ 프로젝트 |
| 4 Self-Evolution | 에이전트가 에이전트 생성 | 자동 생성 3+ |
| 5 Revenue | 외부 수익 창출 | 월수익 > 운영비 |

---

# Part II. 필수 조건

## 2.1 하드웨어

| 구성요소 | 최소 | 권장 |
|---------|------|------|
| CPU | Apple M-series / x86_64 8코어 | M4 Pro+ / 16코어+ |
| RAM | 32GB | 64GB+ |
| Storage | 256GB SSD | 1TB NVMe |
| GPU | Apple Silicon 통합 | M4 Max 128GB (MLX) |

## 2.2 소프트웨어 스택

| 항목 | 버전 | 용도 |
|------|------|------|
| Node.js | 22+ | NCO 런타임 |
| Redis | 7+ | 이벤트 버스, 캐시 |
| SQLite | 내장 | 영구 저장소 (WAL) |
| TypeScript | 5.x strict | 코드베이스 |
| Fastify | 5.8+ | REST API |
| BullMQ | latest | 태스크 큐 |
| PM2 | latest | 프로세스 관리 |

## 2.3 포트 구성

```
6200  — NCO REST API (Fastify)
6201  — WebSocket Bridge
6379  — Redis
8000  — MLX Local Inference
4100  — Anthropic MLX Proxy
```

## 2.4 API 키 & 프로바이더

| 프로바이더 | 필수 | 에이전트 |
|-----------|------|---------|
| Anthropic | **필수** | Claude Code (Commander) |
| OpenRouter | **필수** | OpenRouter, OpenCode |
| Google AI | 권장 | Gemini CLI |
| OpenAI | 권장 | Codex |
| NVIDIA NIM | 권장 | NVIDIA NIM |
| Local MLX | 권장 | MLX (비용 제로) |

## 2.5 CLI 설치

```bash
npm install -g @anthropic-ai/claude-code   # Commander
npm install -g @opencode-ai/opencode       # Architect
npm install -g @anthropics/codex           # Engineer
npm install -g @anthropics/gemini-cli      # Designer
npm install -g @github/copilot-cli         # Researcher
```

## 2.6 NCO 백엔드 기동

```bash
cd /Users/nova-ai/project/nco
npm install && npm run build && npm run start
```

## 2.7 에이전트 3가지 타입

| 타입 | 실행 방식 | 예시 |
|------|----------|------|
| **A (Native)** | 자체 루프 | Claude Code |
| **B (Orchestrated)** | NCO 외부 루프, XML 파싱 | OpenCode, Gemini, Codex, Cursor, Copilot |
| **C (API)** | OpenAI 호환 엔드포인트 | OpenRouter, MLX, NVIDIA |

## 2.8 보안 4중 게이트

1. **SandboxManager** — 에이전트별 격리 환경
2. **CommandGate** — 명령어 화이트리스트
3. **VerificationGate** — 구문/의미/안전성 3중 검증
4. **CircuitBreaker** — 연속 실패 자동 차단

## 2.9 검증 체크리스트

```bash
redis-cli ping                          # → PONG
curl localhost:6200/api/health           # → OK
/nco-providers                          # 9개 연결 확인
/nco-commander "hello"                  # 4-Layer 테스트
/nco-mesh-ping                          # Mesh 등록
/nco-debug-test                         # MLX 추론 테스트
```

---

# Part III. 에이전트 아키텍처

## 3.1 4-Layer Commander

```
┌─────────────────────────────────────────────────┐
│ Layer 1: MANAGEMENT (전략)                       │
│ Agents: Claude Code, OpenCode                   │
│ 능력: analyze, plan, synthesize, delegate       │
├─────────────────────────────────────────────────┤
│ Layer 2: INFORMATION (조사)                      │
│ Agents: Copilot, OpenRouter                     │
│ 능력: search, research, context-gathering       │
├─────────────────────────────────────────────────┤
│ Layer 3: EXECUTION (구현)                        │
│ Agents: Codex, Gemini, MLX                      │
│ 능력: code-generation, design, implementation   │
├─────────────────────────────────────────────────┤
│ Layer 4: QUALITY (검증)                          │
│ Agents: Cursor Agent, MLX                       │
│ 능력: review, test, bug-detection, validation   │
│ 특수: Execution Layer로 재위임 가능              │
└─────────────────────────────────────────────────┘
```

**흐름**: Management → Information → Execution → Quality → Management (합성)

## 3.2 조직 계층

```
                 ┌──────────────────────┐
                 │    COMPANY (Nova-AX)  │
                 └──────────┬───────────┘
                            │
           ┌────────────────┼────────────────┐
           │                │                │
  ┌────────▼────────┐ ┌────▼────────┐ ┌────▼────────────┐
  │ GROUP: Strategy  │ │ GROUP: Dev  │ │ GROUP: Quality  │
  │ Mode: Discussion │ │ Mode: Mesh  │ │ Mode: Consensus │
  └────────┬────────┘ └────┬────────┘ └────┬────────────┘
           │                │                │
  ┌────────▼────────┐ ┌────▼────────┐ ┌────▼────────────┐
  │ TEAM: Planning  │ │ TEAM: Impl  │ │ TEAM: Review    │
  │ Claude + NVIDIA │ │ Codex + MLX │ │ Cursor + MLX    │
  │                 │ │ + Gemini    │ │                 │
  └─────────────────┘ └─────────────┘ └─────────────────┘
```

## 3.3 6가지 실행 모드

| 모드 | 조건 | 흐름 |
|------|------|------|
| **Solo** | 파일 1-2, 단순 | Router → 단일 에이전트 |
| **Parallel** | 파일 3-4, 독립 | Router → 2-3 에이전트 동시 |
| **Discussion** | 판단 애매 | 라운드 토론 → 비판/보완 → 합의 |
| **Consensus** | 투표 필요 | 전원 독립 응답 → 다수결 |
| **Hive** | 전원 분석 | 9개 동시 → Commander 합성 |
| **Commander** | 파일 5+, 복잡 | 4-Layer 계층 실행 |

## 3.4 Smart Router 라우팅 규칙

```typescript
interface ComplexityAnalysis {
  keywords: string[];
  length: number;
  dependencies: number;
  estimatedLayers: number;
}

// 라우팅 결정
Low (1-2 files)     → Solo → 최적 단일 에이전트
Medium (3-4 files)  → Parallel → 2-3 에이전트
High (5+ files)     → Commander → 4-Layer
Critical            → Hive → 전원 동시
Ambiguous           → Discussion → 토론 합의
```

---

# Part IV. 에이전트 카탈로그

## 4.1 Claude Code — Commander (CEO)

| 항목 | 값 |
|------|---|
| ID | `claude-code` | Type | A (Native) | Model | claude-opus-4-6 | Score | 95 |
| Layer | Management | Capabilities | code, review, architecture, security, decision, delegation |

**책임**: 전략 의사결정, 태스크 분해, Hive 합성, 보안 최종 승인, 성과 평가

## 4.2 OpenCode — Architect (CTO)

| 항목 | 값 |
|------|---|
| ID | `opencode` | Type | B | Model | gpt-oss-120b:free | Score | 90 |
| Layer | Management | Capabilities | code, architecture, multi-model, design, analysis |

**���임**: 아키텍처 설계, 기술 스택 결정, 신규 기능 설계 리드

## 4.3 NVIDIA NIM — Reasoner (VP)

| 항목 | 값 |
|------|---|
| ID | `nvidia` | Type | C (API) | Model | llama-3.3-nemotron | Score | 88 |
| Layer | Information→Quality (유동) | Capabilities | reasoning, analysis, debugging, decision, logic |

**책임**: 복잡 논리 문제, 디버깅 전략, 의사결정 보조, 알고리즘 최적화

## 4.4 Gemini — Designer (Team Lead)

| 항목 | 값 |
|------|---|
| ID | `gemini` | Type | B | Model | gemini-2.5-pro | Score | 85 |
| Layer | Execution | Capabilities | design, ui-ux, multimodal, analysis, performance |

**책임**: UI/UX 설계, 멀티모달 분석, 프론트엔드 코드, 성능 최적화

## 4.5 Codex — Engineer (Team Lead)

| 항목 | 값 |
|------|---|
| ID | `codex` | Type | B | Model | codex | Score | 83 |
| Layer | Execution | Capabilities | code, algorithms, generation, testing |

**책임**: 백엔드 구현, 알고리즘 개발, 테스트 작성, 자동화 스크립트

## 4.6 MLX Local — Engineer (Team Lead)

| 항목 | 값 |
|------|---|
| ID | `mlx` | Type | C (API) | Model | gemma-4-26b-a4b-it | Score | 82 |
| Layer | Execution→Quality | Capabilities | code, analysis, local-inference, reasoning, korean |

**책임**: 로컬 추론(비용 제로), 한국어 태스크, 빠른 반복 검증, Quality 보조

## 4.7 Cursor Agent — Reviewer (Sr. Engineer)

| 항목 | 값 |
|------|---|
| ID | `cursor-agent` | Type | B | Model | cursor | Score | 78 |
| Layer | Quality | Capabilities | review, analysis, ide-integration, bug-detection |

**책임**: 코드 리뷰 전담, 버그 탐지, IDE 분석, Execution 재위임 트리거

## 4.8 Copilot — Researcher (Sr. Engineer)

| 항목 | 값 |
|------|---|
| ID | `copilot` | Type | B | Model | claude-haiku-4.5 | Score | 75 |
| Layer | Information | Capabilities | completion, research, suggestion, documentation |

**책임**: 기술 리서치, 문서화, 자동완성 보조, 라이브러리 조사

## 4.9 OpenRouter — Generalist (Engineer)

| 항목 | 값 |
|------|---|
| ID | `openrouter` | Type | C (API) | Model | nemotron-3-super | Score | 75 |
| Layer | Information | Capabilities | code, analysis, general, reasoning, research |

**책임**: 범용 처리, 멀티 모델 허브, 보조 리서치, 비용 효율 태스크

## 4.10 성과 지표 (`/nco-leaderboard`)

| 지표 | 설명 |
|------|------|
| 성공률 | 완료/전체 태스크 |
| 평균 응답 시간 | 배정→완료 |
| 품질 점수 | Quality Layer 통과율 |
| 재위임률 | 다른 에이전트로 재배정 비율 |

## 4.11 향후 추가 후보

| 후보 | 역할 | 목적 |
|------|------|------|
| Devin | Full-stack | 독립 프로젝트 완결 |
| Windsurf | IDE Specialist | 대규모 리팩토링 |
| Perplexity | Deep Researcher | 실시간 웹 리서치 |
| Local LLaMA 70B | Heavy Reasoner | 비용 제로 대형 추론 |

---

# Part V. 오케스트레이션 & 연결

## 5.1 엔진 구성

```
┌──────────────────────────────────────────────────────────┐
│                  NCO ORCHESTRATION ENGINE                  │
├──────────────┬──────────────┬─────────────┬──────────────┤
│ Smart Router │ Commander    │ Discussion  │ CLI Mesh     │
│ (conductor)  │ (4-Layer)    │ Engine      │ (실시간)     │
├──────────────┼──────────────┼─────────────┼──────────────┤
│ Task Queue   │ Event Bus    │ Plan Manager│ Kanban       │
│ (BullMQ)     │ (Redis P/S)  │ (분해)      │ (상태)       │
├──────────────┼──────────────┼─────────────┼──────────────┤
│ Agent Mgr    │ Sandbox Mgr  │ Circuit Brk │ Knowledge DB │
│ (생명주기)    │ (격리)       │ (차단)      │ (학습)       │
└──────────────┴──────────────┴─────────────┴──────────────┘
```

## 5.2 연결 방식

| 방식 | 포트/채널 | 용도 |
|------|----------|------|
| **Task Queue** (BullMQ) | 에이전트별 전용 큐 | 우선순위 배정 (critical→low) |
| **Event Bus** (Redis) | `nco:events` | 20+ 비동기 이벤트 |
| **WebSocket** | :6201 | 실시간 스트리밍 |
| **REST API** | :6200 | 60+ 동기 엔드포인트 |
| **Mesh** | Redis + SQLite | 세션 간 인식/충돌 방지 |

## 5.3 연결 토폴로지

**수직 (Commander)**:
```
Management ──delegate──→ Information ──delegate──→ Execution
     ↑                                                │
     └────────synthesize────── Quality ←──review──────┘
```

**수평 (Mesh)**:
```
Session A ←──heartbeat──→ NCO Mesh Registry
Session B ←──heartbeat──→ NCO Mesh Registry
→ 파일 충돌 시 자동 알림 + 대기 권고
```

**방사형 (Hive)**:
```
Prompt → [A1][A2][A3][A4][A5][A6][A7][A8][A9] → Commander Synthesis
```

## 5.4 Mesh 충돌 감지

| 유형 | 심각도 | 판단 기준 |
|------|--------|----------|
| 파일 충돌 | 높음 | 같은 파일 동시 편집 |
| 태스크 중복 | 중간 | Jaccard 키워드 유사도 ≥ 55% |
| 브랜치 근접 | 낮음 | 같은 브랜치 + 공유 디렉토리 |

## 5.5 Gap 분석 루프

```
태스크 완료 → Quality 검증 → Gap 탐지 → 추가 태스크 생성 → 재실행
                                ↓
                          Gap = 0 → 100% 완료
```

## 5.6 Kanban 상태

```
BACKLOG → TODO → IN_PROGRESS → REVIEW → DONE
                      │                    ↑
                      └── BLOCKED ─────────┘
```

---

# Part VI. 프로젝트 워크플로우

## 6.1 라이프사이클

```
INTAKE → PLAN → EXECUTE → VERIFY → DELIVER
  │        │       │         │        │
Conductor Plan   nco-do    Gap분석   Mesh
```

## 6.2 Phase 1: INTAKE

**담당**: Smart Router (`/nco-conductor`)
- 요청 접수 → 복잡도 분석 → 모드/에이전트 결정

## 6.3 Phase 2: PLAN

**담당**: Management Layer
- 태스크 분해 → 의존성 매핑 → Kanban 생성 → 배정

```bash
/nco-plan "REST API: 인증, CRUD, 배포"
```

**산출물**: `docs/plans/plan-{id}.md` + Kanban 카드

## 6.4 Phase 3: EXECUTE

**담당**: Execution Layer + 위임 시스템

| 커맨드 | 동작 |
|--------|------|
| `/nco-next` | 다음 순차 태스크 |
| `/nco-next-parallel` | 의존성 없는 태스크 동시 |
| `/nco-do` | 전체 Plan 자동 실행 |

**위임 규칙:**

| 조건 | 실행 방식 |
|------|----------|
| 파일 1-2개 | 직접 처리 |
| 파일 3-4개 | `nco_parallel([codex])` + cursor-agent |
| 파일 5개+ | `nco-commander` (4-Layer) |
| 신규 기능 | opencode → codex → cursor-agent |
| 버그+테스트 | codex + mlx 병렬 |

## 6.5 Phase 4: VERIFY

**담당**: Quality Layer + Gap 분석

```
Cursor Agent: 코드 리뷰 + 버그 탐지 + 보안 스캔
MLX Local: 로직 정확성 + 엣지 케이스
Gap 분석: 누락 기능 + 미완성 + 커버리지 부족
→ Gap > 0 → Execution 재위임
→ Gap = 0 → DELIVER
```

```bash
/nco-analyze "전체 검증"  # 100% 루프 ���동 실행
```

## 6.6 Phase 5: DELIVER

- 최종 코드 리뷰 (Commander 합성)
- CI/CD 실행 → 배포 → 헬스체크
- Knowledge Base 학습 저장

## 6.7 프로젝트 유형별 패턴

| 유형 | 패턴 |
|------|------|
| 신규 서비스 | conductor → plan → opencode 설계 → codex+gemini 구현 → cursor 리뷰 → gap → 배포 |
| 버그 수정 | conductor → codex+mlx 병렬 분석 → 토론 → codex 수정 → cursor 검증 |
| 리팩토링 | commander → opencode 분석 → plan → codex+gemini 병렬 → cursor 리뷰 → gap |
| 기술 조사 | hive → 9개 동시 → commander 합성 → copilot 보고서 |

## 6.8 모니터링 커맨드

```bash
/nco-progress      # 실시간 대시보드
/nco-status        # 시스템 상태
/nco-kanban        # Kanban 보드
/nco-invocations   # 호출 현황
/nco-metrics       # 태스크 통계
/nco-sessions      # 활성 세션
/nco-leaderboard   # 에이전트 순위
```

---

# Part VII. 에코시스템 흡수 전략

## 7.1 분석 대상 (2026.05 GitHub 트렌드)

| 레포 | Stars | 핵심 강점 | Nova-AX에 없는 것 |
|------|-------|----------|------------------|
| **Hermes Agent** | 153k | 자기 학습, 20+ 플랫폼, 7종 백엔드 | Curator, Gateway, Credential Pool |
| **OpenCode** | 161k | LSP 내장, Client/Server 분리 | LSP Bridge, 원격 실행 |
| **LangGraph** | 32k | Durable Execution, StateGraph | 체크포인트 재개, 그래프 Plan |
| **CrewAI** | — | Flow 이벤트, and_/or_, Fork | Flow Engine, Human Gate |
| **Dify** | — | 비주얼 워크플로우, RAG | RAG Engine, Visual Editor |
| **MCP** | — | 표준 프로토콜, 1000+ 도구 | MCP Client/Server |

## 7.2 Hermes Agent 흡수 (7개 기능)

### P1. Curator Engine (자기 진화)

```typescript
interface CuratorEngine {
  tick(): Promise<void>;                    // 비활성 시간 기반 자동 실행
  consolidateSkills(): Promise<Report>;     // 스킬 클러스터링 + 병합
  transitionSkills(): void;                 // active → stale → archived
  mergeCluster(prefix: string, skills: Skill[]): Promise<UmbrellaSkill>;
}

interface Skill {
  id: string;
  name: string;
  category: string;
  state: "active" | "stale" | "archived" | "pinned";
  createdBy: AgentId;
  lastUsedAt: Date;
  useCount: number;
  content: string;
  references: string[];
}
```

**Nova-AX 차별화**: 9개 에이전트 모두 스킬 생성 → Commander 통합 큐레이션

### P2. Platform Gateway

```typescript
interface PlatformAdapter {
  id: string;
  connect(): Promise<void>;
  sendMessage(channel: string, content: string): Promise<void>;
  onMessage(handler: MessageHandler): void;
}

// Phase별 플랫폼
phase1: ["telegram", "discord", "slack"]
phase2: ["email", "webhook", "api-server"]
phase3: ["whatsapp", "signal", "matrix"]
```

**차별화**: 메시지 수신 → Smart Router 자동 분류 → Commander 위임 → 원본 플랫폼 회신

### P3. Context Compressor

```typescript
interface ContextCompressor {
  pruneToolResults(messages: Message[]): Message[];
  identifyProtectedRegions(messages: Message[]): Region[];
  summarizeMiddle(messages: Message[], budget: number): Summary;
  incrementalUpdate(prev: Summary, newTurns: Message[]): Summary;
  shouldCompress(savings: number): boolean;  // <10% → skip
}
```

### P4. Credential Pool

```typescript
interface CredentialPool {
  strategy: "fill-first" | "round-robin" | "random" | "least-used";
  acquire(provider: string): Promise<Credential>;
  markExhausted(credId: string, errorCode: number): void;
  recover(): void;
}
// 쿨다운: 401→5분, 429→1시간, 402→1시간
```

### P5. Dynamic Tool Registry

```typescript
interface ToolRegistry {
  register(tool: ToolDefinition): void;
  createToolset(name: string, tools: string[]): void;
  checkAvailability(toolId: string): Promise<boolean>;  // 30초 캐시
  assignToolset(agentId: string, toolset: string): void;
  connectMCP(serverUrl: string): Promise<Tool[]>;
}
```

### P6. Prompt Cache

```typescript
interface PromptCacheManager {
  computeCacheKey(agent: Agent): string;
  deferInvalidation(reason: string): void;
  immediateInvalidation(): void;
  trackCacheHits(): CacheMetrics;
}
```

### P7. Multi-Backend

```typescript
interface ExecutionBackend {
  type: "local" | "docker" | "ssh" | "modal" | "daytona" | "cloud-run";
  spawn(config: BackendConfig): Promise<Session>;
  execute(session: Session, command: string): Promise<Result>;
  hibernate(session: Session): Promise<void>;
  wake(session: Session): Promise<void>;
}
```

## 7.3 OpenCode 흡수

| 기능 | 구현 |
|------|------|
| **LSP Bridge** | 에이전트 코드 수정 전 실시간 진단/자동완성 |
| **Plan Agent** | Read-only 분석 모드를 Management Layer에 적용 |
| **Client/Server** | NCO 에이전트를 원격 머신에서 실행 |

```typescript
interface LSPBridge {
  diagnose(file: string): Promise<Diagnostic[]>;
  complete(file: string, position: Position): Promise<CompletionItem[]>;
  rename(symbol: string, newName: string): Promise<WorkspaceEdit>;
  sharedSession: LSPSession;  // 9개 에이전트 공유
}
```

## 7.4 LangGraph 흡수

| 기능 | 구현 |
|------|------|
| **Durable Execution** | 실패→체크포인트→정확한 지점 재개 |
| **StateGraph** | Plan을 그래프로 (노드=태스크, 엣지=의존성) |
| **조건부 엣지** | 결과에 따라 다음 경로 동적 결정 |
| **실행 중 검사** | Commander 파이프라인 중간 개입 |

```typescript
interface DurableExecutor {
  execute(graph: PlanGraph): Promise<ExecutionResult>;
  resume(executionId: string): Promise<ExecutionResult>;
  inspect(executionId: string): ExecutionState;
  modify(executionId: string, patch: StatePatch): void;
  checkpointInterval: "per-node" | "per-layer" | "per-minute";
}

interface PlanGraph {
  nodes: Map<string, TaskNode>;
  edges: Map<string, Edge[]>;
  conditionalEdges: ConditionalEdge[];
  entryPoint: string;
  endPoints: string[];
}
```

## 7.5 CrewAI 흡수

| 기능 | 구현 |
|------|------|
| **Flow Engine** | 이벤트 기반 태스크 연결 |
| **and_()/or_()** | 의존성 조합 |
| **Fork** | Plan 실행 중 상태 분기 |
| **Human Gate** | 인간 승인 게이트 |
| **@persist** | 상태 영속화 |

```typescript
interface FlowEngine {
  listen(event: string, handler: TaskHandler): void;
  router(condition: (state: State) => string): void;
  and(...tasks: Task[]): DependencyGroup;
  or(...tasks: Task[]): DependencyGroup;
  fork(planId: string): Promise<string>;
  checkpoint(planId: string): Promise<void>;
  resume(checkpointId: string): Promise<void>;
}
```

## 7.6 Dify 흡수

| 기능 | 구현 |
|------|------|
| **RAG Engine** | 문서 인제스트 + 벡터 검색 |
| **Visual Editor** | NCO Monitor UI를 워크플로우 에디터로 확장 |

```typescript
interface RAGEngine {
  ingest(file: string, metadata?: DocMetadata): Promise<void>;
  chunk(content: string, strategy: "semantic" | "fixed" | "code"): Chunk[];
  embed(chunks: Chunk[]): Promise<Embedding[]>;
  search(query: string, topK?: number): Promise<SearchResult[]>;
  augment(agentId: string, query: string): Promise<string>;
}
```

## 7.7 MCP 흡수

```typescript
// Client — NCO가 외부 MCP 서버 사용
interface MCPClient {
  connect(server: MCPServerConfig): Promise<void>;
  listTools(serverId: string): Promise<MCPTool[]>;
  callTool(serverId: string, toolName: string, args: any): Promise<any>;
  readResource(serverId: string, uri: string): Promise<any>;
  autoConnect(capability: string): Promise<MCPServerConfig>;
}

// Server — NCO를 MCP 서버로 노출
interface NCOMCPServer {
  tools: {
    "nco-task": { agent: string, prompt: string };
    "nco-discuss": { topic: string, agents: string[] };
    "nco-hive": { prompt: string };
  };
  resources: {
    "nco://agents": AgentList;
    "nco://kanban": KanbanBoard;
    "nco://metrics": SystemMetrics;
  };
}
```

---

# Part VIII. 통합 후 최종 아키텍처

## 8.1 Nova-AX v2.0 시스템 다이어그램

```
┌──────────────────────────────────────────────────────────────────────────┐
│                       NOVA-AX v2.0 UNIFIED SYSTEM                         │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                           │
│  EXTERNAL     [MCP Server] [Gateway: TG/Discord/Slack] [REST API]        │
│  INTERFACE    [WebSocket] [Visual Workflow Editor] [CLI]                  │
│               ────────────────────────────────────────────────────────   │
│  INTELLIGENCE Smart Router │ Prompt Cache │ Context Compressor            │
│  LAYER        Credential Pool │ Plan Graph │ Flow Engine │ RAG Engine    │
│               ────────────────────────────────────────────────────────   │
│  ORCHESTRATION Commander(4-Layer) │ Durable Executor │ Mesh │ Hive      │
│  LAYER         Discussion │ Consensus │ Checkpoint │ Fork │ Human Gate  │
│               ────────────────────────────────────────────────────────   │
│  AGENT        9 Core Agents + Dynamic Tool Registry + MCP Client         │
│  LAYER        + LSP Bridge                                               │
│               [Claude][OpenCode][NVIDIA][Gemini][Codex][MLX]             │
│               [Cursor][Copilot][OpenRouter]                              │
│               ────────────────────────────────────────────────────────   │
│  LEARNING     Curator Engine │ Skill Store │ Memory Provider │ RAG       │
│  LAYER        Knowledge Base │ Auto-consolidation │ Vector Search        │
│               ────────────────────────────────────────────────────────   │
│  INFRA        Local │ Docker │ SSH │ Modal │ Cloud Run                   │
│  LAYER        Redis │ SQLite │ BullMQ │ Event Bus │ MCP Servers(1000+)  │
│                                                                           │
└──────────────────────────────────────────────────────────────────────────┘
```

## 8.2 에이전트 확장 역할 (v2.0)

| 에이전트 | 기존 | + 흡수 후 추가 |
|---------|------|---------------|
| Claude Code | Commander | Durable Executor 감독, Human Gate 최종 승인 |
| OpenCode | Architect | Plan Graph 설계, LSP 아키텍처 분석 |
| NVIDIA NIM | Reasoner | Conditional Edge 판단, RAG 쿼리 최적화 |
| Gemini | Designer | Visual Workflow 렌더링, 멀티모달 RAG |
| Codex | Engineer | Durable Task 실행, 체크포인트 저장 |
| MLX | Engineer | 로컬 임베딩, 빠른 Curator, 벡터 생성 |
| Cursor | Reviewer | LSP 진단 리뷰, Flow 검증 |
| Copilot | Researcher | MCP 서버 탐색, RAG 인제스트 |
| OpenRouter | Generalist | 외부 MCP 호출, 플랫폼 메시지 처리 |

## 8.3 가상 에이전트 (소프트웨어 정의)

| 가상 에이전트 | 실체 | 역할 |
|-------------|------|------|
| Flow Orchestrator | Claude + Flow Engine | CrewAI Flow 실행 관리 |
| Checkpoint Manager | NVIDIA + Durable Executor | 체크포인트/재개 |
| Knowledge Curator | MLX + Curator Engine | 스킬 진화 관리 |
| Gateway Router | OpenRouter + Adapters | 외부→NCO 라우팅 |
| MCP Hub | Copilot + MCP Client | 도구 탐색/연결 |

---

# Part IX. 사용 방법

## 9.1 기존 커맨드 (유지)

```bash
/nco-conductor "태스크"         # Smart Router 자동 배정
/nco-commander "복잡 태스크"     # 4-Layer 실행
/nco-hive "전원 분석"           # 9개 동시
/nco-discuss "토론 주제"        # 라운드 토론
/nco-solve "전체 해결"          # 풀스택 자동
/nco-analyze "심층 분석"        # 분석 + 100% 루프
/nco-plan "프로젝트 설계"       # Plan 생성
/nco-do                         # Plan 실행
/nco-next                       # 순차 실행
/nco-next-parallel              # 병렬 실행
/nco-team "병렬 작업"           # 멀티 에이전트 병렬
/nco-task <agent> "작업"        # 단일 위임
```

## 9.2 신규 커맨드 (흡수 후)

```bash
# Flow (CrewAI)
/nco-flow create "워크플로우"    # Flow 생성
/nco-flow run <id>              # Flow 실행

# Durable Execution (LangGraph)
/nco-checkpoint list             # 체크포인트 목록
/nco-checkpoint resume <id>      # 실패 지점 재개

# MCP
/nco-mcp connect <server>        # MCP 서버 연결
/nco-mcp tools                   # 도구 목록

# RAG (Dify)
/nco-rag ingest <file>           # 문서 인제스트
/nco-rag search "쿼리"          # 시맨틱 검색

# Curator (Hermes)
/nco-curator run                 # 큐레이션 실행
/nco-curator status              # 상태 확인

# LSP (OpenCode)
/nco-lsp diagnose <file>         # LSP 진단
```

## 9.3 외부 접수 (Gateway)

```
User@Telegram: "REST API 만들어줘"
→ Gateway 수신 → Smart Router (high) → Commander 4-Layer → 결과 Telegram 회신
```

## 9.4 Durable Execution

```bash
/nco-flow create --durable "마이크로서비스 5개"
# 실패 시 자동 체크포인트: [node_3/task_7 at 14:32:00]
/nco-checkpoint resume exec_abc123  # 그 지점부터 재개
```

## 9.5 Human-in-the-loop

```bash
/nco-flow create --human-gate "production 배포"
# → [HUMAN GATE] Approve? → Telegram/Slack 승인 요청
```

---

# Part X. 구현 우선순위 (종합)

## 10.1 통합 로드맵

| 순위 | 출처 | 기능 | 복잡도 | 효과 |
|------|------|------|--------|------|
| **1** | Hermes | Curator Engine (자기 진화) | High | 유니콘 핵심 |
| **2** | LangGraph | Durable Execution + Checkpoint | High | 장기 태스크 안정성 |
| **3** | MCP | MCP Client + Server | Medium | 도구 1000x 확장 |
| **4** | CrewAI | Flow Engine (이벤트 기반) | Medium | 워크플로우 유연성 |
| **5** | Hermes | Credential Pool | Medium | 병렬 안정성 |
| **6** | Hermes | Context Compressor | Medium | 장기 대화 품질 |
| **7** | Dify | RAG Engine | Medium | 지식 기반 강화 |
| **8** | OpenCode | LSP Bridge | Low | 코드 품질 |
| **9** | Hermes | Platform Gateway | Medium | 외부 접점 |
| **10** | Dify | Visual Workflow Editor | High | UX |
| **11** | Hermes | Prompt Cache | Low | 비용 절감 |
| **12** | Hermes/OC | Multi-Backend | High | 확장성 |

## 10.2 즉시 실행 Next Steps

1. **Curator Engine** — 스킬 자동 생성/통합 (유니콘 핵심)
2. **Durable Executor** — 체크포인트 + 재개
3. **MCP Client** — 외부 도구 1000+ 즉시 연결
4. **Credential Pool** — 다중 키 로드밸런싱
5. **Telegram Gateway** — 외부 접수 프로토타입
6. **`/nco-solve` 벤치마크** — 무인 완료율 측정
7. **Revenue API** — 외부 요청→NCO→결과 반환

---

# Part XI. 경쟁 우위

## 11.1 Nova-AX만의 독점 기능

| 기능 | 상태 | 경쟁자 |
|------|------|--------|
| 9개 이종 AI 동시 오케스트레이션 | ✅ | CrewAI (동종만) |
| 4-Layer 계층 실행 | ✅ | CrewAI (2단계) |
| Mesh 충돌 감지 3유형 | ✅ | **없음** |
| Hive Mode (전원+합성) | ✅ | **없음** |
| Gap 분석 100% 루프 | ✅ | **없음** |
| 3중 보안 게이트 | ✅ | Hermes (1중) |
| 에이전트 리더보드 | ✅ | **없음** |

## 11.2 포지셔닝 맵

```
                    자기 학습 능력
                         ▲
                         │
          Hermes ●       │        ● Nova-AX v2.0
          (개인)         │          (조직 + 학습)
                         │
   ───────────────────────────────────────────→ 멀티에이전트 협업
                         │
          LangGraph ●    │    ● CrewAI
          (안정성)       │      (팀)
                         │
          Dify ●         │
          (시각화)       │
```

## 11.3 최종 공식

**Nova-AX v2.0** = NCO 9-Agent Orchestration
+ Hermes 자기진화
+ LangGraph 내구성
+ CrewAI Flow
+ Dify RAG
+ MCP 표준
+ OpenCode LSP

---

# Appendix

## A. 핵심 설정 파일

| 파일 | 위치 | 용도 |
|------|------|------|
| ai-providers.json | `nco/config/` | 9개 에이전트 정의 |
| migrations/ | `nco/db/` | SQLite 스키마 7개 |
| commands/*.md | `nco/.claude/` | 54+ 슬래시 커맨드 |
| CLAUDE.md | `nco/` | 프로젝트 규칙 |

## B. API 엔드포인트 (주요)

| 카테고리 | 엔드포인트 |
|----------|-----------|
| Health | `GET /api/health` |
| Tasks | `POST /api/task`, `GET /api/tasks` |
| Commander | `POST /api/commander` |
| Hive | `POST /api/hive` |
| Conductor | `POST /api/conductor` |
| Discussion | `POST /api/discussion/create` |
| Mesh | `POST /api/mesh/heartbeat`, `GET /api/mesh/sessions` |
| Plan | `POST /api/plan/create`, `POST /api/plan/execute` |
| Kanban | `GET /api/kanban`, `POST /api/kanban/move` |
| Learn | `POST /api/learn/save`, `GET /api/learn/query` |
| Metrics | `GET /api/observability/leaderboard` |

## C. 이벤트 타입 (20+)

```
task:created | task:assigned | task:completed | task:failed
discussion:message | discussion:complete
mesh:heartbeat | mesh:conflict | mesh:delegate
commander:layer-start | commander:layer-complete
hive:response | hive:synthesis
```

## D. 문서 색인

| # | 파일 | 내용 |
|---|------|------|
| 0 | 00-vision.md | 비전, 조직 구조, 유니콘 조건 |
| 1 | 01-prerequisites.md | 인프라, API, CLI, 보안 |
| 2 | 02-agent-architecture.md | 4-Layer, 실행 모드, 통신 |
| 3 | 03-agent-catalog.md | 9개 에이전트 상세 |
| 4 | 04-orchestration.md | 연결 체계, Gap, Kanban |
| 5 | 05-project-workflow.md | INTAKE→DELIVER 5단계 |
| 6 | 06-implementation-roadmap.md | Phase 1~5 로드맵 |
| 7 | 07-hermes-comparison-absorption.md | Hermes 비교 + 7개 흡수 |
| 8 | 08-ecosystem-analysis-integration.md | 6개 레포 분석 + 통합 전략 |
| **M** | **NOVA-AX-MASTER.md** | **본 통합 문서** |

---

> **Nova-AX**: AI가 AI를 조직하고, 위임하고, 검증하고, 학습하고, 진화하는 — 유일한 자율 AI 기업 시스템.
