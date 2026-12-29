from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException

from .auth import hash_passcode, verify_passcode
from .db import get_store

SHARE_ROLES = ("view_only", "measure_and_slice", "comment", "download_report")
LEGACY_ROLE_MAP = {
    "viewer": "view_only",
    "commenter": "comment",
    "editor": "download_report",
    "view_only": "view_only",
    "measure_and_slice": "measure_and_slice",
    "comment": "comment",
    "download_report": "download_report",
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def parse_expiry(value: str | None) -> str | None:
    if not value or value == "never":
        return None
    hours = {"24h": 24, "7d": 24 * 7, "30d": 24 * 30}.get(value)
    if hours is None:
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00")).isoformat()
        except ValueError:
            return None
    return (utcnow() + timedelta(hours=hours)).isoformat()


def normalize_role(role: str | None) -> str:
    return LEGACY_ROLE_MAP.get(role or "view_only", "view_only")


def public_share(record: dict[str, Any]) -> dict[str, Any]:
    role = record.get("role") or "view_only"
    return {
        "id": record["id"],
        "createdAt": record.get("createdAt"),
        "expiresAt": record.get("expiresAt"),
        "viewOnly": role in {"view_only", "viewer"},
        "role": record.get("legacyRole") or role,
        "permission": role,
        "legacyRole": record.get("legacyRole"),
        "hasPasscode": bool(record.get("passcodeHash")),
        "lang": record.get("lang", "mn"),
        "payload": record.get("payload"),
        "maxViews": record.get("maxViews"),
        "views": record.get("views", 0),
        "watermark": record.get("watermark"),
        "revoked": bool(record.get("revoked")),
        "camera": (record.get("payload") or {}).get("camera"),
        "filters": {
            "cutoff": (record.get("payload") or {}).get("cutoff"),
            "gradeField": (record.get("payload") or {}).get("gradeField"),
        },
    }


def create_share(body: dict[str, Any], assets=None) -> dict[str, Any]:
    share_id = secrets.token_urlsafe(8)
    role_in = body.get("role") or "viewer"
    record = {
        "id": share_id,
        "assets": assets,
        "downloadKey": secrets.token_hex(32),
        "recipient": (body.get("recipientEmail") or "").strip().lower(),
        "createdAt": utcnow().isoformat(),
        "expiresAt": parse_expiry(body.get("expiresAt") or body.get("expires")),
        "viewOnly": bool(body.get("viewOnly", True)),
        "role": normalize_role(role_in),
        "legacyRole": role_in,
        "passcodeHash": hash_passcode(body["passcode"]) if body.get("passcode") else None,
        "lang": body.get("lang") or "mn",
        "payload": body.get("payload", {}),
        "maxViews": body.get("maxViews") or body.get("max_views"),
        "views": 0,
        "watermark": body.get("watermark"),
        "revoked": False,
        "token": secrets.token_urlsafe(12),
    }
    get_store().put("share", share_id, record)
    return record


def _event(share_id: str, event: str, meta: dict | None = None) -> None:
    entry = {
        "id": secrets.token_hex(8),
        "shareId": share_id,
        "event": event,
        "createdAt": utcnow().isoformat(),
        "meta": meta or {},
    }
    get_store().put("share_event", entry["id"], entry)


def check_live(record):
    if record.get("revoked"):
        raise HTTPException(status_code=410, detail="Share link revoked")
    expires = record.get("expiresAt")
    if expires and datetime.fromisoformat(expires) < utcnow():
        raise HTTPException(status_code=410, detail="Share link expired")


def assert_share_access(record: dict[str, Any], passcode: str | None, count_view: bool = True) -> None:
    check_live(record)
    expected = record.get("passcodeHash")
    if expected and not verify_passcode(passcode or "", expected):
        raise HTTPException(status_code=401, detail="Passcode required")
    max_views = record.get("maxViews")
    if max_views is not None and int(record.get("views") or 0) >= int(max_views):
        raise HTTPException(status_code=410, detail="Share view limit reached")
    if count_view:
        with get_store().edit_share(record["id"]) as latest:
            if not latest:
                raise HTTPException(404,"Share not found")
            check_live(latest)
            if latest.get("token") != record.get("token"):
                raise HTTPException(410,"Share changed")
            limit=latest.get("maxViews")
            if limit is not None and latest["views"]>=int(limit):
                raise HTTPException(410,"Share view limit reached")
            latest["views"]+=1
            record.update(latest)
        _event(record["id"], "view", {"views": record["views"]})


def _change_token(share_id: str, revoked: bool) -> dict[str, Any]:
    with get_store().edit_share(share_id) as record:
        if not record:
            raise HTTPException(404,"Share not found")
        record["revoked"]=revoked
        record["token"]=secrets.token_urlsafe(12)
    _event(share_id,"revoke" if revoked else "rotate")
    public=public_share(record)
    if not revoked:
        public["token"]=record["token"]
    return public


def revoke_share(share_id: str) -> dict[str, Any]:
    return _change_token(share_id,True)


def rotate_share(share_id: str) -> dict[str, Any]:
    return _change_token(share_id,False)


def share_analytics(share_id: str) -> dict[str, Any]:
    record = get_store().get("share", share_id)
    if not record:
        raise HTTPException(status_code=404, detail="Share not found")
    events = [e for e in get_store().list("share_event") if e.get("shareId") == share_id]
    events.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    return {
        "id": share_id,
        "views": record.get("views", 0),
        "maxViews": record.get("maxViews"),
        "revoked": bool(record.get("revoked")),
        "events": events[:200],
    }
