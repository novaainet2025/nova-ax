# 감사 보고 — task_jRTcYjRMmw8C9uXc / vloop_757efd99-8f07-4809-aa64-dffbb46bb624

- 회사: `org_ui-inspection`
- 팀: `team_ui-accessibility`
- 반시드 반복: `1`
- 판정 근거: Nova-AX SQLite 영속 상태와 산출물 바이트의 직접 관찰
- 증거 등급: **[Evidence Tier 1] file/content/DB rows verified**

## 최종 판정

- 검증 runId: `vrun_aeafa105-d148-4e8e-b2d1-8e759cb43d4f`
- 검증 상태: `approved`
- 승인 기관: `6/6`
- receiptId: `vrcpt_c3a69a3e-794e-45a9-becf-c2ca08a08015`
- evidenceDigest: `6c7557c4595ba7b363a43bea157a50fd3d533cf3a893ed5884b1ddc14e20a41f`
- loop attempt: `vattempt_c85f5c5f-9aee-40dc-8dee-2f764defeb2d`
- loop 상태: `completed`
- 열린 동일 task/company/team/actor loop: `0`
- 완료 이벤트: `nco-audit-approved:task_jRTcYjRMmw8C9uXc:1785435215387`
- 영수증 소비: `vuse_1db30b92-98e7-45a7-880f-d407d857e332`

## 기관별 판정

| 기관 | 판정 | 실패 | evidenceRefs |
|---|---|---|---|
| inspection | `passed=true` | 없음 | `97f7087845c1d29e3d85a6cfae2d14d3643e8897d083ead6ab61d2416eea0ea4` |
| validation | `passed=true` | 없음 | `97f7087845c1d29e3d85a6cfae2d14d3643e8897d083ead6ab61d2416eea0ea4` |
| measurement | `passed=true` | 없음 | `6c6fe5b6fb3d1b1bba31002883ccc879d5b10021d80ebd74ad9c6b7d711c9d02` |
| performance | `passed=true` | 없음 | `53277da1e5be9777d19e857425af145e4e6935ea295738bc0e870fac984a5c5a` |
| optimization | `passed=true` | 없음 | `7cab7e98a814bed8bb547b6ed140e808dba80c5fa30efb257881d44bc63a05a4` |
| goal | `passed=true` | 없음 | `97f7087845c1d29e3d85a6cfae2d14d3643e8897d083ead6ab61d2416eea0ea4`, `6c6fe5b6fb3d1b1bba31002883ccc879d5b10021d80ebd74ad9c6b7d711c9d02`, `83b0f3c759230d1e14adff84dd9b897e99ba21fcc6b727315bc3f63c7349e5a1` |

## 교정 증거

### inspection

- 승인 검증 루트 안의 직접 관찰 산출물:
  `/Users/nova-ai/project/nova-ax/package.json`
- 현재 파일 SHA-256:
  `97f7087845c1d29e3d85a6cfae2d14d3643e8897d083ead6ab61d2416eea0ea4`
- Nova-AX 관찰 SHA-256:
  `97f7087845c1d29e3d85a6cfae2d14d3643e8897d083ead6ab61d2416eea0ea4`
- 관찰 크기: `1222` bytes
- 새 inspection result evidence reference:
  `verification_runs.results_json[inspection].evidenceRefs[0]`

### validation

- 독립 attestation의 `observedSha256`로 기관이 승인한 값:
  `97f7087845c1d29e3d85a6cfae2d14d3643e8897d083ead6ab61d2416eea0ea4`
- 직접 관찰 산출물 SHA-256과 일치: `true`
- 새 validation result evidence reference:
  `verification_runs.results_json[validation].evidenceRefs[0]`
- validation action:
  `vaction_bd6afc9d286d053dc68b1fb396da551b` → `resolved`

## 완료 이벤트 결박

Nova-AX 권위 함수 `consumeCompletionReceipts`가 다음 주체 결박을 승인했다.

- taskId: `task_jRTcYjRMmw8C9uXc`
- companyId: `org_ui-inspection`
- teamId: `team_ui-accessibility`
- actorId: `gemini`
- receiptId: `vrcpt_c3a69a3e-794e-45a9-becf-c2ca08a08015`
- verificationRunId:
  `vrun_aeafa105-d148-4e8e-b2d1-8e759cb43d4f`
- uiInspectionRequired: `false`

`verification_receipt_consumptions.event_id`와
`activity_log.id`는 모두
`nco-audit-approved:task_jRTcYjRMmw8C9uXc:1785435215387`이며,
`activity_log.action='task_complete'`이다.

## 남은 실패와 증거 경로

- 대상 task/loop의 남은 기관 실패: 없음
- pending remediation action: 없음
- 동일 주체의 열린 remediation loop: 없음
- scope failure queue: 없음
- scope next action: 없음
- scope 상태: active `1`, compliant `1`, failed `0`, unverified `0`

지상진실 증거:

- `/Users/nova-ai/project/nova-ax/package.json`
- `/Users/nova-ai/project/nova-ax/db/nova-ax.db`
  - `verification_runs`
  - `verification_loops`
  - `verification_remediations`
  - `verification_loop_attempts`
  - `verification_receipts`
  - `verification_receipt_consumptions`
  - `activity_log`
  - `verification_directives`
- 이 보고서:
  `/Users/nova-ai/project/nova-ax/evidence/audit-ui-inspection-accessibility-20260731/task_jRTcYjRMmw8C9uXc-vloop_757efd99-audit-report.md`

## 제한

이 실행 환경의 localhost 네트워크 접근은 제한되어
`GET http://localhost:6300/api/health`와 NCO HTTP 응답 본문은 관찰하지 못했다.
완료 판정은 HTTP 상태 문자열이 아니라 더 높은 증거 등급인 실제 산출물 바이트와
Nova-AX 영속 DB 행을 사용했다.
