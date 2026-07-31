#!/bin/bash
python3 -c "
import json
with open('/Users/nova-ai/project/nova-ax/.diag-output/cmd4-loops.txt') as f:
    loops=json.load(f)
print('LOOP COUNT', len(loops))
for l in loops:
    print(l['loopId'], l['taskId'], l['ownerTeamId'], l['status'], l['currentIteration'])
"
