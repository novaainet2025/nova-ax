# CLI Core Team — Periodic Audit Evidence (org_nova-cli / team_cli-core)

- Artifact status: final
- Original task: `task_bDmKBswa-IaCooKd`
- Company: `org_nova-cli`
- Team: `team_cli-core` (CLI 코어 개발팀)
- Submitting actor: `agy`
- Observation time (UTC): `2026-07-30T16:07:17.331Z`
- Source of record: read-only SQLite rows, live REST/WebSocket probes, executable test output

## Work-report obligations

For 2026-07-30, NCO stores 184 obligations fleet-wide. Machine queries observed
182 submitted, 0 late-but-received, 2 waived,
and 0 pending or missed. Accepted terminal count:
184/184.

The 2026-07-29 baseline had 2 pending or missed obligations, so the
measured change is 2 fewer unreceived obligations.

Within `org_nova-cli`, 8 obligations were recorded for 2026-07-30 and
0 are unreceived.

### Target team slots

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
| am | `wr_NYH4PocZUsKphO9n` | submitted | 2026-07-30T00:43:08.000Z | `task_-TCo-6AtObaOYVBd` |
| pm | `wr_78aEELMtW2RuXIEx` | submitted | 2026-07-30T05:43:52.000Z | `task_VXhh3wAKdnoHb4HN` |

## Team charter surface (independent live probes)

The team owns NCO/Nova-AX REST + WebSocket integration, multi-provider hotswap, and config
parsing. Probed directly rather than asserted:

- NCO REST `/health`: HTTP 200
- NCO REST `/api/agents`: HTTP 200
- NCO REST `/api/tasks`: HTTP 200
- Nova-AX REST `/api/verification/oversight`: HTTP 200
- NCO WebSocket `127.0.0.1:6201`: `HTTP/1.1 101 Switching Protocols`,
  Sec-WebSocket-Accept valid = true
- Provider hotswap pool: 7 providers,
  7 agents online,
  7 registered in `/api/agents`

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

## Team task ledger

| Task status | Count |
|---|---|
| cancelled | 9 |
| completed | 83 |
| lease_expired | 2 |
| reviewing | 1 |
| running | 1 |
| timed_out | 1 |

## Verification and anti-seed state before the new run

The original task is `reviewing` with
verificationStatus=`pending`. Nova-AX holds
0 prior run(s) and 0 prior receipt(s) for this exact task id;
they are disclosed here and are not treated as the requested fresh run.

| Loop ID | Loop task | Status | Iteration | Latest run |
|---|---|---|---|---|
| `vloop_b59ed40f-df4d-4767-bfee-1a8228324b56` | `nova-cli-readiness-audit-20260730-team_cli-core` | completed | 1/5 | `vrun_09f986af-4c76-4c8c-a3b2-843d7d062c15` |

Open loops in scope: 0. Completed loops carry a matching approved terminal
attempt: true.

## Independent machine evidence

- NCO database quick_check: `ok`
- Nova-AX database quick_check: `ok`
- Verification suite (`npm run test:verification`) exit code: `0`
- Verification suite duration: `3905 ms`
- Regression guard: `passed`

This submission rests on file hashes, database rows, live protocol responses, and executable
test output. No self-reported score, work journal, or LLM assertion is offered as approval
evidence.
