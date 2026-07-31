#!/usr/bin/env python3
import json
import sqlite3
import urllib.request

DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db"
OVERSIGHT_URL = "http://127.0.0.1:6300/api/verification/oversight?companyId=org_nco-assurance&teamId=team_gov-assurance-verification"
HEALTH_URL = "http://127.0.0.1:6300/api/health"
OUT = "/Users/nova-ai/project/nova-ax/checkpoints/oversight-nco-assurance.json"

# 1 health
with urllib.request.urlopen(HEALTH_URL) as r:
    d = json.load(r)
    print('healthy', d.get('healthy'), 'version', d.get('version'))

# 2 oversight
with urllib.request.urlopen(OVERSIGHT_URL) as r:
    body = r.read().decode()
    with open(OUT, "w") as f:
        f.write(body)
    print(body[:3000])

# 4 runs
conn = sqlite3.connect(DB)
cur = conn.cursor()
print("--- verification_runs ---")
for row in cur.execute(
    "SELECT run_id, task_id, status, passed_institutions, receipt_id, created_at "
    "FROM verification_runs WHERE company_id='org_nco-assurance' "
    "AND team_id='team_gov-assurance-verification' ORDER BY created_at DESC LIMIT 10"
):
    print("|".join("" if v is None else str(v) for v in row))

print("--- verification_loops ---")
for row in cur.execute(
    "SELECT loop_id, status, current_iteration, source_run_id "
    "FROM verification_loops WHERE company_id='org_nco-assurance' "
    "AND team_id='team_gov-assurance-verification' ORDER BY updated_at DESC LIMIT 5"
):
    print("|".join("" if v is None else str(v) for v in row))
conn.close()
