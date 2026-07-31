#!/bin/bash
set -uo pipefail
cd /Users/nova-ai/project/nova-ax
mkdir -p evidence/org_research/team_research-analysis/2026-07-30
START=$(python3 -c 'import time; print(int(time.time()*1000))')
npm run test:verification 2>&1 | tee evidence/org_research/team_research-analysis/2026-07-30/verification-suite.log
EXIT=$?
END=$(python3 -c 'import time; print(int(time.time()*1000))')
LOG=evidence/org_research/team_research-analysis/2026-07-30/verification-suite.log
LOG_HASH=$(shasum -a 256 "$LOG" | awk '{print $1}')
CMD_HASH=$(printf 'npm run test:verification' | shasum -a 256 | awk '{print $1}')
METRICS=evidence/org_research/team_research-analysis/2026-07-30/verification-metrics.txt
{
  echo "EXIT_CODE=$EXIT"
  echo "LOG_SHA256=$LOG_HASH"
  echo "COMMAND_HASH=$CMD_HASH"
  echo "DURATION_MS=$((END-START))"
} > "$METRICS"
