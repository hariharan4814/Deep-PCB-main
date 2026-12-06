"""Audit protected original files and the pre-existing backend dependency environment."""
import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
before = json.loads((HERE/"preservation-before.json").read_text(encoding="utf-8-sig"))
changed, unchanged, protected_failures = [], [], []
for relative, expected in before.items():
    path = ROOT / relative
    actual = hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
    (unchanged if actual == expected else changed).append(relative)
    protected = relative.startswith(("app/", "scripts/", "models/", "backend/verification/")) or relative in {
        "backend/tools/baseline.py", "backend/tools/parity.py", "backend/inspections/detector.py",
        "backend/requirements.txt", "backend/requirements-lock.txt", "backend/.venv/pyvenv.cfg"}
    if protected and actual != expected:
        protected_failures.append(relative)
python = ROOT / "backend/.venv/Scripts/python.exe"
freeze = subprocess.check_output([str(python), "-m", "pip", "freeze"], text=True)
prior = (HERE/"backend-environment-before.txt").read_text(encoding="utf-8-sig")
same_environment = sorted(freeze.splitlines()) == sorted(prior.splitlines())
(HERE/"backend-environment-after.txt").write_text(freeze, encoding="utf-8")
report = {"protected_files_unchanged": not protected_failures, "protected_failures": protected_failures,
          "backend_packages_unchanged": same_environment, "changed_backend_integration_files": changed,
          "unchanged_files": unchanged}
(HERE/"preservation-after.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
print("Protected files unchanged:", not protected_failures)
print("Backend package freeze unchanged:", same_environment)
print("Authorized integration changes:", len(changed))
raise SystemExit(0 if not protected_failures and same_environment else 1)
