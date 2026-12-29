from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from functools import wraps
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from .config import get_settings


def sqlite_serialized(method):
    @wraps(method)
    def call(store,*args,**kwargs):
        if store.engine is not None:
            return method(store,*args,**kwargs)
        with store.share_lock:
            return method(store,*args,**kwargs)
    return call


def _fields(kind):
    if kind == "project":
        return ('id,name,description,created_at AS "createdAt",epsg,quota_bytes AS "quotaBytes",'
                'ST_X(geom) AS lon,ST_Y(geom) AS lat,ST_Z(geom) AS elev,'
                '(SELECT COALESCE(SUM(size),0) FROM datasets WHERE project_id=projects.id) AS "usedBytes"')
    if kind == "dataset":
        return ('id,name,format,size,created_at AS "createdAt",project_id AS "projectId",'
                'source_software AS "sourceSoftware",object_key AS "objectKey"')
    return "*"


class SpatialStore:
    """PostGIS when available, otherwise SQLite fallback for local dev/tests."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.share_lock = threading.RLock()
        self.backend = "sqlite"
        self.engine: Engine | None = None
        self.sqlite: sqlite3.Connection | None = None
        self._connect()
        self._init_schema()

    def _connect(self) -> None:
        url = self.settings.database_url.strip()
        if url:
            try:
                engine = create_engine(url, pool_pre_ping=True)
                with engine.connect() as conn:
                    conn.execute(text("SELECT 1"))
                    try:
                        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
                        conn.commit()
                        self.backend = "postgis"
                    except Exception:
                        self.backend = "postgres"
                self.engine = engine
                return
            except Exception:
                if self.settings.mineview_production:
                    raise RuntimeError("PostGIS unavailable") from None
        if self.settings.mineview_production:
            raise RuntimeError("Production cannot use SQLite")
        path = Path(self.settings.sqlite_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.sqlite = sqlite3.connect(path, check_same_thread=False)
        self.sqlite.row_factory = sqlite3.Row
        self.backend = "sqlite"

    def _init_schema(self) -> None:
        if self.engine is not None and self.backend == "postgis":
            with self.engine.begin() as conn:
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
                conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS projects (
                          id TEXT PRIMARY KEY,
                          name TEXT NOT NULL,
                          description TEXT DEFAULT '',
                          created_at TEXT NOT NULL,
                          geom geometry(PointZ, 4326)
                        );
                        ALTER TABLE projects ADD COLUMN IF NOT EXISTS epsg INTEGER NOT NULL DEFAULT 32648;
                        ALTER TABLE projects ADD COLUMN IF NOT EXISTS quota_bytes BIGINT NOT NULL DEFAULT 5368709120;
                        CREATE TABLE IF NOT EXISTS datasets (
                          id TEXT PRIMARY KEY,
                          project_id TEXT NOT NULL,
                          name TEXT NOT NULL,
                          source_software TEXT,
                          format TEXT,
                          object_key TEXT,
                          size INTEGER,
                          created_at TEXT NOT NULL,
                          bbox geometry(PolygonZ, 4326)
                        );
                        CREATE TABLE IF NOT EXISTS shares (
                          id TEXT PRIMARY KEY,
                          created_at TEXT NOT NULL,
                          expires_at TEXT,
                          view_only BOOLEAN DEFAULT TRUE,
                          passcode_hash TEXT,
                          payload JSONB NOT NULL
                        );
                        CREATE TABLE IF NOT EXISTS api_keys (
                          id TEXT PRIMARY KEY,
                          name TEXT NOT NULL,
                          prefix TEXT NOT NULL,
                          hash TEXT NOT NULL,
                          created_at TEXT NOT NULL
                        );
                        CREATE TABLE IF NOT EXISTS kv (
                          kind TEXT NOT NULL,
                          id TEXT NOT NULL,
                          json TEXT NOT NULL,
                          PRIMARY KEY (kind, id)
                        );
                        """
                    )
                )
            return
        if self.engine is not None:
            with self.engine.begin() as conn:
                conn.execute(text("CREATE TABLE IF NOT EXISTS kv (kind TEXT, id TEXT, json TEXT, PRIMARY KEY (kind, id))"))
            return
        assert self.sqlite is not None
        self.sqlite.executescript(
            """
            CREATE TABLE IF NOT EXISTS kv (
              kind TEXT NOT NULL,
              id TEXT NOT NULL,
              json TEXT NOT NULL,
              PRIMARY KEY (kind, id)
            );
            """
        )
        self.sqlite.commit()

    @sqlite_serialized
    def ping(self):
        if self.engine is not None:
            with self.engine.connect() as conn:
                conn.execute(text("SELECT 1 FROM kv LIMIT 1"))
        else:
            self.sqlite.execute("SELECT 1 FROM kv LIMIT 1")

    @contextmanager
    def edit_share(self, key):
        """Serialize checks and changes on one share. Exceptions roll back the edit."""
        if self.backend=="postgis":
            with self.engine.begin() as conn:
                record=conn.execute(text("SELECT payload FROM shares WHERE id=:id FOR UPDATE"),
                                    {"id":key}).scalar_one_or_none()
                yield record
                if record is not None:
                    conn.execute(text("UPDATE shares SET payload=CAST(:body AS jsonb) WHERE id=:id"),
                                 {"id":key,"body":json.dumps(record)})
        else:
            with self.share_lock:
                record=self.get("share",key)
                yield record
                if record is not None:
                    self.put("share",key,record)

    @sqlite_serialized
    def put(self, kind: str, id_: str, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload)
        if self.engine is not None and self.backend == "postgis" and kind in {"share", "project", "dataset", "api_key"}:
            table = {"share": "shares", "project": "projects", "dataset": "datasets", "api_key": "api_keys"}[kind]
            with self.engine.begin() as conn:
                if kind == "share":
                    conn.execute(
                        text(
                            """
                            INSERT INTO shares (id, created_at, expires_at, view_only, passcode_hash, payload)
                            VALUES (:id, :created_at, :expires_at, :view_only, :passcode_hash, CAST(:payload AS jsonb))
                            ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at,
                              view_only = EXCLUDED.view_only, passcode_hash = EXCLUDED.passcode_hash
                            """
                        ),
                        {
                            "id": id_,
                            "created_at": payload.get("createdAt"),
                            "expires_at": payload.get("expiresAt"),
                            "view_only": payload.get("viewOnly", True),
                            "passcode_hash": payload.get("passcodeHash"),
                            "payload": raw,
                        },
                    )
                elif kind == "project":
                    conn.execute(
                        text(
                            """
                            INSERT INTO projects (id, name, description, created_at, epsg, quota_bytes, geom)
                            VALUES (:id, :name, :description, :created_at, :epsg, :quota_bytes,
                              ST_SetSRID(ST_MakePoint(:lon, :lat, :elev), 4326))
                            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, epsg = EXCLUDED.epsg, quota_bytes = EXCLUDED.quota_bytes, geom = EXCLUDED.geom
                            """
                        ),
                        {
                            "id": id_,
                            "name": payload.get("name"),
                            "description": payload.get("description", ""),
                            "created_at": payload.get("createdAt"),
                            "epsg": payload.get("epsg", 32648),
                            "quota_bytes": payload.get("quotaBytes", 5368709120),
                            "lon": payload.get("lon", 106.8522),
                            "lat": payload.get("lat", 43.0078),
                            "elev": payload.get("elev", 1200),
                        },
                    )
                elif kind == "dataset":
                    conn.execute(
                        text(
                            """
                            INSERT INTO datasets (id, project_id, name, source_software, format, object_key, size, created_at)
                            VALUES (:id, :project_id, :name, :source_software, :format, :object_key, :size, :created_at)
                            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
                            """
                        ),
                        {
                            "id": id_,
                            "project_id": payload.get("projectId"),
                            "name": payload.get("name"),
                            "source_software": payload.get("sourceSoftware"),
                            "format": payload.get("format"),
                            "object_key": payload.get("objectKey"),
                            "size": payload.get("size", 0),
                            "created_at": payload.get("createdAt"),
                        },
                    )
                else:
                    conn.execute(
                        text(
                            """
                            INSERT INTO api_keys (id, name, prefix, hash, created_at)
                            VALUES (:id, :name, :prefix, :hash, :created_at)
                            ON CONFLICT (id) DO UPDATE SET hash = EXCLUDED.hash
                            """
                        ),
                        {**payload, "created_at":payload["createdAt"]},
                    )
            return
        if self.engine is not None:
            with self.engine.begin() as conn:
                conn.execute(
                    text("INSERT INTO kv (kind, id, json) VALUES (:kind, :id, :json) ON CONFLICT (kind, id) DO UPDATE SET json = EXCLUDED.json"),
                    {"kind": kind, "id": id_, "json": raw},
                )
            return
        assert self.sqlite is not None
        self.sqlite.execute("INSERT OR REPLACE INTO kv (kind, id, json) VALUES (?, ?, ?)", (kind, id_, raw))
        self.sqlite.commit()

    @sqlite_serialized
    def get(self, kind: str, id_: str) -> dict[str, Any] | None:
        if self.engine is not None and self.backend == "postgis" and kind in {"share", "project", "dataset", "api_key"}:
            table = {"share": "shares", "project": "projects", "dataset": "datasets", "api_key": "api_keys"}[kind]
            with self.engine.connect() as conn:
                if kind == "share":
                    row = conn.execute(text("SELECT payload FROM shares WHERE id = :id"), {"id": id_}).mappings().first()
                    if not row:
                        return None
                    payload = row["payload"]
                    return payload if isinstance(payload, dict) else json.loads(payload)
                row = conn.execute(text(f"SELECT {_fields(kind)} FROM {table} WHERE id = :id"), {"id": id_}).mappings().first()
                return dict(row) if row else None
        if self.engine is not None:
            with self.engine.connect() as conn:
                row = conn.execute(text("SELECT json FROM kv WHERE kind = :kind AND id = :id"), {"kind": kind, "id": id_}).mappings().first()
                return json.loads(row["json"]) if row else None
        assert self.sqlite is not None
        row = self.sqlite.execute("SELECT json FROM kv WHERE kind = ? AND id = ?", (kind, id_)).fetchone()
        return json.loads(row["json"]) if row else None

    @sqlite_serialized
    def list(self, kind: str) -> list[dict[str, Any]]:
        if self.engine is not None and self.backend == "postgis" and kind in {"share", "project", "dataset", "api_key"}:
            table = {"share": "shares", "project": "projects", "dataset": "datasets", "api_key": "api_keys"}[kind]
            with self.engine.connect() as conn:
                if kind == "share":
                    rows = conn.execute(text("SELECT payload FROM shares")).mappings().all()
                    out = []
                    for row in rows:
                        payload = row["payload"]
                        out.append(payload if isinstance(payload, dict) else json.loads(payload))
                    return out
                rows = conn.execute(text(f"SELECT {_fields(kind)} FROM {table}")).mappings().all()
                return [dict(r) for r in rows]
        if self.engine is not None:
            with self.engine.connect() as conn:
                rows = conn.execute(text("SELECT json FROM kv WHERE kind = :kind"), {"kind": kind}).mappings().all()
                return [json.loads(r["json"]) for r in rows]
        assert self.sqlite is not None
        rows = self.sqlite.execute("SELECT json FROM kv WHERE kind = ?", (kind,)).fetchall()
        return [json.loads(r["json"]) for r in rows]

    @sqlite_serialized
    def delete(self, kind: str, id_: str) -> None:
        if self.engine is not None and self.backend == "postgis" and kind in {"share", "project", "dataset", "api_key"}:
            table = {"share": "shares", "project": "projects", "dataset": "datasets", "api_key": "api_keys"}[kind]
            with self.engine.begin() as conn:
                conn.execute(text(f"DELETE FROM {table} WHERE id = :id"), {"id": id_})
            return
        if self.engine is not None:
            with self.engine.begin() as conn:
                conn.execute(text("DELETE FROM kv WHERE kind = :kind AND id = :id"), {"kind": kind, "id": id_})
            return
        assert self.sqlite is not None
        self.sqlite.execute("DELETE FROM kv WHERE kind = ? AND id = ?", (kind, id_))
        self.sqlite.commit()


_store: SpatialStore | None = None


def get_store() -> SpatialStore:
    global _store
    if _store is None:
        _store = SpatialStore()
    return _store
