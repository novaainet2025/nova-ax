# Verification Evidence Bundle — org_ui-inspection / team_ui-ux-design

Subject task: task_fJg32GBz8EhFZiMQ
Team: UX·사용성 설계팀 (team_ui-ux-design), organization org_ui-inspection
Collector: evidence/ui-ux-design/collect.mjs (machine-produced)
Sources: /Users/nova-ai/project/nco/db/nco.db (NCO ground truth), /Users/nova-ai/project/nova-ax/db/nova-ax.db (Nova-AX authority ledger)

## 1. Subject task, as recorded by NCO

| field | value |
| --- | --- |
| id | task_fJg32GBz8EhFZiMQ |
| assigned_to | codex |
| status | reviewing |
| team_id | team_ui-ux-design |
| created_at | 2026-07-30 18:09:13 |
| updated_at | 2026-07-30 22:23:17 |

## 2. Team task census

Total tasks recorded against team_ui-ux-design: 49

| status | count |
| --- | --- |
| cancelled | 24 |
| failed | 14 |
| completed | 5 |
| reviewing | 2 |
| running | 2 |
| queued | 1 |
| timed_out | 1 |

## 3. Nova-AX verification ledger for this scope

Verification runs recorded for this scope: 1

| runId | taskId | actor | status | passed | createdAt |
| --- | --- | --- | --- | --- | --- |
| vrun_bed29207-afc9-4e6c-8dae-558b4e113e38 | task_HR3DMkIa2vgSs86P | codex | approved | 6/6 | 2026-07-30T17:50:09.034Z |

Runs bound to the subject task: 0; of those 6/6 approved: 0.
Receipts already consumed in this scope: 0.
Scope active in the synchronized registry: true.

## 4. Open remediation loops

No open (non-completed, non-exhausted) remediation loop exists for this scope.

## 5. Audit directives targeting the subject task

| directiveId | type | status | attempts |
| --- | --- | --- | --- |
| vdir_b4fb1612-802b-4895-8d4a-4e1069a3c594 | audit_required | dispatched | 6 |

## 6. Machine-readable fact block

```json
{
  "approvedRunsForSubject": 0,
  "consumedReceiptsInScope": 0,
  "openRemediationLoops": 0,
  "priorRunCount": 1,
  "scopeActiveInRegistry": true,
  "subjectAssignee": "codex",
  "subjectDirectiveCount": 1,
  "subjectStatus": "reviewing",
  "subjectTaskId": "task_fJg32GBz8EhFZiMQ",
  "subjectTeam": "team_ui-ux-design",
  "taskCensus": {
    "cancelled": 24,
    "completed": 5,
    "failed": 14,
    "queued": 1,
    "reviewing": 2,
    "running": 2,
    "timed_out": 1
  },
  "taskTotal": 49,
  "teamName": "UX·사용성 설계팀",
  "teamOrganization": "org_ui-inspection"
}
```

Fact-block SHA-256: 6333949acffba74817f7469be435fcae232d544e856f340ae35bdccab5a1f44a

## 7. Scope of this bundle

This bundle reports the observed state of the scope. It records no claim of
success that is not backed by a row in one of the two databases named above.
Counts that are zero are reported as zero rather than omitted, so that a
verifier can distinguish 'absent' from 'not measured'.
