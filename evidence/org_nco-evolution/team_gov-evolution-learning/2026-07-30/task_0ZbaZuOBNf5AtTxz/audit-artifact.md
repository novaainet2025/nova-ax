# Nova-AX Periodic Audit Record

- Company: org_nco-evolution
- Team: team_gov-evolution-learning
- Audited NCO task: task_0ZbaZuOBNf5AtTxz
- Auditor actor: nova-ax-gov-evolution-learning-auditor
- Record produced at: 2026-07-30T21:37:13.061Z (UTC)

## Scope

The audited deliverable is the stored Continuous Learning report of task_0ZbaZuOBNf5AtTxz, filed under assignee
codex. That task was dispatched under an explicit tool ban — "텍스트만 응답, 도구/커맨드 사용 금지" —
so every figure in it was either injected into its prompt or reasoned from that injection. This audit does the
opposite: 24 machine-checkable assertions were extracted from the report and each was re-checked
against ground truth the subject could not read — the NCO SQLite ledger, the Nova-AX SQLite ledger and the filesystem.

Team counts are reported at both bounds of the subject's execution window
(2026-07-30T18:01:04.000Z .. 2026-07-30T21:36:14.000Z), taken from the NCO row rather than from the
report, and an aggregate assertion is marked contradicted only when it fails at both bounds. No verdict here depends on
which instant the injected aggregate was computed at.

## Result

- Assertions extracted: 24
- Adjudicated: 24
- Upheld by independent evidence: 19
- Contradicted by independent evidence: 5 (C17, C18, C19, C20, C21)
- Claims excluded as not adjudicable, with reasons recorded: 2

### Assertions upheld

- C01 [ledger] — task_8Z0eCM6AeY7WtDk3 NCO status is "failed" → observed `failed`
- C02 [ledger] — task_8Z0eCM6AeY7WtDk3 stored response contains the quoted PathGuard sentence verbatim → observed `true`
- C03 [ledger] — task_D4lykkvjOjq3Txlu NCO status is "failed" → observed `failed`
- C04 [ledger] — task_D4lykkvjOjq3Txlu stored response contains the quoted curl :6300 failure line verbatim → observed `true`
- C05 [ledger] — learning event 4578 is a failover_dispatch whose auto_applied flag is 0 → observed `failover_dispatch/0`
- C06 [ledger] — learning event 4578 records retryCount=1 → observed `1`
- C07 [ledger] — learning event 4812 is a failover_dispatch whose auto_applied flag is 0 → observed `failover_dispatch/0`
- C08 [ledger] — learning event 4812 records retryCount=1 → observed `1`
- C09 [ledger] — task__IhkK9T9s085QlyT NCO status is "completed" → observed `completed`
- C10 [ledger] — task__IhkK9T9s085QlyT carries no result_json → observed `true`
- C11 [ledger] — task__IhkK9T9s085QlyT carries no evidence_json → observed `true`
- C12 [ledger] — task_CoVxpQ6cOW_lrYoj NCO status is "completed" → observed `completed`
- C13 [ledger] — task_CoVxpQ6cOW_lrYoj stored response is an unexecuted tool-call form, not a deliverable → observed `true`
- C14 [ledger] — task_CoVxpQ6cOW_lrYoj carries neither result_json nor evidence_json → observed `true`
- C15 [arithmetic] — the stated 7-day completion rate 68.0% is what 17/25 yields → observed `68`
- C16 [arithmetic] — the stated cumulative completion rate 53.1% is what 17/32 yields → observed `53.1`
- C22 [aggregate] — the team's cumulative failed count is 3 → observed `3 at window open / 5 at window close`
- C23 [filesystem] — cited evidence path /Users/nova-ai/project/nco/db/nco.db exists and is non-empty → observed `true`
- C24 [filesystem] — cited evidence path /Users/nova-ai/project/nova-ax/db/nova-ax.db exists and is non-empty → observed `true`

### Assertions contradicted

- C17 [quarantine] — the runId asserted by task__IhkK9T9s085QlyT has no independent record, so it cannot be promoted → observed `independent record exists — vrun_b8513ba6-d86c-4d06-be97-cc425946fb64 status=approved passed=6/6 actor=cursor-agent at 2026-07-30T10:51:36.198Z`
- C18 [quarantine] — the receiptId asserted by task__IhkK9T9s085QlyT has no independent record, so it cannot be promoted → observed `independent record exists — vrcpt_dd571d8c-9535-4b72-bbab-dd31e964f53c issued 2026-07-30T10:51:36.198Z against run vrun_b8513ba6-d86c-4d06-be97-cc425946fb64`
- C19 [quarantine] — the completion-event binding asserted by task__IhkK9T9s085QlyT has no independent record, so it cannot be promoted → observed `independent record exists — vuse_390b22e5-9782-4c3d-8695-b8d892d52fc1 consumed the receipt at 2026-07-30T10:51:36.209Z under event c0542a0d-6dde-48ce-bbc0-807da0170508`
- C20 [aggregate] — the team's cumulative task total is 32 → observed `26 at window open / 39 at window close`
- C21 [aggregate] — the team's cumulative completed count is 17 → observed `19 at window open / 23 at window close`

