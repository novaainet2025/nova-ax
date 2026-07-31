# Nova-AX Periodic Audit Record

- Company: org_sns-blog
- Team: team_content-quality (고품질 검수팀)
- Audited NCO task: task_ndS_JRdD-GtcYC9x
- Auditor actor: nova-ax-content-quality-auditor
- Record produced at: 2026-07-30T19:05:05.684Z (UTC)

## Scope

The audited deliverable is the stored audit report of task_ndS_JRdD-GtcYC9x, whose own subject was task_9OPj9FvmKRfqHigN.
Eleven machine-checkable assertions were extracted from that report and each was re-checked against ground truth
independent of the report: the Nova-AX SQLite ledger, the NCO REST ledger, and the process supervisor.

## Result

- Assertions extracted: 11
- Adjudicated: 11
- Upheld by independent evidence: 9
- Contradicted by independent evidence: 2 (C10, C11)
- Response-contract conformance: conforming
  (ledger shows 0 receipt(s) backing completion; observed prefix "status:")

### Assertions upheld

- C01 — Nova-AX verification_runs for task_9OPj9FvmKRfqHigN is 0 → observed `0`
- C02 — Nova-AX verification_receipts for task_9OPj9FvmKRfqHigN is 0 → observed `0`
- C03 — task_9OPj9FvmKRfqHigN NCO status is "reviewing" → observed `reviewing`
- C04 — task_9OPj9FvmKRfqHigN metadata verificationStatus is "pending" → observed `pending`
- C05 — Nova-AX runs/receipts/loops for task_ndS_JRdD-GtcYC9x are all 0 → observed `0/0/0`
- C06 — vloop_a246b6cc-6409-4b60-84a7-39205bb71b11 status is "completed" → observed `completed`
- C07 — vloop_a246b6cc-6409-4b60-84a7-39205bb71b11 closing run passed 6 of 6 institutions → observed `approved/6`
- C08 — vloop_a246b6cc-6409-4b60-84a7-39205bb71b11 belongs to pub_358633405030996903, not to task_ndS_JRdD-GtcYC9x → observed `pub_358633405030996903`
- C09 — no completion receipt was consumed for either task → observed `0`

### Assertions contradicted

- C10 — Nova-AX service on 6300 was unreachable ("HTTP 000") during the execution window → observed: service online throughout window — nova-ax status=online startedAt=2026-07-30T13:04:42.981Z windowStart=2026-07-30T17:26:21.000Z
- C11 — NCO service on 6200 was offline ("HTTP 000") during the execution window → observed: service online throughout window — nco-backend status=online startedAt=2026-07-30T15:14:59.503Z windowStart=2026-07-30T17:26:21.000Z

## Findings

### F-01 — Service-outage attribution is contradicted by the process supervisor

Bound assertions: C10, C11

The subject report attributes its blocked state to both services being unreachable ("HTTP 000"). The process supervisor shows nova-ax online since 2026-07-30T13:04:42.981Z and nco-backend online since 2026-07-30T15:14:59.503Z, while the subject's own NCO ledger row opens the execution window at 2026-07-30T17:26:21.000Z. Both services were therefore up for the entire window, and neither restarted during it.

Consequence: The stated remedy — wait for service recovery — targets a condition that never held, so repeating the audit under the same conditions reproduces the same block.

### F-02 — The observation was locally true but the root cause was misassigned

Bound assertions: C10, C11

A delegated worker reaching 127.0.0.1:6200 from inside its sandbox receives connect EPERM, which surfaces to curl as HTTP 000 — indistinguishable from a refused connection without checking the server side. The correct classification is a caller-side egress restriction, not a service outage.

Consequence: The binding step must be executed from a shell with loopback egress rather than deferred until the services are believed to be restored.

## Assessment

The subject report made no completion claim that the ledger does not support: task_ndS_JRdD-GtcYC9x holds zero issued receipts
and zero consumed receipts, and the report used the `status:` prefix the response contract requires in that state.
Its ledger-level assertions are accurate without exception. The defect is confined to causal attribution, recorded above as F-01 and F-02.

## Verification-relevant ledger state at audit time

- task_9OPj9FvmKRfqHigN: verification runs 0, receipts 0
- task_ndS_JRdD-GtcYC9x: verification runs 0, receipts 0, remediation loops 0
- vloop_a246b6cc-6409-4b60-84a7-39205bb71b11: completed, closed on a 6/6 approved run, owned by pub_358633405030996903
- Open remediation loops in org_sns-blog/team_content-quality: 0
