# Nova-AX 구현 계획 (Implementation Plan)

> 실행 가능한 태스크 단위 분해 + 에이전트 배정 + 완료 기준

---

## Sprint 1: Foundation (즉시 착수)

### Task 1.1: 프로젝트 초기화
- **에이전트**: codex
- **작업**: package.json, tsconfig, 디렉토리 구조 생성
- **완료 기준**: `npm run build` 성공
- **예상**: 1 세션

### Task 1.2: NCO Client 라이브러리
- **에이전트**: codex
- **작업**: NCO REST API를 래핑하는 TypeScript 클라이언트
- **완료 기준**: `nco.commander()`, `nco.hive()`, `nco.task()` 호출 가능
- **의존성**: Task 1.1

### Task 1.3: 에이전트 레지스트리 (확장판)
- **에이전트**: opencode → codex
- **작업**: 기존 9개 + 신규 역할 에이전트 동적 등록 시스템
- **완료 기준**: YAML로 에이전트 정의 → 런타임 로드
- **의존성**: Task 1.1

### Task 1.4: 대시보드 서버 (Fastify)
- **에이전트**: codex + gemini
- **작업**: 대시보드 API + SSE 실시간 스트림 + 정적 파일 서빙
- **완료 기준**: `localhost:6300` 접속 가능
- **의존성**: Task 1.1, 1.2

---

## Sprint 2: Dashboard (핵심 UI)

### Task 2.1: 대시보드 프론트엔드
- **에이전트**: gemini
- **작업**: 단일 HTML + Tailwind + Alpine.js (빌드 불필요)
- **완료 기준**: 실시간 태스크/에이전트 상태 표시
- **의존성**: Task 1.4

### Task 2.2: 업무 보고 뷰
- **에이전트**: gemini
- **작업**: 진행 중 작업, 사용 에이전트, 해결 방법, 결과 타임라인
- **완료 기준**: 시간순 활동 로그 + 필터링
- **의존성**: Task 2.1

### Task 2.3: 에이전트 상태 패널
- **에이전트**: gemini + codex
- **작업**: 각 에이전트 활성/대기/실패 상태, 현재 작업, 성과 지표
- **완료 기준**: 실시간 heartbeat 표시
- **의존성**: Task 2.1

### Task 2.4: Plan/Kanban 시각화
- **에이전트**: gemini
- **작업**: 칸반 보드 UI (드래그 불필요, 상태 표시)
- **완료 기준**: BACKLOG→TODO→IN_PROGRESS→REVIEW→DONE 시각화
- **의존성**: Task 2.1

---

## Sprint 3: Agent System (확장 에이전트)

### Task 3.1: CEO Agent (전략 지휘관)
- **에이전트**: opencode
- **작업**: 프로젝트 수준 의사결정, OKR 추적, 에이전트 성과 관리
- **완료 기준**: `/ax-ceo "분기 전략"` 실행 가능

### Task 3.2: Research Agent (리서치 전문)
- **에이전트**: opencode → codex
- **작업**: 웹 검색, 논문, GitHub 트렌드, 최신 스펙 자동 수집
- **완료 기준**: `/ax-research "LLM 최신 동향"` → 구조화된 보고서

### Task 3.3: Analyst Agent (분석 전문)
- **에이전트**: codex
- **작업**: 코드 분석, 성능 프로파일링, 의존성 분석, 보안 감사
- **완료 기준**: `/ax-analyze "프로젝트 건강도"` → 지표 보고서

### Task 3.4: Dev Agent (개발 전문)
- **에이전트**: codex
- **작업**: 코드 생성, TDD, 리팩토링, 모듈 구현
- **완료 기준**: Plan 태스크 자동 수행

### Task 3.5: Design Agent (디자인 전문)
- **에이전트**: gemini
- **작업**: UI/UX 설계, 와이어프레임, 컴포넌트 디자인 시스템
- **완료 기준**: `/ax-design "대시보드 개선"` → UI 코드

