#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${1:-$ROOT/backend/data/backups}"
mkdir -p "$OUT"
if [[ -f "$ROOT/backend/data/mineview.sqlite" ]]; then
  cp "$ROOT/backend/data/mineview.sqlite" "$OUT/mineview-$STAMP.sqlite"
fi
if [[ -f "$ROOT/backend/data/analytics.duckdb" ]]; then
  cp "$ROOT/backend/data/analytics.duckdb" "$OUT/analytics-$STAMP.duckdb"
fi
if [[ -n "${DATABASE_URL:-}" ]] && command -v pg_dump >/dev/null 2>&1; then
  pg_dump "$DATABASE_URL" > "$OUT/postgres-$STAMP.sql"
fi
echo "Backup written to $OUT"
