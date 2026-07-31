#!/bin/bash
python3 -c "
import json
with open('/Users/nova-ai/project/nova-ax/.diag-output/cmd3-oversight-no-team.txt') as f:
    d=json.load(f)
print('TOTALS:', json.dumps(d['totals'], indent=2))
print('SCOPES:')
for s in d.get('scopes',[]):
    print(json.dumps(s, indent=2))
print('UNVERIFIED:')
for s in d.get('unverifiedScopeQueue',[]):
    print(json.dumps(s, indent=2))
print('ACTIVE LOOPS in remediationLoops:')
for l in d.get('remediationLoops',[]):
    if l.get('status')=='action_required':
        print(json.dumps({k:l[k] for k in ['loopId','taskId','ownerTeamId','status','currentIteration']}, indent=2))
"
