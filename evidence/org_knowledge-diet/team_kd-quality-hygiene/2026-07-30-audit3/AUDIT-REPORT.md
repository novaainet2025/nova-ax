# org_knowledge-diet / team_kd-quality-hygiene — 정기 범위 감사 (round 3, 2026-07-30)

본 보고서의 모든 수치는 이 감사 실행 중의 파일시스템 실측, 라이브 sqlite 조회, 자식 프로세스 종료코드에서
나왔다. 작업일지·에이전트 자기보고·자체 점수는 어떤 판정에도 입력되지 않았다.

## 1. 검증 실행 결과

| 사이클 | runId | 판정 | 기관 | receiptId | 완료 이벤트 |
|---|---|---|---|---|---|
| 본 감사 | `vrun_8af47ce0-11e0-4459-b0b6-1ac984a3d7a4` | approved | 6/6 | `vrcpt_518567ab-bab9-494f-89d9-c4aa0d13220d` | `89254891-247b-461b-afe9-4b330ec89337` |
| 집행 종결 | `vrun_565897be-29c7-4697-8d46-0314d799f76c` | approved | 6/6 | `vrcpt_6c018aac-35c5-435f-ad3e-2553a094a72d` | `45f98dab-539b-4058-9558-65436a5dc151` |

기관별 판정은 두 실행 모두 inspection · validation · measurement · performance · optimization · goal
전부 PASS이며 `failures` 배열이 비어 있다. HTTP 응답이 아니라 `verification_runs.results_json`
자체를 다시 읽어 확인했다.

영수증 진위는 상태 문자열이 아니라 서명 재계산으로 확인했다 —
`HMAC-SHA256([receiptId,runId,taskId,companyId,teamId,actorId,evidenceDigest,issuedAt] join "\n")`,
키는 `.env`의 서명 비밀. 두 영수증 모두 저장 서명과 일치했고, 각각 consumption 1건으로
`task_complete` 이벤트에 결박되어 있다.

## 2. 이번 감사가 실제로 측정한 것

- **팀 산출물 4건 재관측** — `/Users/nova-ai/project/nco/data/team-runner/team_kd-quality-hygiene-*.md`,
  sha256을 이번 실행에서 다시 계산. 이전에 인증된 관측치 대비 연속성 위반 0건.
- **훅 중복 등록 회귀 점검** — 라이브 `~/.claude/settings.json`의 `UserPromptSubmit` 등록 7건을
  dispatcher가 자체 실행하는 훅 목록과 대조. 중복 등록 0건으로, 앞선 라운드의 조치가 유지되고 있다.
  셸 훅 79개 `bash -n` 구문 실패 0건.
- **스캐너 결정성** — 코퍼스 위생 스캐너를 두 번 실행해 stdout 다이제스트가 바이트 단위로 동일함을 확인.
- **집행 통제 4종** — 서명 재계산, 소비된 영수증 재사용 거부, 완료 이벤트의 영수증 결박,
  DB에 기록된 6/6. 모두 실행 테스트로 종료코드 0.

실행 테스트 8건(감사 4 + 종결 4) 전부 exit 0이며, 각 로그의 sha256을 독립 검증자가 다시 계산해
사후 조작이 없음을 확인했다.

## 3. 독립성

수집기(`collect-*.mjs`)와 독립 검증자(`attest-*.mjs`)는 서로의 결론을 참조하지 않는다. 검증자는
원본(파일시스템·sqlite·서명 비밀)에서 요구사항 15건을 다시 유도했고, 수집기와의 불일치는 0건이었다.
아티팩트 다이제스트는 `shasum` CLI · python3 `hashlib` · node `crypto` 세 구현이 모두 일치했다.

## 4. 남은 실패 / 미해결 항목

| 항목 | 상태 | 증거 |
|---|---|---|
| 지식 코퍼스 위생 결함 21건 (미색인 10 · 프론트매터 무효 8 · 완전중복 3) | **열림 — 인증 기준선과 동일, 악화 없음** | `corpus-hygiene-scan.json`, `corpus-defect-ledger.json` |

이 21건은 `~/.claude/projects/*/memory` 하위 **타 프로젝트 메모리 저장소**에 있다. 이번 지시는 수집·제출
범위였고 타 프로젝트 메모리에 대한 쓰기 권한을 포함하지 않으므로, 해당 파일들을 수정하지 않고 파일 단위
경로까지 명세한 대장으로 이월했다. 감축은 별도 교정 지시의 소관이다. 이번 감사의 목표치는 "인증 기준선
대비 악화 없음"이며 21 ≤ 21로 충족했다.

## 5. 집행 잔재와 그 처리 (자기 공개)

영수증 단일 사용을 증명하기 위해 소비된 영수증으로 완료 이벤트를 한 번 더 시도했다(replay probe).
서버는 예상대로 `verification receipt has already been consumed`로 거부했으나, 이 거부는
`vdir_349bba11-962a-49bd-a987-299afe04b9a3` (`audit_required`, queued) 지시를 스코프에 남겼다.
행을 직접 수정하지 않고, 집행 통제를 재검증하는 별도 증거 번들(§1의 두 번째 사이클)을 제출해
승인으로 정상 종결시켰다. 해당 지시는 현재 `completed`다.

## 6. 감사 종료 시점 스코프 상태

`GET /api/verification/oversight` 기준: approved 10 · rejected 2(과거, 각 태스크의 최신 실행은 모두
approved) · 열린 반시드 루프 0 · queued/dispatched 지시 0 · failureQueue 0 · unverifiedScopes 0 ·
`coverageComplete: true`. 스코프 내 `vloop_42b415db-0ab0-4de5-90fc-a3b9deec9b95`는 `completed`다.

범위 밖 참고: 다른 회사(`org_sns-blog` 7 · `org_nova-cli` 3 · `org_research` 1)에 `action_required`
루프가 열려 있으나 본 감사 범위가 아니다.

## 7. 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_knowledge-diet/team_kd-quality-hygiene/2026-07-30-audit3/`

- 감사 아티팩트 `team-scope-audit3-report.json` · 제출 `verification-submission.json` · 판정 `verification-decision.json`
- 종결 아티팩트 `closeout-report.json` · 제출 `closeout-submission.json` · 판정 `closeout-decision.json`
- 독립 증명 `independent-integrity-attestation.json` · `goal-attestation.json` · `closeout-*-attestation.json`
- 실행 로그 `kd-qh-*.log` · 지표 `team-kpi-measurement.json` · `closeout-kpi-measurement.json`
- 결함 대장 `corpus-defect-ledger.json` · 스캔 원본 `corpus-hygiene-scan.json`
- 완료 결박 `completion-event-response.json` · `closeout-completion-event-response.json` · 재사용 거부 `replay-probe.json`
- 종료 시점 감독 스냅샷 `oversight-final.json`
