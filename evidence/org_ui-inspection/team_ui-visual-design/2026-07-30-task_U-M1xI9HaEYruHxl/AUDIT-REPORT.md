# Nova-AX 정기 감사 보고

- 회사: `org_ui-inspection`
- 팀: `team_ui-visual-design`
- 원본 작업: `task_U-M1xI9HaEYruHxl`
- 감사 시각: `2026-07-30T14:49:42Z`
- 현재 판정: Nova-AX 6/6 승인 완료, NCO 완료 결박 미실행

## 작업 검증

- runId: `vrun_46a92caa-3853-4200-806a-6777ccc9ee41`
- status: `approved`
- passedInstitutions: `6/6`
- receiptId: `vrcpt_43d50f78-a291-4314-9354-c564ecf37c57`
- evidenceDigest: `536fe964af90f9a7ac5fc791a3cfd46fe8a76ae3d5bf11c3c6fb62a52d9e4dd3`

| 기관 | 판정 | 증거 참조 |
|---|---|---|
| 검사기관 | approved | `72d956f65dbfb78b8d3b962fb709cdc18887d7568e9bfa9d4d3c8659244a958a` |
| 검증기관 | approved | `72d956f65dbfb78b8d3b962fb709cdc18887d7568e9bfa9d4d3c8659244a958a` |
| 실측기관 | approved | `73c3de5a4a66db94e0f3c94bd43618afceb59947447debec437453d187cd2cd8` |
| 성능테스트기관 | approved | `8f3aa25ec08a340b1ec38e5688fbc38116720f011251b629564040cbb105af11`, `db8d1cb6e46589fb08fc45d5e29cd0a552d424db92254eaef9299bf0ac43039f` |
| 최적화기관 | approved | `3d7e949e2576922722a0ea8305dd2bfaa7f260c1f51e2e8d1c70bb2819806e9d` |
| 목표달성 체크기관 | approved | 산출물·캡처·테스트·라우트 증거 4건 |

## 독립 UI 승인

- runId: `vrun_bd0b5481-2c6b-4866-ac94-f52b343b9342`
- status: `approved`
- passedInstitutions: `6/6`
- receiptId: `vrcpt_93a10a17-e622-49ac-ae4f-672e43ccb4d5`
- actorId: `cursor-agent` (원 작업자 `codex`와 분리)
- workEvidenceDigest 결박: `536fe964af90f9a7ac5fc791a3cfd46fe8a76ae3d5bf11c3c6fb62a52d9e4dd3`

## 기계 증거

- 감사 산출물 SHA-256: `72d956f65dbfb78b8d3b962fb709cdc18887d7568e9bfa9d4d3c8659244a958a`
- 검증 단위 스위트: exit `0`; 22 tests passed; 로그 SHA-256 `8f3aa25ec08a340b1ec38e5688fbc38116720f011251b629564040cbb105af11`
- 대시보드 주입 검사: `/`와 `/api/dashboard` 모두 `200`; 로그 SHA-256 `db8d1cb6e46589fb08fc45d5e29cd0a552d424db92254eaef9299bf0ac43039f`
- 모바일 화면 캡처: `322x234`; SHA-256 `b57d555b6ebf6c4b42e173c9ba4aa9e8188c460ca968b8d1f252c67a61bc2710`
- Nova-AX DB `PRAGMA quick_check`: `ok`
- NCO DB `PRAGMA quick_check`: `ok`
- 대상 작업 열린 loop: `0`
- 두 receipt 소비 행: `0`

## 남은 실패

NCO `POST /api/tasks/task_U-M1xI9HaEYruHxl/verification`은 실행되지 않았다.
호출 환경의 `localhost:6200` 직접 연결은 `curl: (7) Failed to connect`였고,
인앱 브라우저는 가용 브라우저가 없었다. 따라서 원본 NCO task는 현재
`reviewing`, `verificationStatus=pending`, `completed_at=null`이다.

실행해야 할 정확한 요청은 `nco-binding-request.json`에 보존했다. 이 요청이
HTTP 200을 반환하고 NCO DB에서 `status=completed`,
`verificationStatus=approved`가 확인되기 전에는 최종 완료로 보고하지 않는다.
