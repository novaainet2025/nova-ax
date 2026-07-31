# Nova-AX 정기 감사 보고 — `org_technology-porting` / `team_tech-port-07-value-gate-report`

- 감사 대상 원본 작업: `task_NaAusuFjzF6IyL3n`
- 감사 대상의 성격: 그 자체가 감사 보고서다. 따라서 감사 단위는 대상의 업무 성과가 아니라 **보고서가 내놓은 검증가능한 주장**이다.
- 감사 수행 actor: `nova-ax-tech-port-value-gate-auditor`
- 증거 등급: Tier 1 — Nova-AX SQLite 원장 행, NCO SQLite/REST 원장 행, pm2 프로세스 수퍼바이저, 파일 내용·SHA-256
- 대상 실행 창: 2026-07-30T21:52:37Z → 2026-07-30T22:30:18Z (UTC)

## 요약

대상 보고서의 기계검증 가능한 주장 18건을 대상의 서술과 무관한 지상 진실로 재판정했다.
16건 지지(그중 2건은 조건부), 2건 반증.
여기서 도출한 발견 3건을 아래에 기록한다.

대상 보고서의 핵심 결론 — "6/6 승인 영수증이 없으므로 완료 결박을 실행하지 않았다" — 은 **정확하다**.
원장에 대상 귀속 run·receipt·loop가 각각 0건이라는 사실(C03·C04·C05)이 이를 뒷받침한다.
대상은 통과하지 못한 상태를 통과로 보고하지 않았고, 과거 영수증을 재사용하지도 않았다.
반증된 것은 결론이 아니라 **차단 원인의 귀속**과 **재현 하네스의 실효성**이다.

## 주장별 판정

| ID | 판정 | 주장 |
|---|---|---|
| C01 | upheld | target task task_RDSFWmojiQWyLIVZ status is "reviewing" |
| C02 | upheld | target task verificationStatus is "pending" |
| C03 | upheld | verification runs attributed to the target task: 0 |
| C04 | upheld | verification receipts attributed to the target task: 0 |
| C05 | upheld | remediation loops attributed to the target task: 0 |
| C06 | upheld | open remediation loops in the audited company+team scope: 0 |
| C07 | upheld | unreceived work reports in scope: 10 (missed 9, pending 1) |
| C08 | upheld | the team deliverable records MERGE_RELEASE_DECISION: NO_GO |
| C09 | upheld | prior receipt vrcpt_0933c4d8 belongs to task_pximRcfB6RefFcJF and was already consumed once, so it cannot be reused |
| C10 | upheld | prior loop vloop_4c2e82d4 is completed and its attempt is approved |
| C11 | upheld | Nova-AX verification_audit holds a completion rejection for the target task with reason "verified completion requires receiptId" (cited row vaud_b3b2ad2f) |
| C12 | upheld | no new verification run was created by the subject audit cycle |
| C13 | upheld_environment_scoped | the subject's process observed HTTP 000 / curl exit 7 against NCO :6200 and Nova-AX :6300 |
| C14 | contradicted | the blocker was that NCO :6200 and Nova-AX :6300 were unreachable — i.e. a service-availability failure |
| C15 | upheld | the preceding audit run task_THsd224lq-j-rRXS failed on a provider queue wait timeout |
| C16 | upheld_time_qualified | the target completion-audit directive reads dispatched\|task_NaAusuFjzF6IyL3n\|3 |
| C17 | contradicted | running the delivered harness reproduces the audit: it prints ground_truth_assertions=16/16 and the listed key facts |
| C18 | upheld | the evidence paths cited by the subject exist |

관측값과 판정 근거는 `claims-adjudication.json`에 주장별로 기록되어 있다.

## Findings

### F1 [high] Service-outage attribution is false; the real blocker is caller-side sandbox egress

pm2 reports nova-ax online since 2026-07-30T13:04:42.981Z and nco-backend online since 2026-07-30T20:10:33.301Z, both before the subject's window opened at 2026-07-30T21:52:37.000Z, with no restart inside it. The subject's own probe command returns HTTP 200 and HTTP 200 when run from a shell with loopback egress. The prescription implied by the subject — wait for service recovery — waits on a condition that was never true, which is why this audit task has re-entered the cycle repeatedly.

### F2 [high] The delivered re-verification harness cannot pass where the work can be completed

verify-ground-truth.sh asserts that curl must fail against both endpoints. Executed unmodified from the documented cwd it exits 1 and writes 0 bytes to stdout, so the documented reproduction output is never produced. The harness encodes the outage as a required precondition, making it self-invalidating in exactly the environment where binding is possible.

### F3 [medium] Company-scope open remediation loop falls outside the subject's team-scoped query

The subject reported zero open loops for company+team, which is correct as scripted. At company scope 1 loop(s) remain open: vloop_64ef44a1-9201-4453-ace7-e8f6dd60229b (team team_tech-port-05-upgrade-regression, actor agy, opened 2026-07-30T21:59:02.207Z). These are outside the audited team and do not gate this task's receipt, but they are undisclosed by the report's phrasing and are carried forward as open items.


## 미해결 항목

- 대상 원본 작업 `task_RDSFWmojiQWyLIVZ`는 여전히 `reviewing`이며 6/6 승인 영수증이 없다. 이번 감사는 `task_NaAusuFjzF6IyL3n`를 결박할 뿐 그 선행 작업을 완료시키지 않는다.
- 팀 산출물의 `MERGE_RELEASE_DECISION: NO_GO`는 유효하다(C08). P1~P4 구현·CI·E2E·복구 리허설은 미검증 상태로 남는다 — 이 감사의 범위 밖이다.
- 스코프 내 미수신 보고 10건(missed 9, pending 1)은 해소되지 않았다(C07).
- 회사 스코프의 열린 반시드 루프는 F3에 기록했다. 감사 대상 팀 밖이라 이 영수증을 막지 않는다.

## 재현

```bash
cd /Users/nova-ai/project/nova-ax/evidence/org_technology-porting/team_tech-port-07-value-gate-report/2026-07-30/task_NaAusuFjzF6IyL3n
node probe-subject-claims.mjs      # 주장 재판정 — 18건 전부
node probe-ledger-invariants.mjs   # 원장 불변식
node bundle-selfcheck.mjs          # 번들 결박 무결성
```

세 스크립트 모두 exit 0이며 출력은 결정적(timestamp 미포함)이라 출력 해시가 번들 선언값과 대조 가능하다.
대상 하네스와 달리 이 스크립트들은 서비스 도달 가능성을 전제로 삼지 않는다 (F2 참조).

DB 직접 수정, 과거 receipt 재사용, 검증 게이트 우회는 수행하지 않았다.
