#!/usr/bin/env python3
"""Read-only, dependency-free policy audit. Warnings are not a full CI verdict."""
import pathlib, re, sys, json
root = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else ".")
policy = json.loads(pathlib.Path(__file__).with_name("policy.json").read_text())
limit = policy["artifacts"]["defaultRetentionDays"]
warnings = []
for path in sorted((root / ".github/workflows").glob("*.y*ml")):
    lines = path.read_text(encoding="utf-8").splitlines()
    for i, line in enumerate(lines):
        if not re.match(r"^\s*(?:-\s*)?uses:\s*['\"]?actions/upload-artifact@", line):
            continue
        indent = len(line) - len(line.lstrip())
        block = []
        for next_line in lines[i+1:]:
            if next_line.strip() and not next_line.lstrip().startswith("#") and len(next_line)-len(next_line.lstrip()) < indent or (next_line.strip() and not next_line.lstrip().startswith("#") and len(next_line)-len(next_line.lstrip()) == indent and next_line.lstrip().startswith("- ")):
                break
            block.append(next_line)
        retention = next((re.search(r"^\s*retention-days:\s*(\d+)\s*(?:#.*)?$", x) for x in block if re.search(r"^\s*retention-days:\s*(\d+)\s*(?:#.*)?$", x)), None)
        if retention is None or int(retention.group(1)) == 0:
            warnings.append(f"{path}:{i+1}: verify explicit artifact retention")
        elif int(retention.group(1)) > limit:
            warnings.append(f"{path}:{i+1}: retention exceeds {limit} days; review protected-artifact exception")
for warning in warnings:
    print("WARNING:", warning)
print(f"Policy audit: {len(warnings)} review item(s). No files modified; no deletion; no billing checks.")
