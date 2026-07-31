done: 실행 설계만 수립했습니다. [Evidence Tier 1] `package.json`, `App.tsx`, `PhysicsGraph.tsx` 등 파일을 직접 확인했습니다. 테스트·Playwright 실행하지 않았습니다.

## AI 상호작용 설계팀

### 1. 점검 스코프 (대상 컴포넌트·뷰포트·시나리오 목록)
`App.tsx` (2410줄), `PhysicsGraph.tsx` (5252줄).
뷰포트: 1512×945, 1480×900, 1200×800, 900×768, 800×600, 760×844, 480×844, 390×844.
시나리오: 정상, 상태 고정.

### 2. 산출물 명세 (경로 + 형식 + 필수 필드 표)
|경로(착수 후 생성)|형식|필수 필드|
|---|---|---|
|`docs/ui-audit/interaction-spec.json`|JSON|`schemaVersion,viewports,scenarios,targets,criteria,owner`|
|`output/ui-audit/<runId>/findings.json`|JSON|`runId,viewportId,scenarioId,targetId,criterionId,observed,threshold,verdict,evidencePath`|
|`output/ui-audit/<runId>/baseline-manifest.json`|JSON|`runId,browser,locale,dpr,fixtureHash,baselinePaths,maskRegions`|
|`output/ui-audit/<runId>/summary.md`|Markdown|`runId,passCount,failCount,blockedCount,remaining`|

### 3. 검증 기준 (측정 가능한 PASS 조건, 임계값 숫자 포함)
- 8개 뷰포트에서 `scrollWidth <= innerWidth`, 핵심 제어의 화면 이탈 `0건`, 보호 영역 교차면적 `0px²`.
- 회사·팀명: 문자열 완전 일치, 오차 `0`.
- 텍스트 대비비 `≥4.5:1`.
- 키보드 핵심 제어의 보이는 focus 표시 `100%`, 최소 크기 `24×24px`, 콘솔 error `0건`.
- AI 제어 상태가 명확한지, 겹침 `0px`.

### 4. 상호 평가 관점 (평가할 팀 2개 + 각 팀에 던질 검증 질문)
- 시각 시스템 설계팀: "기준 렌더링 환경이 동일한가?"
- API 연동팀: "오류 응답 상태가 명확하게 반영되는가?"

### 5. 반대 의견·위험
- 불안정성 → 고정 fixture.
- 성능 지연 → 분리 측정.
- 모호함 → 이진 판별 적용.

### 6. Entry/Exit Criteria
Entry: spec 준비, 상태 고정.
Exit: 스키마 유효, 파일 생성.

### 7. [미확인] 목록
실제 API 구조 [미확인].
