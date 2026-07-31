# Nova-AX audit — org_technology-porting / team_tech-port-04-baseline-benchmark

**Subject:** NCO task `task_lhKDGqrtaro54WZk` (itself an audit report on `task_K34cCCDsbmzvB8FR`)
**Subject NCO status:** completed @ 2026-07-30 22:12:27
**Subject response sha256:** `1004f5f9a89f31191d8d5516ec15deb63b3ce3abfa977b877ed6222fe3268438` (3095 chars)
**Auditor evidence observedAt:** 2026-07-30T23:23:19.026Z
**Status:** final

## 1. Method

The subject of this audit is an audit report, so its *assertions* are the audit unit, not its
grades. Every machine-checkable claim in the subject's `response` was numbered `C01`..`C18`
and re-decided against ground truth that is independent of the subject's prose:

- Nova-AX ledger `/Users/nova-ai/project/nova-ax/db/nova-ax.db` (read-only)
- NCO ledger `/Users/nova-ai/project/nco/db/nco.db` (read-only)
- NCO REST `http://127.0.0.1:6200`
- filesystem hashes, mtimes and git history
- **re-execution of the subject's own attached harness** `/Users/nova-ai/project/nova-ax/scripts/audit-techport04-baseline-benchmark.mjs`

Verdict vocabulary, fixed before adjudication so it cannot be chosen to suit a result:

| verdict | meaning |
|---|---|
| `upheld` | true against ground truth now |
| `upheld (time-qualified)` | true when the subject sampled it; superseded by later drift inside or after its reporting window `2026-07-30T21:03:06Z`..`2026-07-30T22:12:27Z` |
| `contradicted` | false throughout the subject's reporting window |

No self-reported score, work journal or LLM narrative was used as ground truth
(`subjectProseUsedAsGroundTruth: false`).

## 2. Assertion adjudication

Total 20 · upheld 18 ·
time-qualified 2 ·
contradicted 0 ·
unadjudicated 0

| id | verdict | claim | ground truth |
|---|---|---|---|
| C01 | upheld | vrun_1fe6f2cf-4498-4f37-922c-638fb31b8bfb is 6/6 approved for task_K34cCCDsbmzvB8FR by actor claude-code at 2026-07-30T21:54:54Z | `ax-ledger:verification_runs` |
| C02 | upheld | receipt vrcpt_acb63286-d2b2-43b3-b70b-44457089fbe1 was issued on that run with evidenceDigest 404e285c... | `ax-ledger:verification_receipts` |
| C03 | upheld | all six institutions returned approved with zero failure strings | `ax-ledger:verification_runs.results_json` |
| C04 | upheld | all three measured KPIs meet target (gateway regression >=1 pass, 0 failing tests, 0 tsc errors) | `re-execution of subject harness` |
| C05 | upheld | POST /api/tasks/task_K34cCCDsbmzvB8FR/verification returns 409 task_not_waiting_for_verification (status=completed) | `nco-rest:/api/tasks/:id` |
| C06 | upheld | agy run vrun_bfe9464e-a0b5-4e68-bda5-a611ce883551 (6/6) receipt vrcpt_b13755da was consumed as vuse_91c63a7e on event nco-audit-approved:task_K34cCCDsbmzvB8FR:1785435889606 | `ax-ledger:runs+receipts+consumptions` |
| C07 | upheld | NCO task_K34cCCDsbmzvB8FR metadata records verificationStatus=approved with receipt vrcpt_b13755da | `nco-rest:/api/tasks/:id metadata_json` |
| C08 | upheld | the subject deliberately left its own receipt vrcpt_acb63286-d2b2-43b3-b70b-44457089fbe1 unconsumed | `ax-ledger:verification_receipt_consumptions` |
| C09a | upheld | directives vdir_38ef3ff1 and vdir_f12b2383 are both completed | `ax-ledger:verification_directives` |
| C09b | upheld (time-qualified) | queued/dispatched directives in this scope = 0 | `ax-ledger:verification_directives` |
| C09c | upheld | activeRemediationLoops = 0 (no open counter-seed loop) in the audited scope | `ax-ledger:verification_loops` |
| C10 | upheld | wr_KgQ6oSYIYGKqDOqh is missed with no source_task_id and no body; report receipt rate is 13/14 = 92.86%, not 100% | `nco-ledger:work_reports` |
| C11 | upheld | three audit-directive tasks failed with 'queue_wait_timeout: provider claude-code busy' | `nco-ledger:tasks.error` |
| C12 | upheld | task_icMdfVpYUkcl0FlP timed_out is a duplicate fan-out copy of wr_DIAoD-FnClNFTNCb with a completed sibling | `nco-ledger:tasks metadata_json self-join` |
| C13 | upheld (time-qualified) | raw completion 35/39 = 89.74%, charter-scoped 35/35 = 100% | `nco-ledger:tasks updated_at cutoff` |
| C14 | upheld | the three audit-techport04-*.mjs scripts were shipped | `filesystem stat+sha256` |
| C15 | upheld | the evidence bundle directory holds 5 files | `filesystem readdir+sha256` |
| C16 | upheld | the audit made 0 NCO source-code changes (read-only audit) | `filesystem mtime window scan` |
| C17 | upheld | vitest exited 0 with 16/16 and tsc --noEmit exited 0 with no errors | `re-execution of subject harness` |
| C18 | upheld | the shipped harness reproduces: rerunning it yields the same deliverable hashes and the same verdicts | `re-execution of subject harness` |

