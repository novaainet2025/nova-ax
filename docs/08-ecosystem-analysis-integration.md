# Nova-AX 에코시스템 분석 및 통합 전략

> 2026년 5월 기준, GitHub/SNS에서 가장 주목받는 에이전트 오픈소스 분석 및 Nova-AX 적용 방안

---

## 1. 에코시스템 전체 지도

```
┌─────────────────────────────────────────────────────────────────────┐
│                    AI AGENT ECOSYSTEM (2026.05)                       │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  [코딩 에이전트]           [범용 프레임워크]        [플랫폼]          │
│  ┌──────────┐              ┌──────────┐           ┌──────────┐      │
│  │ OpenCode │ 161k★        │ CrewAI   │           │ Dify     │      │
│  │ Claude   │              │ LangGraph│ 32k★      │          │      │
│  │ Codex    │              │ Hermes   │ 153k★     │          │      │
│  └──────────┘              └──────────┘           └──────────┘      │
│                                                                      │
│  [프로토콜]               [하네스/도구]                              │
│  ┌──────────┐              ┌──────────────────┐                     │
│  │ MCP      │              │ everything-claude │ 184k★              │
│  │ (표준)   │              │ claude-mem        │ 76k★               │
│  └──────────┘              └──────────────────┘                     │
│                                                                      │
│          ┌────────────────────────────────────┐                     │
│          │      NOVA-AX (통합 흡수 대상)       │                     │
│          │  NCO 9-Agent Orchestration System   │                     │
│          └────────────────────────────────────┘                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. 레포지토리별 상세 분석

### 2.1 OpenCode (anomalyco/opencode) — 161k★

| 항목 | 내용 |
|------|------|
| **정체** | 오픈소스 코딩 에이전트 (터미널 기반) |
| **언어** | TypeScript 57.6%, MDX 29.3% |
| **핵심 특징** | Provider-agnostic, LSP 내장, Client/Server 분리 |
| **듀얼 에이전트** | Build Agent (전체 FS 접근) + Plan Agent (읽기 전용) |
| **서브에이전트** | General subagent (복잡 검색/멀티스텝) |
| **모델 지원** | Claude, OpenAI, Google, 로컬 모델 전부 |
| **설치** | npm, Homebrew, Scoop, 데스크톱 앱 |

**장점:**
- Provider 무관 — 어떤 모델이든 즉시 전환
- LSP 통합으로 코드 인텔리전스 네이티브
- Client/Server 분리 → 원격 실행 가능
- Plan Agent로 안전한 분석 모드 제공

**단점:**
- 단일 에이전트 (멀티 오케스트레이션 없음)
- 학습/메모리 시스템 미약
- 품질 검증 레이어 부재

---

### 2.2 CrewAI (crewAIInc/crewAI)

| 항목 | 내용 |
|------|------|
| **정체** | 역할 기반 멀티 에이전트 프레임워크 (Python) |
| **핵심 구조** | Crews (자율 협업) + Flows (이벤트 기반 제어) |
| **에이전트 정의** | YAML (role, goal, backstory, tools, model) |
| **실행 모드** | Sequential, Hierarchical (자동 매니저 배정) |
| **상태 관리** | Unstructured (dict) / Structured (Pydantic) |
| **MCP** | 전면 지원 |

**Flows 시스템 핵심:**
```python
@start()      # 시작점
@listen()     # 이벤트 구독 (의존성 해결 후 실행)
@router()     # 조건 분기
and_(a, b)    # 두 태스크 모두 완료 후 실행
or_(a, b)     # 하나라도 완료 시 실행
@persist      # 상태 영속화
@human_feedback  # 인간 승인 게이트
```

**장점:**
- 이벤트 기반 Flow가 매우 유연
- YAML 기반 에이전트 정의 → 코드 없이 구성 변경
- Hierarchical 모드의 자동 매니저 배정
- `and_()` / `or_()` 의존성 조합 강력
- 상태 영속화 + 포크(fork) 지원
- Human-in-the-loop 네이티브

**단점:**
- Python 전용 (Node.js 생태계 미지원)
- 실시간 충돌 감지 없음
- 에이전트 간 직접 통신 불가 (매니저 경유만)

---

### 2.3 LangGraph (langchain-ai/langgraph) — 32k★

| 항목 | 내용 |
|------|------|
| **정체** | 저수준 에이전트 오케스트레이션 프레임워크 |
| **핵심 개념** | StateGraph, Nodes, Edges, Checkpoints |
| **실행 특성** | Durable Execution (실패 시 정확히 그 지점에서 재개) |
| **메모리** | Working Memory + Persistent Memory (멀티세션) |
| **인간 개입** | 실행 중 어느 지점에서든 상태 검사/수정 가능 |
| **관측성** | LangSmith 연동 (실행 경로 시각화) |

**장점:**
- **Durable Execution** — 장기 실행 에이전트가 실패해도 체크포인트에서 재개
- 그래프 기반으로 실행 흐름 완전 제어 (비결정론 방지)
- 상태 검사/수정이 실행 중 가능 (디버깅 최강)
- 서브그래프로 멀티 에이전트 계층 구성
- 금융/의료 등 규제 산업에서 검증됨

**단점:**
- 러닝커브 높음 (저수준 API)
- Python 중심
- 자기 학습/진화 메커니즘 없음
- 보일러플레이트 코드 많음

---

### 2.4 Dify (langgenius/dify)

| 항목 | 내용 |
|------|------|
| **정체** | 비주얼 LLM 앱 개발 플랫폼 |
| **언어** | TypeScript 53.1% + Python 42.2% |
| **에이전트 방식** | Function Calling 또는 ReAct |
| **도구** | 50+ 빌트인 (Google, DALL·E, Stable Diffusion, Wolfram) |
| **RAG** | PDF/PPT 등 문서 → 자동 인제스트 → 검색 |
| **배포** | Docker Compose, K8s, Terraform, AWS CDK |
| **API** | 모든 기능이 API로 노출 |

**장점:**
- **시각적 워크플로우 디자이너** — 코드 없이 에이전트 파이프라인 설계
- RAG 파이프라인 내장 (문서 인제스트 → 검색 원스톱)
- 50+ 빌트인 도구
- 모든 기능 API 노출 → 외부 연동 용이
- 다양한 배포 옵션 (Docker → K8s → Cloud)

**단점:**
- 멀티 에이전트 오케스트레이션 미약
- 자가 학습 없음
- 비주얼 편집기가 복잡한 제어 흐름에 한계
- 무거운 인프라 요구 (최소 4GB RAM)

---

### 2.5 MCP (Model Context Protocol)

| 항목 | 내용 |
|------|------|
| **관리** | Anthropic (오픈소스 표준) |
| **구조** | Client ↔ Server (stdio/SSE/HTTP) |
| **기능** | Tools(호출), Resources(데이터 접근), Prompts(프리셋) |
| **SDK** | 10+ 언어 (TypeScript, Python, Go, Java...) |
| **공식 서버** | Fetch, Filesystem, Git, Memory, Sequential Thinking, Time |
| **생태계** | 수천 개 커뮤니티 서버 |

---

### 2.6 Hermes Agent (NousResearch) — 153k★

> 이전 `07-hermes-comparison-absorption.md`에서 상세 분석 완료

핵심: 자기 학습 루프, 20+ 플랫폼 게이트웨이, Curator 스킬 진화, 7종 인프라 백엔드

---

## 3. Nova-AX 적용 전략: 각 레포에서 흡수할 것

### OpenCode → Nova-AX

| 흡수 대상 | 적용 방식 | 구현 위치 |
|-----------|----------|----------|
| **LSP 통합** | 에이전트가 코드 편집 시 LSP로 실시간 진단/자동완성 | `src/agent/lsp-bridge.ts` |
| **Plan Agent 패턴** | Read-only 분석 모드를 Commander Management Layer에 적용 | `src/core/commander.ts` 확장 |
| **Client/Server 분리** | NCO 에이전트를 원격 머신에서도 실행 가능하게 | `src/backends/remote-agent.ts` |
| **Provider-agnostic 설계** | 이미 구현됨 (ai-providers.json) — 강화만 필요 | — |

```typescript
// src/agent/lsp-bridge.ts (신규)
interface LSPBridge {
  // 에이전트가 코드 수정 전 LSP 진단 실행
  diagnose(file: string): Promise<Diagnostic[]>;
  
