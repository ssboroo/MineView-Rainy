#!/usr/bin/env bash
# Run only on a disposable local PostGIS cluster. Never touch an existing application DB.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../backend"
: "${PGPASSWORD:?Set a test password}" "${PGPORT:?Set the local database port}" "${PGUSER:?Set the database user}"
export PGHOST=127.0.0.1
export PYTHONPATH="$PWD"
export PUBLIC_BASE_URL=https://studio.example.test CORS_ORIGINS=https://studio.example.test
export MINEVIEW_PRODUCTION=true MINEVIEW_REQUIRE_AUTH=true DISPOSABLE_DATABASE=yes
export STORAGE_PROVIDER=local AWS_S3_BUCKET=
unset MINEVIEW_DUCKDB RESTORE_CHECK
secret(){ python -c 'import secrets;print(secrets.token_hex(32))'; }
export MINEVIEW_JWT_SECRET="$(secret)" MINEVIEW_LICENSE_SECRET="$(secret)"
export LOCAL_SIGNING_SECRET="$(secret)" DRILL_PASSWORD="$(secret)"
work=$(mktemp -d)
source_db="mineview_drill_$(secret | cut -c1-16)"
target_db="${source_db}_restore"
# CI runs the matching client binaries inside the database service.
pg_tool(){
  if [[ -n ${PG_SERVICE_ID:-} ]]; then
    docker exec -i -e PGPASSWORD -e PGUSER -e PGHOST=127.0.0.1 -e PGPORT=5432 "$PG_SERVICE_ID" "$@"
  else
    "$@"
  fi
}
created_source=no
created_target=no
cleanup(){
  if [[ $created_target == yes ]]; then pg_tool dropdb "$target_db"; fi
  if [[ $created_source == yes ]]; then pg_tool dropdb "$source_db"; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
set_url(){
  DATABASE_URL=$(python -c 'import os,sys; from sqlalchemy.engine import URL
print(URL.create("postgresql+psycopg",username=os.environ["PGUSER"],password=os.environ["PGPASSWORD"],host="127.0.0.1",port=int(os.environ["PGPORT"]),database=sys.argv[1]).render_as_string(hide_password=False))' "$1")
  export DATABASE_URL
}
pg_tool createdb "$source_db"
created_source=yes
set_url "$source_db"
export LOCAL_DATA_DIR="$work/data"
python scripts/check_production.py
# App process is stopped before taking both snapshots.
pg_tool pg_dump --format=custom "$source_db" >"$work/db.dump"
tar -C "$work/data" -cf "$work/files.tar" .
pg_tool createdb "$target_db"
created_target=yes
pg_tool pg_restore --exit-on-error --no-owner --dbname="$target_db" <"$work/db.dump"
mkdir "$work/restored"
tar -C "$work/restored" -xf "$work/files.tar"
set_url "$target_db"
export LOCAL_DATA_DIR="$work/restored" RESTORE_CHECK=yes
python scripts/check_production.py
