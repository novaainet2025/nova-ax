# Nova CLI assurance remediation attempt 1

- Generated: `2026-07-30T11:01:55.323Z`
- Task: `nova-cli-readiness-audit-20260730-team_cli-assurance-2026`
- Loop: `vloop_1bf7fffc-9aa4-4dfe-a4f2-936ff62e9111`
- Repository HEAD: `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`
- Submission: **not submitted**

## Fresh machine results

| Check | Result | Evidence |
|---|---:|---|
| Mandatory unit tests | PASS — 596/596, exit 0 | `mandatory-tests.log` |
| Full mandatory QA | FAIL — exit 1 | `qa-all.log` |
| Live advertised commands complete | FAIL — 21/35 live cases | `/Users/nova-ai/project/nova-cli/docs/qa-2026-07-29/evidence/shell-live-readonly.json` |
| Fresh live model receipts complete | FAIL — verified 223/572; evidence age 31.19h | `/Users/nova-ai/project/nova-cli/docs/qa-2026-07-29/evidence/model-availability.json` |
| Immutable release installation | FAIL — `/Users/nova-ai/project/nova-cli/dist/index.js` | `machine-measurement.json` |
| CI/release gates enforced | FAIL — tracked CI=false, remotes=0, prepack QA=false | `machine-measurement.json` |
| Regression guard | FAIL | `machine-measurement.json` |
| Nova-AX ledger | 1 rejected run; loop action_required; 11 pending; 0 attempts; 0 receipts | `nova-ax-ledger.json` |

## Institution status

No later verification run was submitted because known failing evidence would
produce another rejected institution decision without resolving the loop.
The authoritative Nova-AX decision therefore remains the source run
`vrun_87dcd328-8335-4755-812e-c8f9cc018fe2`.

| Institution | Authoritative decision |
|---|---:|
| inspection | PASS |
| validation | PASS |
| measurement | FAIL |
| performance | FAIL |
| optimization | FAIL |
| goal | FAIL |

- Result: `rejected`, `2/6`
- Receipt ID: none
- Loop: `action_required`, iteration `1/5`
- Loop attempts: `0`
- Pending remediation actions: `11`

## Remaining requirements

- `advertised-command-surface-has-live-outcome-evidence`
- `advertised-models-have-live-inference-receipts`
- `installed-cli-is-an-immutable-release-artifact`
- `ci-and-release-gates-are-enforced`
- `full-mandatory-qa-suite` still exits `1`
- optimization regression guard remains failed

The mandatory test count improved from the audited baseline 595/596 to 596/596,
but the full QA command stops in `qa:matrix` while fetching NCO providers and
the other independent requirements remain false. The remediation attempt is
intentionally not bound to the open loop until a later run is approved 6/6.
