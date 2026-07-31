# 감사 보고 — task_KWLJPApZhax6BnTg / 반시드 반복 1

## 판정

- 검증 runId: `vrun_278b6b71-9c06-4f54-af99-ce2a3231a0f4`
- run 상태: `approved`
- 기관 통과: `6/6`
- receiptId: `vrcpt_6deb105c-3f72-4fc8-8e0f-877ed4622955`
- 반시드 loop: `vloop_7757e849-10cd-468e-99f4-5e64a9d335c3`
- loop attempt: `vattempt_14986d8c-31ed-4c1e-8151-76ff5727df05`
- loop 상태: `completed`
- 검증 시각: `2026-07-30T16:14:45.708Z`

## 기관별 새 판정

| 기관 | 판정 | 실패 | 기관 증거 SHA-256 |
|---|---|---|---|
| inspection | passed | 없음 | `093e780ae10f3be288de5d38af1740b03af36f5f3c95ee52fc703aa2ce52fcf6` |
| validation | passed | 없음 | `093e780ae10f3be288de5d38af1740b03af36f5f3c95ee52fc703aa2ce52fcf6` |
| measurement | passed | 없음 | `558bf056d0efea99660ef2ab396c5dfccf2fbddd8d9b3ef60b1c4e77eb852fd2` |
| performance | passed | 없음 | `44349b7e9ce247c5166524ba339f79cf00d3610b4c5524e68e3a5a9e9d413e19` |
| optimization | passed | 없음 | `4d77b5e7f800a75b441c138175ddd0f634f44ae7691e31cad9cb140ef0c41212` |
| goal | passed | 없음 | `3157f71b93d3c1c32fb69fcb92035639148ffa4a5a27c0d9220d55192a12df39` 외 요구사항 연결 해시 7개 |

## 직접 검증 증거

- 최종 산출물: `audit-artifact.md`
- 산출물 SHA-256: `093e780ae10f3be288de5d38af1740b03af36f5f3c95ee52fc703aa2ce52fcf6`
- 실측: 가시 문자 `2182`, 목표 `500`, 표본 `2191` bytes
- 테스트 명령: `npm run build && npm run test:verification`
- 테스트 결과: exit code `0`, duration `15009 ms`
- 테스트 출력 SHA-256: `44349b7e9ce247c5166524ba339f79cf00d3610b4c5524e68e3a5a9e9d413e19`
- Nova-AX DB: 새 run `approved/6`, receipt 행 존재, loop `completed`, attempt `approved`, 9개 조치 `resolved`

## 남은 실패와 미결

1. 완료 이벤트 결박은 아직 미결이다. Nova-AX `verification_receipt_consumptions`에 이 receipt의 행이 없고, NCO 원본 작업은 `reviewing`, `verificationStatus=pending`, `completed_at=NULL`이다.
2. 공식 완료 요청은 `completion-request.json`에 보존했다. MCP 호출은 `"user cancelled MCP tool call"`, terminal HTTP는 `Couldn't connect to server`, host-kernel HTTP는 `TypeError: fetch failed`, 브라우저 목록은 `[]`였다. DB 직접 갱신으로 우회하지 않았으며 receipt는 공식 NCO endpoint가 원자적으로 소비할 수 있도록 미사용 상태로 남겼다.
3. 전사 분모는 현재 활성 scope `101`, compliant `82`, unverified `19`, failed `7`이다. 이 작업이 담당한 `team_ax-business-operations-2026`의 최신 run은 6/6 승인됐지만, 나머지 전사 미검증 scope는 이 작업 범위 밖에서 계속 교정해야 한다.

## 증거 등급

`[Evidence Tier 1]` 파일 내용, SHA-256, Nova-AX DB 행, NCO DB 행, Fastify HTTP route body를 직접 확인했다. 프로세스 존재나 에이전트 자연어 주장을 완료 근거로 사용하지 않았다.
