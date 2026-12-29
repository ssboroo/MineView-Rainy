from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any

import jwt
from fastapi import Header, HTTPException

from .config import get_settings
from .db import get_store

logger = logging.getLogger("mineview")
ROLES = ("admin", "engineer", "viewer", "external")
ROLE_RANK = {"external": 0, "viewer": 1, "engineer": 2, "admin": 3}

_DEV_SECRET: str | None = None


def jwt_secret() -> str:
    global _DEV_SECRET
    settings = get_settings()
    secret = os.environ.get("MINEVIEW_JWT_SECRET") or getattr(settings, "mineview_jwt_secret", "") or ""
    if secret:
        return secret
    if _DEV_SECRET is None:
        _DEV_SECRET = secrets.token_urlsafe(32)
        logger.warning("MINEVIEW_JWT_SECRET is unset; generated a process-local development secret")
    return _DEV_SECRET


def require_auth_enabled() -> bool:
    value = os.environ.get("MINEVIEW_REQUIRE_AUTH") or str(getattr(get_settings(), "mineview_require_auth", False))
    return str(value).lower() in {"1", "true", "yes", "on"}


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_hex, digest_hex = stored.split("$", 2)
    except ValueError:
        return False
    if scheme != "scrypt":
        return False
    digest = hashlib.scrypt(password.encode("utf-8"), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1, dklen=32)
    return hmac.compare_digest(digest.hex(), digest_hex)


def hash_secret(value: str) -> str:
    """Legacy SHA-256 used by API keys; share passcodes use scrypt."""
    return hashlib.sha256(value.encode()).hexdigest()


def hash_passcode(value: str) -> str:
    return hash_password(value)


def verify_passcode(value: str, stored: str | None) -> bool:
    if not stored:
        return True
    if stored.startswith("scrypt$"):
        return verify_password(value, stored)
    return hmac.compare_digest(hash_secret(value), stored)


def create_api_key(name: str = "demo") -> dict:
    raw = "mv_" + secrets.token_urlsafe(24)
    record = {
        "id": secrets.token_hex(8),
        "name": name,
        "prefix": raw[:10],
        "hash": hash_secret(raw),
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "key": raw,
        "role": "admin",
    }
    stored = {k: v for k, v in record.items() if k != "key"}
    get_store().put("api_key", stored["id"], stored)
    return record


def extract_key(authorization: str | None, x_api_key: str | None) -> str | None:
    if x_api_key:
        return x_api_key.strip()
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        if token.startswith("mv_"):
            return token
    return None


def extract_bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        if not token.startswith("mv_"):
            return token
    return None


def create_token(user: dict[str, Any], expires_s: int = 12 * 3600) -> str:
    now = int(time.time())
    payload = {
        "sub": user["id"],
        "sv": user.get("sessionVersion"),
        "email": user["email"],
        "role": user["role"],
        "iat": now,
        "exp": now + expires_s,
    }
    return jwt.encode(payload, jwt_secret(), algorithm="HS256")


def decode_token(token: str) -> dict[str, Any]:
    try:
        return jwt.decode(token, jwt_secret(), algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid token") from exc


def register_user(email: str, password: str, role: str = "engineer") -> dict[str, Any]:
    email = email.strip().lower()
    if role not in ROLES:
        raise HTTPException(status_code=400, detail="Invalid role")
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    for user in get_store().list("user"):
        if user.get("email") == email:
            raise HTTPException(status_code=409, detail="Email already registered")
    record = {
        "id": secrets.token_hex(8),
        "email": email,
        "password_hash": hash_password(password),
        "role": role,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    get_store().put("user", record["id"], record)
    public = {k: v for k, v in record.items() if k != "password_hash"}
    public["token"] = create_token(record)
    return public


def login_user(email: str, password: str) -> dict[str, Any]:
    email = email.strip().lower()
    for user in get_store().list("user"):
        if not user.get("disabled") and user.get("email") == email and verify_password(password, user.get("password_hash", "")):
            public = {k: v for k, v in user.items() if k != "password_hash"}
            public["token"] = create_token(user)
            return public
    raise HTTPException(status_code=401, detail="Invalid credentials")


def lookup_api_key(raw: str) -> dict | None:
    digest = hash_secret(raw)
    for record in get_store().list("api_key"):
        if record.get("hash") == digest:
            return {**record, "role": record.get("role") or "admin", "kind": "api_key"}
    return None


def current_principal(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict[str, Any] | None:
    raw_key = extract_key(authorization, x_api_key)
    if raw_key:
        found = lookup_api_key(raw_key)
        if found:
            return found
        raise HTTPException(status_code=401, detail="Invalid API key")
    token = extract_bearer(authorization)
    if token:
        payload = decode_token(token)
        user = get_store().get("user", payload.get("sub", ""))
        if not user or user.get("disabled") or user.get("sessionVersion") != payload.get("sv"):
            raise HTTPException(status_code=401, detail="Unknown user")
        return {**{k: v for k, v in user.items() if k != "password_hash"}, "kind": "jwt"}
    return None


def require_api_key(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict:
    principal = current_principal(authorization, x_api_key)
    if principal:
        return principal
    if not require_auth_enabled():
        # Backward compatible: existing tests still send API keys, but demo mode
        # also accepts unauthenticated reads. Writes that call require_api_key
        # still demand a key unless a guest principal is explicitly allowed.
        raw = extract_key(authorization, x_api_key)
        if not raw or not raw.startswith("mv_"):
            raise HTTPException(status_code=401, detail="Missing API key")
    raise HTTPException(status_code=401, detail="Missing API key")


def require_role(min_role: str):
    def dependency(
        authorization: str | None = Header(default=None),
        x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    ) -> dict:
        principal = current_principal(authorization, x_api_key)
        if principal is None:
            if not require_auth_enabled() and min_role == "viewer":
                return {"id": "guest", "role": "viewer", "kind": "guest", "email": "guest@local"}
            raise HTTPException(status_code=401, detail="Authentication required")
        if ROLE_RANK.get(principal.get("role", "viewer"), 0) < ROLE_RANK.get(min_role, 99):
            raise HTTPException(status_code=403, detail="Insufficient role")
        return principal

    return dependency


def optional_principal(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict[str, Any]:
    principal = current_principal(authorization, x_api_key)
    if principal:
        return principal
    return {"id": "guest", "role": "engineer" if not require_auth_enabled() else "viewer", "kind": "guest"}