  // 자동완성 제안
  complete(file: string, position: Position): Promise<CompletionItem[]>;
  
  // 리팩토링 지원
  rename(symbol: string, newName: string): Promise<WorkspaceEdit>;
  
  // 9개 에이전트 모두가 공유하는 LSP 세션
  sharedSession: LSPSession;
}
```

---

### CrewAI → Nova-AX

| 흡수 대상 | 적용 방식 | 구현 위치 |
|-----------|----------|----------|
| **Flow 이벤트 시스템** | `@listen`, `@router`, `and_()`, `or_()` 패턴을 NCO Plan에 적용 | `src/core/flow-engine.ts` |
| **YAML 에이전트 정의** | ai-providers.json을 YAML로 마이그레이션 (더 읽기 좋음) | `config/agents.yaml` |
| **Hierarchical 모드** | 이미 Commander 4-Layer로 구현됨 — 자동 매니저 배정 강화 | — |
| **상태 영속화 + Fork** | Plan 실행 중 체크포인트 저장 + 분기(fork) | `src/core/checkpoint-engine.ts` |
| **Human-in-the-loop** | 특정 태스크에 인간 승인 게이트 추가 | `src/security/human-gate.ts` |

```typescript
// src/core/flow-engine.ts (신규)
interface FlowEngine {
  // CrewAI Flow 패턴 NCO 적용
  
