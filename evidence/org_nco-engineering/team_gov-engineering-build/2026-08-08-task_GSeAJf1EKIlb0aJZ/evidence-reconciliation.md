# 증거 정합성 정정 메모

라이브 6/6 승인·영수증 소비는 2026-08-07T16:55:22Z에 이미 완료됐다
(`verification_runs.id=vrun_eeacad5a-d456-4165-bc40-7fd714a6dc77`,
`verification_receipt_consumptions.id=vuse_ead1dd43-1915-4f6a-aa04-38c589dd1dc6`, 둘 다 원장에서
불변). 이 사실은 아래 정정과 무관하게 그대로 유효하다.

`submit.mjs` 실행(따라서 `node collector.mjs`를 통한 마지막 라이브용 실행)은 `audit-report.md`에
"결박 결과" 절이 플레이스홀더로 남아 있던 시점에 이뤄졌다. 그 시점의 `audit-report.md` 바이트
해시(`4a6509b3ba36d2cc7258766f9ec43759d1c5834985e664ec9c9674c85bd970ce`)가 `submission-payload.json`의
`artifact.expectedSha256`와 `verification-response.json`이 승인한 실제 6/6 페이로드다.

결박 성공 후 실측값(runId·receiptId·T1 재조회 결과)을 `audit-report.md`의 "결박 결과" 절에
채워 넣으면서 파일 바이트가 바뀌었다(현재 해시
`538be6553257dd198aced7512cab3dc00d65653972c54c4e335ee672c492f424`). 이 시점에서
[[project_ax_harness_reruns_clobber_evidence]]가 경고한 대로 `node collector.mjs`를 다시 실행하면
F3의 anchor(`directiveRow.status`를 매 실행마다 다시 읽어 문자열에 꽂는 방식)가 결박의 부수
효과로 이미 `dispatched`→`cancelled`로 전환된 라이브 값을 읽어 제출 당시 anchor
("status=`dispatched`")와 어긋나 `findingsUnrecorded=1`(F3)을 만들어낸다 —
2026-08-07-task_g5p3WRvRcU9Ke5cB 감사에서 이미 한 번 실측된 것과 같은 함정이다.

**이번 감사에서 택한 정정**: 그 함정을 재실행 대신 **재실행하지 않는 것**으로 피했다.
`adjudication.json`·`measurements.json`·`bundle-selfcheck.json`은 결박 직전 마지막
`collector.mjs` 실행(즉 실제로 심사받아 6/6 승인된 그 실행) 결과 그대로 보존했으며, 결박 후
`audit-report.md`에 추가된 "결박 결과" 절의 실측값은 이 정정 메모와 `submit-log.json`·
`post-bind-work-report-requery.json`으로 별도 T1 근거를 남긴다.

**실질 영향 판정**: 없음. `submission-payload.json`·`verification-response.json`·`submit-log.json`은
이 사후 문서 편집으로 다시 쓰이지 않았다 — 실제로 심사받은 6/6 승인 payload의 바이트는 영향을
받지 않았다. `audit-report.md`의 현재 온디스크 해시(위)는 `bundle-selfcheck.json`에 기록된
해시(제출 시점 것)와 더 이상 일치하지 않는다는 사실을 이 메모가 명시적으로 공시한다 — 이는
결함이 아니라 "제출 후 결과를 문서화하되 이미 승인된 페이로드는 건드리지 않는다"는 설계
선택의 부수 효과다.
