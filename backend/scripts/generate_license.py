#!/usr/bin/env python3
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.licensing import TIER_FEATURES, issue_license


def main() -> None:
    parser = argparse.ArgumentParser(description="Issue a signed MineView Cloud commercial license key")
    parser.add_argument("--org", required=True, help="Customer organization name")
    parser.add_argument("--tier", choices=sorted(TIER_FEATURES), default="enterprise")
    parser.add_argument("--seats", type=int, default=None)
    parser.add_argument("--days", type=int, default=365)
    parser.add_argument("--features", default="", help="Comma-separated feature override")
    args = parser.parse_args()
    features = [item.strip() for item in args.features.split(",") if item.strip()] or None
    print(issue_license(args.org, args.tier, args.seats, args.days, features))


if __name__ == "__main__":
    main()
