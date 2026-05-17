# Nova-AX 오케스트레이션 & 연결 체계

## 오케스트레이션 엔진 구성

```
┌─────────────────────────────────────────────────────────────────┐
│                     NCO ORCHESTRATION ENGINE                      │
├──────────────┬──────────────┬───────────────┬───────────────────┤
│ Smart Router │ Commander    │ Discussion    │ CLI Mesh          │
│ (conductor)  │ (4-Layer)    │ Engine        │ (실시간 인식)      │
├──────────────┼──────────────┼───────────────┼───────────────────┤
│ Task Queue   │ Event Bus    │ Plan Manager  │ Kanban Engine     │
│ (BullMQ)     │ (Redis P/S)  │ (태스크 분해)  │ (상태 추적)       │
├──────────────┼──────────────┼───────────────┼───────────────────┤
│ Agent Manager│ Sandbox Mgr  │ Circuit       │ Knowledge Base    │
│ (생명주기)    │ (격리)       │ Breaker       │ (학습)            │
└──────────────┴──────────────┴───────────────┴───────────────────┘
```

## 연결 방식별 상세

### 1. Task Queue (BullMQ)

각 에이전트가 전용 큐를 보유. 태스크 배정 시 해당 큐에 적재:

```
Queue: agent:claude-code  → 전략 태스크
Queue: agent:codex        → 구현 태스크
Queue: agent:cursor-agent → 리뷰 태스크
...
```

**우선순위**: critical(1) > high(2) > normal(3) > low(4)

### 2. Event Bus (Redis Pub/Sub + Streams)

에이전트 간 비동기 이벤트 전달:

```
Channel: nco:events
  → task:created {taskId, assignee, priority}
  → task:completed {taskId, result, duration}
  → discussion:message {sessionId, agentId, content}
  → mesh:conflict {sessions[], files[], severity}
  → commander:layer-complete {layer, output}
```

### 3. WebSocket Bridge (:6201)

실시간 양방향 통신:
- 클라이언트(CLI) ↔ NCO 서버
- 실시간 진행 상황 스트리밍
- 토론 메시지 실시간 전달

### 4. HTTP REST API (:6200)

동기식 요청-응답:
- 태스크 생성/조회/삭제
- Commander/Hive/Conductor 실행
- 상태 조회 및 메트릭

## 에이전트 연결 토폴로지

### 수직 연결 (Commander 계층)

```
Management ──delegate──→ Information ──delegate──→ Execution
     ↑                                                │
     │                                                ▼
     └────────synthesize────── Quality ←──review──────┘
```

### 수평 연결 (Mesh 협업)

```
Session A (claude-code) ←──heartbeat──→ NCO Mesh Registry
Session B (codex)       ←──heartbeat──→ NCO Mesh Registry
Session C (gemini)      ←──heartbeat──→ NCO Mesh Registry

Conflict Detection:
  A edits src/index.ts
  B edits src/index.ts  → CONFLICT (file, high severity)
  → Auto-notify both sessions
  → Suggest: "B should wait for A to complete"
```

### 방사형 연결 (Hive/Broadcast)

```
                    Prompt
                      │
    ┌────┬────┬────┬──┴──┬────┬────┬────┬────┐
    ▼    ▼    ▼    ▼     ▼    ▼    ▼    ▼    ▼
   A1   A2   A3   A4    A5   A6   A7   A8   A9
    │    │    │    │     │    │    │    │    │
    └────┴────┴────┴──┬──┴────┴────┴────┴────┘
                      ▼
              Commander Synthesis
```

## Smart Router 라우팅 로직

```typescript
// 복잡도 분석 기준
interface ComplexityAnalysis {
  keywords: string[];     // 태스크 키워드 추출
  length: number;         // 프롬프트 길이
  dependencies: number;   // 파일/모듈 의존성 수
  estimatedLayers: number; // 필요 레이어 수
}

// 라우팅 결과
interface RoutingDecision {
  mode: "solo" | "parallel" | "discussion" | "commander" | "hive";
  agents: string[];       // 배정 에이전트 ID 목록
  priority: number;       // 1-4
  estimatedDuration: number;
}
```

**라우팅 규칙:**

| 복잡도 | 파일 수 | 모드 | 배정 |
|--------|--------|------|------|
| Low | 1-2 | Solo | 최적 단일 에이전트 |
| Medium | 3-4 | Parallel | 2-3 에이전트 병렬 |
| High | 5+ | Commander | 4-Layer 계층 실행 |
| Critical | N/A | Hive | 전원 동시 + 합성 |
| Ambiguous | N/A | Discussion | 토론 후 합의 |

## Gap 분석 루프

모든 태스크 완료 후 자동 Gap 분석 실행:

```
┌──────────────────────────────────────────────┐
│ 1. 태스크 완료                                │
│ 2. Quality Layer 검증                        │
│ 3. Gap 분석 (누락/불완전 항목 탐지)            │
│ 4. Gap 발견 시 → 추가 태스크 생성             │
│ 5. 재실행 (2-4 반복)                          │
│ 6. Gap = 0 → 100% 완료 선언                  │
└──────────────────────────────────────────────┘
```

## Kanban 상태 관리

```
BACKLOG → TODO → IN_PROGRESS → REVIEW → DONE
                     │                    ↑
                     └── BLOCKED ─────────┘
                            (의존성 대기)
```

각 태스크 카드:
- assignee: 에이전트 ID
- priority: critical/high/normal/low
- dependencies: 선행 태스크 ID[]
- layer: commander layer 배치
- status: kanban 상태
