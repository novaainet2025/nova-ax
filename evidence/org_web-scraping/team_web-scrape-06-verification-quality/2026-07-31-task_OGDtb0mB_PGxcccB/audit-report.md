# Nova-AX 정기 감사 산출물 — team_web-scrape-06-verification-quality

- subjectTaskId: `task_OGDtb0mB_PGxcccB`
- companyId: `org_web-scraping`
- teamId: `team_web-scrape-06-verification-quality`
- actorId: `cursor-agent`
- observedAt: 2026-07-31T04:26:54.836Z
- evidenceDir: `/Users/nova-ai/project/nova-ax/evidence/org_web-scraping/team_web-scrape-06-verification-quality/2026-07-31-task_OGDtb0mB_PGxcccB`

## T1 machine snapshot (SQLite)

- NCO DB: `/Users/nova-ai/project/nco/db/nco.db`
- completed tasks (7d): **19** (baseline 18)
- total tasks (7d): 28
- task status counts: [{"status":"cancelled","count":1},{"status":"completed","count":19},{"status":"failed","count":5},{"status":"queued","count":2},{"status":"reviewing","count":1}]
- work_report status counts (7d): [{"status":"late","count":1},{"status":"missed","count":4},{"status":"submitted","count":10}]
- open remediation loops: **0**
- subject status: `reviewing`, response_bytes=5025
- subject response sha256: `4b63d30567a96e94e137d543b23aa20c86070c9ab41690902b9dd2e68651f642`
- work_report row: {"id":"wr_lTONnHxOoebWrWZA","status":"missed","submitted_at":null,"body_bytes":0,"source_task_id":"task_OGDtb0mB_PGxcccB","report_date":"2026-07-31","report_slot":"am"}

## Independent probes

- curl-ax-health: exit=0, durationMs=203, outputHash=`ee474cd71f8073c4b46b6c27d54e0d152ecac3dcef909f4dc1c2fb92b9b1db1f`
- curl-nco-subject: exit=0, durationMs=136, outputHash=`1f32c548d12bfb0fb9370c6a0bb1d6c1b34b102bad4baaf93ea5a7629e40e9cc`
- curl-ax-oversight: exit=0, durationMs=217, outputHash=`2444a87409359c5915331c51ce19d6aae104c95bbbcb9b35722cf63c2a20d292`
- curl-ax-loops: exit=0, durationMs=48, outputHash=`ac95018deb0f5af6f68124609d0e69bb6dee6af8d0f962272e707cf94f24283f`
- sqlite-task-counts: exit=0, durationMs=28, outputHash=`89f4359118ecf02720540b224f719031fa021a383d77bc8d489fd4ebbcdb13d7`
- sqlite-work-reports: exit=0, durationMs=17, outputHash=`51c2f949a09da8533a571c7d9774fe366f5647e7af5e259082e4f069aa9b8b18`

## Performance evidence

- command: `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest run --configLoader runner --no-cache tests/response-quality.test.ts`
- exitCode: 0
- durationMs: 5566
- Test Files: 1/1
- Tests: 18/18
- outputHash: `696bdb065f743f87b46d7368e1177cdd80d0cc93484fa6220e458aa42b2fd4fa`

## UI classification

- required: false
- reason: Audit artifact is Markdown + JSON machine evidence for a verification-quality operations report; no browser UI surface was produced or modified.

## Subject work-report excerpt (first 800 chars)

```
# 2026년 07월 31일 오전 업무 보고

**팀:** 06 Verification and Data Quality  
**조직 경로:** `nova-ax/technology-porting/web-scraping/web-scrape-06-verification-quality`  
**기준 시각:** 2026-07-31 오전  
**증거 출처:** 제공된 실데이터(작업·업무보고·상류 표본·실패 원인·에이전트 성과 요약). 별도 파일·에이전트·데이터베이스 재조회는 본 보고에서 수행하지 않음.

---

## 1. 오늘 수행한 핵심 업무

### 1.1 작업·보고 현황 (최근 7일)
- 작업 전체 25건, 완료 19건, 실패성 6건, 진행 0건, 완료율 76.0%
- 업무보고: 제출 10건, 지연 1건, 누락 3건

### 1.2 상류 표본 대조 (제공된 `verification_upstream_sample`)
팀 상시 임무(표본 원문 대조·필드 정확도·완전성·중복률·최신성·선택자 회복, robots·허용 도메인·출력 상한·비신뢰 콘텐츠 표지)에 대해, 본 실데이터에는 **수치화된 필드/중복/최신성 측정값이 없음**. 아래는 상류 팀 작업 행·응답 요약만 정리한다.

| 상류 팀 | 작업 ID | DB 상태 | 응답 요지(자연어·T4) |
|--------|---------|---------|----------------------|
| `web-scrape-05-data-analysis` | `task_fykrIRYBZgmOoAWG` | completed | 감사 완료 조건 미충족. `runId`·`receip
```

## machineSnapshotHash

`3d0ab4ceb6bd140bf1fd7d773059f04a16cd48b97335aaeb20577c8328a5f549`