  // 이벤트 기반 태스크 연결
  listen(event: string, handler: TaskHandler): void;
  
  // 조건 분기
  router(condition: (state: State) => string): void;
  
  // 의존성 조합
  and(...tasks: Task[]): DependencyGroup;  // 모두 완료 후
  or(...tasks: Task[]): DependencyGroup;   // 하나라도 완료 시
  
  // 상태 포크 (A/B 테스트 등)
  fork(planId: string): Promise<string>;   // 새 planId 반환
  
  // 체크포인트
  checkpoint(planId: string): Promise<void>;
  resume(checkpointId: string): Promise<void>;
}
```

---

### LangGraph → Nova-AX

| 흡수 대상 | 적용 방식 | 구현 위치 |
|-----------|----------|----------|
| **Durable Execution** | 태스크 실패 시 정확한 체크포인트에서 재개 | `src/core/durable-executor.ts` |
| **StateGraph 패턴** | Plan을 그래프로 표현 (노드=태스크, 엣지=의존성) | `src/core/plan-graph.ts` |
| **조건부 엣지** | 태스크 결과에 따라 다음 경로 동적 결정 | Commander 확장 |
| **실행 중 상태 검사** | 진행 중인 Commander 파이프라인 중간 개입 | `src/server/gateway.ts` API 추가 |

```typescript
// src/core/durable-executor.ts (신규)
interface DurableExecutor {
  // LangGraph 스타일 Durable Execution
  
  // 실행 시작 (자동 체크포인트)
  execute(graph: PlanGraph): Promise<ExecutionResult>;
  
  // 실패 시 마지막 체크포인트에서 재개
  resume(executionId: string): Promise<ExecutionResult>;
  
  // 실행 중 상태 검사
  inspect(executionId: string): ExecutionState;
  
  // 실행 중 상태 수정 (Human-in-the-loop)
  modify(executionId: string, patch: StatePatch): void;
  
  // 체크포인트 자동 저장 주기
  checkpointInterval: "per-node" | "per-layer" | "per-minute";
}

// Plan을 그래프로 표현
interface PlanGraph {
  nodes: Map<string, TaskNode>;          // 태스크 노드
  edges: Map<string, Edge[]>;            // 의존성 엣지
  conditionalEdges: ConditionalEdge[];   // 조건부 분기
  entryPoint: string;                    // 시작 노드
  endPoints: string[];                   // 종료 노드
}
```

---

### Dify → Nova-AX

| 흡수 대상 | 적용 방식 | 구현 위치 |
|-----------|----------|----------|
| **시각적 워크플로우** | NCO Monitor UI를 워크플로우 에디터로 확장 | `src/server/monitor.ts` 확장 |
| **RAG 파이프라인** | Knowledge Base에 문서 인제스트 + 벡터 검색 추가 | `src/core/rag-engine.ts` |
| **50+ 빌트인 도구** | MCP 서버로 외부 도구 연결 (Dify 수준 도구 생태계) | `src/tools/mcp-client.ts` |
| **모든 기능 API 노출** | 이미 구현됨 (Gateway 60+ endpoints) — 강화 | — |

```typescript
// src/core/rag-engine.ts (신규)
interface RAGEngine {
  // Dify 수준 RAG 파이프라인
  