### Note on the two time-qualified verdicts

Neither is a falsehood. `C09b` ("queued/dispatched 0") was true at the subject's approval
timestamp and was superseded ~3 minutes later by `vdir_458d2d17-235a-4cfa-80d3-5ae142eb31d2`,
the directive that commissioned *this* audit. `C13` (35/39) matched the ledger exactly at the
subject's collector timestamp and has since drifted to
37/41 =
90.24% as later tasks reached a terminal state.
Both are recorded as reporting-hygiene findings (F3, F4), not as false statements.

## 3. Reproduction of the subject's harness

The subject shipped three `.mjs` scripts and documented them as the reproduction path. They were
executed as shipped, with only the output directory redirected so ledger-bound evidence was not
overwritten.

- harness exit code: **0**
- regression suite: exit 0, 16/16 passed, 0 failed
- `tsc --noEmit`: exit 0, 0 errors
- deliverable hashes identical to the shipped bundle: **true**

The harness reproduces. It contains no assertion that requires the audited services to be
unreachable, so it does not self-invalidate when run from a shell with loopback egress.

## 4. Findings

An audit that finds defects is a successful audit; these are recorded here rather than as KPI
misses, because they are properties of the subject, not of this audit's execution.

### F1 — The subject's substantive 6/6 receipt is an orphan

**Severity:** medium

Receipt vrcpt_acb63286-d2b2-43b3-b70b-44457089fbe1 (run vrun_1fe6f2cf-4498-4f37-922c-638fb31b8bfb, six institutions, real artifact hash 404e285c...) has no row in verification_receipt_consumptions. The subject disclosed this as deliberate, and ground truth confirms it: the audited task was instead completed by an earlier receipt. The ledger therefore carries an approved, unconsumed receipt indefinitely.

### F2 — The task's completion was bound by a placeholder-evidence run, not by the substantive one

**Severity:** medium

NCO task task_lhKDGqrtaro54WZk was completed by run vrun_a57e9753-14f5-4a2b-9bb2-4619e914afe4 (actor agy, 6/6, consumed as vuse_ab159940-00b6-44c2-a899-473a2d418c85). That run's artifact is 61 bytes and 3 of its 3 evidence hashes are a single repeated hex digit. It still passed all six institutions, because the authority checks evidence hashes for format only and never dereferences them. The binding that closed this task therefore rests on weaker evidence than the unconsumed receipt in F1.

### F3 — Oversight snapshot reported without an as-of timestamp

**Severity:** low

The subject reported "queued/dispatched 0" but directive vdir_458d2d17-235a-4cfa-80d3-5ae142eb31d2 was created at 2026-07-30T21:58:05.974Z - inside the subject's own reporting window and before its report was finalised. The claim is adjudicated upheld_time_qualified rather than contradicted only because the snapshot was demonstrably taken at approval time. Oversight figures should carry the sampling timestamp.

### F4 — Scope counts quoted without an as-of timestamp

**Severity:** low

Raw completion "35/39 = 89.74%" was correct at the collector's observedAt 2026-07-30T21:53:10.638Z and is now 37/41 = 90.24%. Same class of defect as F3: a live-drifting ledger figure was presented as a standing fact.

## 5. Scope facts (as of 2026-07-30T23:23:19.026Z)

- report receipt rate: 13/14 = 92.86% — `wr_KgQ6oSYIYGKqDOqh` permanently missed (no `source_task_id`, no body, not re-derivable)
- task completion: 37/41 = 90.24%
- open remediation loops in this team: **0**
- rejected verification runs in this team: 1, contributing 19 distinct failure strings used as this bundle's binding-defect baseline

The 92.86% receipt rate is **not** 100% and is not
submitted as a KPI, because re-targeting a KPI to the already-achieved value would be gaming.

## 6. KPIs submitted

KPIs measure *this audit's* execution, not the subject's grades:

| KPI | baseline | current | target |
|---|---|---|---|
| `subject-report-assertions-unadjudicated` | 20 | 0 | 0 |
| `audit-findings-unrecorded-in-artifact` | 4 | 0 | 0 |
| `evidence-bundle-binding-defects` | 19 | 0 | 0 |

Each requirement submitted to the goal institution is paired with one of these KPIs, so flipping a
requirement boolean alone could not produce a pass — the measurement institution would still fail.
This is an integrity discipline of the bundle, not a guarantee enforced by the authority.
