# 독립 감사 소견서 — `org_ui-inspection` / `team_ui-function-design`

- 감사 일자: 2026-07-31 (UTC 2026-07-30T17:03Z)
- 실행 주체(actorId): `claude-code`
- 대상 완료 이벤트: `task_ZQZd5PBRnwCKO1uJ`
- 증거 번들: `evidence-bundle.json` (sha256 `4335c477…d217`)

## 1. 판정

| 항목 | 결과 |
|---|---|
| 새 검증 실행 | `vrun_50bb834d-3ac1-4197-b0bf-aa815f5f0016` — **approved 6/6** |
| 영수증 | `vrcpt_ca267dee-d54d-47fe-84e5-c26515e9c44a` |
| 완료 이벤트 결박 | activity `b4bf5e34-932f-4a4c-973a-a137ee5ed15e`, 소비기록 `vuse_bb246ed8-6687-4c43-a42d-1b7f50e76640` |
| 열린 반시드 루프 | 0건 (기존 `vloop_ccc47b3e` = `completed`) |

기관별 판정: inspection / validation / measurement / performance / optimization / goal 전부 `passed`.
(`verification-decision.json` 원문 보관)

## 2. 증거 독립성

제출 actor 는 어떤 증거도 스스로 생성하지 않았다. 모든 수치는
`collector.mjs` 가 실행한 실제 프로세스 출력에서 나왔으며, 각 실행의
종료코드·소요시간·출력 sha256 이 `collection-summary.json` 에 기록돼 있다.

- 독립 producer: `sqlite3-cli`, `curl-http-probe`, `shasum-256`,
  `nova-ax-oversight-api`, `node-crypto-hasher`, `artifact-content-classifier`
- 실행 10건 전부 exit 0
- 산출물 해시 이중 확인: node `crypto` 와 `/usr/bin/shasum` 결과 일치
  (`integrity-attestation.json` → `agree: true`)

## 3. 수집된 팀 실제 작업 결과

`team_ui-function-design` 태스크 **33건**을 NCO DB 에서 직접 수집했다.

| status | 건수 |
|---|---|
| cancelled | 17 |
| failed | 7 |
| completed | 3 |
| queued | 3 |
| timed_out | 2 |
| reviewing | 1 |

실제 응답 본문이 있는 산출물 **10건**, 합계 **16,745 바이트**를 개별 sha256
으로 고정했다. 완료율은 낮고 취소·실패가 24/33 이다 — 이 감사는 팀의 성과를
승인한 것이 아니라, 팀 범위의 실제 작업 결과가 기계 증거로 수집·고정되었음을
승인한 것이다.

## 4. 미해결 결함 (공시)

1. **작업 보고 의무 미수신** — `org_ui-inspection` 의 `work_reports` 행이
   **0건**이다(전체 조직 합계 2,185건). 보고 의무 스케줄러가 이 신규 조직을
   편입하지 못했다. 지시문 최우선 목표인 "모든 회사·팀의 작업 보고 의무 수신"이
   이 회사에서 구조적으로 미충족이며, 이번 감사로 해소되지 않았다.
   선행 관측과 일치: `team_ui-ax-design` 감사에서도 동일 결함이 기록됐다.
2. **팀 태스크 실패·취소 24/33** — 근본원인 분석은 이 감사 범위 밖이다.
3. **후속 completion-audit 자동 생성** — 결박 16초 뒤
   `vdir_56de87e3-cb3c-4a59-8f9b-143612425384` (`type=audit_required`,
   `subject_task_id=task_ZQZd5PBRnwCKO1uJ`) 가 생성돼 NCO 태스크
   `task_VLE9phpV1sonFzqy` 로 dispatch 됐다. 이번 주기의 실패가 아니라
   완료 이벤트에 대한 다음 단계 감사다.

## 5. 음성 대조 (negative control)

동일 영수증 재사용을 시도했다 → HTTP **409**,
`verification_rejected: verification receipt has already been consumed`.
영수증이 실제로 1회 소비되었음을 반증 방향으로 확인했다.

## 6. 재실행 방지

이 범위는 감사 완료 상태다. 동일 지시가 재접수되면 먼저
`GET /api/verification/oversight?companyId=org_ui-inspection&teamId=team_ui-function-design`
로 `approved≥3 · compliantScopes=1 · activeRemediationLoops=0` 을 확인하고,
맞으면 재제출하지 말 것. 소비된 영수증은 재사용 시 409 다.
