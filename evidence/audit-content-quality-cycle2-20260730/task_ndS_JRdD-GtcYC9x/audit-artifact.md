# Nova-AX Periodic Audit Record — cycle 2

- Company: org_sns-blog
- Team: team_content-quality (고품질 검수팀)
- Audited NCO task: task_ndS_JRdD-GtcYC9x
- Audited task assignee: hermes
- Auditor actor: nova-ax-content-quality-auditor
- Record produced at: 2026-07-30T21:24:20.418Z (UTC)

## Scope

The audited deliverable is the stored completion report of task_ndS_JRdD-GtcYC9x, itself a periodic audit directive whose
own subject was task_9OPj9FvmKRfqHigN. 13 machine-checkable assertions were extracted from that report
and each was re-checked against ground truth independent of the report: the Nova-AX SQLite ledger, the NCO REST
ledger, the pm2 process supervisor and the filesystem.

Every assertion is judged as of 2026-07-30T19:06:28.415Z — the millisecond the subject's own completion event was consumed,
which bounds the state the report was describing. Where a fact later changed through activity by another actor, the
assertion stays upheld and is flagged as superseded rather than counted against the subject.

## Result

- Assertions extracted: 13
- Adjudicated: 13
- Upheld by independent evidence: 9
- Contradicted by independent evidence: 4 (C06, C07, C08, C13)
- Upheld but superseded since the window closed: 5

The split is systematic. Every claim the report makes about *ledger contents* is accurate for the moment it was
composed. Every claim it makes about *why it was blocked* is false, and the two false claims are the ones that
determine what happens next.

### Assertions upheld

- C01 — "검증 runId: 없음 (task_9OPj9FvmKRfqHigN 기준 run 0건)" → observed `0 run(s) at 2026-07-30T19:06:28.415Z` *(superseded since)*
- C02 — "기관별 판정: inspection / validation / measurement / performance / optimization / goal 모두 미검증" → observed `0 run(s) carrying verdicts at 2026-07-30T19:06:28.415Z` *(superseded since)*
- C03 — "receiptId: 없음 (해당 task 기준 receipt 0건)" → observed `0 receipt(s) at 2026-07-30T19:06:28.415Z` *(superseded since)*
- C04 — "원본 작업: reviewing, verificationStatus=pending" → observed `no run or receipt existed at 2026-07-30T19:06:28.415Z; NCO stamps its completion at 2026-07-30 20:47:34, after the window` *(superseded since)*
- C05 — "NCO POST 결박: 실행하지 않음" → observed `0 consumption(s) at 2026-07-30T19:06:28.415Z` *(superseded since)*
- C09 — "증거 경로 /Users/nova-ai/project/nova-ax/db/nova-ax.db" → observed `exists, 71413760 bytes`
- C10 — "증거 경로 /Users/nova-ai/project/nco/db/nco.db" → observed `exists, 975536128 bytes`
- C11 — "vloop_a246b6cc-6409-4b60-84a7-39205bb71b11는 completed 및 6/6 승인 상태" → observed `status completed, closing run vrun_eba2700b-0ea5-430b-8b69-d985ac06145c approved/6`
- C12 — "해당 루프는 pub_358633405030996903에 귀속된 과거 승인" → observed `pub_358633405030996903`

### Assertions contradicted

- C06 — "Nova-AX localhost:6300: HTTP 000 (연결 거부)" — asserted as a service outage → expected `the Nova-AX HTTP listener was down during the window`, observed `pm2 nova-ax online, current process started 2026-07-30T13:04:42.981Z (before the window opened at 2026-07-30T17:26:21.000Z, no restart since); it served the NCO gateway's POST /api/activity at 2026-07-30T19:06:28.415Z`
- C07 — "NCO localhost:6200: HTTP 000 (연결 거부)" — asserted as a service outage → expected `the NCO HTTP listener was down during the window`, observed `the NCO gateway minted completion event nco-audit-approved:task_ndS_JRdD-GtcYC9x:1785438388413 at 2026-07-30T19:06:28.413Z, inside the window 2026-07-30T17:26:21.000Z..2026-07-30T19:06:28.415Z`
- C08 — "현재 task의 Nova-AX 원장: runs / receipts / loops 모두 0" → expected `0 runs, 0 receipts, 0 loops for the subject task`, observed `1 run(s), 1 receipt(s), 0 loop(s) at 2026-07-30T19:06:28.415Z; vrun_ee903b05-eebb-472c-9257-9ac01c4cdf6f was recorded 8.787s before the window closed`
- C13 — "서비스 복구 후 현재 task에 대해 새 증거를 제출해야 합니다" — remediation conditioned on service recovery → expected `a service outage existed that had to be recovered before resubmission`, observed `no outage: Nova-AX online continuously from 2026-07-30T13:04:42.981Z, and both listeners demonstrably served traffic at 2026-07-30T19:06:28.413Z`

## Findings

### F-01 — "HTTP 000" was reported as a service outage while both listeners were provably serving

Bound assertions: C06, C07

