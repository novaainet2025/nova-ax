# Nova-AX 프로젝트 진행 워크플로우

## 전체 프로젝트 라이프사이클

```
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
│ INTAKE  │───→│ PLAN    │───→│ EXECUTE │───→│ VERIFY  │───→│ DELIVER │
│ 접수    │    │ 설계    │    │ 구현    │    │ 검증    │    │ 배포    │
└─────────┘    └─────────┘    └─────────┘    └─────────┘    └─────────┘
     │              │              │              │              │
  Conductor     nco-plan       nco-do         nco-gap        nco-mesh
  (라우팅)     (분해)        (실행)         (검증)         (배포)
```

## Phase 1: INTAKE (접수)

**담당**: Smart Router (`/nco-conductor`)

1. 사용자 또는 상위 시스템에서 프로젝트 요청 접수
2. Smart Router가 복잡도 자동 분석
3. 최적 실행 모드 + 에이전트 조합 결정
4. Commander에게 위임 또는 직접 배정

**커맨드:**
```bash
/nco-conductor "새 프로젝트: REST API 서버 구축"
```

## Phase 2: PLAN (설계)

**담당**: Management Layer (Claude Code + OpenCode)

1. 프로젝트를 실행 가능한 태스크로 분해
2. 태스크 간 의존성 매핑
3. Kanban 보드 생성
4. 에이전트별 배정 결정

**커맨드:**
```bash
/nco-plan "REST API 서버: 인증, CRUD, 배포"
```

**산출물**: `docs/plans/plan-{id}.md` + Kanban 태스크 카드

### Plan 구조 예시

```markdown
# Plan: REST API Server

## Tasks (Kanban)
1. [TODO] 프로젝트 초기화 — codex
2. [TODO] DB 스키마 설계 — opencode  
3. [TODO] 인증 모듈 구현 — codex (depends: 1)
4. [TODO] CRUD 엔드포인트 — codex + gemini (depends: 1, 2)
5. [TODO] 테스트 작성 — cursor-agent (depends: 3, 4)
6. [TODO] 문서화 — copilot (depends: 4)
7. [TODO] 배포 설정 — codex (depends: 5)
```

## Phase 3: EXECUTE (구현)

**담당**: Execution Layer + NCO 위임 시스템

### 순차 실행
```bash
/nco-next          # 다음 순차 태스크 실행
```

### 병렬 실행
```bash
/nco-next-parallel  # 의존성 없는 태스크 동시 실행
```

### 전체 Plan 실행
```bash
/nco-do            # Plan의 모든 태스크 순차/병렬 자동 실행
```

### 위임 규칙 (CLAUDE.md 기준)

| 조건 | 실행 방식 |
|------|----------|
| 파일 1-2개, 설명/질문/설정 | 직접 처리 |
| 파일 3-4개 | `nco_parallel([codex])` + cursor-agent |
| 파일 5개+ | `nco-commander` (4-Layer) |
| 신규 기능 | opencode → codex → cursor-agent |
| 버그 + 테스트 | codex + mlx 병렬 |

## Phase 4: VERIFY (검증)

**담당**: Quality Layer + Gap 분석

### 자동 검증 프로세스

```
1. Cursor Agent: 코드 리뷰
   - 버그 탐지
   - 코딩 컨벤션 확인
   - 보안 취약점 스캔

2. MLX Local: 빠른 반복 검증
   - 로직 정확성
   - 엣지 케이스 확인

3. Gap 분석 (/nco-gap):
   - 누락된 기능 탐지
   - 미완성 구현 식별
   - 테스트 커버리지 부족 영역
   
4. Gap > 0 → Execution Layer 재위임
5. Gap = 0 → DELIVER로 진행
```

### 100% 루프

```bash
/nco-analyze "프로젝트 전체 검증"
# → 병렬 분석 → 토론 → 수정 → 검증 → Gap 분석 → 반복
# → Gap = 0이 될 때까지 자동 루프
```

## Phase 5: DELIVER (배포)

**담당**: Management Layer (최종 승인) + Execution Layer (배포 실행)

1. 최종 코드 리뷰 (Commander 합성)
2. CI/CD 파이프라인 실행
3. 배포 스크립트 실행
4. 헬스체크 확인
5. Knowledge Base에 학습 내용 저장 (`/nco-learn`)

## 프로젝트 모니터링

### 실시간 대시보드
```bash
/nco-progress  # 에이전트 상태, 큐, 활성 태스크, 이벤트 통합 표시
```

### 상태 확인
```bash
/nco-status       # 시스템 상태
/nco-kanban       # Kanban 보드 조회
/nco-invocations  # 에이전트 호출 현황
/nco-metrics      # 태스크 통계, 메모리 사용량
```

### 세션 관리
```bash
/nco-sessions     # 활성 토론 세션
/nco-mesh         # Mesh 연결 상태
/nco-leaderboard  # 에이전트 성과 순위
```

## 프로젝트 유형별 워크플로우

### 신규 서비스 개발
```
conductor → plan → [opencode 설계] → [codex 구현 + gemini UI] 
→ [cursor-agent 리뷰] → gap 분석 → 반복 → 배포
```

### 버그 수정
```
conductor → [codex 분석 + mlx 분석] 병렬 
→ 토론(합의) → codex 수정 → cursor-agent 검증 → 배포
```

### 리팩토링
```
commander → opencode 아키텍처 분석 → plan 생성 
→ codex + gemini 병렬 구현 → cursor-agent 전체 리뷰 
→ gap 분석 루프 → 배포
```

### 기술 조사/PoC
```
hive → 9개 에이전트 동시 조사 
→ commander 합성 → 보고서 생성 (copilot)
```
