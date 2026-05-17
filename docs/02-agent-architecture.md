# Nova-AX 에이전트 아키텍처

## 조직 계층 구조

Nova-AX는 실제 기업 조직도를 AI 에이전트로 매핑한다.

```
                    ┌──────────────────────┐
                    │    COMPANY (Nova-AX)  │
                    │    Execution Mode:    │
                    │    Hive / Commander   │
                    └──────────┬───────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
     ┌────────▼────────┐ ┌────▼────────┐ ┌────▼────────────┐
     │  GROUP: Strategy │ │ GROUP: Dev  │ │ GROUP: Quality  │
     │  Mode: Discussion│ │ Mode: Mesh  │ │ Mode: Consensus │
     └────────┬────────┘ └────┬────────┘ └────┬────────────┘
              │                │                │
     ┌────────▼────────┐ ┌────▼────────┐ ┌────▼────────────┐
     │ TEAM: Planning  │ │ TEAM: Impl  │ │ TEAM: Review    │
     │ Claude + NVIDIA │ │ Codex+MLX+  │ │ Cursor + MLX    │
     │                 │ │ Gemini      │ │                 │
     └─────────────────┘ └─────────────┘ └─────────────────┘
```

## 4-Layer Commander 구조

NCO의 핵심 실행 엔진. 모든 태스크는 이 4개 레이어를 거친다:

### Layer 1: Management (전략)
- **에이전트**: Claude Code, OpenCode
- **역할**: 태스크 분석, 아키텍처 결정, 하위 레이어 위임
- **능력**: analyze, plan, synthesize, delegate

### Layer 2: Information (조사)
- **에이전트**: Copilot, OpenRouter
- **역할**: 리서치, 데이터 수집, 컨텍스트 파악
- **능력**: search, research, documentation, context-gathering

### Layer 3: Execution (구현)
- **에이전트**: Codex, Gemini, (MLX 보조)
- **역할**: 코드 작성, 디자인 구현, 알고리즘 개발
- **능력**: code-generation, design, implementation

### Layer 4: Quality (검증)
- **에이전트**: Cursor Agent, MLX
- **역할**: 코드 리뷰, 테스트, 버그 탐지, 검증
- **능력**: review, test, bug-detection, validation
- **특수 권한**: Execution Layer로 재위임 가능 (수정 요청)

## 실행 모드별 에이전트 배치

### Solo Mode (단순 태스크)
```
User → Smart Router → 단일 최적 에이전트 → 결과
```

### Parallel Mode (독립 병렬)
```
User → Smart Router → [Agent A, Agent B, Agent C] → 병합 결과
```

### Discussion Mode (토론)
```
User → 라운드 기반 순차 토론 → 각 에이전트 비판/보완 → 합의
```

### Consensus Mode (투표)
```
User → 전원 독립 응답 → 투표 → 다수결 채택
```

### Hive Mode (전원 동시)
```
User → 9개 에이전트 동시 응답 → Commander 통합 합성
```

### Commander Mode (계층 실행)
```
User → Management → Information → Execution → Quality → 최종 합성
```

## 에이전트 간 통신

### Event Bus (Redis Pub/Sub + Streams)
```typescript
// 20+ 이벤트 타입
"task:created" | "task:assigned" | "task:completed" | "task:failed"
"discussion:message" | "discussion:complete"
"mesh:heartbeat" | "mesh:conflict" | "mesh:delegate"
"commander:layer-start" | "commander:layer-complete"
"hive:response" | "hive:synthesis"
```

### Mesh 통신 (실시간 인식)
- 세션 하트비트: 5분 TTL
- 충돌 감지: 파일(높음), 태스크 중복(중간), 브랜치 근접(낮음)
- 직접 메시지 + 브로드캐스트

## Smart Router (자동 배정)

`/nco-conductor` 호출 시 Smart Router가:
1. 태스크 복잡도 분석 (키워드, 길이, 의존성)
2. 최적 실행 모드 선택 (solo/parallel/discussion/commander/hive)
3. 최적 에이전트 조합 배정 (점수 + 역할 매칭)
4. 실행 후 결과 반환

## 확장 설계

새 에이전트 추가 시:
1. `config/ai-providers.json`에 정의 추가
2. 타입(A/B/C) 결정
3. Commander Layer 배치 결정
4. NCO 재시작 → 자동 시딩

```json
{
  "id": "new-agent",
  "name": "New Agent",
  "type": "api",
  "role": "specialist",
  "score": 80,
  "model": "model-name",
  "capabilities": ["specific", "skills"],
  "endpoint": "http://...",
  "apiKey": "..."
}
```
