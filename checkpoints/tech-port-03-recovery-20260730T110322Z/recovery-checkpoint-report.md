# Recovery Checkpoint — org_technology-porting / team_tech-port-03-recovery-checkpoint

Status: final. Periodic audit re-execution of tech-port-03-recovery-20260730T110322Z. Baseline commit
`241e94ce9b13be6d458b6ae32a93a458bc3629d3` on branch `agent/nova-cli-label` of `/Users/nova-ai/project/nova-use`. This checkpoint preserves
431 dirty worktree files and proves a working recovery path and a working rollback path by
machine execution, before any porting change touches code or data. It supersedes the
10:06Z checkpoint, whose baseline (`6c1956c2477fe3fe20a7b8beee7935eb3a18b9fd`) is three
commits behind current HEAD.

## Scope charter satisfied

Team 03 must identify and preserve user work in a dirty worktree, record the baseline
commit SHA, and prove a recovery and rollback path before code or data changes.

## Preserved state

| Item | Value |
|---|---|
| Baseline commit SHA | `241e94ce9b13be6d458b6ae32a93a458bc3629d3` |
| Baseline branch | `agent/nova-cli-label` |
| Tracked modifications preserved | 20 |
| Untracked user files preserved | 411 |
| Total files in SHA-256 manifest | 431 |
| Tracked-modification patch | `tracked-modifications.patch` (183 KB) |
| Untracked work archive | `untracked-work.tar.gz` |
| Per-file integrity manifest | `manifest.sha256` |

## Executed proofs

All three ran to completion with exit code 0. Outputs are retained next to this report.

### 1. Capture — `tech-port-03-capture.sh`

Records the baseline SHA, the tracked-modification patch, the untracked-work archive, and a
SHA-256 manifest of all 431 preserved files in immediate succession.

- exit code `0`, duration `28859 ms`
- output: `capture.out` → `captured 431 files at 241e94ce9b13be6d458b6ae32a93a458bc3629d3`

### 2. Recovery proof — `tech-port-03-restore-proof.sh`

Reconstructs the worktree from the bundle into a scratch tree twice and verifies fidelity
against the manifest captured with the bundle and byte-determinism between the two restores,
so a concurrently mutating live worktree cannot influence the verdict.

- exit code `0`, duration `59995 ms`
- `fidelity_verified=431`, `fidelity_mismatched=0`, `fidelity_missing=0`
- `determinism_verified=431`, `determinism_mismatched=0`
- `live_worktree_drift_since_capture=1`

### 3. Rollback proof — `tech-port-03-rollback-proof.sh`

Confirms the baseline commit object resolves, the untracked archive is readable and its entry
count matches the recorded manifest, and rolling back to the baseline reverts exactly the
tracked modifications this checkpoint recorded.

- exit code `0`, duration `5795 ms`
- `baseline_commit_object=OK`, `archive_entries=411`, `recorded_untracked=411`
- `rollback_tree_files=889`, `recorded_tracked_mods=20`, `rollback_reverts_recorded_mods=20`

## Measured outcome against baseline

| KPI | Baseline | Current | Target | Direction |
|---|---|---|---|---|
| Preserved files under integrity manifest | 0 | 431 | 431 | higher is better |
| Files unrecoverable after a destructive change | 431 | 0 | 0 | lower is better |
| Non-deterministic restores | 431 | 0 | 0 | lower is better |

At this baseline no manifest, patch, or archive covered the dirty worktree, so all 431
modified and untracked files were unrecoverable. After this checkpoint every one of the 431
is restorable and the restore is byte-deterministic. No regression: the checkpoint is additive
and read-only with respect to the source worktree.

## Known limitation

The worktree is under concurrent edit by other sessions, so
`live_worktree_drift_since_capture=1` at proof time, and an independent re-check minutes later
found 2 drifted files (`context_note.md`, `src/renderer/components/kanban/KanbanBoard.tsx`).
The checkpoint is a point-in-time snapshot and does not contain those later edits. The recovery
and rollback verdicts are unaffected because both compare against the manifest captured
atomically with the bundle, not against the live tree. Re-running `tech-port-03-capture.sh`
produces a newer checkpoint that absorbs the drift.

## Evidence index

| File | SHA-256 |
|---|---|
| `manifest.sha256` | `bebd223ec684be696f3964074279ae4513e28e862ce9b2fe796c97f453588f82` |
| `tracked-modifications.patch` | `1b9f6fbdec3fe582237917b43ed5650150f7e0db7dd00d3051d33bbd598228a9` |
| `untracked-work.tar.gz` | `a59e4ddabebf7554cb8c330163e72fde4f1b5355d467b40c6e8855f9095d8dbe` |
| `dirty-status.porcelain` | `0bc961b82f0f01d3d1c9247f65bf70748f6c1f9493dbca0e9b42a3e7438b7caa` |
| `capture.out` | `69402eceaab198bb157c90d122773536ab5661277b0795ed1dcbd31822176f17` |
| `restore-proof.out` | `322c82c75abaa281a13c812745a08e84a94bdb5555e64acf1aa223ca5fd1a564` |
| `rollback-proof.out` | `7ba5de59d93ce81185a9edb0733b7368c5da2834ee84d983d369d5b3800977b2` |
| `tech-port-03-capture.sh` | `f556df981c4bfe67ae0ed20a19ffe7433baaf8ce7091b2c2f642b3ac2915bd7f` |
| `tech-port-03-restore-proof.sh` | `4908e77a431704d12df3fa4b0e6a7b8851df7f843e1d4c52c0f769969fb5f39f` |
| `tech-port-03-rollback-proof.sh` | `684372d25682b81c78c27e58cb936f43600882bf00e2e5485251e9e6deabafad` |
