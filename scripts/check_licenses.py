#!/usr/bin/env python3
"""Fail CI if a direct dependency declares a GPL or AGPL license."""

from __future__ import annotations

import json
import sys
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOCKED = ("AGPL", "GPL-2", "GPL-3", "GPLv2", "GPLv3", "GNU GENERAL PUBLIC LICENSE")


def blocked(text: str) -> bool:
    upper = text.upper()
    if "LGPL" in upper or "LESSER GENERAL PUBLIC" in upper:
        return False
    return any(token in upper for token in BLOCKED)


def python_licenses() -> list[tuple[str, str]]:
    names = []
    for line in (ROOT / "backend" / "requirements.txt").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            names.append(line.split("==")[0].split("[")[0])
    rows = []
    for name in names:
        try:
            meta = metadata.metadata(name)
        except metadata.PackageNotFoundError:
            rows.append((name, "MISSING"))
            continue
        license_lines = (meta.get("License") or "").splitlines()
        license_text = meta.get("License-Expression") or (license_lines[0] if license_lines else "")
        classifiers = " ".join(item for item in (meta.get_all("Classifier") or []) if item.startswith("License ::"))
        rows.append((name, f"{license_text} {classifiers}".strip() or "UNKNOWN"))
    return rows


def js_licenses() -> list[tuple[str, str]]:
    package = json.loads((ROOT / "frontend" / "package.json").read_text())
    rows = []
    for name in list(package.get("dependencies", {})) + list(package.get("devDependencies", {})):
        pkg_path = ROOT / "frontend" / "node_modules" / name / "package.json"
        if not pkg_path.exists():
            rows.append((name, "MISSING"))
            continue
        data = json.loads(pkg_path.read_text())
        license_value = data.get("license") or data.get("licenses") or "UNKNOWN"
        rows.append((name, license_value if isinstance(license_value, str) else json.dumps(license_value)))
    return rows


def main() -> int:
    failures = []
    for name, license_text in python_licenses() + js_licenses():
        print(f"{name}: {license_text.splitlines()[0][:120]}")
        if license_text == "MISSING" or blocked(license_text):
            failures.append(f"{name}: {license_text.splitlines()[0]}")
    if failures:
        print("License check failed:")
        for item in failures:
            print(" -", item)
        return 1
    print("License check passed: no GPL/AGPL direct dependencies")
    return 0


if __name__ == "__main__":
    sys.exit(main())
