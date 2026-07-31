# CLI Core Team — Periodic Audit Evidence (org_nova-cli / team_cli-core)

- Artifact status: final
- Audit subject task: `task_XOBXQy8wilWjkSJD`
- Nested completed subject: `task_bDmKBswa-IaCooKd`
- Company: `org_nova-cli`
- Team: `team_cli-core` (CLI 코어 개발팀)
- Submitting actor: `cursor-agent`
- Observation time (UTC): `2026-07-31T03:45:09.206Z`
- Source of record: read-only SQLite rows, live REST/WebSocket probes, executable test output

## Work-report obligations

For 2026-07-30 (last fully-received fleet day), NCO stores 184 obligations.
Machine queries observed 182 submitted, 0 late-but-received,
2 waived, and 0 pending or missed.
Accepted terminal count: 184/184.

Baseline 2026-07-29 had 2 unreceived obligations
(delta: 2).

Within `org_nova-cli` on 2026-07-30: 8 obligations,
0 unreceived.

### Target team slots (2026-07-30)

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
| am | `wr_NYH4PocZUsKphO9n` | submitted | 2026-07-30T00:43:08.000Z | `task_-TCo-6AtObaOYVBd` |
| pm | `wr_78aEELMtW2RuXIEx` | submitted | 2026-07-30T05:43:52.000Z | `task_VXhh3wAKdnoHb4HN` |

### Target team today (2026-07-31) — AM late remediation included

| Slot | Work-report ID | Status | Submitted at | Lateness |
|---|---|---|---|---|
| am | `wr_DaUIfSdvnFItFzTr` | submitted | 2026-07-31T03:43:25.506Z | lateness=74m |

Fleet 2026-07-31 still has 80 unreceived obligations across other teams;
this audit does not claim fleet-wide clearance for the incomplete current day.

## Team charter surface (independent live probes)

- NCO REST `/health`: HTTP 200
- NCO REST `/api/agents`: HTTP 200
- NCO REST `/api/tasks`: HTTP 200
- Nova-AX REST `/api/verification/oversight`: HTTP 200
- NCO WebSocket `127.0.0.1:6201`: `HTTP/1.1 101 Switching Protocols`,
  Sec-WebSocket-Accept valid = true
- Provider hotswap pool: 7 providers,
  7 agents online,
  7 registered

| Surface assertion | Result |
|---|---|
| ncoRestHealthy | true |
| ncoRestAgentsReachable | true |
| ncoRestTasksReachable | true |
| novaAxRestReachable | true |
| ncoWebsocketHandshake101 | true |
| ncoWebsocketAcceptValid | true |
| multiProviderPoolNonEmpty | true |
| configFilesParsed | true |

## Nested subject corroboration

Nested task `task_bDmKBswa-IaCooKd` status=`completed`,
verificationStatus=`approved`,
approved runs=1,
consumed receipts=1.

## Team task ledger

| Task status | Count |
|---|---|
| cancelled | 10 |
| completed | 85 |
| failed | 8 |
| lease_expired | 2 |
| queued | 1 |
| reviewing | 1 |
| timed_out | 2 |

## Verification and anti-seed state before the new run

Subject `task_XOBXQy8wilWjkSJD` is `reviewing` with
verificationStatus=`pending`.
Prior runs for this task id: 0. Prior receipts: 0.

| Loop ID | Loop task | Status | Iteration | Latest run |
|---|---|---|---|---|
| `vloop_b59ed40f-df4d-4767-bfee-1a8228324b56` | `nova-cli-readiness-audit-20260730-team_cli-core` | completed | 1/5 | `vrun_09f986af-4c76-4c8c-a3b2-843d7d062c15` |

Open loops in scope: 0. Completed loops carry matching approved terminal
attempt: true.

## Independent machine evidence

- NCO database quick_check: `ok`
- Nova-AX database quick_check: `ok`
- Verification suite (`npm run test:verification`) exit code: `0`
- Verification suite duration: `22335 ms`
- Surface probe duration: `3211 ms`
- Regression guard: `passed`

This submission rests on file hashes, database rows, live protocol responses, and executable
test output. No self-reported score, work journal, or LLM assertion is offered as approval
evidence.