  // 문서 인제스트 (PDF, PPT, MD, 코드)
  ingest(file: string, metadata?: DocMetadata): Promise<void>;
  
  // 청크 분할 전략
  chunk(content: string, strategy: "semantic" | "fixed" | "code"): Chunk[];
  
  // 벡터 임베딩 (MLX 로컬 또는 API)
  embed(chunks: Chunk[]): Promise<Embedding[]>;
  
  // 시맨틱 검색
  search(query: string, topK?: number): Promise<SearchResult[]>;
  
  // 에이전트가 자동으로 관련 문서를 컨텍스트에 주입
  augment(agentId: string, query: string): Promise<string>;
}
```

---

### MCP → Nova-AX

| 흡수 대상 | 적용 방식 | 구현 위치 |
|-----------|----------|----------|
| **MCP Client 내장** | NCO가 MCP 서버에 연결하여 수천 개 도구 즉시 사용 | `src/tools/mcp-client.ts` |
| **MCP Server 노출** | NCO 자체를 MCP 서버로 노출 (외부 에이전트가 NCO 사용) | `src/server/mcp-server.ts` |
| **표준 프로토콜** | 새 도구 추가 시 개별 API 구현 불필요 → MCP 규격만 따르면 됨 | — |

```typescript
// src/tools/mcp-client.ts (신규)
interface MCPClient {
  // MCP 서버 연결
  connect(server: MCPServerConfig): Promise<void>;
  
  // 사용 가능한 도구 목록 가져오기
  listTools(serverId: string): Promise<MCPTool[]>;
  
  // 도구 호출
  callTool(serverId: string, toolName: string, args: any): Promise<any>;
  
  // 리소스 접근
  readResource(serverId: string, uri: string): Promise<any>;
  
  // 동적 등록 (에이전트가 필요한 MCP 서버를 자동 연결)
  autoConnect(capability: string): Promise<MCPServerConfig>;
}

// src/server/mcp-server.ts (신규) — NCO를 MCP 서버로 노출
interface NCOMCPServer {
  // 외부 에이전트가 NCO에 태스크 위임
  tools: {
    "nco-task": { agent: string, prompt: string };
    "nco-discuss": { topic: string, agents: string[] };
    "nco-hive": { prompt: string };
    "nco-search": { query: string, sources: string[] };
  };
  
