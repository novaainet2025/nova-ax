# Nova CLI readiness audit remediation artifact

- Company: `org_nova-cli`
- Team: `team_cli-experience-2026`
- Verification task: `nova-cli-readiness-audit-20260730-team_cli-experience-2026`
- Remediation loop: `vloop_78ddb224-128e-47bf-b983-c6d8b5f0898e`
- Iteration: `1`

## Institution defects observed in the source run

The source run `vrun_2be33ff9-db6e-4ea4-a5a5-8c3533fff7ef` recorded these institution failures:

1. Inspection: `artifact observation failed: artifact path is outside approved verification roots`
2. Validation: `independent attestation does not match the observed artifact`

## Corrected artifact boundary

This artifact is stored beneath the Nova-AX project verification root. The verification submission must identify this exact file, set its state to `final`, and provide the SHA-256 calculated from its saved bytes.

The independent integrity attestation is stored separately as `integrity-attestation.json`. It must name this artifact and contain the same directly calculated artifact SHA-256. The attestation file's own SHA-256 is used as independent provenance evidence.

## Machine-evidence inventory

- `integrity-attestation.json`: observed artifact hash and independent verifier provenance
- `measurement.json`: before/after remediation gate measurements
- `hash-match-test.txt`: executed hash-comparison command output
- `optimization.json`: no-regression and measured-improvement evidence
- `goal-attestation.json`: requirement-to-evidence linkage
- `ui-classification.json`: independent non-UI classification
- `submission-result.json`: Nova-AX institution decision returned by the new run
- `loop-attempt-result.json`: Nova-AX remediation-loop attempt decision
- `completion-result.json`: Nova-AX completion-event response

## Acceptance boundary

No company statement resolves this remediation. Resolution requires a later Nova-AX verification run for the same task with all six institution results approved, a completed attempt on the named remediation loop, and receipt consumption by the completion event.
