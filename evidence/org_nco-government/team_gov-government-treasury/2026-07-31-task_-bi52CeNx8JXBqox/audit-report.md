# Nova-AX 정기 감사 산출물 — team_gov-government-treasury

- subjectTaskId: `task_-bi52CeNx8JXBqox`
- companyId: `org_nco-government`
- teamId: `team_gov-government-treasury`
- actorId: `cursor-agent`
- workReportId: `wr_ZmRDfcDK80SqV25Y`
- observedAt: 2026-07-31T04:30:00.493Z
- evidenceDir: `/Users/nova-ai/project/nova-ax/evidence/org_nco-government/team_gov-government-treasury/2026-07-31-task_-bi52CeNx8JXBqox`

## T1 machine snapshot (SQLite)

- NCO DB: `/Users/nova-ai/project/nco/db/nco.db`
- completed tasks (7d): **26** (baseline 26)
- total tasks (7d): 47
- task status counts: [{"status":"cancelled","count":3},{"status":"completed","count":26},{"status":"failed","count":14},{"status":"reviewing","count":3},{"status":"running","count":1}]
- work_report status counts (7d): [{"status":"submitted","count":10}]
- open remediation loops: **0**
- subject status: `reviewing`, response_bytes=1457
- subject response sha256: `462bf7e9fc0a6faf3c0d50a4546a1042ee532b0275608b74e9f8b9c1a21208bf`
- work_report row: {"id":"wr_ZmRDfcDK80SqV25Y","status":"submitted","submitted_at":"2026-07-31T04:28:06.003Z","lateness_minutes":119,"body_bytes":1457,"source_task_id":"task_-bi52CeNx8JXBqox","report_date":"2026-07-31","report_slot":"am","was_missed":1}

## Independent probes

- curl-ax-health: exit=0, durationMs=264, outputHash=`094c75ac33b3ee434518ba11d7d6e57102f84cfe881ec22ea0c78c55788d24ca`
- curl-nco-subject: exit=0, durationMs=24, outputHash=`e37d15fd02f86f72817f8f2409e22e99de4899a706ccc48d2f2cc04087c4f49b`
- curl-ax-oversight: exit=0, durationMs=69, outputHash=`e9c46bc9630a10eb9faaacafa0d68f63b57301fc28b28026517dc590877c5e36`
- curl-ax-loops: exit=0, durationMs=142, outputHash=`0ad353b9baf59464d60e826edde50048bd563b0c09b936b38e5343a83fcbd8dd`
- curl-nco-work-reports: exit=0, durationMs=34, outputHash=`4b6eba73b35f3c3c3f66e6c19cd9a83e4f755770e14f728c1eb421fc0c957e5a`
- sqlite-task-counts: exit=0, durationMs=55, outputHash=`a67049303f58e1a6f5dfb005e9453799ebeeb6614d55b5c031fc3d6c6ab42f79`
- sqlite-work-reports: exit=0, durationMs=41, outputHash=`7f1118fdf42b1c57d9ea9f66cb793ba1969e4ae8b67986ec095c5a858de8089e`
- sqlite-subject-wr: exit=0, durationMs=64, outputHash=`dcc9a0a1c05a39523b61e4342024309938658e0349b58717949ea3098f92d82c`

## Performance evidence

- command: `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest run --configLoader runner --no-cache tests/response-quality.test.ts`
- exitCode: 0
- durationMs: 4767
- Test Files: 1/1
- Tests: 18/18
- outputHash: `9139e3de7276d2536b970e1765882dfef9352ec44147382404c6ea1e37b06ee1`

## UI classification

- required: false
- reason: Audit artifact is Markdown + JSON machine evidence for a treasury operations work-report audit; no browser UI surface was produced or modified.

## Subject work-report excerpt (first 800 chars)

```
done: [증거 등급 1] 요청문에 제공된 SQLite 재조회 스냅샷 수치와 본문을 대조했습니다.

# 2026년 7월 31일 오전 업무보고

## 핵심 업무

- 최근 7일 업무는 전체 46건 중 완료 26건, 실패성 상태 16건, 진행 4건이며 완료율은 56.5%입니다.
- 최근 7일 제출된 업무보고는 9건입니다.
- `cursor-agent`는 코드·설계·검증·검토 역할에서 모두 성공률 100.0%로 집계되었습니다.
- `hermes`는 제공된 모든 역할 집계에서 성공률 0.0%, 평균 품질 0으로 나타났습니다.
- 당일의 개별 컴퓨트·모델 호출·예산·쿼터·저장공간 배분 내역은 제공되지 않아 확인할 수 없습니다.

## 역할별 집계

| 에이전트 | 역할 | 실행 | 성공률 | 평균 품질 | 평균 소요 시간 |
|---|---:|---:|---:|---:|---:|
| `cursor-agent` | 코드 | 19 | 100.0% | 98.42 | 24,404.16밀리초 |
| `cursor-agent` | 설계 | 9 | 100.0% | 86.65 | 27,100.89밀리초 |
| `cursor-agent` | 검증 | 8 | 100.0% | 88.16 | 28,054.63밀리초 |
| `cursor-agent` | 검토 | 5 | 100.0% | 92.80 | 15,632.40밀리초 |
| `hermes` | 코드 | 5 | 0.0% | 0 | 518.60밀리초 |
| `hermes` | 설계 | 4 | 0.0% | 0 | 0밀리초 |
| `hermes` | 조사 | 3 | 0.0% | 0 | 0밀리
```

## machineSnapshotHash

`12707c0797c6500c34afaca48171d58183ca19a1f97fcf24fdbc4266c2a17b6b`
