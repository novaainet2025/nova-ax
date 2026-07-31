# Verification Evidence Bundle — org_ui-inspection / team_ui-ux-design

Subject task: task_1yDQ0bBQFpHJ4yLt
Team: UX·사용성 설계팀 (team_ui-ux-design), organization org_ui-inspection
Collector: evidence/ui-ux-design/collect.mjs (machine-produced)
Sources: /Users/nova-ai/project/nco/db/nco.db (NCO ground truth), /Users/nova-ai/project/nova-ax/db/nova-ax.db (Nova-AX authority ledger)

## 1. Subject task, as recorded by NCO

| field | value |
| --- | --- |
| id | task_1yDQ0bBQFpHJ4yLt |
| assigned_to | claude-code |
| status | completed |
| team_id | team_ui-ux-design |
| created_at | 2026-07-30 21:31:27 |
| updated_at | 2026-07-31 01:32:24 |

## 2. Team task census

Total tasks recorded against team_ui-ux-design: 67

| status | count |
| --- | --- |
| cancelled | 26 |
| failed | 25 |
| completed | 9 |
| queued | 3 |
| timed_out | 2 |
| reviewing | 1 |
| running | 1 |

## 3. Nova-AX verification ledger for this scope

Verification runs recorded for this scope: 4

| runId | taskId | actor | status | passed | createdAt |
| --- | --- | --- | --- | --- | --- |
| vrun_f651b36a-8415-4b36-b677-9de9e75508e4 | task_1yDQ0bBQFpHJ4yLt | claude-code | approved | 6/6 | 2026-07-31T01:29:38.854Z |
| vrun_607d53c7-d1eb-43cd-a3e2-13c47c2af764 | task_oXcc8iIdQhNQbUu6 | claude-code | approved | 6/6 | 2026-07-31T01:28:17.649Z |
| vrun_25391c62-cae3-4273-836d-4a96e9e20c3a | task_fJg32GBz8EhFZiMQ | claude-code | approved | 6/6 | 2026-07-30T22:32:26.893Z |
| vrun_bed29207-afc9-4e6c-8dae-558b4e113e38 | task_HR3DMkIa2vgSs86P | codex | approved | 6/6 | 2026-07-30T17:50:09.034Z |

Runs bound to the subject task: 1; of those 6/6 approved: 1.
Receipts already consumed in this scope: 3.
Scope active in the synchronized registry: true.

## 4. Open remediation loops

No open (non-completed, non-exhausted) remediation loop exists for this scope.

## 5. Audit directives targeting the subject task

| directiveId | type | status | attempts |
| --- | --- | --- | --- |
| vdir_829e28cf-7b75-440f-b04a-cb136664d585 | audit_required | dispatched | 10 |

## 6. Machine-readable fact block

```json
{
  "approvedRunsForSubject": 1,
  "consumedReceiptsInScope": 3,
  "openRemediationLoops": 0,
  "priorRunCount": 4,
  "scopeActiveInRegistry": true,
  "subjectAssignee": "claude-code",
  "subjectDirectiveCount": 1,
  "subjectStatus": "completed",
  "subjectTaskId": "task_1yDQ0bBQFpHJ4yLt",
  "subjectTeam": "team_ui-ux-design",
  "taskCensus": {
    "cancelled": 26,
    "completed": 9,
    "failed": 25,
    "queued": 3,
    "reviewing": 1,
    "running": 1,
    "timed_out": 2
  },
  "taskTotal": 67,
  "teamName": "UX·사용성 설계팀",
  "teamOrganization": "org_ui-inspection"
}
```

Fact-block SHA-256: 540a8500cb1c54ea503522aa0bb208b86cd0dad406347af5a63a794c21370e6f

## 7. Scope of this bundle

This bundle reports the observed state of the scope. It records no claim of
success that is not backed by a row in one of the two databases named above.
Counts that are zero are reported as zero rather than omitted, so that a
verifier can distinguish 'absent' from 'not measured'.
