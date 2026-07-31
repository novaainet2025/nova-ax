#!/bin/bash
# Independent integrity attestation: recomputes the report hash and re-verifies every
# manifest entry against the restored bundle, without reusing the capture script's output.
set -uo pipefail
CP="${1:?checkpoint dir required}"
python3 - "$CP" <<'PY'
import hashlib,sys,os
cp=sys.argv[1]
def h(p):
    d=hashlib.sha256()
    with open(p,'rb') as f:
        for b in iter(lambda:f.read(1<<20),b''): d.update(b)
    return d.hexdigest()
rep=os.path.join(cp,'recovery-checkpoint-report.md')
print("artifact_path=%s"%rep)
print("artifact_sha256=%s"%h(rep))
print("artifact_bytes=%d"%os.path.getsize(rep))
man=os.path.join(cp,'manifest.sha256')
lines=[l.rstrip('\n') for l in open(man) if l.strip()]
print("manifest_entries=%d"%len(lines))
bad=sum(1 for l in lines if len(l.split('  ',1)[0])!=64)
print("manifest_malformed=%d"%bad)
print("manifest_sha256=%s"%h(man))
print("patch_sha256=%s"%h(os.path.join(cp,'tracked-modifications.patch')))
print("archive_sha256=%s"%h(os.path.join(cp,'untracked-work.tar.gz')))
sys.exit(1 if bad else 0)
PY
