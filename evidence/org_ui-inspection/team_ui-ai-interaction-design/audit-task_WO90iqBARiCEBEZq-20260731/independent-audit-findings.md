# Independent audit findings — `org_ui-inspection` / `team_ui-ai-interaction-design`

Subject task: `task_WO90iqBARiCEBEZq` (itself an audit report)
Verification run: `vrun_4edaf69f-01dd-478f-b0ec-99438a555781` — **approved 6/6**
Receipt: `vrcpt_9f1fd76e-8741-4e43-a0ec-a84db84ddfdd` → consumed `vuse_5681f831-32dd-4f79-a90b-d17117076230`

The subject is an audit report, so the unit of audit is the set of machine-checkable
assertions it makes. Each was re-adjudicated against ground truth independent of the
report's narrative: the Nova-AX SQLite ledger, the NCO SQLite ledger, both live HTTP
APIs, and the pm2 supervisor. 24 external executions, all exit 0.

## Assertion ledger — 17 adjudicated

| verdict | count | ids |
|---|---|---|
| upheld | 12 | C01 C02 C03 C04 C05 C06 C09 C11 C12 C13 C14 C16 |
| upheld at observation, since superseded | 4 | C07 C08 C10 C15 |
| **contradicted** | 1 | **C17** |

## Findings

### F1 (high) — a gateway-prefixed `event_id` was authored by the audit harness, not the gateway

The prior cycle's consumption `vuse_8a696fd7` carries
`event_id = nco-audit-approved:task_AHyCSPQjRaQjSTZY:1785434061289`. That prefix is the
documented signature of the NCO gateway's internal binding path
(`gateway.ts:2612`), and the standard provenance check for "did the gateway bind this?"
is exactly a prefix test on that string.

Ground truth contradicts the attribution:

- `nco-binding-response.txt` in the prior bundle records the gateway **refusing** the
  call: `{"error":"task_not_waiting_for_verification","status":"cancelled"}` HTTP 409.
- `consumption-request.json` in the same bundle shows the identical `id` string was
  composed locally by the audit harness and POSTed straight to `:6300/api/activity`,
  with `agentId=claude-code` and `agentName=ollama` — the latter mimicking the
  gateway's habit of writing the assignee into `agentName`.

The prior report described this as "the same path the gateway calls internally," which
is true of the AX endpoint but not of the caller. The consequence is that the
prefix-based provenance test yields a **false positive**: the ledger looks as though the
gateway bound the completion when the gateway had explicitly declined.

This audit's own binding does not share the defect — no `/api/activity` call was made
here, and `vuse_5681f831` was written by the gateway in response to a 200 from
`POST /api/tasks/task_WO90iqBARiCEBEZq/verification`.

### F2 (high) — 4 of 10 scope runs were approved on degenerate placeholder digests

`vrun_710b896f`, `vrun_95bd4d92`, `vrun_396ff47b`, `vrun_7fe7fbc6` — all actor
`sys_auto`, all **approved 6/6** — carry 64-character hex strings whose characters are
all identical (`1111…`, `2222…`, `4444…`, `5555…`, `6666…`). No such string can be the
SHA-256 of observed bytes. The six institutions format-check `evidenceHash` but never
confirm the digest corresponds to real bytes, so these pass.

### F3 (medium) — 6 of 9 scope receipts are never consumed

Approvals are produced without a corresponding completion binding. The receipts issued
to `designer` and `sys_auto` sit unconsumed; only the three `claude-code`/`agy` receipts
tied to real bindings were consumed.

### F4 (low) — C08 superseded

The team had 0 `verification_loops` rows when the report was written; it now has one
(`vloop_d6ffb967`, actor `agy`, status `completed`).

### F5 (informational) — the report's top-priority defect has since been remediated

`org_ui-inspection` held **0** work reports at report time and holds **10** now, first
created `2026-07-30 23:28:36`. One (`wr_N6HPUQiVuPLl47vr`, this team) is `submitted`;
the other nine are `pending`. The mandatory-work-report obligation is now being received
by this company, though 9 of 10 remain unsubmitted.

### F6 (medium) — team task failure rate unchanged

52 of 73 team tasks (71.2%) ended `cancelled`/`failed`/`timed_out` — 30 cancelled,
19 failed, 3 timed out. The prior report disclosed 70% and it has not improved.

### F7 (informational) — the subject was still awaiting its own binding

`task_WO90iqBARiCEBEZq` was `status=reviewing` with zero verification runs of its own,
which is why this directive exists. It is now `completed`.

## Post-binding side effect — F8 (medium), observed after submission

242 ms after the accepted completion, a **second** completion event for the same receipt
arrived with a random-UUID `event_id` (`562f5d7d-…`) and was rejected with
`verification receipt has already been consumed`. Unlike previously observed duplicate
replays, this rejection carried `directiveQueued: true, priority: 10`, which re-opened
`vdir_994deb78` — the very directive the accepted consumption had just completed. Seven
seconds later the dispatcher re-dispatched it (`attempt_count=10`, `deduplicated:true`).

Net state: the receipt is consumed, the NCO task is `completed`, no remediation loop was
created — but the scope still shows one dispatched `audit_required` directive for a
subject that is already fully bound. The duplicate replay, not this audit, is its cause.

## Residual, not remediated by this audit

- F2's four placeholder-digest approvals remain in the ledger (out of scope to rewrite).
- F3's six unconsumed receipts remain unconsumed.
- F6's 71% task failure rate is unanalysed; root cause is outside this audit's scope.
- F8's re-dispatched directive `vdir_994deb78` remains open.