  // NCO 상태를 리소스로 노출
  resources: {
    "nco://agents": AgentList;
    "nco://kanban": KanbanBoard;
    "nco://metrics": SystemMetrics;
  };
}
```

---

## 4. 통합 후 Nova-AX 최종 아키텍처

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         NOVA-AX v2.0 UNIFIED SYSTEM                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌─── External Interface ──────────────────────────────────────────────┐    │
│  │ [MCP Server] [Gateway: TG/Discord/Slack] [REST API] [WebSocket]     │    │
│  │ [Visual Workflow Editor] [CLI]                                       │    │
│  └──────────────────────────────────┬──────────────────────────────────┘    │
│                                     │                                        │
│  ┌─── Intelligence Layer ───────────▼──────────────────────────────────┐    │
│  │ Smart Router │ Prompt Cache │ Context Compressor │ Credential Pool  │    │
│  │ Plan Graph (LangGraph) │ Flow Engine (CrewAI) │ RAG Engine (Dify)  │    │
│  └──────────────────────────────────┬──────────────────────────────────┘    │
│                                     │                                        │
│  ┌─── Orchestration Layer ──────────▼──────────────────────────────────┐    │
│  │ Commander (4-Layer) │ Durable Executor │ Mesh │ Hive │ Discussion  │    │
│  │ Checkpoint │ Fork │ Human Gate │ Conditional Routing                │    │
│  └──────────────────────────────────┬──────────────────────────────────┘    │
│                                     │                                        │
│  ┌─── Agent Layer ──────────────────▼──────────────────────────────────┐    │
│  │ 9 Core Agents + Dynamic Tool Registry + MCP Client + LSP Bridge    │    │
│  │ [Claude][OpenCode][NVIDIA][Gemini][Codex][MLX][Cursor][Copilot][OR] │    │
│  └──────────────────────────────────┬──────────────────────────────────┘    │
│                                     │                                        │
│  ┌─── Learning Layer ──────────────▼───────────────────────────────────┐   │
│  │ Curator Engine │ Skill Store │ Memory Provider │ RAG │ KB           │    │
│  │ Auto-consolidation │ Cross-session recall │ Vector search           │    │
│  └──────────────────────────────────┬──────────────────────────────────┘    │
│                                     │                                        │
│  ┌─── Infrastructure Layer ─────────▼──────────────────────────────────┐    │
│  │ Local │ Docker │ SSH │ Modal │ Cloud Run │ MCP Servers (1000+)      │    │
│  │ Redis │ SQLite │ BullMQ │ Event Bus                                 │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 5. 에이전트 구성 최종 정의

### 기존 9개 에이전트 + 역할 강화

| 에이전트 | 기존 역할 | 흡수 후 확장 역할 |
|---------|----------|------------------|
| **Claude Code** | Commander | + Durable Executor 감독 + Human Gate 최종 승인 |
| **OpenCode** | Architect | + Plan Graph 설계 + LSP 기반 아키텍처 분석 |
| **NVIDIA NIM** | Reasoner | + Conditional Edge 판단 + RAG 쿼리 최적화 |
| **Gemini** | Designer | + Visual Workflow 렌더링 + 멀티모달 RAG |
| **Codex** | Engineer | + Durable Task 실행 + 체크포인트 저장 |
| **MLX** | Engineer | + 로컬 임베딩 생성 + 빠른 Curator 실행 |
| **Cursor** | Reviewer | + LSP 진단 기반 리뷰 + Flow 검증 |
| **Copilot** | Researcher | + MCP 서버 탐색 + RAG 인제스트 |
| **OpenRouter** | Generalist | + 외부 MCP 도구 호출 + 플랫폼 메시지 처리 |

### 새 가상 에이전트 (소프트웨어 정의)

| 가상 에이전트 | 실체 | 역할 |
|-------------|------|------|
| **Flow Orchestrator** | Claude Code + Flow Engine | CrewAI Flow 실행 관리 |
| **Checkpoint Manager** | NVIDIA + Durable Executor | LangGraph 체크포인트/재개 |
| **Knowledge Curator** | MLX + Curator Engine | Hermes 스킬 진화 관리 |
| **Gateway Router** | OpenRouter + Platform Adapters | 외부 메시지 → NCO 라우팅 |
| **MCP Hub** | Copilot + MCP Client | 외부 도구 탐색/연결 |

---

## 6. 사용 방법 (통합 후 커맨드 체계)

### 기본 실행

```bash
# 기존 커맨드 (유지)
/nco-conductor "태스크 설명"        # Smart Router 자동 배정
/nco-commander "복잡한 태스크"       # 4-Layer 계층 실행
/nco-hive "전원 동시 분석"          # 9개 동시 응답
/nco-discuss "토론 주제"            # 라운드 기반 토론

# 신규 커맨드 (흡수 후)
/nco-flow create "워크플로우 정의"   # CrewAI Flow 생성
/nco-flow run <id>                  # Flow 실행
/nco-checkpoint list                # 체크포인트 목록
/nco-checkpoint resume <id>         # 실패 지점에서 재개
/nco-mcp connect <server>           # MCP 서버 연결
/nco-mcp tools                      # 사용 가능 도구 목록
/nco-rag ingest <file>              # 문서 인제스트
/nco-rag search "쿼리"             # 시맨틱 검색
/nco-curator run                    # 스킬 큐레이션 수동 실행
/nco-curator status                 # 큐레이션 상태
/nco-lsp diagnose <file>            # LSP 진단
```

### 외부 접수 (Gateway)

```bash
# Telegram Bot으로 태스크 접수
User@Telegram: "REST API 서버 만들어줘"
→ Gateway 수신
→ Smart Router 분석 (complexity: high)
→ Commander 4-Layer 실행
→ 결과를 Telegram으로 회신

