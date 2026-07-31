# task_audit_6 — Reseed Remediation Audit Report

- Scope: `org_nco-command` / `team_gov-command-routing`
- Verification task: `task_audit_6`
- Remediation loop: `vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad`, iteration 1
- Evidence root: `evidence/org_nco-command/team_gov-command-routing/2026-07-30/task_audit_6-reseed-vloop609/`
- Report generated: 2026-07-30 (UTC)

## 1. Verification run

| Field | Value |
|---|---|
| runId | `vrun_dc92c0b7-8796-4bf7-bc62-5f1c1a50e0a9` |
| submitted to | live Nova-AX server `127.0.0.1:6300`, `POST /api/verification/runs` |
| status | approved, 6/6 |
| evidenceDigest | `e447b58052bf4fd90d5801435dc7a1fcb39ebb4852762431df2b50109b8dc081` |
| createdAt | `2026-07-30T15:56:38.121Z` |
| receiptId | `vrcpt_4cc77321-23e4-417a-b76a-215920814347` |

| Institution | Decision | Failures |
|---|---|---|
| inspection (검사기관) | passed | none |
| validation (검증기관) | passed | none |
| measurement (실측기관) | passed | none |
| performance (성능테스트기관) | passed | none |
| optimization (최적화기관) | passed | none |
| goal (목표달성 체크기관) | passed | none |

## 2. Completion binding

| Field | Value |
|---|---|
| eventId | `a026d49c-1ebf-4516-a83f-75e7a20f2836` |
| action | `task_complete` (the only string that consumes a receipt) |
| HTTP | 200 `{"ok":true,"status":"task_complete"}` |
| consumption row | `vuse_b5482539-a5e5-40af-b2a0-a5d0d4acf0e9` at `2026-07-30T15:56:58.572Z` |
| audit event | `completion_accepted`, actor `smarty` = receipt actor, `2026-07-30T15:56:58.574Z` |
| replay probe | same receipt, new eventId → HTTP 409 `verification receipt has already been consumed` |

## 3. Reseed actions

All 13 corrective actions of iteration 1 are `resolved` in `verification_remediations`:
goal 2, inspection 1, measurement 2, optimization 2, performance 2, validation 4.

The two reported failure classes were fixed at the source, not restated:

- **evidence is not independently produced** — every provenance producer
  (`nco-work-report-ledger-probe`, `npm-test-runner`, `work-report-regression-guard`,
  `sha256-integrity-manifest`, `artifact-ui-presence-classifier`, `goal-attestation-compiler`)
  differs from the submitting actor `smarty`, and each is a script whose output is
  hashed into `integrity-manifest.json`.
- **evidence timestamp is in the future** — every `observedAt` is emitted by
  `new Date().toISOString()` (UTC). The host runs KST (UTC+9); the earlier bundle's
  local-time stamps read as up to nine hours ahead of the authority's clock.

## 4. Evidence index

| File | SHA-256 | Institution |
|---|---|---|
| `audit-artifact.md` | `d33237f4479716e9f5fe44903908fddd8faac3e57f4618fd049460a62ccf8623` | inspection |
| `integrity-manifest.json` | `a86d1eaa80f7f571678ea032e4c5a493e5250fc3469adcb1f3937a18ab9d24f6` | validation |
| `ui-classification.json` | in manifest | validation (UI classification, required=false) |
| `measurement.json` | in manifest | measurement, goal |
| `verification-suite.log` | in manifest | performance (exit 0) |
| `regression-guard.json` | in manifest | performance, optimization |
| `goal-attestation.json` | `7a197ea7e7d3105bde4951c7b485339ef7c3b38028ee0e21fafc8a615e5baf53` | goal |

Measured result: 184 work-report obligations on 2026-07-30 across 2 companies,
13 departments and 77 teams; 182 submitted, 2 waived, 0 pending/late/missed.
Baseline 2026-07-29: 3 noncompliant of 182 (acceptance 98.35% → 100%).

## 5. Residual

`vrcpt_dd1c2035-7bf7-4d97-921f-ed72a6ed9ed5` and `vrcpt_a1d37e26-74a8-4493-95ed-ae1b8b716530`
are earlier receipts for the same task that were never consumed. They are superseded by
`vrcpt_4cc77321-…`; a task carries one authoritative completion, so they are left unconsumed.

`vdir_582eb0e4-3e54-4c45-8304-7bc3b7c27fc4` (`audit_required`, subject `task_audit_6`) was
created by the accepted completion and dispatched to NCO task `task_LhgtYld8Rws-HjXJ`.
That is the next audit cycle, not an unresolved failure of this one.
