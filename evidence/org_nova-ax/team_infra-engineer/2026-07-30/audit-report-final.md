# Nova-AX 반시드 교정 최종 감사 보고

## 범위

- 회사: `org_nova-ax`
- 팀: `team_infra-engineer`
- 검증 작업: `task_BGQMsOcF_Oc5pVw1`
- 반시드 루프: `vloop_23f3cb50-a908-4993-9281-3174ca28a77a`
- 반복: `1`
- 실행 주체: `cursor-agent`

## 최종 판정

- 새 검증 runId: `vrun_e750830a-1694-4362-9c49-5cb6f5539e32`
- 기관 판정: `6/6 approved`
- receiptId: `vrcpt_ce679c36-d875-4585-9f25-8f73d2f7628f`
- 반시드 loop 상태: `completed`
- loop attempt: `vattempt_3f80935f-ad41-48c6-add1-d548bf8ccc01`
- attempt 판정: iteration `1`, `approved`
- 완료 이벤트: `1b490e39-467d-493e-a827-8e7ff034e690`
- 완료 결박: `completion_accepted`
- receipt 소비: `vuse_a2c72e1b-1838-434c-93d6-cd43339a2b20`

## 기관별 판정

| 기관 | 판정 | 증거 참조 |
|---|---|---|
| 검사기관 (`inspection`) | approved | `1e20c0e6d5f27c761c2058d52b63f9cc58656ac2bee15ac72973c87e8afe0370` |
| 검증기관 (`validation`) | approved | `1e20c0e6d5f27c761c2058d52b63f9cc58656ac2bee15ac72973c87e8afe0370` |
| 실측기관 (`measurement`) | approved | `d7b3c727a346420b60a2fc06b81c2cd5c326974240dfd8ccb8753ad16794f090` |
| 성능테스트기관 (`performance`) | approved | `2244d620c55cb878cb76f6cd33f85f6bc3bf4b33f3dd913d73e1b7dfd0440f7e` |
| 최적화기관 (`optimization`) | approved | `395c996fdcb798a4d3288d53ee8c0be79daa190d8596bb2054f6640f03c51661` |
| 목표달성 체크기관 (`goal`) | approved | `1e20c0e6d5f27c761c2058d52b63f9cc58656ac2bee15ac72973c87e8afe0370`, `d7b3c727a346420b60a2fc06b81c2cd5c326974240dfd8ccb8753ad16794f090`, `4ea5373520ac47dcf10fb6ef65acda92b55a58f41e0fb4035310578bc5fc99fc` |

## validation 교정 증거

- 직접 관찰 산출물 SHA-256: `1e20c0e6d5f27c761c2058d52b63f9cc58656ac2bee15ac72973c87e8afe0370`
- 독립 무결성 증명 provenance SHA-256: `9a2bb636fad56ea78ce2183709f4afbab5fda2adf6529e586fbc48ee3fc3b8cc`
- UI 비대상 분류 사유: `infra configuration audit artifact; no interactive UI surface`
- UI 분류 provenance SHA-256: `5f0454349ede4589e6bf621fa17b2de639130a8621be832269bb88db0890c2bf`
- 새 validation 판정 증거 참조: `1e20c0e6d5f27c761c2058d52b63f9cc58656ac2bee15ac72973c87e8afe0370`

## 실패 이력과 해소

이전 run `vrun_527f7eb2-c86f-4d6a-8676-d5574faa15bb`은 validation에서 다음 두 사유로 5/6 반려됐다.

1. `UI inspection classification reason is required`
2. `UI inspection classification: provenance is required`

두 action은 새 run의 validation `passed=true` 판정으로 `resolved`가 되었고, iteration 1 attempt가 `approved`로 기록되면서 loop가 `completed`로 전이됐다.

승인 run 직후 loop 완료 전에 시도한 완료 이벤트 `3a0543e3-e17a-4d96-bba0-775d2b3d27cd`는 `409`로 거부됐다. loop 완료 후 이벤트 `1b490e39-467d-493e-a827-8e7ff034e690`이 수락되어 receipt가 1회 소비됐다. 이후 동일 receipt 재사용 시도 `35c2e226-d6ad-464a-a437-162e469b06ef`는 `verification receipt has already been consumed`으로 거부됐다. 이는 열린 실패가 아니라 1회용 영수증 재사용 차단 기록이다.

## 남은 실패

- 이 task/company/team/loop 범위의 열린 실패: 없음
- 전사 전체 회사·팀 범위의 6/6 완료 여부: 이 범위별 감사 보고의 판정 대상이 아니므로 별도 전사 oversight 검증이 필요함

## 기계 증거 경로

- 권위 SQLite: `/Users/nova-ai/project/nova-ax/db/nova-ax.db`
- 직접 관찰 산출물: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_infra-engineer/2026-07-30/audit-artifact.json`
- 최종 제출 묶음: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_infra-engineer/2026-07-30/submission-final.json`
- 증거 인덱스: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_infra-engineer/2026-07-30/evidence-index.json`
- 성능 검증 로그: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_infra-engineer/2026-07-30/verification-suite.log`

## 증거 등급

`[Evidence Tier 1]` SQLite 원본 행, 실제 파일 내용, 실제 파일 SHA-256을 직접 확인했다.
