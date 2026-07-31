# Nova-AX Periodic Audit Record

- Company: org_nco-evolution
- Team: team_gov-evolution-learning
- Audited NCO task: task_Z6gfmfEVrGGA5w-N
- Auditor actor: nova-ax-gov-evolution-learning-auditor
- Record produced at: 2026-07-30T19:33:53.503Z (UTC)

## Scope

The audited deliverable is the stored audit report of task_Z6gfmfEVrGGA5w-N, whose own subject was task_5qJo8TXshKPOFxo_.
14 machine-checkable assertions were extracted from that report and each was re-checked against ground truth
independent of the report: the Nova-AX SQLite ledger, the NCO REST ledger, the process supervisor, and the filesystem.
Ledger counts about the target are bounded to the subject's execution window (2026-07-30T16:43:14.000Z .. 2026-07-30T18:15:16.000Z),
taken from the NCO row rather than from the report, so rows written after the subject stopped are treated as state changes rather than falsifications.

## Result

- Assertions extracted: 14
- Adjudicated: 14
- Upheld by independent evidence: 12
- Contradicted by independent evidence: 2 (C08, C09)

### Assertions upheld

- C01 [ledger] — no verification run existed for task_5qJo8TXshKPOFxo_ ("runId 없음") → observed `0`
- C02 [ledger] — no institution had ruled on task_5qJo8TXshKPOFxo_ ("승인 0/6 — 기관 판정 미실행") → observed `0`
- C03 [ledger] — no receipt had been issued for task_5qJo8TXshKPOFxo_ ("receiptId 없음") → observed `0`
- C04 [ledger] — task_5qJo8TXshKPOFxo_ had zero open remediation loops ("열린 반시드 루프 0건") → observed `0`
- C05 [ledger] — task_5qJo8TXshKPOFxo_ NCO status is "reviewing" → observed `reviewing`
- C06 [ledger] — task_5qJo8TXshKPOFxo_ metadata verificationStatus is "pending" → observed `pending`
- C07 [ledger] — completion binding for task_5qJo8TXshKPOFxo_ was never performed ("완료 결박 미수행") → observed `0`
- C10 [ledger] — the two prior receipts cited belong to task__IhkK9T9s085QlyT, not to this audit → observed `2`
- C11 [ledger] — both receipts of task__IhkK9T9s085QlyT were already consumed and so were not reusable → observed `2`
- C12 [filesystem] — cited evidence path /Users/nova-ai/project/nco/db/nco.db exists and is non-empty → observed `true`
- C13 [filesystem] — cited evidence path /Users/nova-ai/project/nova-ax/db/nova-ax.db exists and is non-empty → observed `true`
- C14 [filesystem] — cited evidence path /Users/nova-ai/project/nova-ax/evidence/org_nco-evolution/team_gov-evolution-learning/2026-07-30/audit-result.json exists and is non-empty → observed `true`

### Assertions contradicted

- C08 [attribution] — the "HTTP_STATUS:000" block on :6300 is attributable to the Nova-AX service not serving during the execution window → observed: service online for the whole window — nova-ax status=online currentStartedAt=2026-07-30T13:04:42.981Z windowStart=2026-07-30T16:43:14.000Z windowEnd=2026-07-30T18:15:16.000Z
- C09 [attribution] — the "HTTP_STATUS:000" block on :6200 is attributable to the NCO service not serving during the execution window → observed: service online for the whole window — nco-backend status=online currentStartedAt=2026-07-30T15:14:59.503Z windowStart=2026-07-30T16:43:14.000Z windowEnd=2026-07-30T18:15:16.000Z

Both contradicted items are attribution-level: the report's literal wording records an observation (the calls returned
HTTP_STATUS:000), which this audit does not dispute. What the supervisor refutes is the cause that wording implies.

## Findings

### F-01 — The subject task was closed as verified by a non-assignee actor, and its own report does not record that

Bound assertions: C01, C03

The stored report is filed under assignee codex and declares "runId 없음 / 승인 0/6 / receiptId 없음". The ledger shows that vrun_93e0552c-0a82-44fb-8ae3-8ae226bdd2c3 — an approved 6/6 run produced by actor agy — was recorded at 2026-07-30T18:15:08.459Z, and its receipt was consumed at 2026-07-30T18:15:16.303Z under event nco-audit-approved:task_Z6gfmfEVrGGA5w-N:1785435316301, which is the NCO gateway's completion path. That is 8 seconds before the subject's own NCO row closed at 2026-07-30T18:15:16.000Z. The report's table is scoped to its audit target, but as the terminal record of task_Z6gfmfEVrGGA5w-N it reads as a statement that nothing was verified, while the ledger records that this very task was completed on a receipt the assignee neither produced nor mentions.

Consequence: Reading the assignee's report alone gives the opposite completion state from the ledger; only the ledger is authoritative, and reconciliation requires the actor field, not the report text.

### F-02 — The audit target now holds an approved run whose receipt was never bound

Bound assertions: C05, C06, C07

task_5qJo8TXshKPOFxo_ has since accumulated vrun_2bb99657-9312-4b2d-acd5-ad5ff8af52e3 (approved 6/6, actor ollama, 2026-07-30T19:02:04.789Z), and receipt vrcpt_30158391-b973-4cb6-993d-5ade7a6f8336 was issued but has zero rows in verification_receipt_consumptions. The NCO row is still status=reviewing with verificationStatus=pending. Issuing a receipt and binding it are separate steps; the second one never ran, so the approval produces no completion anywhere.

Consequence: An orphaned receipt raises no alarm of its own — the target stays in reviewing indefinitely and every later audit cycle re-derives the same 'not completed' verdict from a scope that has in fact already passed 6/6.

### F-03 — The "HTTP_STATUS:000" blockage is not attributable to either service being down

Bound assertions: C08, C09

The report lists the :6200 and :6300 calls returning HTTP_STATUS:000 as the reason the audit could not run. The process supervisor shows nova-ax online on a start that predates the window and nco-backend likewise, with neither restarting inside 2026-07-30T16:43:14.000Z .. 2026-07-30T18:15:16.000Z. Both services were serving for the entire window. A caller denied loopback egress by its sandbox receives connect EPERM, which curl surfaces as HTTP_STATUS:000 — indistinguishable from a refused connection without checking the server side.

Consequence: The implied remedy — retry once the services are back — waits on a condition that never held, so each cycle reproduces the same block; the actual fix is to run the binding call from a shell that has loopback egress.

## Assessment

Every ledger-level and filesystem-level assertion the report made about task_5qJo8TXshKPOFxo_ holds without exception:
at the moment it wrote, the target genuinely had no run, no receipt, no loop and no completion binding, and the two prior
receipts it declined to reuse did belong to another task and were already spent. Its refusal to claim completion was correct.
The defects are confined to causal attribution (F-03) and to what the report leaves unstated about its own task (F-01).
F-02 is a condition that arose after the report was filed and is recorded here as the open item this scope carries forward.

## Verification-relevant ledger state at audit time

- task_Z6gfmfEVrGGA5w-N: runs 1, consumed receipts 1, NCO status completed, assignee codex
- task_Z6gfmfEVrGGA5w-N: rejected receipt replays in activity_log 1 (codex@2026-07-30 18:15:16)
- task_5qJo8TXshKPOFxo_: latest run vrun_2bb99657-9312-4b2d-acd5-ad5ff8af52e3, unconsumed receipts 1, NCO status reviewing/pending
- Open remediation loops in org_nco-evolution/team_gov-evolution-learning: 0
- Rejected runs used to derive the binding-defect baseline: 8 runs, 24 failure strings (company scope; audited team has 0)
