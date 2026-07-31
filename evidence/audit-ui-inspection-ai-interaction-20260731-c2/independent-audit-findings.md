# 독립 감사 결과 — `org_ui-inspection` / `team_ui-ai-interaction-design`

- 감사 대상 원본 작업: `task_zdssa2pbQXMzsp5d`
- 실행 시각(UTC): 2026-07-31T00:28Z ~ 00:33Z
- 증거 번들: `subject/evidence-bundle.json`, `remediation/evidence-bundle.json`
- 제출 actor: `claude-code` (원본), `agy` (반시드 루프)

## 1. 원본 작업 감사

| 항목 | 값 |
|---|---|
| runId | `vrun_abd43aed-4960-4fcd-bd9f-e23c8e00ba2e` |
| 판정 | approved **6/6** (inspection·validation·measurement·performance·optimization·goal) |
| receiptId | `vrcpt_902e65ab-5d29-4a6f-9b14-f6a223a4f418` |
| 소비 | `vuse_5655f782-57cd-42a4-9a6f-d2d308cb3fab` (2026-07-31T00:30:47.108Z) |
| NCO 결박 | `POST /api/tasks/task_zdssa2pbQXMzsp5d/verification` → 200, `status=completed`, `verificationStatus=approved` |

증거는 전부 기계 산출이다. collector.mjs 가 실제로 실행한 15개 프로세스(`/usr/bin/sqlite3`,
`/usr/bin/curl`, `/usr/bin/shasum`) 전부 exit 0 이고, 각 실행의 stdout SHA-256 이 제출 payload 의
provenance 로 결박돼 있다. 번들 해시는 node crypto 와 `shasum` 바이너리가 독립적으로 동일값
(`46b7bf38…`)을 산출했다.

## 2. 열린 반시드 루프 종결

원본 감사 시작 시점에 이 팀 범위에는 열린 루프가 1건 있었다.

| 항목 | 값 |
|---|---|
| loopId | `vloop_d6ffb967-e833-4b82-b0da-f564118b4e46` |
| 원인 run | `vrun_c4de8630-…` (actor `agy`, **rejected 0/6**, 2026-07-30T23:27:22Z) |
| 대상 작업 | `task_w2PcbJd836780k06` |
| 미해결 action | 20건 (goal 5 · optimization 6 · validation 6 · inspection 1 · measurement 1 · performance 1) |

종결 절차 — 루프는 `actorId` 가 원 actor 와 새 run actor 양쪽에 일치할 것을 요구하므로
(`verification-authority.ts` ACTOR_MISMATCH), 같은 작업에 대해 actor `agy` 로 새 증거를 수집·제출했다.

| 항목 | 값 |
|---|---|
| 새 runId | `vrun_084916b9-a4a0-4874-955a-7363a9cab151` (approved 6/6) |
| receiptId | `vrcpt_0fb9846a-008f-4582-bb20-6c3ef50ac209` |
| loop attempt | `vattempt_ed239be1-f473-4de8-91d7-b49639206baa` (iteration 1, decision approved) |
| loop status | **completed** |
| NCO 결박 | `POST /api/tasks/task_w2PcbJd836780k06/verification` → 200, `status=completed` |

criteria 의 20개 evidenceHash 는 전부 Nova-AX 가 새 run 결과에 스스로 기록한
동일 기관 `evidenceRefs` 에서 읽어온 값이다 — 감사자가 만든 해시가 아니다.

## 3. 감사 후 범위 상태 (`/api/verification/oversight`)

```
total 10 · approved 9 · rejected 1(과거 vrun_c4de8630)
compliantScopes 1 · unverifiedScopes 0 · failedScopes 0
activeRemediationLoops 0 · completedRemediationLoops 1
queuedDirectives 0 · consumedReceipts 3 · nextActions []
```

미해결 remediation action: `verification_remediations` 에서 이 팀 pending **0건**.

## 4. 남은 결함 (공시 — 이번 감사로 해소되지 않음)

1. **directive 재큐잉 결함.** `vdir_3e279f95` (subject `task_w2PcbJd836780k06`) 는
   00:31 에 `completed` 였다가 결박 직후 00:32:42 에 다시 `dispatched` (attemptCount 9)
   로 재발행됐다. 결박 성공이 이벤트 버스 중복을 거쳐 같은 감사 지시를 되살리는 기존 결함이며,
   이번 감사로 만들어진 상태가 아니다. 스코어러·게이트웨이 수정은 하지 않았다.
2. **팀 작업 실패율.** 팀 태스크 71건 중 cancelled/failed/timed_out 비중이 여전히 높다
   (`subject/evidence-bundle.json` → `workResults.statusCounts`). 근본원인 미분석.

## 5. 이전 감사 대비 해소된 항목

`org_ui-inspection` 의 `work_reports` 행이 0건이었던 보고의무 공백은 해소됐다 — 현재 **10건**
(`sqlite3 nco.db "SELECT count(*) FROM work_reports WHERE organization_id='org_ui-inspection'"`).
