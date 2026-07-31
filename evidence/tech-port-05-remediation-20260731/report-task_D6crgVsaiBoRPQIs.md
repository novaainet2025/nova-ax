# tech-port-05 remediation report — task_D6crgVsaiBoRPQIs (validation institution)

- Generated at: 2026-07-31T01:36:45.336Z
- Generator: scripts/tech-port-05-remediate.mjs (machine-produced)
- Company: org_technology-porting
- Team: team_tech-port-05-upgrade-regression
- Subject task: task_D6crgVsaiBoRPQIs
- Remediation loop: vloop_64ef44a1-9201-4453-ace7-e8f6dd60229b

## Findings

- Loop vloop_64ef44a1 iteration 1 recorded one pending action: validation — 'mandatory UI inspection classification is missing'.
- Source run vrun_401be8f8 scored 5/6 with uiInspection=null in its evidenceSummary, which is the exact cause of the validation rejection.
- A second run for this task, vrun_c050f729, scored 0/6 and was never bound to the loop as an attempt (loop attempts array was empty).
- This submission supplies the three required UI classification fields (required, reason, provenance) produced by an independent classifier.
- The subject work is backend orchestration and audit control-plane state; it renders no user interface, so the classification is required=false with a stated reason.
- Regression coverage: the verification-authority unit suite executes 22 assertions including case 17, which proves a missing UI classification blocks 6/6 approval.
- New tooling scripts/scope-loop-preflight.mjs performs four machine checks against live Nova-AX state; scripts/preflight-selftest.mjs proves those checks are non-vacuous.
- Infrastructure defect found and corrected during this remediation: pm2 process 'nco' (id 9) was crash-looping on EADDRINUSE for port 6200 against the live nco-backend, reaching 312 restarts; each failed boot re-ran migrations and provider seeding against the shared SQLite WAL database and starved the live backend's event loop, so every NCO endpoint returned 000 on a 20s timeout and POST /api/verification/scopes/sync failed with HTTP 500 'NCO organizations returned HTTP undefined'. Stopping the duplicate process restored GET /api/organizations to HTTP 200 in 1.15s and restored scope registry sync.

## Measured KPIs

| metric | baseline | current | target | direction | n |
|---|---|---|---|---|---|
| ui-inspection-classification-fields-present | 0 | 3 | 3 | higher_is_better | 3 |
| scope-preflight-checks-executed | 0 | 4 | 4 | higher_is_better | 4 |

## Executed tests

| test | exitCode | durationMs | outputSha256 |
|---|---|---|---|
| verification-authority-unit-suite | 0 | 780 | a3e4621186d8032d52bf000820eb1c68d3e9f1743f02a6d45c4f143bad410a5f |
| scope-loop-preflight-selftest | 0 | 760 | dc8697d1d77211a4aa1c896677fc368eac6753331352cce2c84d553d22638da0 |

## Requirement to evidence binding

| requirement | satisfied | evidence SHA-256 |
|---|---|---|
| ui-inspection-classification-supplied | true | a3e4621186d8032d52bf000820eb1c68d3e9f1743f02a6d45c4f143bad410a5f |
| verification-authority-regression-suite-green | true | a3e4621186d8032d52bf000820eb1c68d3e9f1743f02a6d45c4f143bad410a5f |
| scope-loop-preflight-tooling-executable | true | 0087537d9dbb2b7527bd655f150cbfacb13215e840fe446dc51fae282c86934e<br>dc8697d1d77211a4aa1c896677fc368eac6753331352cce2c84d553d22638da0 |
| preflight-check-non-vacuous | true | feb8ef2191424f25c95d48a158468c34e84a65d3daf08541336c7aca500e129d<br>6e9ec1fa41cd9cc568899a8cb3ee94653fcde6771b35caf6fc702baaee4ed702<br>dc8697d1d77211a4aa1c896677fc368eac6753331352cce2c84d553d22638da0 |

