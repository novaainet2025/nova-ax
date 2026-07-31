#!/bin/bash
set -euo pipefail
cd /Users/nova-ai/project/nova-ax
node evidence/gov-command-strategic/2026-07-30/submit-audit.mjs "$@"
echo "EXIT_CODE=$?"
