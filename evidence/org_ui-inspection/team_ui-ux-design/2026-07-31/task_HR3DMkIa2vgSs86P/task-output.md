done: 실행 전 설계만 수립했습니다. [Evidence Tier 1] `App.tsx`, 관련 패널·페이지, 감사 스크립트 내용을 확인했고 전후 `git status --short`가 동일한 18개 항목이었습니다. 파일 변경·Playwright 실행·HTTP 점검은 0건입니다.

## UX·사용성 설계팀

### 1. 점검 스코프

- 대상: `App.tsx` 탐색/토스트/로딩·빈·오류 상태, `PhysicsGraph` 노드 탐색, `RightPanel` 상세·복구, Collab/Communication/MacMemory/Activity 패널, 조직·팀 모달, Goals/Performance/WorkReports 페이지.
- 뷰포트: 1512×945, 1024×768, 390×844.
- 시나리오: Graph↔3개 페이지 이동, 노드→상세, 패널 접기/펼치기, 회사·팀 생성, 목표 생성·삭제, 검색 결과 없음, 초기 로딩, 정상 빈 데이터, HTTP 5xx, 긴 한글명 40자.
- 범위 밖: 색상 토큰 설계, API 수정, 접근성 구현.

### 2. 산출물 명세

향후 생성하며 이번 단계에서는 생성 0건입니다.

| 경로·형식 | 필수 필드 |
|---|---|
| `output/ux-usability/task-metrics.csv` | case_id, viewport, start, goal, actions, duration_ms, result |
| `output/ux-usability/findings.jsonl` | finding_id, component, state, severity, evidence, expected, actual, pass |
| `docs/ui-inspection/ux-usability-report.md` | scope, environment, summary, failed_cases, risks, recommendations |

### 3. 검증 기준

- 4개 상단 경로: 각 1회 클릭 이내 진입, 활성 표시는 정확히 1개.
- 노드→상세 확인은 2회, 회사/팀 생성은 6회 이하 조작으로 완료.
- 생성·삭제·새로고침 후 1,000ms 이내 진행/성공/실패 피드백 표시율 100%.
- 로딩·빈 데이터·5xx 문구를 3개 상이 상태로 판정하고, 5xx의 거짓 빈 상태 표시는 0건.
- 5xx 상태마다 원인 또는 상태명과 재시도 수단이 각각 1개 이상.
- 삭제 작업 확인 대화상자 적용률 100%, 제출 중 중복 실행 0건.
- 긴 한글명: 핵심 식별자 잘림 0건 또는 전체 문자열 확인 수단 제공률 100%.
- 전체 10개 시나리오×3개 뷰포트 기록 누락 0건, 콘솔 비예상 error 0건.

### 4. 상호 평가 관점

- UI·비주얼 시스템 설계팀: “세 뷰포트에서 핵심 문구 잘림 0건이며 상태별 시각 우선순위가 일관적인가?”
- 접근성 설계팀 `[정식명 미확인]`: “핵심 흐름의 키보드 도달률·가시 포커스율·상태 알림 전달률이 각각 100%인가?”

### 5. 반대 의견·위험

- 현재 작업트리가 이미 dirty: 기준선 혼입 위험 → 시작·종료 상태 목록을 byte 단위 비교.
- 5xx를 빈 상태로 오인 가능 → 정상-empty/HTTP 500 응답을 분리한 고정 시나리오 사용.
- D3 안정화 시간이 가변적 → 고정 대기 대신 노드 수·위치 변화 종료 조건 사용.
- `tests/dashboard-visual-test.ts`는 외부 태스크를 전송함 → UX 점검 하니스에서 사용 금지.

### 6. Entry/Exit Criteria

Entry: 기준 URL·데이터 시나리오·뷰포트·Git 기준선 확정, 외부 쓰기 없는 하니스 승인.  
Exit: 30개 조합 전수 기록, JSONL/CSV 스키마 오류 0건, 모든 실패에 재현 근거 존재, Git 상태가 기준선과 동일.

### 7. [미확인] 목록

실제 한글명 잘림, 초기 지연 시간, teams/scores 500 응답, 런타임 피드백 시간, 다른 팀의 공식 명칭은 실제 점검 전이므로 미확인입니다.