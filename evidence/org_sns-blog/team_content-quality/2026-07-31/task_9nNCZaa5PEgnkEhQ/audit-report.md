# Nova-AX 정기 감사 보고 — task_9nNCZaa5PEgnkEhQ

status: 부분 감사·결박 차단. 새 Nova-AX 검증은 6/6 approved이나 NCO 원본 작업은 completed로 전이되지 않았다.

## 감사 범위와 실제 산출물

- 회사: `org_sns-blog`
- 팀: `team_content-quality`
- 원본 작업: `task_9nNCZaa5PEgnkEhQ`
- 근거 관찰 시각: `2026-07-30T18:59:51.254Z`
- 최신 업무보고 일자: `2026-07-30`
- 업무보고: AM 1건 `submitted`, PM 1건 `submitted`
- 실제 `pub_*` 작업 결과: 7건
- 각 작업의 최신 Nova-AX 판정: 7건 모두 `approved`, `passedInstitutions=6`, receipt 존재
- 팀 범위 반시드 루프: `completed` 9건, 열린 루프 0건

위 수치는 `retry-ground-truth-evidence.json`의 DB 스냅샷과 assertion 결과에서 확인했다. 이 파일의 SHA-256은 `34ac83ee39114da950d883a8ff79389e73321a70658c3c1ef76915c3d57418e9`이다.

## 새 검증 실행

- runId: `vrun_4adffc49-1c50-43ad-ab16-dcb4d29c544e`
- HTTP status: `200`
- 판정: `approved`
- 통과 기관: `6/6`
- receiptId: `vrcpt_f37a8cb6-58ea-4093-bcfe-834daaa7ad64`
- receipt consumption: 없음

| 기관 | 판정 | 실패 |
|---|---|---|
| 검사기관 (`inspection`) | approved | 없음 |
| 검증기관 (`validation`) | approved | 없음 |
| 실측기관 (`measurement`) | approved | 없음 |
| 성능테스트기관 (`performance`) | approved | 없음 |
| 최적화기관 (`optimization`) | approved | 없음 |
| 목표달성 체크기관 (`goal`) | approved | 없음 |

판정 원문은 `retry-verification-decision.json`에 있으며 SHA-256은 `8f02fc686c6383202a8bfead38e39cb77b61de99b62330fc468f6da9547e85b4`이다.

## 결박 결과

첫 승인 run `vrun_48a7045b-4963-4450-8206-02b1ef00eded`의 receipt `vrcpt_409b6977-8ec5-42a3-b572-3b51382cc73f`로 NCO의 실제 verification 핸들러를 호출했다.

- NCO handler HTTP status: `500`
- 응답: `{"error":"Internal Server Error","statusCode":500}`
- 실제 서버 로그 오류: `attempt to write a readonly database`
- Nova-AX receipt consumption은 먼저 생성됨:
  - consumptionId: `vuse_c52730a5-ab77-4b48-b568-0c370811fdb9`
  - eventId: `nco-audit-approved:task_9nNCZaa5PEgnkEhQ:1785437855582`
- 그러나 NCO task 행:
  - status: `reviewing`
  - completed_at: `NULL`
  - verificationStatus: `pending`
  - verificationReceiptId: `NULL`

따라서 첫 receipt는 재사용할 수 없다. 위 새 retry receipt는 아직 미소비 상태로 남겨 두었다.

## 남은 실패

1. `POST /api/tasks/task_9nNCZaa5PEgnkEhQ/verification`가 쓰기 가능한 NCO 호스트 경로에서 성공하지 않았다.
2. 원본 task가 `completed`로 전이되지 않았다.
3. retry receipt `vrcpt_f37a8cb6-58ea-4093-bcfe-834daaa7ad64`의 consumption/event 행이 없다.

열린 반시드 루프는 target 0건, team scope 0건이므로 loop attempt 제출 대상은 없다.

## 증거 경로

- `retry-ground-truth-evidence.json` — NCO/Nova-AX DB 기반 업무보고·실제 작업·루프 스냅샷
- `retry-verification-submission.json` — 새 6기관 제출 페이로드
- `retry-verification-decision.json` — 새 6/6 판정과 receipt
- `retry-verification-run-detail.json` — 새 run 상세
- `retry-verification-loops-after-run.json` — target loop 조회
- `nco-verification-response.json` — 첫 결박 HTTP 500 본문
- `post-bind-ground-truth.json` — receipt 소비와 NCO task 미전이 교차 검증
- `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — Nova-AX 운영 DB
- `/Users/nova-ai/project/nco/db/nco.db` — NCO 운영 DB

## 검증 영수증

- [Evidence Tier 1] 파일 내용, Nova-AX/NCO SQLite 행, 실제 Fastify HTTP 응답 본문을 직접 확인했다.
- [미검증] NCO POST 200 응답, 원본 task completed 행, retry receipt consumption/event.
