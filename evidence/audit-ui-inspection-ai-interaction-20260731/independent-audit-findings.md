# 독립 감사 소견 — org_ui-inspection / team_ui-ai-interaction-design (2026-07-31)

감사 대상 원본 작업: `task_AHyCSPQjRaQjSTZY` (팀명 `AI 상호작용 설계팀`) · 제출 actor: `claude-code`

## 1. 결과

| 항목 | 값 |
|---|---|
| 검증 runId | `vrun_29be6bc7-5bcf-475b-80bd-6878e1d6bbc6` |
| 판정 | **approved 6/6** (inspection · validation · measurement · performance · optimization · goal) |
| receiptId | `vrcpt_cbd66e19-451d-4f51-9784-073e054693b3` |
| evidenceDigest | `58540b6fd1df4d3cc3f24ce79d86bde44a26efcd3e38c98e08d40247c5e3c721` |
| 영수증 소비 | `vuse_8a696fd7-8608-4e95-935e-6231572dba0d` (2026-07-30T17:54:21.324Z) |
| 열린 반시드 루프 | **0건** — 이 팀은 `verification_loops` 행 자체가 0건이며 이번 런도 첫 제출에 통과해 새 루프를 만들지 않았다 |
| 감사 지시 | `vdir_75436518-4f07-4e24-9a3f-e538ee5a1dfc` (audit_required) → **completed** |

감사 후 oversight: total 5 / approved 5 / rejected 0 / consumedReceipts 1 /
compliantScopes 1 / failedScopes 0 / activeRemediationLoops 0 /
queuedDirectives 0 / dispatchedDirectives 0 / completedDirectives 11.

## 2. 증거의 독립성

`collector.mjs` 가 실행한 **14개 프로세스 전부 exit 0**. 생산자는 제출 actor 가 아니라
`/usr/bin/sqlite3`, `/usr/bin/curl`, `/usr/bin/shasum` 바이너리와 라이브 NCO(:6200) ·
Nova-AX(:6300) HTTP API 다. 번들 해시는 `node:crypto` 와 `shasum` 바이너리가 독립적으로
계산해 일치했다(`hashAgreement: true`, `26d74bd83790b222f43b4812a759cd11677ccb8c806f4640f0e66a6b3a71568f`).

수집된 실제 산출물: 팀 태스크 **50건**(cancelled 29 · completed 6 · failed 5 · reviewing 3 ·
running 3 · assigned 2 · timed_out 1 · queued 1), 응답 본문이 있는 산출물 **18건**을 개별
SHA-256 으로 해시(총 105,116 bytes). 대상 태스크 자체의 산출물도 별도로 해시했다
(3,253 bytes, `25a1d10847896f296d6a1d1c2aecac13c91ca9a9f0a8b9a31e3137e844c6dae0`).

대상 태스크 상태는 **두 개의 독립 소스**(NCO SQLite row, NCO HTTP `/api/tasks/:id`)가
`cancelled` 로 일치했다 — `sourcesAgreeOnStatus: true`.

제출 전 가드 2개가 스크립트에 하드 실패로 박혀 있다: (a) 제출 actor 의 열린 루프가 있으면
제출 거부, (b) 대상 태스크에 **이미 검증 런이 있으면 중복 생성 거부**. 수집 시점 대상
태스크의 기존 런은 0건이었다(`verification_runs where task_id=...` → 빈 결과). 팀 스코프에
있던 기존 4건은 모두 **다른** 태스크(`task_TP92niGodDS1v5Qj`, `task_ui_ai_audit_1/2`,
`task_wh8zk8d9NjmytbAf`)의 것이므로 이번 런은 지시가 요구한 **새 검증 실행**이다.

## 3. 원본 작업 결박

지시된 경로 `POST /api/tasks/task_AHyCSPQjRaQjSTZY/verification` 는
**409 `task_not_waiting_for_verification` (status=cancelled)** 를 반환했다
(`nco-binding-response.txt`). 원인은 감사 실패가 아니라 NCO 게이트웨이의 상태머신 가드다 —
`src/server/gateway.ts:2595` 가 `task.status !== 'reviewing'` 이면 409 를 던진다. 이 태스크는
lease(16:24:34)가 마지막 heartbeat(16:23:04) 뒤 만료돼 16:25:52 에 cancelled 로 수확됐다.

결박은 **게이트웨이가 통과 시 내부적으로 호출하는 것과 동일한 경로**
(`gateway.ts:2612-2627`, Nova-AX `POST /api/activity` action=`task_complete` + receiptId)로
수행했고(`bind-completion.mjs`), `verification_receipt_consumptions` 에 실제 row 가 생겼음을
DB 에서 직접 확인했다. description/result 필드는 NCO DB 의 실제 태스크 행에서 읽었다 —
actor 가 재작성하지 않았다.

**미해소:** NCO `tasks.status` 는 여전히 `cancelled`, `metadata.verificationStatus` 는 여전히
`pending` 이다. Nova-AX 측 감사·결박·영수증 소비는 완료됐지만 NCO 상태머신은 취소된
태스크를 되돌리지 않는다. `tasks` 테이블 직접 UPDATE 는 하지 않았다.

## 4. 미해결 결함 (공시)

1. **`org_ui-inspection` 의 `work_reports` 행이 0건** (전체 2,185건). 지시문 최우선 목표인
   "모든 회사·팀의 작업 보고 의무 수신"이 이 회사에서 여전히 미충족이다. 이 회사 네 번째
   팀 감사에서도 동일 관측 — 보고 의무 스케줄러가 이 조직을 편입하지 못하고 있다.
   이번 감사로 해소되지 않았다.
2. **팀 태스크 50건 중 cancelled 29 · failed 5 · timed_out 1 = 70%.** cancelled 다수는
   대상 태스크와 같은 lease-만료 수확으로 보이나 근본원인은 이번 범위에서 분석하지 않았다.
3. NCO 측 완료 표기와 Nova-AX 측 승인 표기가 갈라져 있다(3번 항목). 게이트웨이가
   `reviewing` 이외 상태에서 승인 영수증을 수용할 경로가 없는 한 반복된다.

## 5. 파일

| 파일 | 내용 |
|---|---|
| `collector.mjs` / `collection-summary.json` | 14개 실행 기록(exit code · duration · command hash · output hash) |
| `evidence-bundle.json` | 제출된 증거 번들 원본 (30,014 bytes) |
| `integrity-attestation.json` | node:crypto ↔ shasum 이중 해시 일치 |
| `submit.mjs` / `submission-payload.json` | 6개 기관 제출 페이로드 |
| `verification-decision.json` | 6/6 판정 원본 응답 |
| `regression-guard.json` / `ui-classification.json` | 제출 중 실제 생성·해시된 판정 산출물 |
| `nco-binding-response.txt` | NCO 409 원본 응답 |
| `bind-completion.mjs` / `consumption-request.json` / `consumption-response.json` | 결박 및 영수증 소비 |
| `oversight-after.json` | 감사 후 전체 oversight 스냅샷 |
