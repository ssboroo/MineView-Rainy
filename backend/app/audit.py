from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from .db import get_store

ROLES = ("admin", "geologist", "mine_engineer", "viewer")


def record_audit(action: str, actor: str, detail: dict[str, Any] | None = None) -> dict[str, Any]:
    entry = {
        "id": uuid4().hex[:12],
        "action": action,
        "actor": actor,
        "detail": detail or {},
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    get_store().put("audit", entry["id"], entry)
    return entry


def list_audit(limit: int = 100) -> list[dict[str, Any]]:
    rows = get_store().list("audit")
    rows.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    return rows[:limit]
