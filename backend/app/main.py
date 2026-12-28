from __future__ import annotations

import csv
import io
import json
import logging
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response

from .analytics import get_analytics
from .importers import parse_dxf_bytes, parse_las_bytes, parse_omf_bytes
from .licensing import activate_license, current_license
from .schemas import AiQueryRequest, ApiKeyRequest, LeadRequest, LeadResponse, LicenseActivateRequest, LicenseResponse, QueryRequest, ShareRequest
from .arrow_io import compressed_arrow_response
from .audit import ROLES, list_audit, record_audit
from .auth import create_api_key, hash_secret, require_api_key
from .config import get_settings
from .crs import CRS_CATALOG, get_crs
from .db import get_store
from .storage import LocalStorageAdapter, get_storage

settings = get_settings()
app = FastAPI(title="MineView Cloud API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/v1/openapi.json")
_cors_origins = [item.strip() for item in settings.cors_origins.split(",") if item.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Raw-Bytes", "X-Compressed-Bytes", "X-Row-Count", "Content-Encoding"],
)

logger = logging.getLogger("mineview")
logging.basicConfig(level=logging.INFO, format="%(message)s")
_rate_hits: dict[str, deque[float]] = defaultdict(deque)
_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")


@app.middleware("http")
async def production_middleware(request: Request, call_next):
    started = time.perf_counter()
    path = request.url.path
    if path.startswith("/api/") and path not in {"/api/v1/health", "/api/health", "/api/v1/ready"}:
        now = time.time()
        bucket = _rate_hits[request.client.host if request.client else "unknown"]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= settings.rate_limit_per_minute:
            response = JSONResponse({"detail": "Rate limit exceeded"}, status_code=429)
        else:
            bucket.append(now)
            response = await call_next(request)
    else:
        response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-RateLimit-Limit"] = str(settings.rate_limit_per_minute)
    logger.info(json.dumps({
        "method": request.method,
        "path": path,
        "status": response.status_code,
        "ms": round((time.perf_counter() - started) * 1000, 2),
    }))
    return response


def sanitize_filename(name: str | None) -> str:
    cleaned = _SAFE_NAME.sub("_", Path(name or "upload.bin").name).strip("._")
    return cleaned or "upload.bin"


async def read_upload(file: UploadFile) -> tuple[str, bytes]:
    filename = sanitize_filename(file.filename)
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds the size limit")
    return filename, data

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return secrets.token_urlsafe(8)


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


def share_public(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": record["id"],
        "createdAt": record.get("createdAt"),
        "expiresAt": record.get("expiresAt"),
        "viewOnly": record.get("viewOnly", True),
        "role": record.get("role", "viewer"),
        "hasPasscode": bool(record.get("passcodeHash")),
        "lang": record.get("lang", "mn"),
        "payload": record.get("payload"),
    }


def assert_share_access(record: dict[str, Any], passcode: str | None) -> None:
    expires = record.get("expiresAt")
    if expires and datetime.fromisoformat(expires) < utcnow():
        raise HTTPException(status_code=410, detail="Share link expired")
    expected = record.get("passcodeHash")
    if expected and hash_secret(passcode or "") != expected:
        raise HTTPException(status_code=401, detail="Passcode required")


@app.on_event("startup")
def startup() -> None:
    get_store()
    get_analytics()
    get_storage()
    if not get_store().list("api_key"):
        create_api_key("bootstrap")


@app.get("/api/health")
def legacy_health() -> dict:
    return health()


@app.get("/api/v1/health")
def health() -> dict:
    store = get_store()
    storage = get_storage()
    return {
        "ok": True,
        "name": "MineView Cloud",
        "storageProvider": storage.provider,
        "database": store.backend,
        "analytics": "duckdb",
        "arrow": True,
    }


@app.get("/api/v1/ready")
def ready() -> dict:
    checks = {"duckdb": False, "storage": False}
    try:
        analytics = get_analytics()
        analytics.con.execute("SELECT 1").fetchone()
        checks["duckdb"] = True
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"DuckDB unavailable: {exc}") from exc
    try:
        storage = get_storage()
        checks["storage"] = bool(storage.provider)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Storage unavailable: {exc}") from exc
    return {"ok": all(checks.values()), "checks": checks}


