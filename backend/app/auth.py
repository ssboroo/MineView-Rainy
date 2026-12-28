from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timezone

from fastapi import Header, HTTPException

from .db import get_store


def hash_secret(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def create_api_key(name: str = "demo") -> dict:
    raw = "mv_" + secrets.token_urlsafe(24)
    record = {
        "id": secrets.token_hex(8),
        "name": name,
        "prefix": raw[:10],
        "hash": hash_secret(raw),
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "key": raw,
    }
    stored = {k: v for k, v in record.items() if k != "key"}
    get_store().put("api_key", stored["id"], stored)
    return record


def extract_key(authorization: str | None, x_api_key: str | None) -> str | None:
    if x_api_key:
        return x_api_key.strip()
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return None


def require_api_key(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict:
    raw = extract_key(authorization, x_api_key)
    if not raw or not raw.startswith("mv_"):
        raise HTTPException(status_code=401, detail="Missing API key")
    digest = hash_secret(raw)
    for record in get_store().list("api_key"):
        if record.get("hash") == digest:
            return record
    raise HTTPException(status_code=401, detail="Invalid API key")
