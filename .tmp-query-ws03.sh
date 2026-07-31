#!/bin/bash
sqlite3 db/nova-ax.db "SELECT v.id, v.task_id, v.status, v.passed_institutions, v.created_at, r.id AS receipt_id FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='org_web-scraping' AND v.team_id='team_web-scrape-03-static-implementation' ORDER BY v.created_at DESC LIMIT 10;"
sqlite3 db/nova-ax.db "SELECT id, status, current_iteration, original_run_id, latest_run_id FROM verification_loops WHERE company_id='org_web-scraping' AND team_id='team_web-scrape-03-static-implementation';"
