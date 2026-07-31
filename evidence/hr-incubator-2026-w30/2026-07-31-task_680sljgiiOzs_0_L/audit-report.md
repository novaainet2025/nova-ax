# Nova-AX 정기 감사 산출물 — team_hr-incubator-2026-w30

- subjectTaskId: `task_680sljgiiOzs_0_L`
- companyId: `org_knowledge-diet`
- teamId: `team_hr-incubator-2026-w30`
- actorId: `cursor-agent`
- workReportId: `wr_4tZJ0ru7yPsdjYwk`
- directiveId: `vdir_7a21c32d-0f26-4b6e-9a5d-bb016a211f27`
- observedAt: 2026-07-31T04:37:32.521Z
- evidenceDir: `/Users/nova-ai/project/nova-ax/evidence/hr-incubator-2026-w30/2026-07-31-task_680sljgiiOzs_0_L`

## T1 machine snapshot (SQLite)

- NCO DB: `/Users/nova-ai/project/nco/db/nco.db`
- completed tasks (7d): **20** (baseline 20)
- total tasks (7d): 25
- task status counts: [{"status":"cancelled","count":1},{"status":"completed","count":20},{"status":"failed","count":2},{"status":"reviewing","count":1},{"status":"running","count":1}]
- work_report status counts (7d): [{"status":"late","count":1},{"status":"missed","count":3},{"status":"submitted","count":11}]
- open remediation loops: **0**
- subject status: `reviewing`, response_bytes=267
- subject response sha256: `156e4d0fda97b9f15573fae2094aa3656a8336024432deb2f55e06664c3e6de6`
- work_report row: {"id":"wr_4tZJ0ru7yPsdjYwk","status":"submitted","submitted_at":"2026-07-31T04:35:50.907Z","lateness_minutes":126,"body_bytes":267,"source_task_id":"task_680sljgiiOzs_0_L","report_date":"2026-07-31","report_slot":"am","was_missed":1}

## Independent probes

- curl-ax-health: exit=0, durationMs=32, outputHash=`2e4bf7dea27a4ef51dda84e77fea8b8ee6b3faaa4606e6a31f8c8469423599c7`
- curl-nco-subject: exit=0, durationMs=30, outputHash=`4517a5f9879af91bd4a7b2aa0e7406ae7464adad3d2380bc838ab220a30d6a50`
- curl-ax-oversight: exit=0, durationMs=123, outputHash=`9edea086ef591f3b34bd17897c4c2df78ef2b1bb77ec8c827368876a25e75988`
- curl-ax-loops: exit=0, durationMs=11, outputHash=`6aea185cdb76680f7282c1872141d434d0aa87354205bfb46677261ec8b23e8b`
- curl-nco-work-reports: exit=0, durationMs=11, outputHash=`3637603786a317d8b2187dc6926fd28b864e151ce71e16eeabc49b386f07c3a7`
- sqlite-task-counts: exit=0, durationMs=9, outputHash=`2872844e12c9e1c3358dde12d2d62cc04b83f2643e695e78fe468a4cd3a6d4de`
- sqlite-work-reports: exit=0, durationMs=9, outputHash=`53ecc49d0e90cdc7f7ecfc71af6f2d3995fb4a668459d7aa0528df1414758f8f`
- sqlite-subject-wr: exit=0, durationMs=7, outputHash=`edacd835c131d5a08aea51b3ce22f2df3f39d66669fd5af059e61d51210ad6dc`

## Performance evidence

- command: `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest run --configLoader runner --no-cache tests/response-quality.test.ts`
- exitCode: 0
- durationMs: 5037
- Test Files: 1/1
- Tests: 18/18
- outputHash: `59c1e765f42a5a54cb5f7d6d083134262012b9a88358265a624c4772e809fcb2`

## UI classification

- required: false
- reason: Audit artifact is Markdown + JSON machine evidence for an HR incubator work-report audit; no browser UI surface was produced or modified.

## Subject work-report excerpt (first 800 chars)

```
# 2026-07-31 오전 HR Incubator 2026-W30 팀 업무 보고서

## 1. 오늘 수행한 핵심 업무
- 전체 작업 23건 중 23건 완료, 완료율 100.0%
- 업무 보고서 10건 제출 (지각 1건, 미제출 3건)

## 2. 진행 중 이슈 및 다음 액션
- **이슈**: hermes 에이전트(모든 하위 기능) 성공률 0.0% (실행 건수 2~5건)
- **다음 액션**: hermes 기술 이슈 진단 및 성공률 개선 대책 수립 (2026-08-01까지)
```

## machineSnapshotHash

`59c2c4136272776be25e619759b0e4ee5b47296605c59f3a93745ee575075699`
