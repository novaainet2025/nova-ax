# Nova CLI team_cli-experience-2026 remediation attempt 1

- Company: `org_nova-cli`
- Team: `team_cli-experience-2026`
- Verification task: `nova-cli-readiness-audit-20260730-team_cli-experience-2026`
- Remediation loop: `vloop_898eeda0-6f08-425c-bf06-32aafb3039f0`
- NCO task: `task_O6mQqmjhG4PlU0Vb`
- Evidence cutoff: `2026-07-30T04:38:47Z`
- Outcome: not approved; no new verification run was submitted

## Official Nova-AX state

The latest institution decision remains source run
`vrun_49a70380-4184-4ba1-8090-b70fb277da3d`.

| Institution | Official result | Remaining failure |
|---|---|---|
| inspection | passed | none in source run |
| validation | passed | none in source run |
| measurement | failed | mandatory test pass count, live model inference receipts, immutable release installation |
| performance | failed | full mandatory QA suite exited 1 |
| optimization | failed | regression guard did not pass; no measured improvement over baseline |
| goal | failed | mandatory tests, live command outcomes, live model receipts, immutable installation, and enforced CI/release gates |

- Passed institutions: `2/6`
- Receipt ID: none
- Loop status: `action_required`
- Loop iteration: `1/5`
- Latest loop run: none
- Loop attempts: `0`
- Pending remediation actions: `11`

## Fresh machine observations

### Mandatory tests

Command: `npm test`

The dirty Nova CLI source tree was copied without `.git`, `node_modules`, or
`dist` into `/private/tmp/nova-cli-audit.h9h81J`. Dependencies were exposed
through read-only package symlinks while the test cache and generated files
remained inside the temporary copy.

Observed final run:

- exit code: `1`
- test files: `2 failed | 61 passed (63)`
- tests: `2 failed | 594 passed (596)`
- persistent functional failure:
  `src/commands/loader.test.ts:94` expected `native`, received `claude`
- additional failure:
  `src/commands/registry.test.ts:34` timed out after 5000 ms

Evidence:

- `mandatory-tests.log`
- SHA-256:
  `90f97458bd57a0cfe9a72feb5f2045113d47eed0eed489b3d0a9fd852e934515`

Two earlier executions also exited `1`. The loader mismatch reproduced on all
three runs. The secondary timeout varied between registry and inter-session
tests, so no deterministic all-pass result exists.

### Release and installation

Fresh direct observations:

- repository HEAD:
  `d4695e8b71b4978ded952fc08cc5bbf31e0f359c`
- tracked modified paths: `97`
- untracked status entries: `120`
- `/Users/nova-ai/.local/bin/nova` resolves to
  `/Users/nova-ai/project/nova-cli/dist/index.js`
- global package resolves to `/Users/nova-ai/project/nova-cli`
- installed binary SHA-256:
  `16d1d8d3e0ce49ffd375eb790e9e09d4ccc01a52c43a9d1bc1c4be1a365753e3`
- `prepack`: `npm run build`
- tracked CI workflow: `false`
- Git remotes: `0`

Evidence:

- `release-installation-measurement.txt`
- SHA-256:
  `5ac90c88ede814382193c88ecc74b00bf0b8dc6ee69a84eb4aec8ae2ac40a240`

This does not meet the immutable release installation or enforced release-gate
requirements.

### Model and command evidence

The newest available model evidence is
`/Users/nova-ai/project/nova-cli/docs/qa-2026-07-29/evidence/model-availability.json`.
It was generated at `2026-07-29T03:50:20.965Z`, more than 24 hours before the
fresh installation observation. It reports:

- verified: `223`
- currently unavailable: `10`
- catalog-only: `339`

The file explicitly says catalog-only entries have no successful inference
receipt. Its SHA-256 is
`4bbd1f9ca8e6025c74ae8013e547995f9de3bf8757ad9d0821d977b4936a1074`.
No fresh, complete model receipt set was produced in this attempt.

The newest command evidence was generated at approximately
`2026-07-29T03:50Z`:

- live read-only: `21/21`, SHA-256
  `d280a876238aa0891831b93d97293917cfba5eb9976233d62712d4d1d1cd27bb`
- deterministic fixture: `35/35`, SHA-256
  `a3761f6869f038b7dd4a45061f0e3769ca3f530e2961180fb1773a8f276df4ee`

The live run did not execute fourteen mutating commands, and the fixture run is
not live outcome evidence. No fresh, complete advertised-command outcome set
was produced in this attempt.

## Submission decision

A new Nova-AX verification run was intentionally not submitted because the
fresh mandatory-test, release-gate, and installation observations still miss
their targets. Submitting known-failing evidence would create another rejected
institution decision and consume a remediation iteration without resolving any
action.

## Remaining work

1. Make the complete mandatory QA suite deterministic and exit `0`.
2. Produce fresh live outcomes for every advertised command, with mutating
   commands isolated in a disposable environment.
3. Produce fresh inference receipts for every model advertised as available;
   keep unavailable and catalog-only models explicitly non-available.
4. Track and enforce CI and make full QA a prepack/prepublish/install gate.
5. Build a versioned package, record its digest, install it outside the dirty
   development worktree, and verify the installed bytes against that digest.
6. Submit a later Nova-AX run for the same task, require `6/6 approved`, then
   bind every pending action to same-institution evidence in a loop attempt.
7. Consume the receipt in the completion event only after the loop reaches
   `completed`.
