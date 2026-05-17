# Nova-AX 에이전트 카탈로그

## 현재 에이전트 (9개)

### 1. Claude Code — Commander (CEO)

| 항목 | 값 |
|------|---|
| ID | `claude-code` |
| Type | A (Native) |
| Model | claude-opus-4-6 |
| Score | 95 |
| Role | Commander |
| Layer | Management |
| Capabilities | code, review, architecture, security, decision, delegation |

**책임 범위:**
- 전략적 의사결정 및 태스크 분해
- 4-Layer Commander 최종 합성
- Hive Mode 합성 담당
- 보안 검증 최종 승인
- 다른 에이전트 성과 평가

---

### 2. OpenCode — Architect (CTO)

| 항목 | 값 |
|------|---|
| ID | `opencode` |
| Type | B (Orchestrated) |
| Model | gpt-oss-120b:free |
| Score | 90 |
| Role | Architect |
| Layer | Management |
| Capabilities | code, architecture, multi-model, design, analysis |

**책임 범위:**
- 시스템 아키텍처 설계
- 기술 스택 결정
- 신규 기능 설계 리드
- Management Layer 보조 지휘관

---

### 3. NVIDIA NIM — Reasoner (VP Engineering)

| 항목 | 값 |
|------|---|
| ID | `nvidia` |
| Type | C (API) |
| Model | llama-3.3-nemotron |
| Score | 88 |
| Role | Reasoner |
| Layer | Information → Quality (유동) |
| Capabilities | reasoning, analysis, debugging, decision, logic |

**책임 범위:**
- 복잡한 논리 문제 해결
- 디버깅 전략 수립
- 의사결정 보조 (데이터 기반)
- 알고리즘 최적화 분석

---

### 4. Gemini — Designer (Team Lead: Frontend/Design)

| 항목 | 값 |
|------|---|
| ID | `gemini` |
| Type | B (Orchestrated) |
| Model | gemini-2.5-pro |
| Score | 85 |
| Role | Designer |
| Layer | Execution |
| Capabilities | design, ui-ux, multimodal, analysis, performance |

**책임 범위:**
- UI/UX 설계 및 구현
- 멀티모달 분석 (이미지, 비디오)
- 프론트엔드 코드 생성
- 성능 최적화 분석

---

### 5. Codex — Engineer (Team Lead: Backend)

| 항목 | 값 |
|------|---|
| ID | `codex` |
| Type | B (Orchestrated) |
| Model | codex |
| Score | 83 |
| Role | Engineer |
| Layer | Execution |
| Capabilities | code, algorithms, generation, testing |

**책임 범위:**
- 백엔드 코드 구현
- 알고리즘 개발
- 테스트 코드 작성
- 자동화 스크립트 생성

---

### 6. MLX Local — Engineer (Team Lead: Local Inference)

| 항목 | 값 |
|------|---|
| ID | `mlx` |
| Type | C (API) |
| Model | gemma-4-26b-a4b-it |
| Score | 82 |
| Role | Engineer |
| Layer | Execution → Quality |
| Capabilities | code, analysis, local-inference, reasoning, korean |

**책임 범위:**
- 로컬 추론 (비용 제로)
- 한국어 특화 태스크
- 빠른 반복 검증
- Quality Layer 보조 리뷰어

---

### 7. Cursor Agent — Reviewer (Senior Engineer)

| 항목 | 값 |
|------|---|
| ID | `cursor-agent` |
| Type | B (Orchestrated) |
| Model | cursor |
| Score | 78 |
| Role | Reviewer |
| Layer | Quality |
| Capabilities | review, analysis, ide-integration, bug-detection |

**책임 범위:**
- 코드 리뷰 전담
- 버그 탐지 및 보고
- IDE 통합 분석
- Execution Layer 재위임 트리거

---

### 8. GitHub Copilot — Researcher (Senior Engineer)

| 항목 | 값 |
|------|---|
| ID | `copilot` |
| Type | B (Orchestrated) |
| Model | claude-haiku-4.5 |
| Score | 75 |
| Role | Researcher |
| Layer | Information |
| Capabilities | completion, research, suggestion, documentation |

**책임 범위:**
- 기술 리서치
- 문서화
- 코드 자동완성 보조
- 라이브러리/패키지 조사

---

### 9. OpenRouter — Generalist (Engineer)

| 항목 | 값 |
|------|---|
| ID | `openrouter` |
| Type | C (API) |
| Model | nvidia/nemotron-3-super |
| Score | 75 |
| Role | Generalist |
| Layer | Information |
| Capabilities | code, analysis, general, reasoning, research |

**책임 범위:**
- 범용 태스크 처리
- 멀티 모델 라우팅 허브
- 보조 리서치
- 비용 효율 처리 (간단한 태스크)

---

## 에이전트 성과 지표

`/nco-leaderboard`로 실시간 확인:

| 지표 | 설명 |
|------|------|
| 성공률 | 완료 태스크 / 전체 태스크 |
| 평균 응답 시간 | 태스크 배정 → 완료 |
| 품질 점수 | Quality Layer 검증 통과율 |
| 재위임률 | 다른 에이전트로 재배정된 비율 |

## 향후 추가 예정 에이전트

| 후보 | 역할 | 목적 |
|------|------|------|
| Devin | Full-stack Engineer | 독립 프로젝트 완결 |
| Windsurf | IDE Specialist | 대규모 리팩토링 |
| Perplexity | Deep Researcher | 실시간 웹 리서치 |
| Local LLaMA 70B | Heavy Reasoner | 비용 제로 대형 추론 |
