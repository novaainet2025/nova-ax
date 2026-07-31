# Nova-AX 정기 감사 산출물 — team_gov-command-collaboration

- subjectTaskId: `task_RvTZYBC8A1BpvdHF`
- companyId: `org_nco-command`
- teamId: `team_gov-command-collaboration`
- actorId: `cursor-agent`
- workReportId: `wr_DsXYzTbYKQ7xLS9z`
- directiveId: `vdir_d3c2084a-1761-4898-8abe-749b11671a6b`
- auditTaskId: `task_tSTzSl5zvEyT6nIg`
- observedAt: 2026-07-31T04:37:09.316Z
- evidenceDir: `/Users/nova-ai/project/nova-ax/evidence/org_nco-command/team_gov-command-collaboration/2026-07-31/task_RvTZYBC8A1BpvdHF`

## T1 machine snapshot (SQLite)

- NCO DB: `/Users/nova-ai/project/nco/db/nco.db`
- completed tasks (7d): **18** (baseline 17)
- total tasks (7d): 21
- task status counts: [{"status":"completed","count":18},{"status":"failed","count":1},{"status":"reviewing","count":1},{"status":"running","count":1}]
- work_report status counts (7d): [{"status":"missed","count":1},{"status":"submitted","count":9}]
- open remediation loops: **0**
- subject status: `reviewing`, response_bytes=290
- subject response sha256: `39244cc1173e838d1dcbccb64094c2e5c5e79cc0799dd79f4686b3b772d9a542`
- work_report row: {"id":"wr_DsXYzTbYKQ7xLS9z","status":"missed","submitted_at":null,"lateness_minutes":0,"body_bytes":0,"source_task_id":"task_RvTZYBC8A1BpvdHF","report_date":"2026-07-31","report_slot":"am","was_missed":null}
- failed tasks (7d): [{"id":"task_dMSuEP_C3fEsa8Ic","status":"failed","assigned_to":"claude-code","error_head":"orphaned: server restart (poison — requeued 2x)","created_at":"2026-07-30 23:44:30"}]

## Independent probes

- curl-ax-health: exit=0, durationMs=38, outputHash=`796c7c039329050d21c803b782ca9ccfa055b268c4fe28c73c533afbd3b8ee3f`
- curl-nco-subject: exit=0, durationMs=11, outputHash=`8cadbc4a86e3cae315efb8594914d156008fc3681903ec26e8f06c813bd8961f`
- curl-ax-oversight: exit=0, durationMs=13, outputHash=`e8ca960708a033a6a8778c771e2de68e67a31b527e93daa6e48ac36fa85633b4`
- curl-ax-loops: exit=0, durationMs=13, outputHash=`4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945`
- curl-nco-work-reports: exit=0, durationMs=18, outputHash=`6896f50222495b8b7862923e10e6c8b1f90a5d742d2f2976071b15dccb9f22d6`
- sqlite-task-counts: exit=0, durationMs=17, outputHash=`057f37002e015c7000ab10da9e0ec6aa0231e418bc8c25b11a5313b1f613fd41`
- sqlite-work-reports: exit=0, durationMs=23, outputHash=`f381698a4a68406332a6a89953ba2afac7ad7eb8a99c15956c38f46ad5f8a2bf`
- sqlite-subject-wr: exit=0, durationMs=21, outputHash=`43ca97ec7888d380e447ca7314860ebcb6fb9af0a2f2ddafab349b3c552c23fc`

## Performance evidence

- command: `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest run --configLoader runner --no-cache tests/response-quality.test.ts`
- exitCode: 0
- durationMs: 5622
- Test Files: 1/1
- Tests: 18/18
- outputHash: `4ceac81fd6f804eab4799e369f722a351ab7693216e94c816004346b4f303aa3`

## UI classification

- required: false
- reason: Audit artifact is Markdown + JSON machine evidence for a collaboration mesh work-report audit; no browser UI surface was produced or modified.

## Notes (honest)

- work_reports.body_md for `wr_DsXYzTbYKQ7xLS9z` is empty and status=`missed` (scheduler miss).
- Subject task.response holds the Korean AM work-report body (290 bytes) used as primary content evidence.
- One 7d failed task exists (`task_dMSuEP_C3fEsa8Ic`, orphaned poison) with **no** open remediation loop in oversight.

## Subject work-report excerpt (first 800 chars)

```
# 2026-07-31 Collaboration Mesh and Protocol 팀 업무 보고서

## 1. 오늘 수행한 핵심 업무
- 최근 7일 간 전체 17건의 작업이 완료되었으며, 완료율 100.0%를 달성했습니다. (전체=17, 완료=17, 실패=0, 진행=0).
- 9건의 작업 보고서가 제출되었습니다.

## 2. 진행 중 이슈와 다음 액션
- 이슈: 확인된 진행 중 이슈 없음 (데이터에 기재된 실패/진행 중 작업 0건).
- 다음 액션: 작업 완료율 100% 유지 및 보고서 제출 프로세스 지속 모니터링.
```

## machineSnapshotHash

`7633c0159a5d4e3632923c1f0ac7b037c9c7bf4261521f23f07c20ce1aabfb74`
