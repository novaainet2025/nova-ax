#!/bin/bash
# Ground-truth probe A: Nova-AX SQLite ledger (T1).
# Emits deterministic key=value lines; no writes.
set -u
DB=/Users/nova-ai/project/nova-ax/db/nova-ax.db
CO=org_technology-porting
TE=team_tech-port-07-value-gate-report
SUBJ=task_t8BnF0kFKYO6O07v
AUD=task_WrFbtRRACN6ZX9jZ
RUN=vrun_b8a43f73-4bf6-49db-88d6-072be063deb4
RCPT=vrcpt_adccd15b-805e-45cc-a10f-343d1e72c58d

q() { sqlite3 "$DB" "$1"; }

echo "approving_run_status=$(q "select status from verification_runs where id='$RUN';")"
echo "approving_run_passed=$(q "select passed_institutions from verification_runs where id='$RUN';")"
echo "approving_run_task_id=$(q "select task_id from verification_runs where id='$RUN';")"
echo "approving_run_actor=$(q "select actor_id from verification_runs where id='$RUN';")"
echo "approving_run_created_at=$(q "select created_at from verification_runs where id='$RUN';")"
echo "receipt_exists=$(q "select count(*) from verification_receipts where id='$RCPT';")"
echo "receipt_run_id=$(q "select run_id from verification_receipts where id='$RCPT';")"
echo "receipt_consumed_event=$(q "select event_id from verification_receipt_consumptions where receipt_id='$RCPT';")"
echo "receipt_consumed_at=$(q "select consumed_at from verification_receipt_consumptions where receipt_id='$RCPT';")"
echo "subject_runs_total=$(q "select count(*) from verification_runs where task_id='$SUBJ';")"
echo "subject_runs_by_ollama=$(q "select count(*) from verification_runs where task_id='$SUBJ' and actor_id='ollama';")"
echo "audit_task_prior_runs=$(q "select count(*) from verification_runs where task_id='$AUD';")"
echo "audit_task_prior_receipts=$(q "select count(*) from verification_receipts where task_id='$AUD';")"
echo "scope_open_directives=$(q "select count(*) from verification_directives where company_id='$CO' and team_id='$TE' and status in ('queued','dispatched');")"
echo "scope_open_directives_queued=$(q "select count(*) from verification_directives where company_id='$CO' and team_id='$TE' and status='queued';")"
echo "scope_open_loops=$(q "select count(*) from verification_loops where company_id='$CO' and team_id='$TE' and status in ('action_required','resubmitted');")"
echo "scope_rejected_runs=$(q "select count(*) from verification_runs where team_id='$TE' and status='rejected';")"
echo "scope_total_runs=$(q "select count(*) from verification_runs where company_id='$CO' and team_id='$TE';")"
echo "actor_open_loops=$(q "select count(*) from verification_loops where company_id='$CO' and team_id='$TE' and source_actor_id='nova-ax-tech-port-07-scope-auditor' and status in ('action_required','resubmitted');")"
echo "scope_receipts_total=$(q "select count(*) from verification_receipts where company_id='$CO' and team_id='$TE';")"
echo "scope_orphan_receipts=$(q "select count(*) from verification_receipts r left join verification_receipt_consumptions c on c.receipt_id=r.id where r.company_id='$CO' and r.team_id='$TE' and c.receipt_id is null;")"
echo "scope_approved_runs=$(q "select count(*) from verification_runs where company_id='$CO' and team_id='$TE' and status='approved';")"
exit 0
