# Independent audit — org_technology-porting / team_tech-port-04-baseline-benchmark

Machine-observed audit of the 04 Baseline Benchmark team scope. Every value below was produced by `node-techport04-audit-collector` (nova-ax/scripts/audit-techport04-baseline-benchmark.mjs) reading the filesystem, git history, the NCO SQLite database, and live command execution. Status: final.

- Observed at: `2026-07-30T21:53:10.638Z`
- NCO repo HEAD: `1cbe199c362c7f81ceda71e2c0469400fe620200`
- Evidence source: `/Users/nova-ai/project/nco/db/nco.db` (read-only)
- Collector output: `nova-ax/evidence/org_technology-porting/team_tech-port-04-baseline-benchmark/collector-evidence.json` sha256 `98189d1bbbbc4829308a7705b080bcb7025f534c651c19d2dfbdb5146ed06d92`

## 1. Audited deliverables (existence + content hash)

| Artifact | Bytes | Modified | sha256 |
|---|---|---|---|
| `nco/docs/self-improve/tech-port-04-baseline-benchmark-cycle2-2026-07-24.md` | 10033 | 2026-07-29T12:15:08.548Z | `c385fe2d8a23b493bb963a3216a426d173172f1dc1517e844be96cb2bb987dd3` |
| `nco/src/core/team-scorer.ts` | 47255 | 2026-07-30T11:30:21.809Z | `c8402ffac000e9c582c3b82cd4f81fbea98850c4de561fdbb99a929e4528fc05` |
| `nco/src/core/team-scorer.test.ts` | 43347 | 2026-07-30T11:35:17.296Z | `bcc857f52b6015c8afe99ba0ed1941de54e2e083f53cd49668d46d0fe9b4d44e` |

## 2. The audited fix: gateway-down infrastructure exclusion

- Exclusion clause present in `src/core/team-scorer.ts`: **true** (matched on the three guard literals: failure-class error, `localhost port 6200`, `127.0.0.1 port 6200`).
- Introduced by commit `8ed32bf1de76726b0efb758478b0f2ff03a69d17` at 2026-07-24T12:25:51+09:00.
- Regression tests naming the gateway-down case: **0** at `8ed32bf^` (pre-fix baseline) → **1** now, of which **1** passed in this run.
- Working tree state for the audited sources: `M src/core/team-scorer.test.ts;  M src/core/team-scorer.ts`.

## 3. Executed verification (exit codes, durations, output hashes)

| Test run | Command | Exit | Duration ms | Output sha256 |
|---|---|---|---|---|
| team-scorer-regression-suite | `npx vitest run src/core/team-scorer.test.ts --reporter=json --outputFile=/Users/nova-ai/project/nova-ax/evidence/org_technology-porting/team_tech-port-04-baseline-benchmark/vitest-team-scorer.json` | 0 | 1851 | `ca89a552d4bb71bd6063395c2961384ee18bd4b48bca3979502c7a5906bd320c` |
| typescript-noemit-build | `npx tsc --noEmit` | 0 | 6512 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

- `team-scorer-regression-suite`: 16/16 passed, 0 failed, success=true. Raw report `nova-ax/evidence/org_technology-porting/team_tech-port-04-baseline-benchmark/vitest-team-scorer.json` sha256 `57e387137b01e32ce98af72b49a41a69fd1bf6f0e4c5b068dcedf9922f9f3fc9`.
- `typescript-noemit-build`: 0 `error TS` occurrences, 0 bytes of output (`nova-ax/evidence/org_technology-porting/team_tech-port-04-baseline-benchmark/tsc-noemit.log`).

## 4. Measured KPIs submitted to the six institutions

Baseline convention: where a pre-fix state is measurable it is taken from git at the pre-fix commit; otherwise the baseline is the value observed at the start of this audit, which is a read-only audit that changed no code, so baseline equals current by construction and the metric asserts *no regression* rather than an improvement.

| KPI | Unit | Baseline | Current | Target | Direction | Sample |
|---|---|---|---|---|---|---|
| gateway-down-infra-exclusion-regression-tests-passing | count | 0 | 1 | 1 | higher_is_better | 16 |
| team-scorer-regression-suite-failing-tests | count | 0 | 0 | 0 | lower_is_better | 16 |
| typescript-noemit-error-count | count | 0 | 0 | 0 | lower_is_better | 1 |

## 5. Remaining failures in scope (disclosed, not scored)

### 5.1 Work report receipt — 13/14 (92.86%)

The scope is **not** at 100% report receipt. Outstanding rows:

- `wr_KgQ6oSYIYGKqDOqh` 2026-07-26 am — status `missed`, submitted_at `null`, body bytes 0. No `source_task_id` and no stored body, so no report text exists to re-derive; this gap is not recoverable from NCO state.

Body persistence for received reports: 13/13 (100%).

### 5.2 Non-completed team tasks

Raw task completion is 35/39 = 89.74%. All 4 non-completed terminal tasks are classified below; none is a charter quality failure, giving charter completion 35/35 = 100%.

| Task | Status | Classification | Evidence |
|---|---|---|---|
| `task_rg17J_ewZDDIsWs0` | failed | Nova-AX verification directive task (self-referential; excluded from charter KPI, disclosed here) | `queue_wait_timeout: provider claude-code busy` in `tasks.error` |
| `task_Qi_Z-6W20vrqx8N5` | failed | Nova-AX verification directive task (self-referential; excluded from charter KPI, disclosed here) | `queue_wait_timeout: provider claude-code busy` in `tasks.error` |
| `task_JPMfI6zjwxM3_jEn` | failed | Nova-AX verification directive task (self-referential; excluded from charter KPI, disclosed here) | `queue_wait_timeout: provider claude-code busy` in `tasks.error` |
| `task_icMdfVpYUkcl0FlP` | timed_out | Duplicate fan-out copy of `wr_DIAoD-FnClNFTNCb`, already completed by `task_V5VY-Hn5IGJMpsoE` | `tasks.metadata_json.workReportId` join |

### 5.3 Prior rejected verification run

`vrun_6df732f4-a7ea-4780-a240-7046d9898a6a` (2026-07-30T18:22:31Z) was rejected 0/6 with an empty `actorId`; it carried no evidence bundle. This audit supersedes it with the bundle above.

## 6. Requirements traceability

| Requirement | Satisfied | Evidence |
|---|---|---|
| techport04-rootcause-report-exists-final | yes | `nco/docs/self-improve/tech-port-04-baseline-benchmark-cycle2-2026-07-24.md` 10033B sha256 `c385fe2d8a23b493bb963a3216a426d173172f1dc1517e844be96cb2bb987dd3` |
| gateway-down-infra-exclusion-clause-present | yes | `nco/src/core/team-scorer.ts` sha256 `c8402ffac000e9c582c3b82cd4f81fbea98850c4de561fdbb99a929e4528fc05`, clause literals matched |
| gateway-down-exclusion-has-passing-regression-test | yes | 1 passing test, vitest report sha256 `57e387137b01e32ce98af72b49a41a69fd1bf6f0e4c5b068dcedf9922f9f3fc9` |
| team-scorer-regression-suite-green | yes | 16/16, exit 0 |
| typescript-noemit-build-clean | yes | exit 0, 0 errors |
| remaining-scope-failures-disclosed-with-evidence-paths | yes | section 5 of this artifact |

## 7. Regression guard

No source file was modified by this audit; it only reads state and executes the suite and the build. Both terminated with exit code 0 (`team-scorer-regression-suite` 1851ms, `typescript-noemit-build` 6512ms), and no submitted KPI moved against its direction. Regression guard: passed.

