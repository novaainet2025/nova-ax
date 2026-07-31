# Nova-AX Periodic Audit Record — team_content-quality

- Company: org_sns-blog
- Team: team_content-quality
- Audited NCO task: task_9nNCZaa5PEgnkEhQ
- Auditor actor: cursor-agent
- Record produced at: 2026-07-31T03:35:14.154Z (UTC)

## Scope

This record audits the content-quality team's verification posture and the subject audit task's ledger state.
Every claim below is backed by readonly SQLite rows or live HTTP response bodies collected in this run.

## Ground truth snapshot

- Subject NCO status: reviewing progress=0 assigned_to=codex
- Subject response prefix: "status: [부분 감사·차단] 이번 감사의 새 Nova-AX 실행은 생성되지 않아 6/6 승인 및 완료 "
- Runs for subject: 4 (approved 6/6: 3)
- Receipts for subject: 3 (unconsumed: 2)
- Open remediation loops (team): 0
- Queued directives (team): 2
- Rejected runs (team, all-time in DB): 24
- Team verification runs dated today: 0
- AX healthy: true (HTTP 200)
- NCO healthy: true (HTTP 200)
- Oversight compliantScopes: 1

## Findings

### F-01 — Prior auditor claimed service blockage while both listeners were healthy

The stored subject response for task_9nNCZaa5PEgnkEhQ opens with "status: [부분 감사·차단]" and attributes blockage to HTTP/MCP unavailability. Independent probes at 2026-07-31T03:35:14.154Z observed AX /api/health HTTP 200 healthy=true and NCO /api/health HTTP 200 healthy=true. Therefore the prior blockage attribution is not an ambient service outage; loopback HTTP works from this shell.

### F-02 — Subject task holds unconsumed 6/6 receipts that were never bound

Ledger shows 3 approved 6/6 run(s) and 2 unconsumed receipt(s) for task_9nNCZaa5PEgnkEhQ: vrcpt_f37a8cb6-58ea-4093-bcfe-834daaa7ad64 (run vrun_4adffc49-1c50-43ad-ab16-dcb4d29c544e, actor codex); vrcpt_6736dddc-7066-43ee-adfa-5ebb39e802b9 (run vrun_7c752dcc-f30a-46c7-b615-ac43e56bf96b, actor claude-code) . Prior approved runs cannot substitute for a new audit-cycle run; this cycle submits fresh evidence and binds its own receipt.

### F-03 — Team scope is currently compliant with zero open remediation loops

Oversight totals at audit time: compliantScopes=1, failedScopes=0, unverifiedScopes=0, activeRemediationLoops=0, SQLite open loops for team_content-quality: 0, completed loops historically: 10.

### F-04 — Queued audit directives still retry after fetch failures

Queued/dispatched directives for team_content-quality: 2. vdir_6a238460-f577-4897-9e60-95265329c34f type=audit_required attempts=6 subject=task_8nzUF4w1izEX-ocB last_error="NCO audit task status unavailable: fetch failed". vdir_b5e46c54-6c38-499e-8e79-7077282dd138 type=audit_required attempts=16 subject=task_9nNCZaa5PEgnkEhQ last_error="NCO audit task status unavailable: fetch failed".

## Assessment

The subject audit task is in reviewing and requires a fresh 6/6 Nova-AX run plus NCO receipt binding.
Prior unconsumed receipts prove earlier approvals existed but do not satisfy this cycle's new-run requirement.
Services are reachable; this shell submits independent machine evidence and binds the resulting receipt.