The report lists "Nova-AX localhost:6300: HTTP 000 (연결 거부)" and "NCO localhost:6200: HTTP 000 (연결 거부)" under 남은 실패, attributing its blockage to the two services being down. The pm2 supervisor shows the nova-ax process online with its current start at 2026-07-30T13:04:42.981Z, before the window opened at 2026-07-30T17:26:21.000Z, with no restart since — so it covered the window end to end. Decisively, consumption row vuse_d54e87dc-b758-4195-a052-7ec810805405 carries event id nco-audit-approved:task_ndS_JRdD-GtcYC9x:1785438388413, whose trailing millisecond resolves to 2026-07-30T19:06:28.413Z, inside the window. That id is minted by the NCO gateway, and the row is written by Nova-AX only after the gateway POSTs /api/activity to port 6300 over HTTP (nco/src/server/gateway.ts:1030 uses fetch, not an in-process call). A single row therefore proves both listeners accepted traffic at 2026-07-30T19:06:28.413Z. The observation "HTTP 000" is credible; the attribution "서비스 오프라인" is false.

Consequence: The blockage was local to the worker's own egress, not to the services, so every remedy derived from the outage reading targets a fault that does not exist.

### F-02 — The remediation prescription is conditioned on an event that never occurs

Bound assertions: C13

The report closes with "서비스 복구 후 현재 task에 대해 새 증거를 제출해야 합니다", making resubmission wait on a service recovery. Since F-01 establishes that neither service was ever down, there is no recovery to wait for. The prescription is therefore unsatisfiable by construction: any later cycle that follows it will observe the same local egress failure, read it the same way, and stop at the same point.

Consequence: The audit task is placed in a self-perpetuating blocked state; the prescription must instead be to bind from a shell that has loopback egress.

### F-03 — The report states its own task holds zero ledger rows while an approved 6/6 run for it already existed

Bound assertions: C08

The report asserts "현재 task의 Nova-AX 원장: runs / receipts / loops 모두 0". At the window close the ledger held 1 run and 1 receipt for task_ndS_JRdD-GtcYC9x: run vrun_ee903b05-eebb-472c-9257-9ac01c4cdf6f was recorded at 2026-07-30T19:06:19.628Z, 8.787 seconds before the task closed, and receipt vrcpt_1a67f5a7-8b17-4611-8aa3-8dd8ddf69512 was issued in the same transaction. The loops count of 0 is correct. The run and receipt were produced by a concurrent auditor rather than by the subject, so the claim was defensible when first composed — but it was never re-checked before the task was closed as complete.

Consequence: The report shipped a ledger claim that its own ledger contradicted seconds later, which is exactly the state a completion gate exists to catch.

### F-04 — A self-declared blocked audit was recorded as completed at 100% progress

Bound assertions: none (structural finding)

The stored response opens with the prefix "status:", which the response contract reserves for blocked or partial work, and its body states "감사 미완료". The NCO row nonetheless carries status "completed" at progress 100, assigned to "hermes". The completion path accepted a report that declares itself incomplete.

Consequence: Blocked audits are indistinguishable from finished ones at the ledger level, so the backlog of unfinished audits is invisible to any consumer reading task status alone.

### F-05 — A queued directive still carries a blocking condition that has since cleared

Bound assertions: none (structural finding)

Directive vdir_4d0bd50e-46d6-4083-a56c-496aa2b4df0f for subject task_9OPj9FvmKRfqHigN has been queued since 2026-07-30T13:38:19.442Z with attempt_count 14, and its recorded last_error is "NCO audit task completed without a consumed 6/6 receipt". That condition no longer holds: task_9OPj9FvmKRfqHigN received a consumed 6/6 receipt at 2026-07-30T20:47:34.101Z (event nco-audit-approved:task_9OPj9FvmKRfqHigN:1785444454099), and its NCO row reads "completed" as of 2026-07-30 20:47:34. The directive was not cancelled and is still scheduled to retry at 2026-07-30T21:50:30.265Z.

Consequence: The directive reconciler does not close directives whose blocking condition has been satisfied, so retry pressure accumulates against work that is already done.

## Assessment

task_ndS_JRdD-GtcYC9x did not complete the audit it was assigned, and its own report says so. The report is materially
accurate about the ledger and materially wrong about the cause of its blockage. Because the stated cause is a service
outage that did not happen, the remedy it prescribes cannot ever be met, and the same directive returns each cycle in
the same state.

The correct remedy is not to wait for a service to recover but to perform the binding step from a shell with loopback
egress — which is how this record and its accompanying submission were produced.

## Verification-relevant ledger state at audit time

- task_ndS_JRdD-GtcYC9x: NCO status completed at 100% progress, report prefix "status:"
- task_ndS_JRdD-GtcYC9x cycle-1 artifacts: run vrun_ee903b05-eebb-472c-9257-9ac01c4cdf6f approved 6/6, receipt vrcpt_1a67f5a7-8b17-4611-8aa3-8dd8ddf69512, consumed as nco-audit-approved:task_ndS_JRdD-GtcYC9x:1785438388413
- task_ndS_JRdD-GtcYC9x remediation loops: 0
- task_9OPj9FvmKRfqHigN: NCO status completed, receipt consumed at 2026-07-30T20:47:34.101Z
- vloop_a246b6cc-6409-4b60-84a7-39205bb71b11: completed, owned by pub_358633405030996903
- Open remediation loops in org_sns-blog/team_content-quality: 0
- Queued directives in team_content-quality: vdir_4d0bd50e-46d6-4083-a56c-496aa2b4df0f (attempt 14, condition cleared)
- nova-ax process: online since 2026-07-30T13:04:42.981Z; nco-backend: online since 2026-07-30T20:10:33.301Z
