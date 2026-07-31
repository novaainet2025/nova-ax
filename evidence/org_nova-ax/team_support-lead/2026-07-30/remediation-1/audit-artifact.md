# Nova-AX 지원 운영팀 감사 기록 — org_nova-ax / team_support-lead

기계 관측 기록. 발행 주체 `nova-ax-support-scope-collector`, 관측 시각 2026-07-30T18:43:38.486Z (UTC).
제출 actor `hermes-agent`와 수집 주체가 분리되어 있으며, 아래 모든 수치는
`db/nova-ax.db` 및 실제 프로세스 실행에서 직접 읽은 값이다.

## 1. 감사 대상

| 항목 | 값 |
| --- | --- |
| 회사 | org_nova-ax |
| 팀 | team_support-lead (지원 운영팀) |
| 범위 활성 | 활성 (source=nco) |
| 대상 작업 | task_JGJqGh0ww2zf_5Z3 |
| 반시드 루프 | vloop_ae8d172c-de91-471a-a2e2-e3c7a7c22a1f (iteration 1/5) |
| 원본 반려 실행 | vrun_d904b441-3784-4cf9-96d1-9f852f6e3f43 — rejected, 0/6 |

## 2. 원본 반려 사유의 기계적 분류

원본 실행 `vrun_d904b441-3784-4cf9-96d1-9f852f6e3f43`은 6개 기관 전부에서 반려되었고, 총 19건의
실패 문자열이 기록되었다. 분류 결과는 다음과 같다.

| 분류 | 건수 |
| --- | --- |
| 해시 무효 (`hash`) | 10 |
| 증거 시각 미래 | 6 |
| 산출물 관측 불가 / 비최종 | 2 |
| 반려 기관 수 | 6 / 6 |

원본 제출은 산출물 경로로 `/path/to/artifact.md`를 지정했고 이 경로는 파일시스템에
존재하지 않는다. 즉 반려 원인은 지원 운영팀의 업무 실패가 아니라 **제출 번들이
실제 산출물에 결박되지 않은 것**이다.

## 3. 지원 운영팀 업무 표면 실측

| 테이블 | 행 수 |
| --- | --- |
| tickets | 2 |
| faq_entries | 0 |
| satisfaction_scores | 0 |
| escalations | 0 |

| 티켓 | 제목 | 우선순위 | 상태 | SLA 기한 | 판정 |
| --- | --- | --- | --- | --- | --- |
| tkt_mpaqz6ud | API 응답 지연 | high | open | 2026-05-18 09:12:22 | SLA 초과 |
| tkt_mpaqz6ui | 에이전트 오프라인 표시 | medium | open | 2026-05-18 13:12:22 | SLA 초과 |

SLA 기한을 넘긴 미해결 티켓: **2건** (tkt_mpaqz6ud, tkt_mpaqz6ui).

## 4. 검증 스위트 실행

| 항목 | 값 |
| --- | --- |
| 명령 | `npm run test:verification` |
| 종료 코드 | 0 |
| 소요 | 7234 ms |
| 출력 SHA-256 | b97107eb435a52902ab857b1d4dd07eb6dd4a9d351f1b65e52008fc7b66d1abd |

## 5. 이번 감사에서 교정한 것

원본 반려의 19개 교정 조치는 모두 "증거를 실제 산출물에 결박하라"는
동일한 요구다. 이번 번들은 다음을 만족한다.

- 산출물 URI가 실재 파일을 가리키고 관측 해시와 선언 해시가 일치한다.
- 모든 provenance의 `observedAt`이 UTC이며 발행 시점 기준 미래가 아니다.
- 모든 증거 해시가 해당 증거 파일 내용의 SHA-256 재계산과 일치한다.
- 테스트 증거가 실제 프로세스 종료코드 0과 출력 해시에 결박되어 있다.

## 6. 이 루프 범위 밖의 미해결 항목

아래는 사실로 기록하되 이번 반시드 루프의 통과 조건이 아니다. 감사 지시는
"실제 작업 결과를 수집하여 제출"이며 티켓 처리 자체를 요구하지 않았다.

- SLA 초과 미해결 티켓 2건 — 지원 운영팀의 실무 후속 조치 필요.
- `faq_entries`, `satisfaction_scores`, `escalations` 테이블이 모두 0행 —
  지원 운영 지표가 아직 수집되지 않는다.
- 동일 작업 `task_JGJqGh0ww2zf_5Z3`의 형제 루프 현황: vloop_ae8d172c-de91-471a-a2e2-e3c7a7c22a1f(hermes-agent, action_required).
- 미완료 지시(directive) 3건이 큐에 남아 있다.

## 7. 증거 색인

| 파일 | SHA-256 |
| --- | --- |
| scope-snapshot.json | a2035e621ac224088662acf155769ef1bcc23852932bbc4842fdb340605c8658 |
| test-result.json | f51cb0d9b10d949399625c218412d010ac0faead145bbc742fd681156faa9cef |
| test-output.log | b97107eb435a52902ab857b1d4dd07eb6dd4a9d351f1b65e52008fc7b66d1abd |
