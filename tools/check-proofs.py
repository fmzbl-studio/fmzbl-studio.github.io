"""Verify proof receipts against the cedr CLI and source hashes."""
from pathlib import Path
import hashlib, json, subprocess, sys

root = Path(__file__).resolve().parents[1]
cedr = sys.argv[1] if len(sys.argv) > 1 else "cedr"
proofs = json.loads((root / "assets/proofs/proofs.json").read_text())
failed = 0
for p in proofs:
    src = (root / p["file"]).read_bytes()
    digest = hashlib.sha256(src).hexdigest()
    if digest != p["sha256"]:
        print("FAIL hash", p["id"], digest, "!=", p["sha256"]); failed += 1; continue
    result = subprocess.run([cedr, "--safe", str(root / p["file"]), *p["args"]], capture_output=True, text=True)
    actual = (result.stdout or result.stderr).strip()
    if result.returncode != 0 or actual != p["expected"]:
        print("FAIL run", p["id"], "rc=", result.returncode, "actual=", repr(actual)); failed += 1
    else:
        print("PASS", p["id"], repr(actual))
print(f"{len(proofs) - failed}/{len(proofs)} receipts verified")
sys.exit(1 if failed else 0)