# MCP로 외부 에이전트가 NCO 사용
External Agent → MCP call: nco-task(agent: "codex", prompt: "함수 구현")
→ NCO 실행
→ MCP response 반환
```

### Durable Execution (장기 태스크)

```bash
# 대형 프로젝트 시작
/nco-flow create --durable "마이크로서비스 5개 구축"

# 진행 중 실패 발생 → 자동 체크포인트 저장
[Checkpoint saved: node_3/task_7 at 2026-05-16T14:32:00]

# 문제 해결 후 재개
/nco-checkpoint resume exec_abc123
→ node_3/task_7부터 재실행 (이전 완료 작업 스킵)
```

### Human-in-the-loop

```bash
# 보안 민감 태스크에 인간 승인 게이트 설정
/nco-flow create --human-gate "production 배포 파이프라인"

# 실행 중 게이트 도달 시
[HUMAN GATE] Task: "프로덕션 배포" — Approve? (y/n)
→ Telegram/Slack으로 승인 요청 전송
→ 승인 시 계속, 거부 시 대안 경로
```

---

## 7. 구현 우선순위 (종합)

| 순위 | 출처 | 기능 | 복잡도 | 효과 |
|------|------|------|--------|------|
| **1** | Hermes | Curator Engine (자기 진화) | High | 유니콘 핵심 |
| **2** | LangGraph | Durable Execution + Checkpoint | High | 장기 태스크 안정성 |
| **3** | MCP | MCP Client + Server | Medium | 도구 생태계 1000x 확장 |
| **4** | CrewAI | Flow Engine (이벤트 기반) | Medium | 워크플로우 유연성 |
| **5** | Hermes | Credential Pool | Medium | 병렬 실행 안정성 |
| **6** | Hermes | Context Compressor | Medium | 장기 대화 품질 |
| **7** | Dify | RAG Engine | Medium | 지식 기반 강화 |
| **8** | OpenCode | LSP Bridge | Low | 코드 품질 향상 |
| **9** | Hermes | Platform Gateway | Medium | 외부 접점 |
| **10** | Dify | Visual Workflow Editor | High | UX 개선 |
| **11** | Hermes | Prompt Cache | Low | 비용 절감 |
| **12** | Hermes/OpenCode | Multi-Backend | High | 확장성 |

---

## 8. Nova-AX 고유 우위 (경쟁 불가 영역)

어떤 레포도 갖지 못한 Nova-AX만의 강점:

| 기능 | Nova-AX | 가장 근접한 경쟁자 | 차이 |
|------|---------|-------------------|------|
| **9개 이종 AI 동시 오케스트레이션** | ✅ 실전 운용 | CrewAI (동종 모델만) | 이종 모델 혼합 |
| **4-Layer 계층 실행** | ✅ 구현 완료 | CrewAI Hierarchical | 4단계 vs 2단계 |
| **Mesh 충돌 감지** | ✅ 3유형 감지 | 없음 | 유일무이 |
| **Hive Mode (전원 동시)** | ✅ + Commander 합성 | 없음 | 유일무이 |
| **Gap 분석 100% 루프** | ✅ 자동 반복 | 없음 | 유일무이 |
| **3중 보안 게이트** | ✅ Sandbox+Command+Verify | Hermes (Command 1개) | 3x 보안 |
| **에이전트 성과 리더보드** | ✅ 실시간 | 없음 | 유일무이 |

---

## 9. 결론: Nova-AX의 포지셔닝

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
                         │
```

**Nova-AX v2.0 = 모든 프레임워크의 장점 흡수 + 고유 멀티에이전트 오케스트레이션**

유니콘 AI 기업의 조건:
1. ✅ 멀티 에이전트 조직 (NCO 기반)
2. ⬜ 자기 진화 (Hermes Curator 흡수)
3. ⬜ 장기 실행 안정성 (LangGraph Durable 흡수)
4. ⬜ 외부 접점 (Gateway + MCP 흡수)
5. ⬜ 지식 축적 (RAG + 학습 루프 흡수)
