# Nova-AX 정기 감사 closeout — team_gov-government-treasury

- subjectTaskId: `task_-bi52CeNx8JXBqox`
- companyId: `org_nco-government`
- teamId: `team_gov-government-treasury`
- actorId: `cursor-agent`
- directiveId: `vdir_bfba73ba-4ec5-4661-89c9-d633bdd842c7`
- phase: closeout
- observedAt: 2026-07-31T04:32:48.927Z

## T1 subject after primary bind

- status: `completed`
- completed_at: `2026-07-31 04:30:04`
- verificationStatus: `approved`
- verificationReceiptId: `vrcpt_4516e629-52bc-49b8-ad5a-a7679e50b601`
- work_report: {"id":"wr_ZmRDfcDK80SqV25Y","status":"submitted","submitted_at":"2026-07-31T04:28:06.003Z","lateness_minutes":119,"body_bytes":1457,"was_missed":1}
- completed tasks (7d): **27** / total 47
- open remediation loops: **0**

## Independent probes

- curl-ax-health: exit=0, durationMs=184, outputHash=`9bbb856a61f93310e98dd15d81353546eb71bf56d06a7abcce41076846668c52`
- curl-nco-subject: exit=0, durationMs=1186, outputHash=`2330038d0d642c37458f2f1e150b97bff70fa7c34c3c266079a6be001e2ede93`
- curl-ax-oversight: exit=0, durationMs=40, outputHash=`7976b3d1bc5b2af155bfd865d299b2f6ff483ee46d957dba6036ce12fd350466`
- curl-ax-loops: exit=0, durationMs=140, outputHash=`0ad353b9baf59464d60e826edde50048bd563b0c09b936b38e5343a83fcbd8dd`
- sqlite-task-counts: exit=0, durationMs=42, outputHash=`f085c5ab71c1cd7b4f1fdb6a92171dbb9362f8789e91c9f14d1543e5bef61c71`
- sqlite-subject: exit=0, durationMs=63, outputHash=`9a7a1325ab2efcfb40047cb1c66d433a9b022e3365a8887bd264a548ed31d4fb`
- sqlite-directive: exit=0, durationMs=10, outputHash=`7f31ccdd87ff442f92c1403434bbbb13349655474cdcfb627c4f8834a2d75016`

## Performance evidence

- command: `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest run --configLoader runner --no-cache tests/response-quality.test.ts`
- exitCode: 0
- durationMs: 9775
- Test Files: 1/1
- Tests: 18/18
- outputHash: `e2e2b3d4bb478b1493ab7e73153ae5da4a4640363f36e1edf2617acdc7a1d4e1`

## UI classification

- required: false
- reason: Closeout artifact is Markdown/JSON machine evidence with no browser UI surface.

## machineSnapshotHash

`be6c4bf17c6430a97ccbd54d3085948590968d517bfd1ae2f4fdb327929428de`
