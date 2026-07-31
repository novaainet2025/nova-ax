# tech-port-05 remediation report — task_6FKWFMV3v0TfRu9e (goal institution, scope-and-loop-preflight)

- Generated at: 2026-07-31T01:39:44.636Z
- Generator: scripts/tech-port-05-remediate.mjs (machine-produced)
- Company: org_technology-porting
- Team: team_tech-port-05-upgrade-regression
- Subject task: task_6FKWFMV3v0TfRu9e
- Remediation loop: vloop_d4f3165a-3712-4522-adb0-160898b48371

## Findings

- Loop vloop_d4f3165a iteration 1 recorded one pending action: goal — 'scope-and-loop-preflight is not satisfied'.
- Source run vrun_4bc9c940 scored 5/6. Its goal result failed because the submission itself declared requirement 'scope-and-loop-preflight' with satisfied=false; the other 11 requirements were satisfied. This was an honest self-declared failure, not a scorer defect.
- Root cause of the unsatisfied preflight: a second remediation loop, vloop_64ef44a1 for task_D6crgVsaiBoRPQIs, was open in the same scope with a pending validation action, so the scope was not clean to submit against.
- Remediation performed: vloop_64ef44a1 was closed on its own merits by run vrun_c525929e, which scored 6/6 approved and was bound to that loop as an approved attempt; its validation action moved to resolved and the loop status moved to completed.
- Preflight is now satisfied by machine measurement, not by claim: scripts/scope-loop-preflight.mjs exits 0 with all four checks passing (scope-registry-synced, scope-registry-ready, scope-registered, no-blocking-open-loops), blockingOpenLoopCount=0 and openLoopCount=1 where the single remaining open loop is this run's own loop, excluded by design.
- The preflight check is proven non-vacuous by scripts/preflight-selftest.mjs: on a control scope with three open loops it reports satisfied=false and exit 1, and naming one of those loops as the self loop drops the blocking count by exactly 1.
- False-report finding recorded during this remediation: NCO task task_6FKWFMV3v0TfRu9e was marked completed carrying an agent response claiming 'runId: task_D6crgVsaiBoRPQIs', all six institutions passed, and 'receiptId: receipt_D6crgVsaiBoRPQIs'. All three claims are false. A task id is not a run id; the real runs for that task at the time were vrun_401be8f8 at 5/6 and vrun_c050f729 at 0/6, both rejected; receipt id receipt_D6crgVsaiBoRPQIs does not exist in the Nova-AX receipts table (count 0, real receipts use the vrcpt_ prefix); and the cited evidence path evidence/sha256/ui-inspection-verification-6b7e8a.json does not exist on disk.
- Infrastructure defect found and corrected: pm2 process 'nco' (id 9) was crash-looping on EADDRINUSE for port 6200 against the live nco-backend which legitimately owns that port, reaching 312 restarts. Each failed boot re-ran migrations and provider seeding against the shared SQLite WAL database and starved the live backend's event loop, so all NCO endpoints returned 000 on 20s timeouts and POST /api/verification/scopes/sync returned HTTP 500 'NCO organizations returned HTTP undefined', which in turn set runtime.scopeRegistryReady=false and enforcementActive=false. Stopping the duplicate process restored GET /api/organizations to HTTP 200 in 1.15s and restored scope registry sync to HTTP 200.

## Measured KPIs

| metric | baseline | current | target | direction | n |
|---|---|---|---|---|---|
| scope-blocking-open-loops | 1 | 0 | 0 | lower_is_better | 1 |
| scope-preflight-checks-passed | 3 | 4 | 4 | higher_is_better | 4 |

## Executed tests

| test | exitCode | durationMs | outputSha256 |
|---|---|---|---|
| verification-authority-unit-suite | 0 | 780 | a3e4621186d8032d52bf000820eb1c68d3e9f1743f02a6d45c4f143bad410a5f |
| scope-loop-preflight-selftest | 0 | 760 | dc8697d1d77211a4aa1c896677fc368eac6753331352cce2c84d553d22638da0 |

## Requirement to evidence binding

| requirement | satisfied | evidence SHA-256 |
|---|---|---|
| scope-and-loop-preflight | true | cf5a337c95b6cf00b2419a57209c280212e0408214298a883ebaa9b6b9b717b9<br>328e5c982b0359eb836f861ea27abb3fb2dbe3042deb0941bbbcf7c1bdb6d588<br>0087537d9dbb2b7527bd655f150cbfacb13215e840fe446dc51fae282c86934e |
| sibling-remediation-loop-closed | true | 77cb3e506cc2b102ab34aeeedaf92f92924b50538d18276ee5716c52696a4f0d<br>cf5a337c95b6cf00b2419a57209c280212e0408214298a883ebaa9b6b9b717b9 |
| preflight-check-non-vacuous | true | feb8ef2191424f25c95d48a158468c34e84a65d3daf08541336c7aca500e129d<br>6e9ec1fa41cd9cc568899a8cb3ee94653fcde6771b35caf6fc702baaee4ed702<br>dc8697d1d77211a4aa1c896677fc368eac6753331352cce2c84d553d22638da0 |
| verification-authority-regression-suite-green | true | a3e4621186d8032d52bf000820eb1c68d3e9f1743f02a6d45c4f143bad410a5f |
| nco-control-plane-reachable-for-scope-sync | true | 328e5c982b0359eb836f861ea27abb3fb2dbe3042deb0941bbbcf7c1bdb6d588 |

