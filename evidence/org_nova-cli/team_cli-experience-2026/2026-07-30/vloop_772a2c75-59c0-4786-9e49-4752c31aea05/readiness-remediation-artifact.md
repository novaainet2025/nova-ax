# Nova CLI readiness audit remediation artifact — iteration 1

- Company: `org_nova-cli`
- Team: `team_cli-experience-2026`
- Verification task: `nova-cli-readiness-audit-20260730-team_cli-experience-2026`
- Remediation loop: `vloop_772a2c75-59c0-4786-9e49-4752c31aea05`
- Source run: `vrun_c97e2f48-d99b-473d-8989-b565a68dfe15`
- Iteration: `1`

## Institution defect observed in the source run

The source run recorded five approved institutions and exactly one failure:

1. Validation: `mandatory UI inspection classification is missing`

The source submission carried no `uiInspection` member at all, so the validation
institution could not classify whether the delivered artifact exposes a user
interface. Inspection, measurement, performance, optimization and goal returned
no failures in that run.

## Correction applied

This iteration supplies the previously absent classification as an independent,
machine-produced evidence file rather than a company statement:

- `ui-classification.json` states the boolean `required` value, a written reason,
  and the observed artifact extension. It is produced by an independent
  classifier identity, never by the submitting actor.
- `integrity-attestation.json` is regenerated for this iteration. It names this
  exact artifact and carries the SHA-256 calculated directly from the saved
  bytes, so the validation institution can compare the attested digest against
  its own observation of the artifact.

Both files are hashed, and those hashes are submitted as provenance evidence.

## Machine-evidence inventory

- `integrity-attestation.json`: independently observed artifact digest and provenance
- `ui-classification.json`: independent UI-presence classification for the artifact
- `validation-gates.txt`: executed gate command output for this iteration
- `measurement.json`: before/after validation gate counts
- `optimization.json`: no-regression and measured-improvement evidence
- `goal-attestation.json`: requirement-to-evidence linkage
- `dry-run-result.json`: throwaway-instance institution decision recorded before live submission
- `submission-result.json`: Nova-AX institution decision returned by the new run
- `loop-attempt-result.json`: Nova-AX remediation-loop attempt decision
- `completion-result.json`: Nova-AX completion-event response

## Acceptance boundary

No company statement resolves this remediation. Resolution requires a later
Nova-AX verification run for the same task in which the validation institution
returns `passed=true`, a completed attempt on the named remediation loop, and
consumption of the issued receipt by the completion event. The scores and
narrative in this document carry no verification authority.