### Claims excluded from adjudication

- N01 — the injected figure "cursor-agent 상태=error" described the agent at observation time
  Reason: the agents table keeps no status history; its updated_at is refreshed by every heartbeat (cursor-agent currently status=idle updated_at=2026-07-30 21:37:11), so the value at the subject's observation instant is not recoverable
- N02 — the injected per-agent success rates and 24-hour failure counts (codex 90%/13, cursor-agent 96%/0, ollama 88%/16, agy 87%/2)
  Reason: these are computed aggregates served by /api/agents and never persisted as a snapshot, so no retained row reproduces the values as of the subject's observation instant

## Findings

### F-01 — The report quarantined a verified outcome that the ledger records in full

Bound assertions: C17, C18, C19

The report examined `task__IhkK9T9s085QlyT`, observed that it is `completed` and claims "6/6 approved" in natural
language while carrying no `result_json` and no `evidence_json`, and concluded that its runId, receiptId and
completion-event binding "독립적으로 확인되지 않았으므로 승격할 수 없습니다" — quarantined as unpromotable. The Nova-AX ledger
records all three. vrun_b8513ba6-d86c-4d06-be97-cc425946fb64 is status=approved with
6/6 institutions passed, produced by actor
cursor-agent at 2026-07-30T10:51:36.198Z. Receipt
vrcpt_dd571d8c-9535-4b72-bbab-dd31e964f53c was issued against that run, and
vuse_390b22e5-9782-4c3d-8695-b8d892d52fc1 spent it at 2026-07-30T10:51:36.209Z under
event c0542a0d-6dde-48ce-bbc0-807da0170508 — the exact event id the quarantined task named.

The report's literal wording is defensible: under its tool ban it genuinely could not confirm these, and declining to
promote an unconfirmed claim is the behaviour its charter asks for. What the ledger refutes is the durability of the
quarantine. The evidence existed at the moment the report was written and sat one table read away.

Consequence: the promotion gate has no ledger-read step, so a true, fully-recorded verification outcome is filed as
unpromotable. Because the quarantine list is carried forward, each cycle re-derives the same verdict from evidence that
has been available since 2026-07-30T10:51:36Z, and the team's learning record accumulates false negatives that no later
cycle is positioned to clear.

### F-02 — The team aggregates the report was handed match the ledger at neither bound of its execution window

Bound assertions: C20, C21

The report restates an injected `/api/teams` aggregate of 32 cumulative tasks and 17 completed. The NCO ledger for
this team holds 26 tasks at the window's opening instant and
39 at its closing instant; completed is 19 and
23 respectively. 32 and 17 are not the ledger's value at either bound — 32 sits
between the two totals and 17 is below both completed counts, so neither figure is explained by drift during execution.
The failed count of 3 does hold at the opening bound (C22), which shows the divergence is selective rather than a
uniform offset.

The report is not the origin of this error and handled it with care: it flagged that the 7-day and cumulative rates
"기간과 상태 정의가 달라 직접 비교할 수 없습니다" and its arithmetic on the numbers it was given is exact (C15, C16).

Consequence: the aggregate that reaches a tool-banned learning agent is not reconcilable with the ledger, and every
learning derived from it inherits an error the agent has no means to detect. A rate computed correctly from wrong inputs
still reads as a verified metric once promoted.

### F-03 — The previous cycle's open item is still open

Bound assertions: none — this is carried forward from the prior audit of this scope, not extracted from the report.

task_5qJo8TXshKPOFxo_ holds receipt vrcpt_30158391-b973-4cb6-993d-5ade7a6f8336
(issued 2026-07-30T19:02:04.789Z, actor
ollama) with zero rows in
verification_receipt_consumptions. Its NCO row is still status=reviewing with
verificationStatus=pending. Issuing a receipt and binding it are separate steps and the
second one has still not run.

Consequence: an orphaned receipt raises no alarm of its own. The target stays in reviewing indefinitely, and this is the
same condition the previous cycle recorded — it has survived a full audit cycle without being cleared.

## Assessment

Every assertion the report made about a specific stored record holds without exception. The two failed tasks it cites are
`failed` in the ledger and the error text it quotes appears in their stored responses verbatim; both failover_dispatch
learning events carry auto_applied=0 and retryCount=1 exactly as described; both tasks it flags as completed-without-
evidence are `completed` with null result_json and evidence_json, and the malformed one does store a raw
`<function>listFiles</function>` form instead of a deliverable. Its arithmetic is exact and its own calibration language
is accurate.

The defects are not in what the report observed but in what it was given and what it was permitted to reach. F-02 is an
input it could not audit; F-01 is a conclusion that its tool ban forced and that the ledger overturns. F-03 is the open
item this scope carries forward.

## Verification-relevant ledger state at audit time

- task_0ZbaZuOBNf5AtTxz: NCO status reviewing, assignee codex
- Open remediation loops in org_nco-evolution/team_gov-evolution-learning: 0
- Rejected runs used to derive the binding-defect baseline: 8 runs, 24 failure strings (company scope; audited team has 0)
- Carried-forward unconsumed receipts on task_5qJo8TXshKPOFxo_: 1
