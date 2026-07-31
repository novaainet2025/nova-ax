#!/bin/bash
python3 - <<'PY'
from pathlib import Path

def split_file(src, prefix, chunk_size=90000):
    data = Path(src).read_bytes()
    for i in range(0, len(data), chunk_size):
        part = data[i:i+chunk_size]
        Path(f"{prefix}{i//chunk_size:03d}.txt").write_bytes(part)

split_file('/Users/nova-ai/project/nova-ax/.diag-output/cmd1-health.txt', '/Users/nova-ai/project/nova-ax/.diag-output/cmd1-part-')
split_file('/Users/nova-ai/project/nova-ax/.diag-output/cmd3-oversight-no-team.txt', '/Users/nova-ai/project/nova-ax/.diag-output/cmd3-part-')
split_file('/Users/nova-ai/project/nova-ax/.diag-output/cmd4-loops.txt', '/Users/nova-ai/project/nova-ax/.diag-output/cmd4-part-')
PY