### Task 3.6: Git Agent (형상 관리)
- **에이전트**: codex
- **작업**: 브랜치 전략, PR 자동 생성, 충돌 해결, 릴리스 관리
- **완료 기준**: `/ax-git "릴리스 준비"` → 자동 태깅/PR

### Task 3.7: Discussion Agent (토론 조정)
- **에이전트**: opencode
- **작업**: 멀티 에이전트 토론 조율, 합의 도출, 의사록 생성
- **완료 기준**: `/ax-discuss "아키텍처 결정"` → 합의문

### Task 3.8: Collaboration Agent (협업 관리)
- **에이전트**: codex
- **작업**: 에이전트 간 의존성 조율, 충돌 방지, 워크로드 분배
- **완료 기준**: 자동 병렬/순차 결정

### Task 3.9: Domain Expert Factory (동적 생성)
- **에이전트**: opencode → codex
- **작업**: 도메인 키워드 분석 → 전문 에이전트 자동 생성 (프롬���트 + 도구셋)
- **완료 기준**: `/ax-expert "블록체인"` → 전문 에이전트 즉시 생성

### Task 3.10: Docs Agent (문서/스펙 관리)
- **에이전트**: codex + copilot
- **작업**: 최신 문서 크롤링, 스펙 변경 감지, 자동 적용, API 문서 리뷰
- **완료 기준**: `/ax-docs "React 19 변경사항"` → 스펙 diff + 적용 가이드

---

## Sprint 4: Intelligence (핵심 엔진)

### Task 4.1: Curator Engine
- **에이전트**: opencode → codex → cursor-agent
- **작업**: 스킬 자동 생성/통합/진화 (Hermes 흡수)
- **완료 기준**: 비활성 시 자동 tick, 스킬 클러스터링

### Task 4.2: Credential Pool
- **에이전트**: codex
- **작업**: 다중 키 로드���런싱 4전략
- **완료 기준**: 429 에러 시 자동 교체

### Task 4.3: Flow Engine
- **에이전트**: opencode → codex
- **작업**: CrewAI 패턴 (listen, router, and_, or_)
- **완료 기준**: 이벤트 기반 태스크 체이닝 동작

### Task 4.4: Durable Executor
- **에이전트**: opencode → codex
- **작업**: LangGraph 패턴 (checkpoint, resume)
- **완료 기준**: 태스크 실패 → 재개 성공

### Task 4.5: MCP Client/Server
- **에이전트**: codex
- **작업**: MCP 프로토콜 구현 (stdio/SSE)
- **완료 기준**: 외부 MCP 서버 연결 + NCO를 MCP로 노출

---

## Sprint 5: External (외부 연결)

### Task 5.1: Telegram Gateway
- **에이전트**: codex
- **작업**: Telegram Bot → Nova-AX 태스크 접수 → 결과 회신
- **완료 기준**: 메시지 보내면 자동 실행 + 답변

### Task 5.2: RAG Engine
- **에이전트**: codex + mlx
- **작업**: 문서 인제스트 + MLX 임베딩 + 벡터 검색
- **완료 기준**: `/ax-rag "쿼리"` → 관련 문서 반환

### Task 5.3: Revenue API
- **에이전트**: codex
- **작업**: 외부 요청 → Nova-AX 실행 → 결과 반환 엔드포인트
- **완료 기준**: API 키 인증 + 과금 기록

---

## 실행 순서 (의존성 그래프)

```
Sprint 1 (기반)
  1.1 ──→ 1.2 ──→ 1.4 ──→ Sprint 2
  1.1 ──→ 1.3 ──→ Sprint 3

Sprint 2 (대시보드)
  1.4 ──→ 2.1 ──→ 2.2
                ──→ 2.3
                ──→ 2.4

Sprint 3 (에이전트) — 병렬 가능
  1.3 ──→ [3.1~3.10 병렬]

Sprint 4 (엔진)
  1.2 + 1.3 ──→ [4.1~4.5]

Sprint 5 (외부)
  Sprint 2 + 4 ──→ [5.1~5.3]
```
