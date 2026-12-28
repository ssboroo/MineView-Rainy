from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import text

from .db import get_store

MIGRATIONS: list[tuple[str, str, str]] = [
    (
        "001_schema_migrations",
        "CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
    ),
    (
        "002_users",
        """
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
        """,
    ),
    (
        "003_jobs",
        """
        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          status TEXT NOT NULL,
          progress INTEGER NOT NULL,
          detail TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          status TEXT NOT NULL,
          progress INTEGER NOT NULL,
          detail TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
        """,
    ),
    (
        "004_share_analytics",
        """
        CREATE TABLE IF NOT EXISTS share_events (
          id TEXT PRIMARY KEY,
          share_id TEXT NOT NULL,
          event TEXT NOT NULL,
          created_at TEXT NOT NULL,
          meta TEXT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS share_events (
          id TEXT PRIMARY KEY,
          share_id TEXT NOT NULL,
          event TEXT NOT NULL,
          created_at TEXT NOT NULL,
          meta TEXT
        )
        """,
    ),
    (
        "005_kv",
        "CREATE TABLE IF NOT EXISTS kv (kind TEXT, id TEXT, json TEXT, PRIMARY KEY (kind, id))",
        "CREATE TABLE IF NOT EXISTS kv (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, id))",
    ),
]


def _applied(store) -> set[str]:
    try:
        if store.engine is not None:
            with store.engine.connect() as conn:
                rows = conn.execute(text("SELECT id FROM schema_migrations")).fetchall()
                return {row[0] for row in rows}
        assert store.sqlite is not None
        rows = store.sqlite.execute("SELECT id FROM schema_migrations").fetchall()
        return {row[0] for row in rows}
    except Exception:
        return set()


def _exec(store, sql: str) -> None:
    if store.engine is not None:
        with store.engine.begin() as conn:
            for statement in [part.strip() for part in sql.split(";") if part.strip()]:
                conn.execute(text(statement))
        return
    assert store.sqlite is not None
    store.sqlite.executescript(sql)
    store.sqlite.commit()


def _mark(store, migration_id: str) -> None:
    now = datetime.now(timezone.utc).isoformat()
    if store.engine is not None:
        with store.engine.begin() as conn:
            conn.execute(
                text("INSERT INTO schema_migrations (id, applied_at) VALUES (:id, :applied_at)"),
                {"id": migration_id, "applied_at": now},
            )
        return
    assert store.sqlite is not None
    store.sqlite.execute("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)", (migration_id, now))
    store.sqlite.commit()


def run_migrations() -> dict:
    store = get_store()
    # Ensure bookkeeping table exists first.
    sqlite_sql = MIGRATIONS[0][2]
    pg_sql = MIGRATIONS[0][1]
    _exec(store, pg_sql if store.engine is not None else sqlite_sql)
    applied = _applied(store)
    ran = []
    for migration_id, pg, sqlite in MIGRATIONS:
        if migration_id in applied:
            continue
        _exec(store, pg if store.engine is not None else sqlite)
        if migration_id != "001_schema_migrations":
            _mark(store, migration_id)
        elif "001_schema_migrations" not in applied:
            _mark(store, migration_id)
        ran.append(migration_id)
    return {"backend": store.backend, "applied": ran, "current": sorted(_applied(store))}
