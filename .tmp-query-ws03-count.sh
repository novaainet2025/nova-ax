#!/bin/bash
echo "=== runs count ==="
sqlite3 db/nova-ax.db "SELECT COUNT(*) FROM verification_runs WHERE company_id='org_web-scraping' AND team_id='team_web-scrape-03-static-implementation';"
echo "=== loops count ==="
sqlite3 db/nova-ax.db "SELECT COUNT(*) FROM verification_loops WHERE company_id='org_web-scraping' AND team_id='team_web-scrape-03-static-implementation';"
echo "=== all runs for company ==="
sqlite3 db/nova-ax.db "SELECT COUNT(*) FROM verification_runs WHERE company_id='org_web-scraping';"
