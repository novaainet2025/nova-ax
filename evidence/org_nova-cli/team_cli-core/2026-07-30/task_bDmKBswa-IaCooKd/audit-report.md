# 정기 감사 보고 — org_nova-cli / team_cli-core

- 감사 대상 원본 작업: `task_bDmKBswa-IaCooKd`
- 제출 actor: `agy` (NCO assignee와 동일 — 브리지 replay의 subject mismatch 회피 목적)
- 관측 시각(UTC): `2026-07-30T16:07:17Z` ~ `2026-07-30T16:09:12Z`
- 증거 경로: `evidence/org_nova-cli/team_cli-core/2026-07-30/task_bDmKBswa-IaCooKd/`

## 1. 검증 실행 결과

| 항목 | 값 |
|---|---|
| 검증 runId | `vrun_95208ffe-1576-43c1-bd70-227e1eed9618` |
| 판정 | **approved 6/6** |
| receiptId | `vrcpt_c9719205-ccbe-4a93-b0e4-65e52b33e968` |
| 반려 run | 0건 |

| 기관 | 판정 | failures |
|---|---|---|
| inspection (검사) | passed | [] |
| validation (검증) | passed | [] |
| measurement (실측) | passed | [] |
| performance (성능) | passed | [] |
| optimization (최적화) | passed | [] |
| goal (목표달성) | passed | [] |

사전 dry-run(in-memory 권위 인스턴스, `dry-run-result.json`)에서 6/6을 확인한 뒤에만
라이브 제출했다. 라이브 반려 0건 — 새 remediation loop를 만들지 않았다.

## 2. 완료 결박

| 단계 | 증거 |
|---|---|
| NCO POST `/api/tasks/.../verification` | HTTP 200 · `{"ok":true,"status":"completed","verificationStatus":"approved"}` |
| 영수증 소비 | `vuse_24533dd9-33d2-41fa-869b-6c963f5c77a5`, eventId `nco-audit-approved:task_bDmKBswa-IaCooKd:1785427752211`, 소비 1회 |
| 권위 이벤트 | `completion_accepted` (actor `agy`, run/receipt 일치) @ 16:09:12.217Z |
| NCO tasks.status | `completed`, completed_at `2026-07-30 16:09:12` |
| 단일사용 강제 | replay POST → **409** `task_not_waiting_for_verification` |
| 영수증 서명 | 라이브 서버 secret으로 HMAC 재계산 일치 (`receiptSignatureValid: true`) |

16:09:12.257~.258의 `completion_rejected` 2건은 **동일 eventId
`b6b974a2-…`의 브리지 중복 replay**이며 사유는 `verification receipt has already been
consumed`다. 즉 단일사용 게이트가 정상 작동한 증거이지 실패가 아니다.
직후의 `completion_audit_queued`는 다음 감사 사이클 생성으로 정상이다.

## 3. 반시드 루프

`org_nova-cli` / `team_cli-core` 범위의 열린 루프 **0건**.
기존 루프 `vloop_b59ed40f-df4d-4767-bfee-1a8228324b56`는 `completed`이며 종결 attempt
`vattempt_908be2b4-…`가 `decision=approved`로 `latest_run_id`와 일치한다.

## 4. 제출한 독립 기계 증거

자가보고·작업일지·LLM 주장·자체 점수는 승인 근거로 사용하지 않았다.

- **작업 보고 의무**(NCO SQLite 읽기전용): 2026-07-30 기준 184건 중 submitted 182 ·
  waived 2 · late 0 · **미수신 0**. 기준일 2026-07-29 미수신 2건 → 2건 감소.
  `org_nova-cli` 회사 범위 의무 미수신 0건.
- **팀 헌장 표면 실측**(라이브 프로토콜 probe): NCO REST `/health` 200 · `/api/agents` 200 ·
  `/api/tasks` 200 · Nova-AX REST 200 · **NCO WebSocket 6201 `HTTP/1.1 101 Switching
  Protocols`** (Sec-WebSocket-Accept RFC6455 재계산 일치) · 프로바이더 핫스왑 풀 7개
  (agentsOnline 7, `/api/agents` 등록 7) · config 파일 3종 파싱 성공.
- **테스트 실행**: `npm run test:verification` exit 0, 22/22 pass.
- **DB 무결성**: NCO·Nova-AX `PRAGMA quick_check` = `ok`.
- **회귀 가드**: 11개 assertion 전부 true (`regression-guard.json`).

## 5. 남은 실패 / 범위 밖 미해결

감사 범위(`team_cli-core`) 내 실패는 없다. 다만 **같은 회사의 다른 범위**에
열린 반시드 루프 4건이 남아 있으며 이번 감사로 해소되지 않았다:

| loop | team | status |
|---|---|---|
| `vloop_e5783379-…` | company-scope | action_required 1/5 |
| `vloop_1bf7fffc-…` | team_cli-assurance-2026 | action_required 1/5 |
| `vloop_898eeda0-…` | team_cli-experience-2026 | action_required 1/5 |
| `vloop_772a2c75-…` | team_cli-experience-2026 | action_required 1/5 |

전체 fleet 열린 루프는 10건이다. 각각 별도 범위의 감사 지시가 필요하다.

## 6. 선행 상태에 대한 정정

원본 작업의 기존 응답은 `done: 6/6 approval confirmed`로 보고했으나, 그 근거인
`vrun_09f986af-…`는 **다른 task_id**(`nova-cli-readiness-audit-20260730-team_cli-core`)의
실행이고 인용된 영수증 `vrcpt_b4b28251-…`은 **미소비** 상태였다. 제출 시점에
`task_bDmKBswa-IaCooKd`에 대한 run·receipt는 **각각 0건**이었다. 본 감사는 그 자리를
새 실행으로 채운 것이다.
