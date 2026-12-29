"""Single-organization production deployment policy."""
import re
from urllib.parse import urlsplit

from fastapi import HTTPException, Request
from .auth import ROLE_RANK, current_principal
from .config import Settings

PUBLIC = {
    ("GET", "/api/v1/health"), ("GET", "/api/health"), ("GET", "/api/v1/ready"),
    ("POST", "/api/v1/auth/login"), ("POST", "/api/v1/auth/logout"), ("POST", "/api/v1/leads"),
}
ADMIN = {"/api/v1/auth/register", "/api/v1/keys", "/api/v1/license/activate",
         "/api/v1/audit", "/metrics", "/api/v1/leads"}
COOKIE = "__Host-mineview"


def validate_production(config: Settings) -> None:
    if not config.mineview_production:
        return
    site = urlsplit(config.public_base_url)
    if site.scheme != "https" or not site.hostname or site.username or site.path or site.query or site.fragment:
        raise RuntimeError("PUBLIC_BASE_URL must be an HTTPS origin without a trailing slash")
    if config.cors_origins != config.public_base_url or not config.mineview_require_auth:
        raise RuntimeError("Production requires authentication and same-origin CORS")
    if not config.database_url.startswith("postgresql+psycopg://"):
        raise RuntimeError("A PostGIS DATABASE_URL is required")
    secrets = {config.mineview_jwt_secret, config.local_signing_secret, config.mineview_license_secret}
    if len(secrets) != 3 or any(len(value.strip()) < 32 for value in secrets):
        raise RuntimeError("Provide three distinct secrets of at least 32 characters")
    if config.storage_provider not in {"local","s3"} or (config.storage_provider=="s3") != bool(config.aws_s3_bucket):
        raise RuntimeError("Storage provider and bucket do not match")


def authorize(request: Request, config: Settings) -> None:
    path = request.scope["path"].rstrip("/")
    method = request.method
    if method == "OPTIONS" or not (path.startswith("/api/") or path == "/metrics"):
        return
    origin = request.headers.get("origin")
    if method not in ("GET","HEAD") and origin and origin != config.public_base_url:
        raise HTTPException(403, "Unexpected origin")
    if (method, path) in PUBLIC:
        return
    authorization = request.headers.get("authorization")
    key = request.headers.get("x-api-key")
    if not authorization and not key and COOKIE in request.cookies:
        if method not in ("GET","HEAD") and origin != config.public_base_url:
            raise HTTPException(403, "Origin required")
        authorization = "Bearer " + request.cookies[COOKIE]
        request.scope["headers"].append((b"authorization", authorization.encode("latin-1")))
    role = "admin" if path in ADMIN else "viewer" if method in ("GET","HEAD") else "engineer"
    principal = current_principal(authorization, key)
    if not principal:
        raise HTTPException(401, "Authentication required")
    converter = method == "POST" and path == "/api/v1/import/omf"
    if principal.get("role") == "external":
        if converter or (method == "GET" and (path == "/api/v1/auth/me" or
            re.fullmatch(r"/api/(?:v1/)?shares/[A-Za-z0-9_-]+(?:/files/[0-9]+)?", path))):
            return
        raise HTTPException(403, "Recipient account only")
    if converter:
        role = "viewer"
    if ROLE_RANK.get(principal.get("role"), 0) < ROLE_RANK[role]:
        raise HTTPException(403, "Insufficient role")
