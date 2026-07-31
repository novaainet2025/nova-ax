#!/usr/bin/env bash
set -euo pipefail
cd /Users/nova-ai/project/nova-ax
npx tsx evidence/web-scrape-03-static-implementation/2026-07-30/submit-audit.ts
echo "EXIT_CODE=$?"