@app.post("/api/v1/leads", response_model=LeadResponse)
def create_lead(body: LeadRequest) -> dict:
    lead_id = new_id()
    created = utcnow().isoformat()
    record = {
        "id": lead_id,
        "name": body.name.strip(),
        "company": body.company.strip(),
        "email": body.email,
        "software": body.software,
        "plan": body.plan,
        "notes": body.notes.strip(),
        "created_at": created,
    }
    get_store().put("lead", lead_id, record)
    record_audit("lead.create", body.email, {"id": lead_id, "plan": body.plan, "company": body.company})
    return {"id": lead_id, "ok": True, "created_at": created}


@app.get("/api/v1/leads")
def list_leads(_: dict = Depends(require_api_key)) -> dict:
    items = sorted(get_store().list("lead"), key=lambda item: item.get("created_at", ""), reverse=True)
    return {"items": items}


@app.get("/api/v1/license", response_model=LicenseResponse)
def get_license() -> dict:
    return current_license()


@app.post("/api/v1/license/activate", response_model=LicenseResponse)
def activate_license_key(body: LicenseActivateRequest) -> dict:
    try:
        license_info = activate_license(body.key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    record_audit("license.activate", license_info["org"], {"tier": license_info["tier"], "seats": license_info["seats"]})
    return license_info


@app.post("/api/v1/keys")
def issue_key(body: ApiKeyRequest | None = None) -> dict:
    record = create_api_key((body.name if body else "demo"))
    record_audit("api_key.create", record["prefix"], {"id": record["id"]})
    return record


@app.get("/api/v1/crs")
def list_crs() -> dict:
    return {"items": CRS_CATALOG}


@app.get("/api/v1/roles")
def list_roles() -> dict:
    return {"roles": list(ROLES)}


@app.get("/api/v1/audit")
def audit_log(limit: int = 100, _: dict = Depends(require_api_key)) -> dict:
    record_audit("api.access", "api", {"path": "/api/v1/audit"})
    return {"items": list_audit(limit)}


@app.get("/api/v1/projects")
def list_projects(_: dict = Depends(require_api_key)) -> dict:
    items = get_store().list("project")
    if not items:
        demo = {
            "id": "oyu-tolgoi-demo",
            "name": "Oyu Tolgoi Demo",
            "description": "South Gobi copper-gold sample project",
            "createdAt": utcnow().isoformat(),
            "epsg": 32648,
            "lon": 106.8522,
            "lat": 43.0078,
            "elev": 1200,
        }
        get_store().put("project", demo["id"], demo)
        items = [demo]
    return {"items": items}


@app.post("/api/v1/projects")
def create_project(body: dict, key: dict = Depends(require_api_key)) -> dict:
    project = {
        "id": new_id(),
        "name": body.get("name") or "Untitled project",
        "description": body.get("description") or "",
        "createdAt": utcnow().isoformat(),
        "epsg": int(body.get("epsg") or 32648),
        "lon": float(body.get("lon") or get_crs(int(body.get("epsg") or 32648))["lon"]),
        "lat": float(body.get("lat") or get_crs(int(body.get("epsg") or 32648))["lat"]),
        "elev": float(body.get("elev") or 1200),
    }
    get_store().put("project", project["id"], project)
    record_audit("project.create", key.get("prefix", "api"), {"id": project["id"]})
    return project


@app.post("/api/v1/projects/{project_id}/datasets")
async def upload_dataset(
    project_id: str,
    sourceSoftware: str = Form("generic"),
    file: UploadFile = File(...),
    key: dict = Depends(require_api_key),
) -> dict:
    data = await file.read()
    dataset_id = new_id()
    object_key = f"datasets/{project_id}/{dataset_id}-{file.filename}"
    get_storage().put_bytes(object_key, data, file.content_type or "application/octet-stream")
    record = {
        "id": dataset_id,
        "projectId": project_id,
        "name": file.filename,
        "sourceSoftware": sourceSoftware,
        "format": Path(file.filename or "data").suffix.lstrip("."),
        "objectKey": object_key,
        "size": len(data),
        "createdAt": utcnow().isoformat(),
        "url": get_storage().public_url(object_key),
    }
    get_store().put("dataset", dataset_id, record)
    record_audit("dataset.upload", key.get("prefix", "api"), {"datasetId": dataset_id, "software": sourceSoftware})
    return record


@app.get("/api/v1/datasets")
def list_builtin_datasets() -> dict:
    return {
        "items": [
            {"id": "openpit-blocks", "kind": "block-model", "crs": 32648},
            {"id": "openpit-points", "kind": "point-cloud", "crs": 32648},
            {"id": "openpit-drill", "kind": "drillholes", "crs": 32648},
        ]
    }


@app.post("/api/v1/datasets/{dataset_id}/query")
def query_dataset(dataset_id: str, body: QueryRequest) -> dict:
    try:
        return get_analytics().query(dataset_id, body.model_dump(exclude_none=True))
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown dataset")


@app.get("/api/v1/datasets/{dataset_id}/octree")
def octree_index(dataset_id: str) -> dict:
    try:
        return get_analytics().octree_index(dataset_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown dataset")


@app.get("/api/v1/datasets/{dataset_id}/octree/{node_id:path}")
def octree_node(dataset_id: str, node_id: str, request: Request, lod: str = "full") -> Response:
    try:
        table = get_analytics().node_table(dataset_id, node_id, lod)
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown octree node")
    return compressed_arrow_response(table, request)


@app.get("/api/v1/datasets/{dataset_id}/volume")
def dataset_volume(dataset_id: str, gradeField: str = "cu") -> dict:
    return get_analytics().volume(dataset_id, gradeField)


@app.get("/api/v1/gis")
def gis_layers() -> dict:
    return get_analytics().gis_layers()


@app.get("/api/v1/drillholes")
def drillholes() -> dict:
    return {"items": get_analytics().drillholes()}


@app.get("/api/v1/timeline")
def timeline() -> dict:
    return {"items": get_analytics().timeline()}


@app.get("/api/v1/compare")
def compare(left: str = "2024 Q1", right: str = "2026 Q2") -> dict:
    return get_analytics().compare(left, right)


@app.post("/api/v1/reports/resources")
def resource_report(body: dict) -> dict:
    return get_analytics().report(body)


@app.get("/api/v1/datasets/{dataset_id}/export")
def export_dataset(dataset_id: str, format: str = Query("parquet")) -> Response:
    try:
        if format in {"parquet", "geoparquet"}:
            payload = get_analytics().export_parquet(dataset_id)
            return Response(content=payload, media_type="application/vnd.apache.parquet")
        raise HTTPException(status_code=400, detail="Unsupported export format")
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown dataset")


@app.post("/api/v1/import/omf")
async def import_omf(file: UploadFile = File(...)) -> dict:
    filename, data = await read_upload(file)
    try:
        result = parse_omf_bytes(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"OMF import failed: {exc}") from exc
    record_audit("import.omf", "ui", {"name": filename})
    return result


@app.post("/api/v1/import/las")
async def import_las(file: UploadFile = File(...)) -> dict:
    filename, data = await read_upload(file)
    try:
        result = parse_las_bytes(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"LAS import failed: {exc}") from exc
    record_audit("import.las", "ui", {"name": filename, "points": result["pointCount"]})
    return result


@app.post("/api/v1/import/dxf")
async def import_dxf(file: UploadFile = File(...)) -> dict:
    filename, data = await read_upload(file)
    try:
        result = parse_dxf_bytes(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"DXF import failed: {exc}") from exc
    record_audit("import.dxf", "ui", {"name": filename, "layers": result["layerCount"]})
    return result


@app.post("/api/v1/reports/resources/export")
def export_report(body: QueryRequest, format: str = Query("json")) -> Response:
    payload = body.model_dump(exclude_none=True)
    report = get_analytics().report(payload)
    if format in {"parquet", "geoparquet"}:
        payload = get_analytics().export_parquet("openpit-blocks", payload)
        return Response(content=payload, media_type="application/vnd.apache.parquet")
    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["metric", "value"])
        for key in ("blockCount", "volume", "tonnage", "averageCu", "averageAu", "averageFe", "containedCuT", "containedAuOz", "containedFeT"):
            writer.writerow([key, report.get(key)])
        return Response(content=buf.getvalue(), media_type="text/csv")
    return JSONResponse(report)


@app.post("/api/v1/ai/query")
def ai_query(body: AiQueryRequest) -> dict:
    question = body.question
    lang = body.lang
    if not question.strip():
        raise HTTPException(status_code=400, detail="question is required")
    result = get_analytics().ai_query(question, lang if lang == "mn" else "en")
    record_audit("ai.query", "ui", {"question": question[:180]})
    return result


def persist_share(body: ShareRequest | dict) -> dict:
    data = body.model_dump() if isinstance(body, ShareRequest) else body
    share_id = new_id()
    record = {
        "id": share_id,
        "createdAt": utcnow().isoformat(),
        "expiresAt": parse_expiry(data.get("expires") or data.get("expiresAt")),
        "viewOnly": bool(data.get("viewOnly", True)),
        "role": data.get("role") or "viewer",
        "passcodeHash": hash_secret(data["passcode"]) if data.get("passcode") else None,
        "lang": data.get("lang") or "mn",
        "payload": data.get("payload") or data,
    }
    get_store().put("share", share_id, record)
    record_audit("share.create", "ui", {"id": share_id, "role": record["role"]})
    return record


@app.post("/api/shares")
def create_share_legacy(body: ShareRequest) -> dict:
    record = persist_share(body)
    return {"id": record["id"], "createdAt": record["createdAt"]}


@app.get("/api/shares/{share_id}")
def get_share_legacy(share_id: str, passcode: str | None = None, x_share_passcode: str | None = Header(default=None)) -> dict:
    record = get_store().get("share", share_id)
    if not record:
        raise HTTPException(status_code=404, detail="Share not found")
    assert_share_access(record, passcode or x_share_passcode)
    return share_public(record)


@app.post("/api/v1/shares")
def create_share(body: ShareRequest) -> dict:
    record = persist_share(body)
    return share_public(record)


@app.get("/api/v1/shares/{share_id}")
def get_share(share_id: str, passcode: str | None = None, x_share_passcode: str | None = Header(default=None)) -> dict:
    record = get_store().get("share", share_id)
    if not record:
        raise HTTPException(status_code=404, detail="Share not found")
    assert_share_access(record, passcode or x_share_passcode)
    return share_public(record)


@app.post("/api/v1/storage/presign")
def presign(body: dict, _: dict = Depends(require_api_key)) -> dict:
    key = body.get("key") or f"uploads/{new_id()}"
    content_type = body.get("contentType") or "application/octet-stream"
    storage = get_storage()
    return {"upload": storage.presign_put(key, content_type), "download": storage.presign_get(key), "publicUrl": storage.public_url(key)}


@app.put("/api/v1/storage/upload")
async def local_upload(request: Request, key: str, token: str) -> dict:
    storage = get_storage()
    if not isinstance(storage, LocalStorageAdapter) or not storage.verify("PUT", key, token):
        raise HTTPException(status_code=403, detail="Invalid upload token")
    storage.put_bytes(key, await request.body(), request.headers.get("content-type", "application/octet-stream"))
    return {"ok": True, "key": key}


@app.get("/api/v1/storage/download")
def local_download(key: str, token: str) -> Response:
    storage = get_storage()
    if not isinstance(storage, LocalStorageAdapter) or not storage.verify("GET", key, token):
        raise HTTPException(status_code=403, detail="Invalid download token")
    data = storage.get_bytes(key)
    if data is None:
        raise HTTPException(status_code=404, detail="Object not found")
    return Response(content=data, media_type="application/octet-stream")


@app.get("/api/v1/storage/objects/{key:path}")
def local_object(key: str) -> Response:
    data = get_storage().get_bytes(key)
    if data is None:
        raise HTTPException(status_code=404, detail="Object not found")
    return Response(content=data, media_type="application/octet-stream")


@app.get("/")
def spa_index():
    return spa_fallback("")


@app.get("/{full_path:path}")
def spa_fallback(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    if not settings.serve_frontend or not FRONTEND_DIST.exists():
        raise HTTPException(status_code=404, detail="Frontend build is not available")
    candidate = (FRONTEND_DIST / full_path).resolve()
    if FRONTEND_DIST.resolve() not in candidate.parents and candidate != FRONTEND_DIST.resolve():
        raise HTTPException(status_code=404, detail="Not found")
    if candidate.is_file():
        return FileResponse(candidate)
    index = FRONTEND_DIST / "index.html"
    if index.exists():
        return FileResponse(index)
    raise HTTPException(status_code=404, detail="Frontend build is not available")
