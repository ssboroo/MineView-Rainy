from __future__ import annotations

import base64
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from .config import get_settings

Tier = Literal["trial", "pro", "enterprise"]
FEATURES = (
    "enterprise_api",
    "aws_s3",
    "ai_assistant",
    "unlimited_shares",
    "custom_branding",
    "cesium_globe",
)
TIER_FEATURES: dict[str, list[str]] = {
    "trial": ["ai_assistant", "cesium_globe", "unlimited_shares"],
    "pro": ["enterprise_api", "ai_assistant", "cesium_globe", "unlimited_shares"],
    "enterprise": list(FEATURES),
}
TIER_SEATS = {"trial": 3, "pro": 15, "enterprise": 50}


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def license_secret() -> str:
    return get_settings().mineview_license_secret or "mineview-license-dev"


def trial_license() -> dict[str, Any]:
    expires = (datetime.now(timezone.utc) + timedelta(days=30)).date().isoformat()
    return {
        "tier": "trial",
        "org": "Trial / Evaluation",
        "seats": TIER_SEATS["trial"],
        "expires_at": expires,
        "features": TIER_FEATURES["trial"],
        "source": "evaluation",
        "valid": True,
    }


def issue_license(
    org: str,
    tier: Tier = "enterprise",
    seats: int | None = None,
    days: int = 365,
    features: list[str] | None = None,
    secret: str | None = None,
) -> str:
    if tier not in TIER_FEATURES:
        raise ValueError("tier must be trial, pro, or enterprise")
    payload = {
        "tier": tier,
        "org": org,
        "seats": int(seats if seats is not None else TIER_SEATS[tier]),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=days)).date().isoformat(),
        "features": features or TIER_FEATURES[tier],
    }
    body = _b64encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = hmac.new((secret or license_secret()).encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    return f"MV1.{body}.{_b64encode(sig)}"


def verify_license(key: str, secret: str | None = None) -> dict[str, Any]:
    parts = (key or "").strip().split(".")
    if len(parts) != 3 or parts[0] != "MV1":
        raise ValueError("License key format is invalid")
    body, signature = parts[1], parts[2]
    expected = hmac.new((secret or license_secret()).encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    try:
        given = _b64decode(signature)
    except Exception as exc:
        raise ValueError("License signature is invalid") from exc
    if not hmac.compare_digest(expected, given):
        raise ValueError("License signature is invalid")
    try:
        payload = json.loads(_b64decode(body))
    except Exception as exc:
        raise ValueError("License payload is invalid") from exc
    tier = payload.get("tier")
    if tier not in TIER_FEATURES:
        raise ValueError("License tier is invalid")
    expires = str(payload.get("expires_at") or "")
    try:
        expiry = datetime.fromisoformat(expires).date()
    except ValueError as exc:
        raise ValueError("License expiry is invalid") from exc
    if expiry < datetime.now(timezone.utc).date():
        raise ValueError("License has expired")
    features = [item for item in payload.get("features") or [] if item in FEATURES]
    return {
        "tier": tier,
        "org": str(payload.get("org") or "Licensed organization"),
        "seats": int(payload.get("seats") or TIER_SEATS[tier]),
        "expires_at": expiry.isoformat(),
        "features": features,
        "source": "key",
        "valid": True,
    }


_active: dict[str, Any] | None = None


def current_license() -> dict[str, Any]:
    global _active
    if _active:
        return _active
    configured = get_settings().mineview_license_key.strip()
    if configured:
        try:
            _active = verify_license(configured)
            return _active
        except ValueError:
            fallback = trial_license()
            fallback["valid"] = False
            fallback["error"] = "Configured license key is invalid"
            return fallback
    return trial_license()


def activate_license(key: str) -> dict[str, Any]:
    global _active
    _active = verify_license(key)
    return _active


def reset_license_state() -> None:
    global _active
    _active = None
