# Nova-AX 구현 로드맵

## Phase 1: Foundation (현재 — 완료)

> NCO 백엔드 구축 + 9개 에이전트 연결

### 완료 항목
- [x] NCO 백엔드 (TypeScript, Fastify, SQLite, Redis)
- [x] 9개 AI 에이전트 등록 및 분류 (Type A/B/C)
- [x] 4-Layer Commander 구조 구현
- [x] Smart Router (복잡도 분석 + 자동 배정)
- [x] CLI Mesh (세션 간 인식 + 충돌 감지)
- [x] Discussion Engine (토론 + Hive + Consensus)
- [x] Task Queue (BullMQ, 에이전트별 큐)
- [x] Event Bus (Redis Pub/Sub + Streams)
- [x] 보안 3중 게이트 (Sandbox, Command, Verification)
- [x] Plan Manager + Kanban Engine
- [x] Knowledge Base (학습 저장/조회)
- [x] 54+ 슬래시 커맨드

---

## Phase 2: Autonomy (다음 단계)

> 인간 개입 최소화, 자율 의사결정 강화

### 목표
- [ ] **Auto-Plan**: 프로젝트 설명만으로 전체 Plan 자동 생성
- [ ] **Auto-Execute**: Plan → 실행 → 검증 → 배포 무인 파이프라인
- [ ] **Auto-Recover**: 실패 시 자동 진단 + 대안 에이전트 배정
- [ ] **Scheduled Agents**: Cron 기반 자율 에이전트 실행 (모니터링, 유지보수)
- [ ] **Self-Delegation**: 에이전트가 자체적으로 하위 태스크 생성 + 위임

### 구현 방법
```
1. /nco-solve 확장 → 풀스택 자율 파이프라인
2. CircuitBreaker + 자동 fallback agent 매핑
3. /schedule 활용한 주기적 자율 실행
4. Commander가 sub-commander 인스턴스 생성 가능하도록
```

---

## Phase 3: Multi-Project (확장)

> 동시 다중 프로젝트 운영, 에이전트 풀 확장

### 목표
- [ ] **Project Isolation**: 프로젝트별 독립 워크스페이스 + 에이전트 풀
- [ ] **Resource Scheduler**: 에이전트 가용성 기반 자동 배분
- [ ] **Cross-Project Knowledge**: 프로젝트 간 학습 공유
- [ ] **Agent Pool Scaling**: 부하에 따라 API 에이전트 인스턴스 동적 확장
- [ ] **Priority Matrix**: 프로젝트 중요도 × 긴급도 기반 리소스 배분

### 아키텍처 변경
```
현재:  1 NCO → 9 Agents → 1 Project
목표:  1 NCO → N Agent Pools → M Projects

┌─────────────────────────────────────────┐
│            NCO Meta-Controller           │
├──────────┬──────────┬───────────────────┤
│ Pool A   │ Pool B   │ Pool C            │
│ Project X│ Project Y│ Project Z         │
│ 9 agents │ 5 agents │ 3 agents          │
└──────────┴──────────┴───────────────────┘
```

---

## Phase 4: Self-Evolution (자가 진화)

> 에이전트가 에이전트를 생성/개선

### 목표
- [ ] **Agent Factory**: 새 에이전트 자동 생성 (역할 정의 → 프롬프트 생성 → 등록)
- [ ] **Performance Tuning**: 리더보드 데이터 기반 에이전트 프롬프트/설정 자동 최적화
- [ ] **Capability Discovery**: 새로운 AI 모델 출시 시 자동 평가 + 등록
- [ ] **Prompt Evolution**: A/B 테스트로 시스템 프롬프트 지속 개선
- [ ] **Architecture Adaptation**: 워크로드 패턴 분석 → Layer 구조 자동 조정

---

## Phase 5: Revenue (수익 창출)

> AI 회사로서 외부 수익 생성

### 서비스 모델
| 서비스 | 형태 | 설명 |
|--------|------|------|
| Nova-AX API | SaaS | 멀티 에이전트 오케스트레이션 as-a-Service |
| Code-on-Demand | 마켓플레이스 | 프로젝트 단위 자율 개발 서비스 |
| AI Consulting | 자율 운영 | 기술 분석 보고서 자동 생성/판매 |
| Agent Templates | 템플릿 | 사전 구성된 에이전트 팀 패키지 |

### 자율 운영 파이프라인
```
고객 요청 접수 (API/Web)
  → Smart Router 자동 분류
  → Commander 자동 실행
  → Quality 자동 검증
  → 고객 납품 (자동)
  → 결제 처리 (자동)
  → Knowledge Base 학습
```

---

## 핵심 성공 지표 (KPI)

| Phase | KPI | 목표 |
|-------|-----|------|
| 1 | 에이전트 연결 수 | 9/9 ✅ |
| 2 | 무인 태스크 완료율 | 80%+ |
| 3 | 동시 프로젝트 수 | 5+ |
| 4 | 자동 생성 에이전트 수 | 3+ |
| 5 | 월 자율 수익 | > 운영 비용 |

## Phase 1.5: Hermes Absorption (신규 — 즉시 착수)

> Hermes Agent의 핵심 기능을 Nova-AX에 이식하여 개인 에이전트 수준의 자기 개선 능력을 조직 레벨로 확장

### 흡수 대상 (우선순위순)
- [ ] **Curator Engine** — 9개 에이전트의 스킬 자동 생성/통합/진화
- [ ] **Credential Pool** — 4가지 로드밸런싱 전략 + 자동 쿨다운/회복
- [ ] **Context Compressor** — 3단계 압축 (프루닝→보호→요약)
- [ ] **Platform Gateway** — Telegram/Discord/Slack 외부 접점
- [ ] **Dynamic Tool Registry** — 가용성 게이팅 + 동적 툴셋 할당
- [ ] **Prompt Cache Manager** — 지연 무효화 전략 (비용 30-40% 절감)
- [ ] **Multi-Backend Execution** — Docker/SSH/Modal/Cloud Run 지원

### 세부 사항 → `07-hermes-comparison-absorption.md`

---

## 즉시 실행 가능한 Next Steps

1. **Curator Engine 구현** — 스킬 자동 생성/통합 시스템 (Hermes 흡수 P1)
2. **Credential Pool 구현** — 다중 키 로드밸런싱 (Hermes 흡수 P2)
3. **`/nco-solve` 파이프라인 완성도 측정** — 현재 무인 완료율 벤치마크
4. **Telegram Gateway 프로토타입** — 외부 접수 → NCO 위임 → 결과 회신
5. **Scheduled Agent 프로토타입** — `/schedule` 기반 야간 코드 리뷰 자동화
6. **Multi-Project 격리 PoC** — worktree 기반 프로젝트별 에이전트 풀 분리
7. **Revenue API 스켈레톤** — 외부 요청 접수 → NCO 위임 → 결과 반환 엔드포인트
