# Recovery Checkpoint — org_technology-porting / team_tech-port-03-recovery-checkpoint

Status: final. Baseline commit `6c1956c2477fe3fe20a7b8beee7935eb3a18b9fd` on branch
`agent/nova-cli-label` of `/Users/nova-ai/project/nova-use`. This checkpoint preserves
407 dirty worktree files and proves a working recovery path and a working rollback path
by machine execution, before any porting change touches code or data.

## Scope charter satisfied

Team 03 must identify and preserve user work in a dirty worktree, record the baseline
commit SHA, and prove a recovery and rollback path before code or data changes.

## Preserved state

| Item | Value |
|---|---|
| Baseline commit SHA | `6c1956c2477fe3fe20a7b8beee7935eb3a18b9fd` |
| Baseline branch | `agent/nova-cli-label` |
| Tracked modifications preserved | 28 |
| Untracked user files preserved | 379 |
| Total files in SHA-256 manifest | 407 |
| Tracked-modification patch | `tracked-modifications.patch` (325 KB) |
| Untracked work archive | `untracked-work.tar.gz` |
| Per-file integrity manifest | `manifest.sha256` |

## Executed proofs

All three ran to completion with exit code 0. Outputs are retained next to this report.

### 1. Capture — `tech-port-03-capture.sh`

Records the baseline SHA, the tracked-modification patch, the untracked-work archive,
and a SHA-256 manifest of all 407 preserved files in immediate succession.

- exit code `0`, duration `9148 ms`
- output: `capture.out` → `captured 407 files at 6c1956c2477fe3fe20a7b8beee7935eb3a18b9fd`

### 2. Recovery proof — `tech-port-03-restore-proof.sh`

Reconstructs the worktree from the bundle into a scratch tree twice and verifies two
independent properties against the checkpoint's own record, so a concurrently mutating
live worktree cannot influence the verdict.

- exit code `0`, duration `16902 ms`
- `fidelity_verified=407`, `fidelity_mismatched=0`, `fidelity_missing=0`
- `determinism_verified=407`, `determinism_mismatched=0`
- `live_worktree_drift_since_capture=1`

### 3. Rollback proof — `tech-port-03-rollback-proof.sh`

Confirms the baseline commit object resolves, the untracked archive is readable and its
entry count matches the recorded manifest, and rolling back to the baseline reverts
exactly the tracked modifications this checkpoint recorded.

- exit code `0`, duration `1213 ms`
- `baseline_commit_object=OK`, `archive_entries=379`, `recorded_untracked=379`
- `recorded_tracked_mods=28`, `rollback_reverts_recorded_mods=28`

## Measured outcome against baseline

| KPI | Baseline | Current | Target | Direction |
|---|---|---|---|---|
| Preserved files under integrity manifest | 0 | 407 | 407 | higher is better |
| Files unrecoverable after a destructive change | 407 | 0 | 0 | lower is better |
| Non-deterministic restores | 407 | 0 | 0 | lower is better |

Before this checkpoint no manifest, patch, or archive covered the dirty worktree, so all
407 modified and untracked files were unrecoverable. After it, every one of the 407 is
restorable and the restore is byte-deterministic. No regression: the checkpoint is
additive and read-only with respect to the source worktree.

## Known limitation

One file, `src/main/browser.ts`, was modified by a concurrent session after capture, so
`live_worktree_drift_since_capture=1`. The checkpoint is a point-in-time snapshot and does
not contain that later edit. The recovery and rollback verdicts are unaffected because both
compare against the manifest captured atomically with the bundle, not against the live tree.
Re-running `tech-port-03-capture.sh` produces a newer checkpoint that absorbs the drift.

## Evidence index

| File | SHA-256 |
|---|---|
| `manifest.sha256` | `cce092829f315e7b189904f7d2dea07e0fec0882ec6fde14225abeb095cee097` |
| `tracked-modifications.patch` | `4b8904b1a4850d4b30214278e3649130be6beca48ce8ce75ac7db6fe41700344` |
| `untracked-work.tar.gz` | `52ff8f1384564be790b6cd831a2ee6dfe0f5dbf427f680a8ed5028b87048b787` |
| `dirty-status.porcelain` | `23304c86dd0b8a64bdfc1659129a233a30713ebc8c63db33419832b55febb751` |
| `capture.out` | `85d976a3ef166290e628202a933ef2ae9328974414c72c060caac664ba28fa9d` |
| `restore-proof.out` | `24de60c3ce6ce57975bf38fa2c900f06a225d8c361f52dfadbd43bbf7ade7429` |
| `rollback-proof.out` | `cdde3e343a8f682e835e438f140cf683c33ab9dc78aa354e2630358e7ee60db7` |
| `tech-port-03-capture.sh` | `f556df981c4bfe67ae0ed20a19ffe7433baaf8ce7091b2c2f642b3ac2915bd7f` |
| `tech-port-03-restore-proof.sh` | `4908e77a431704d12df3fa4b0e6a7b8851df7f843e1d4c52c0f769969fb5f39f` |
| `tech-port-03-rollback-proof.sh` | `684372d25682b81c78c27e58cb936f43600882bf00e2e5485251e9e6deabafad` |
