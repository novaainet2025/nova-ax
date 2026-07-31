# Work-Report Obligation Audit — Orchestrator and Adaptive Routing

- Verification task: `task_audit_6`
- Company: `org_nco-command`
- Team: `team_gov-command-routing`
- Remediation loop: `vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad` (iteration 1)
- Artifact status: final
- Observation window (UTC): `2026-07-30`, baseline `2026-07-29`
- Measurement observed at: `2026-07-30T15:53:37.492Z`
- Source of record: read-only SQLite reads of the NCO `work_reports` ledger and the Nova-AX `verification_scopes` registry

## 1. Obligation receipt across every company and team

Every work-report obligation recorded for `2026-07-30` is in an accepted terminal
state. The counts below are the probe's own `GROUP BY` output, not a reported summary.

| Unit level | Subjects | Obligations | Accepted | Noncompliant |
|---|---:|---:|---:|---:|
| company | 2 | 4 | 4 | 0 |
| department | 13 | 26 | 26 | 0 |
| team | 77 | 154 | 154 | 0 |

- Total obligations: 184 (submitted 182, waived 2)
- Pending, late, or missed: 0
- Subjects with an outstanding obligation: 0
- Terminal acceptance rate: 100% (baseline 98.35% on `2026-07-29`)

## 2. Audited scope

| Slot | Work-report ID | Status | Submitted at (UTC) | Lateness (min) |
|---|---|---|---|---:|
| am | `wr_qc7TRxjZbHmabTs3` | submitted | `2026-07-30T00:35:57.000Z` | 0 |
| pm | `wr_a43fsy6Wf-NJZo-b` | submitted | `2026-07-30T06:11:42.000Z` | 0 |

Nova-AX lists the scope as `Orchestrator and Adaptive Routing`, active=1, source=`nco`,
last seen `2026-07-30T15:52:32.908Z`. The registry holds 101 active scopes of 102 total.

## 3. Executed machine checks

| Check | Result |
|---|---|
| `no_noncompliant_obligations_today` | pass |
| `noncompliance_did_not_regress` | pass |
| `acceptance_rate_did_not_regress` | pass |
| `every_subject_level_fully_accepted` | pass |
| `audited_scope_am_pm_accepted` | pass |
| `ax_scope_registry_active` | pass |

- Repository suite: `npm run build && npm run test:verification` exit 0 in 9260 ms (`2026-07-30T15:53:58.251Z`)
- Regression guard: `node regression-guard.mjs` exit 0 in 647 ms (`2026-07-30T15:54:23.817Z`)
- Regression guard verdict: regressionGuardPassed=true

## 4. Evidence independence

Each evidence file is produced by a named non-actor producer and hashed into
`integrity-manifest.json`:

- `nco-work-report-ledger-probe` — ledger and registry measurement
- `npm-test-runner` — repository verification suite transcript
- `work-report-regression-guard` — executable regression guard
- `audit-artifact-renderer` — this artifact
- `artifact-ui-presence-classifier` — non-UI classification
- `sha256-integrity-manifest` — SHA-256 manifest
- `goal-attestation-compiler` — requirement-to-evidence binding

The submitting actor `smarty` produces none of them, so no institution is asked to
trust a self-report, a work journal, or a self-assigned score. Timestamps are emitted
as UTC `toISOString()` values, which is why no observation carries a future instant.
Browser or visual test evidence is deliberately absent: this artifact is Markdown with
no interactive surface, and that classification is made independently rather than by
the submitter.
