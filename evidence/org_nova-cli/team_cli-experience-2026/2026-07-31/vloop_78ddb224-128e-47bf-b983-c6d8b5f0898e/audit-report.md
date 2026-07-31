# Nova-AX remediation audit report

## Scope

- Company: `org_nova-cli`
- Team: `team_cli-experience-2026`
- Verification task: `nova-cli-readiness-audit-20260730-team_cli-experience-2026`
- Remediation loop: `vloop_78ddb224-128e-47bf-b983-c6d8b5f0898e`
- Iteration: `1`
- Evidence tier: `[Evidence Tier 1] file content/SHA-256, Nova-AX HTTP response bodies, and persisted SQLite rows verified`

## Verification run

- Run ID: `vrun_f8223ef2-d716-49ff-aefc-e118bb412a74`
- Decision: `approved`
- Institutions: `6/6`
- Evidence digest: `9f07fbf4e2e9ada3ab1b98b34ef6f3f97d604040044b8ea70f5c70946bc89e1c`
- Receipt ID: `vrcpt_49efec5a-56da-46ab-97c0-d962639e3c96`

| Institution | Decision | Evidence reference |
|---|---|---|
| inspection | passed | `f023fb817b2179f9dd27f502bccb4075ffcbb49811d1325874da2fce15102dc4` |
| validation | passed | `f023fb817b2179f9dd27f502bccb4075ffcbb49811d1325874da2fce15102dc4` |
| measurement | passed | `13b57b5f8a5b31f03ceab9d59b8c11958549ec204633f2977aeef335391d7c7f` |
| performance | passed | `841e7e146c9ba65561bdac120056235d20250ae45db0d1625efa899e9f7c468b` |
| optimization | passed | `ce7928afe0c5df4d5e0c373199c7ec1f30697483cc78c09534b499ef44679fb5` |
| goal | passed | `f023fb817b2179f9dd27f502bccb4075ffcbb49811d1325874da2fce15102dc4`, `841e7e146c9ba65561bdac120056235d20250ae45db0d1625efa899e9f7c468b`, `6e53cdcc7a2b32cc6eb5d4917002888f2499249fff28f4d3fd13f0cfd133ad72` |

## Inspection and validation correction

- Directly observed artifact SHA-256: `f023fb817b2179f9dd27f502bccb4075ffcbb49811d1325874da2fce15102dc4`
- Independent integrity attestation SHA-256: `6e53cdcc7a2b32cc6eb5d4917002888f2499249fff28f4d3fd13f0cfd133ad72`
- Root/hash preflight output: `withinApprovedRoot=true`, `hashMatch=true`, `checksPassed=2`, `checksTotal=2`
- Inspection action: `resolved`
- Validation action: `resolved`

## Loop attempt and completion binding

- Attempt ID: `vattempt_ac1b39d8-d1e0-43ec-bbc3-1edf62ba09a2`
- Attempt decision: `approved`
- Loop status: `completed`
- Latest run ID: `vrun_f8223ef2-d716-49ff-aefc-e118bb412a74`
- Directive ID: `vdir_2468ee3e-c0a1-4223-841c-d41731c19873`
- Directive task ID: `task_uCNnkkEohsWuAwVK`
- Directive status: `completed`
- Completion event ID: `completion_vloop_78ddb224-128e-47bf-b983-c6d8b5f0898e_attempt_1`
- Completion activity action: `task_complete`
- Receipt consumption ID: `vuse_e253c5c5-5055-4a21-9c0f-4d7d05ea4785`
- Completion audit event: `completion_accepted`

## Evidence paths

- `readiness-remediation-artifact.md`
- `integrity-attestation.json`
- `measurement.json`
- `hash-match-test.txt`
- `optimization.json`
- `goal-attestation.json`
- `ui-classification.json`
- `submission-result.json`
- `loop-attempt-result.json`
- `completion-result.json`
- `submit-remediation.mjs`

All paths above are relative to this report's directory:

`/Users/nova-ai/project/nova-ax/evidence/org_nova-cli/team_cli-experience-2026/2026-07-31/vloop_78ddb224-128e-47bf-b983-c6d8b5f0898e`

## Remaining failures

- Unresolved remediation actions: `0`
- Active state for the target loop: `0`
- Receipt consumptions for the approved receipt: `1`
- Remaining failures in this requested task/loop scope: none
