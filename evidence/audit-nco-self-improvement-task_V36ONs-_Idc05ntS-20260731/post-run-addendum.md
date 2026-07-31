# 사후 정정 (post-run addendum)

이 파일은 **제출 번들 밖**이다. `audit-report.md`는 `vrun_25544c79-6be6-429d-808c-a9669efe7898`
제출 시점에 sha256 `6402a9a0955f36662a394ac64285a57ce8c429c2ddc6198faa64282bc252d7e5`로 고정됐으므로
수정하지 않는다. 제출 이후 관측된 상태 변화와 그로 인해 반박된 서술만 여기에 기록한다.

## 1. F1이 결박에 의해 해소됐다 — audit-report.md §5의 예측은 틀렸다

`audit-report.md` §5는 다음과 같이 서술했다:

> 원본 작업의 완료 결박은 NCO `tasks` 행을 `completed`로 만들 뿐 `work_reports` 수신 행을
> 채우지 않는다. 파일 → 원장 수신 경로에 대한 별도 조치가 필요하다.

**이 예측은 관측으로 반박됐다.** NCO 결박(`2026-07-31T00:35:35Z`) 직후 재조회 결과:

| 필드 | 감사 시점 (00:31Z) | 결박 후 (00:35:35Z) |
|---|---|---|
| `status` | `pending` | `submitted` |
| `submitted_at` | NULL | `2026-07-31T00:35:35.000Z` |
| `length(body_md)` | NULL | 1149 |

`POST /api/tasks/:id/verification` 경로가 `work_reports` 수신까지 함께 처리한다.
따라서 **F1의 근본 원인은 수신 파이프라인 결함이 아니라, 감사 시점에 원본 작업이 아직
`reviewing` 상태로 결박 대기 중이었다는 것**이다.

F1의 감사 시점 관측(`pending` · `body_md` NULL) 자체는 정확했고, 6/6 승인의 근거가 된 47개
단언과 KPI에는 영향이 없다(A26은 관측 당시 상태를 그대로 반박 판정했다). 틀린 것은 원인 귀속과
"별도 조치 필요"라는 처방이다.

## 2. 새로 관측된 사실 — 원장에 저장되는 본문은 산출물이 아니라 작업 응답이다

`work_reports.body_md`(1,149바이트)는 `tasks.response`와 **바이트 단위로 동일**하다
(Python `==` 비교로 확인). 실제 산출물
`REPORTS/2026-07-31-자가개선팀-오전.md`는 **12,243바이트**다.

즉 업무보고 원장은 보고서 본문이 아니라 **작업 에이전트의 응답 요약**을 보관한다. 원장만
조회하는 상위 감사·집계는 산출물 원문을 볼 수 없고, 산출물은 여전히 git untracked 파일로만
존재한다(F3). 이 조합은 다음 사이클의 조사 대상으로 남긴다.

## 3. 결박 직후 브리지 재전송 (정상)

`completion_accepted`(actor `nova-ax-self-improvement-auditor`, 00:35:35.432Z) 0.17초 뒤,
NCO→AX 브리지가 동일 완료를 assignee `claude-code`로 재전송해
`verification receipt subject mismatch`로 2건 반려됐다. 이 반려는 기존 스코프 지시
`vdir_5b2c0b52`(2026-07-30T23:51:27Z 생성, 이번 감사 이전부터 존재)의 `attempt_count`를
1→2로 올렸다. **신규 루프·신규 지시는 생성되지 않았다**(`verification_loops` 0건).
알려진 정상 중복 replay 패턴이다.

## 검증 방법

```
sqlite3 /Users/nova-ai/project/nco/db/nco.db \
  "select status,submitted_at,length(body_md) from work_reports
    where source_task_id='task_V36ONs-_Idc05ntS';"
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db \
  "select event_type,actor_id,details_json from verification_audit
    where task_id='task_V36ONs-_Idc05ntS' order by created_at;"
```
