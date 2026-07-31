#!/bin/bash
curl -sS "http://localhost:6300/api/health" | head -c 300 > /Users/nova-ai/project/nova-ax/.diag-output/_tmp-cmd3-health-300.out 2>/Users/nova-ai/project/nova-ax/.diag-output/_tmp-cmd3-health-300.err
