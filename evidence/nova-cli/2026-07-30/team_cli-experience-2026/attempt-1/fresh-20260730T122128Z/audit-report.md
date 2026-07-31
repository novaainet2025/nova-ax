# Nova CLI team_cli-experience-2026 fresh remediation evidence

- Generated: `2026-07-30T12:22:29.654Z`
- Task: `nova-cli-readiness-audit-20260730-team_cli-experience-2026`
- Loop: `vloop_898eeda0-6f08-425c-bf06-32aafb3039f0`
- Source run: `vrun_49a70380-4184-4ba1-8090-b70fb277da3d`
- Repository HEAD: `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`
- Submission: **not submitted**

## Fresh machine results

| Check | Result | Evidence |
|---|---:|---|
| Mandatory tests | PASS — 596/596, exit 0 | `mandatory-tests.log` |
| Typecheck | PASS — exit 0 | `typecheck.log` |
| Full mandatory QA | FAIL — exit 1 | `qa-all.log` |
| Complete live command outcomes | FAIL — 21/35 executed | `/Users/nova-ai/project/nova-cli/docs/qa-2026-07-29/evidence/shell-live-readonly.json` |
| Fresh live model receipts | FAIL — 223/572 verified; age 32.54h | `/Users/nova-ai/project/nova-cli/docs/qa-2026-07-29/evidence/model-availability.json` |
| Immutable active installation | FAIL — `/Users/nova-ai/project/nova-cli/dist/index.js` | `machine-measurement.json` |
| Immutable isolated release candidate | FAIL | `/Users/nova-ai/project/nova-ax/evidence/nova-cli/2026-07-30/team_cli-experience-2026/attempt-1/fresh-20260730T122128Z/> tsc` |
| CI and release gates enforced | FAIL — tracked CI=false; remotes=0; prepack qa:all=false | `machine-measurement.json` |
| Regression guard | FAIL | `machine-measurement.json` |

## Authoritative Nova-AX state before any resubmission

| Institution | Decision |
|---|---:|
| inspection | PASS |
| validation | PASS |
| measurement | FAIL |
| performance | FAIL |
| optimization | FAIL |
| goal | FAIL |

- Source result: `rejected`, `2/6`
- Receipt ID: none
- Loop status: `action_required`, iteration `1/5`
- Loop attempts: `0`
- Pending actions: `11`

## Submission decision

No new verification run or loop attempt was submitted because the fresh evidence still contains failed targets. Submitting known-failing claims would consume an iteration without resolving the actions.

## Remaining failures

- `advertised-command-surface-has-live-outcome-evidence`
- `advertised-models-have-live-inference-receipts`
- `installed-cli-is-an-immutable-release-artifact`
- `ci-and-release-gates-are-enforced`
- `full-mandatory-qa-suite`
- `optimization-regression-guard`

## Evidence integrity

- `machine-measurement.json`
- `nova-ax-ledger.json`
- `evidence-hashes.json`
- SHA-256 manifest: `b864694a45f58bb8e1606d6c9f5e7abf36765688c0b7f774a3d7a73b4831cf4a`
