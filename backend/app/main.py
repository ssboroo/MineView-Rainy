from __future__ import annotations

import csv
import io
import json
import logging
import re
import secrets
import time
from collections import OrderedDict, deque
from starlette.concurrency import run_in_threadpool
from datetime import datetime, timedelta, timezone
import hmac
import shutil
import tempfile
from pathlib import Path
from typing import Any

from . import demo_mail
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response

from .analytics import get_analytics
from .block_export import router as block_export_router
from .volumes import router as volume_router
from .ai_assistant import ask as ai_ask, session_history, validate_sql
from .geology import classify_resources, composite_drillholes, idw_estimate, nsr_cutoff, ordinary_kriging, swath_plots
from .importers import parse_dxf_bytes, parse_las_bytes, parse_omf_bytes, public_report, validate_bytes
from .ingest import create_job, get_job, run_ingest
from .licensing import activate_license, current_license
from .migrations import run_migrations
from .observability import METRICS, RequestContextMiddleware, deep_ready
from .projects import create_project as create_project_record
from .projects import delete_dataset, delete_project, get_project, list_datasets, list_projects, patch_project
from .schemas import AiQueryRequest, ApiKeyRequest, LicenseActivateRequest, LicenseResponse, QueryRequest, ShareRequest
from .sharing import assert_share_access as share_assert
from .sharing import create_share as persist_share_record
from .sharing import check_live, public_share, revoke_share, rotate_share, share_analytics
from .arrow_io import compressed_arrow_response
from .auth import ROLES
from .audit import list_audit, record_audit
from .large_blocks import router as large_blocks_router
from .auth import create_api_key, hash_secret, login_user, optional_principal, register_user, require_api_key, require_role
from .config import get_settings
from .crs import CRS_CATALOG, get_crs
from .db import get_store
from .storage import LocalStorageAdapter, get_storage
from fastapi import BackgroundTasks

from .production import COOKIE, authorize, validate_production

settings = get_settings()
validate_production(settings)
app = FastAPI(title="MineView Rainy API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/v1/openapi.json")
app.include_router(block_export_router)
app.include_router(volume_router)
app.include_router(large_blocks_router)
_cors_origins = [item.strip() for item in settings.cors_origins.split(",") if item.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=_cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Raw-Bytes", "X-Compressed-Bytes", "X-Row-Count", "Content-Encoding", "X-Request-ID", "X-RateLimit-Limit", "X-RateLimit-Remaining", "Retry-After"],
)



logging.basicConfig(level=logging.INFO, format="%(message)s")
_rate_hits: OrderedDict[str, deque[float]] = OrderedDict()
_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")


@app.middleware("http")
async def production_middleware(request: Request, call_next):
    path = request.url.path
    remaining = settings.rate_limit_per_minute
    response = None
    if path.startswith("/api/") and path not in {"/api/v1/health", "/api/health", "/api/v1/ready"}:
        now = time.monotonic()
        host = request.client.host if request.client else "unknown"
        bucket = _rate_hits.setdefault(host, deque())
        _rate_hits.move_to_end(host)
        if len(_rate_hits)>4096:
            _rate_hits.popitem(last=False)
        while bucket and now-bucket[0]>60:
            bucket.popleft()
        if len(bucket)>=settings.rate_limit_per_minute:
            response=JSONResponse({"detail":"Rate limit exceeded"}, status_code=429,
                                   headers={"Retry-After":"60"})
        else:
            bucket.append(now)
        remaining=max(0,settings.rate_limit_per_minute-len(bucket))
    if response is None and settings.mineview_production:
        try:
            await run_in_threadpool(authorize,request,settings)
        except HTTPException as error:
            response=JSONResponse({"detail":error.detail},status_code=error.status_code)
    if response is None:
        response=await call_next(request)
    if settings.mineview_production and path.startswith("/api/"):
        response.headers["Cache-Control"]="private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-RateLimit-Limit"] = str(settings.rate_limit_per_minute)
    response.headers["X-RateLimit-Remaining"] = str(remaining)
    return response


app.add_middleware(RequestContextMiddleware)


def sanitize_filename(name: str | None) -> str:
    cleaned = _SAFE_NAME.sub("_", Path(name or "upload.bin").name).strip("._")
    return cleaned or "upload.bin"


async def read_upload(file: UploadFile) -> tuple[str, bytes]:
    filename = sanitize_filename(file.filename)
    data = await file.read(settings.max_upload_bytes+1)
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
    return public_share(record)


def assert_share_access(record: dict[str, Any], passcode: str | None) -> None:
    share_assert(record, passcode)


@app.on_event("startup")
def startup() -> None:
    store = get_store()
    if settings.mineview_production and store.backend != "postgis":
        raise RuntimeError("Production requires PostGIS")
    run_migrations()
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
        "name": "MineView Rainy",
        "privateStudio": settings.mineview_production,
        "storageProvider": storage.provider,
        "database": store.backend,
        "analytics": "duckdb",
        "arrow": True,
    }


@app.get("/api/v1/ready")
def ready() -> dict:
    result = deep_ready(get_store(), get_analytics(), get_storage())
    if settings.mineview_production:
        result.pop("details",None)
    if not result["ok"]:
        raise HTTPException(status_code=503, detail=result)
    return result


@app.get("/metrics")
def metrics() -> Response:
    METRICS.active_datasets = 3 + len(get_store().list("dataset"))
    return Response(content=METRICS.render(), media_type="text/plain; version=0.0.4")


@app.post("/api/v1/auth/register")
def auth_register(body: dict) -> dict:
    if settings.mineview_production and (len(str(body.get("password") or "")) < 16 or "@" not in str(body.get("email") or "")):
        raise HTTPException(422, "Email and at least 16 password characters required")
    role = body.get("role") or "engineer"
    return register_user(str(body.get("email") or ""), str(body.get("password") or ""), role)


@app.post("/api/v1/auth/login")
def auth_login(body: dict, response: Response) -> dict:
    user = login_user(str(body.get("email") or ""), str(body.get("password") or ""))
    if settings.mineview_production:
        response.set_cookie(COOKIE, user["token"], secure=True, httponly=True, samesite="strict", max_age=43200)
        response.headers["Cache-Control"] = "no-store"
    return user


@app.post("/api/v1/auth/logout")
def auth_logout(response: Response) -> dict:
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict")
    return {"ok": True}


@app.get("/api/v1/auth/me")
def auth_me(principal: dict = Depends(optional_principal)) -> dict:
    return principal


@app.post("/api/v1/leads")
def create_lead(body: dict, tasks: BackgroundTasks) -> dict:
    lead = {**demo_mail.fields(body), "id": new_id(), "createdAt": utcnow().isoformat()}
    store = get_store()
    store.put("lead", lead["id"], lead)
    record_audit("lead.create", lead["email"], {"id": lead["id"]})
    if settings.demo_topic_arn:
        tasks.add_task(demo_mail.notify, store, lead, settings.demo_topic_arn)
    return lead


@app.get("/api/v1/leads")
def demo_inbox(_: dict = Depends(require_role("admin"))) -> dict:
    return {"items": sorted(get_store().list("lead"), key=lambda row: row["createdAt"], reverse=True)}


def account_view(user: dict) -> dict:
    return {key: user.get(key) for key in ("id", "email", "role", "createdAt", "disabled")}


@app.get("/api/v1/admin/users")
def admin_users(actor: dict = Depends(require_role("admin"))) -> dict:
    return {"self": actor["id"], "items": [account_view(u) for u in get_store().list("user")]}


@app.patch("/api/v1/admin/users/{uid}")
def manage_user(uid: str, body: dict, actor: dict = Depends(require_role("admin"))) -> dict:
    store = get_store()
    user = store.get("user", uid)
    if not user:
        raise HTTPException(404, "Unknown user")
    if actor.get("kind") != "jwt" or uid == actor["id"] or user["role"] == "admin":
        raise HTTPException(403, "Protected administrator")
    role = body.get("role", user["role"])
    disabled = body.get("disabled", bool(user.get("disabled")))
    if role not in ("viewer", "engineer", "external") or not isinstance(disabled, bool):
        raise HTTPException(422, "Invalid role or status")
    user.update(role=role, disabled=disabled, sessionVersion=secrets.token_hex(16))
    store.put("user", uid, user)
    record_audit("user.update", actor["email"], {"id": uid, "role": role, "disabled": disabled})
    return account_view(user)


@app.patch("/api/v1/admin/leads/{uid}")
def manage_lead(uid: str, body: dict, actor: dict = Depends(require_role("admin"))) -> dict:
    store = get_store()
    row = store.get("lead", uid)
    if not row:
        raise HTTPException(404, "Unknown request")
    status = body.get("status")
    if status not in ("new", "contacted", "scheduled", "closed"):
        raise HTTPException(422, "Invalid status")
    row.update(status=status, updatedAt=utcnow().isoformat())
    store.put("lead", uid, row)
    record_audit("lead.update", actor.get("email") or actor["id"], {"id": uid, "status": status})
    return row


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
def list_projects_endpoint(_: dict = Depends(require_api_key)) -> dict:
    return {"items": list_projects()}


@app.post("/api/v1/projects")
def create_project(body: dict, key: dict = Depends(require_api_key)) -> dict:
    return create_project_record(body, actor=key.get("prefix") or key.get("email") or "api")


@app.get("/api/v1/projects/{project_id}")
def get_project_endpoint(project_id: str, _: dict = Depends(require_api_key)) -> dict:
    return get_project(project_id)


@app.patch("/api/v1/projects/{project_id}")
def patch_project_endpoint(project_id: str, body: dict, key: dict = Depends(require_api_key)) -> dict:
    return patch_project(project_id, body, actor=key.get("prefix") or "api")


@app.delete("/api/v1/projects/{project_id}")
def delete_project_endpoint(project_id: str, key: dict = Depends(require_role("admin"))) -> dict:
    return delete_project(project_id, actor=key.get("email") or key.get("prefix") or "api")


@app.get("/api/v1/projects/{project_id}/datasets")
def list_project_datasets(project_id: str, _: dict = Depends(require_api_key)) -> dict:
    get_project(project_id)
    return {"items": list_datasets(project_id)}


@app.delete("/api/v1/projects/{project_id}/datasets/{dataset_id}")
def delete_project_dataset(project_id: str, dataset_id: str, key: dict = Depends(require_role("engineer"))) -> dict:
    return delete_dataset(project_id, dataset_id, actor=key.get("email") or "api")


@app.post("/api/v1/projects/{project_id}/datasets")
async def upload_dataset(
    project_id: str,
    sourceSoftware: str = Form("generic"),
    file: UploadFile = File(...),
    key: dict = Depends(require_api_key),
) -> dict:
    project = get_project(project_id)
    filename, data = await read_upload(file)
    if project.get("usedBytes",0)+len(data)>project.get("quotaBytes",5*1024**3):
        raise HTTPException(413, "Project storage quota exceeded")
    dataset_id = new_id()
    object_key = f"datasets/{project_id}/{dataset_id}-{filename}"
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


@app.get("/api/v1/datasets/{dataset_id}/octree/manifest")
def octree_manifest(dataset_id: str) -> dict:
    try:
        return get_analytics().octree_manifest(dataset_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown dataset")


@app.get("/api/v1/datasets/{dataset_id}/octree/tile/{node_id:path}")
def octree_tile(
    dataset_id: str,
    node_id: str,
    request: Request,
    format: str = "arrow",
    max_points: int | None = None,
    lod: str | None = None,
    cutoff: float | None = None,
) -> Response:
    try:
        table = get_analytics().octree_tile(dataset_id, node_id, lod=lod, max_points=max_points, cutoff=cutoff)
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown octree node")
    if format == "json":
        return JSONResponse({"nodeId": node_id, "rowCount": table.num_rows, "rows": table.to_pylist()})
    return compressed_arrow_response(table, request)


@app.get("/api/v1/datasets/{dataset_id}/blocks")
def dataset_blocks(
    dataset_id: str,
    min_x: float | None = None,
    max_x: float | None = None,
    min_y: float | None = None,
    max_y: float | None = None,
    min_z: float | None = None,
    max_z: float | None = None,
    limit: int = 500,
    offset: int = 0,
    cursor: int | None = None,
) -> dict:
    try:
        return get_analytics().list_blocks(dataset_id, min_x, max_x, min_y, max_y, min_z, max_z, limit, offset, cursor)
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
    try:
        result = ai_ask(question, lang, session_id=body.sessionId, dataset_id=body.datasetId or "openpit-blocks")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    record_audit("ai.query", "ui", {"question": question[:180]})
    return result


@app.get("/api/v1/ai/sessions/{session_id}")
def ai_session(session_id: str) -> dict:
    return {"sessionId": session_id, "history": session_history(session_id)}


@app.post("/api/v1/ai/sql")
def ai_sql(body: dict) -> dict:
    try:
        sql = validate_sql(str(body.get("sql") or ""))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    from .ai_assistant import execute_sql

    return execute_sql(sql)


def persist_share(body: ShareRequest | dict, assets=None) -> dict:
    data = body.model_dump() if isinstance(body, ShareRequest) else body
    record = persist_share_record(data, assets)
    record_audit("share.create", "ui", {"id": record["id"], "role": record["role"]})
    return record


@app.post("/api/shares")
def create_share_legacy(body: ShareRequest) -> dict:
    record = persist_share(body)
    return {"id": record["id"], "createdAt": record["createdAt"]}


def recipient_record(share_id, principal):
    record = get_store().get("share", share_id)
    if not record:
        raise HTTPException(404, "Share not found")
    target = record.get("recipient")
    if (target or principal.get("role") == "external") and (
        not target or principal.get("kind") != "jwt" or target != principal.get("email")
    ):
        raise HTTPException(403, "Recipient account required")
    return record


def download_ticket(record, principal, deadline):
    message = f"{record['id']}:{principal['id']}:{deadline}".encode()
    return hmac.digest(record["downloadKey"].encode(), record["token"].encode()+message, "sha256").hex()


@app.post("/api/v1/shares/files")
def upload_share(metadata: str = Form(...), files: list[UploadFile] = File(...)):
    try:
        body = ShareRequest.model_validate_json(metadata)
    except ValueError as exc:
        raise HTTPException(422, "Invalid share metadata") from exc
    if len(files)>64 or sum(f.size or 0 for f in files)>512*1024**2:
        raise HTTPException(413, "Maximum 64 files and 512 MiB")
    root = Path(settings.local_data_dir)/"share-files"
    root.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(dir=root))
    items = []
    try:
        for i, f in enumerate(files):
            with (folder/str(i)).open("xb") as dest:
                shutil.copyfileobj(f.file, dest, length=1024**2)
            items.append({"name": Path(f.filename or "model").name, "size": f.size})
        record = persist_share(body, {"folder":folder.name,"items":items})
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return share_public(record)


@app.get("/api/v1/shares/{share_id}/files/{index}")
def download_share(share_id: str, index: int, principal: dict = Depends(optional_principal),
                   x_share_ticket: str = Header(default="")):
    record = recipient_record(share_id, principal)
    check_live(record)
    deadline, _, signature = x_share_ticket.partition(".")
    if (not deadline.isascii() or not deadline.isdigit() or len(deadline)>12 or
        int(deadline)<=time.time() or not signature.isascii() or
        not hmac.compare_digest(signature, download_ticket(record, principal, deadline))):
        raise HTTPException(403, "Open the share again")
    assets = record.get("assets")
    if not assets or not 0<=index<len(assets["items"]):
        raise HTTPException(404, "No such file")
    path = Path(settings.local_data_dir)/"share-files"/assets["folder"]/str(index)
    if not path.is_file():
        raise HTTPException(410, "File unavailable")
    return FileResponse(path, media_type="application/octet-stream",
                        headers={"Cache-Control":"private, no-store","Content-Disposition":"attachment"})


@app.post("/api/v1/shares")
def create_share(body: ShareRequest) -> dict:
    record = persist_share(body)
    return share_public(record)


@app.get("/api/shares/{share_id}")
@app.get("/api/v1/shares/{share_id}")
def get_share(share_id: str, response: Response, passcode: str | None = None,
              x_share_passcode: str | None = Header(default=None),
              principal: dict = Depends(optional_principal)) -> dict:
    record = recipient_record(share_id, principal)
    assert_share_access(record, passcode or x_share_passcode)
    response.headers["Cache-Control"] = "private, no-store"
    public = share_public(record)
    if record.get("assets"):
        deadline = str(int(time.time())+900)
        public["files"] = record["assets"]["items"]
        public["ticket"] = deadline+"."+download_ticket(record, principal, deadline)
    return public


@app.post("/api/v1/shares/{share_id}/revoke")
def revoke_share_endpoint(share_id: str) -> dict:
    return revoke_share(share_id)


@app.post("/api/v1/shares/{share_id}/rotate")
def rotate_share_endpoint(share_id: str) -> dict:
    return rotate_share(share_id)


@app.get("/api/v1/shares/{share_id}/analytics")
def share_analytics_endpoint(share_id: str) -> dict:
    return share_analytics(share_id)


@app.post("/api/v1/storage/presign")
def presign(body: dict, _: dict = Depends(require_api_key)) -> dict:
    key = body.get("key") or f"uploads/{new_id()}"
    content_type = body.get("contentType") or "application/octet-stream"
    storage = get_storage()
    return {"upload": storage.presign_put(key, content_type), "download": storage.presign_get(key), "publicUrl": storage.public_url(key)}


@app.post("/api/v1/storage/presign-upload")
def presign_upload(body: dict) -> dict:
    key = body.get("key") or f"uploads/{new_id()}"
    content_type = body.get("contentType") or "application/octet-stream"
    storage = get_storage()
    return {"key": key, **storage.presign_put(key, content_type), "provider": storage.provider}


@app.get("/api/v1/storage/presign-download")
def presign_download(key: str) -> dict:
    storage = get_storage()
    return {"key": key, **storage.presign_get(key), "provider": storage.provider}


@app.post("/api/v1/import/validate")
async def import_validate(file: UploadFile = File(...), mapping: str | None = Form(default=None)) -> dict:
    filename, data = await read_upload(file)
    parsed_mapping = json.loads(mapping) if mapping else None
    report = validate_bytes(filename, data, parsed_mapping)
    return public_report(report)


@app.post("/api/v1/datasets/ingest")
async def ingest_dataset(
    background: BackgroundTasks,
    projectId: str = Form(...),
    file: UploadFile = File(...),
    sourceSoftware: str = Form("generic"),
) -> dict:
    filename, data = await read_upload(file)
    get_project(projectId)
    object_key = f"datasets/{projectId}/{new_id()}-{filename}"
    get_storage().put_bytes(object_key, data, file.content_type or "application/octet-stream")
    job = create_job("ingest", {"projectId": projectId, "filename": filename, "objectKey": object_key, "sourceSoftware": sourceSoftware})
    background.add_task(run_ingest, job["id"])
    return job


@app.get("/api/v1/jobs/{job_id}")
def job_status(job_id: str) -> dict:
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/v1/geology/composite")
def geology_composite(body: dict) -> dict:
    analytics = get_analytics()
    assays = body.get("assays") or analytics.assays_frame().to_dict(orient="records")
    collars = body.get("collars") or analytics.collars_frame().to_dict(orient="records")
    return composite_drillholes(
        assays,
        bench_length=float(body.get("benchLength") or body.get("bench_length") or 5),
        cutoff=float(body.get("cutoff") or 0.3),
        grade_field=str(body.get("gradeField") or "cu"),
        min_width=float(body.get("minWidth") or 2),
        collars=collars,
    )


@app.post("/api/v1/geology/estimate")
def geology_estimate(body: dict) -> dict:
    analytics = get_analytics()
    method = str(body.get("method") or "idw")
    samples_frame = analytics.assays_frame()
    if body.get("samples"):
        import pandas as pd

        samples_frame = pd.DataFrame(body["samples"])
    samples = samples_frame[["x", "y", "z"]].to_numpy()
    field = str(body.get("gradeField") or "cu")
    values = samples_frame[field].to_numpy()
    if body.get("targets"):
        import numpy as np

        targets = np.asarray(body["targets"], dtype=float)
    else:
        blocks = analytics.blocks_frame().head(int(body.get("limit") or 40))
        targets = blocks[["x", "y", "z"]].to_numpy()
    if method in {"kriging", "ordinary_kriging", "ok"}:
        return ordinary_kriging(samples, values, targets)
    return idw_estimate(samples, values, targets, power=float(body.get("power") or 2), radius=float(body.get("radius") or 80))


@app.post("/api/v1/geology/classify")
def geology_classify(body: dict | None = None) -> dict:
    body = body or {}
    analytics = get_analytics()
    return classify_resources(
        analytics.blocks_frame(),
        analytics.collars_frame(),
        measured_dist=float(body.get("measuredDist") or 25),
        indicated_dist=float(body.get("indicatedDist") or 50),
        inferred_dist=float(body.get("inferredDist") or 90),
        grade_field=str(body.get("gradeField") or "cu"),
    )


@app.post("/api/v1/geology/nsr")
def geology_nsr(body: dict | None = None) -> dict:
    body = body or {}
    return nsr_cutoff(
        get_analytics().blocks_frame(),
        cu_price=float(body.get("cuPrice") or 8500),
        au_price=float(body.get("auPrice") or 2300),
        fe_price=float(body.get("fePrice") or 110),
        cu_rec=float(body.get("cuRecovery") or 0.88),
        au_rec=float(body.get("auRecovery") or 0.72),
        fe_rec=float(body.get("feRecovery") or 0),
        mining_cost=float(body.get("miningCost") or 2.4),
        processing_cost=float(body.get("processingCost") or 12.5),
        dilution=float(body.get("dilution") or 0.05),
        cutoff_nsr=body.get("cutoffNsr"),
    )


@app.get("/api/v1/geology/swath")
def geology_swath(gradeField: str = "cu", bins: int = 12) -> dict:
    analytics = get_analytics()
    composite = composite_drillholes(analytics.assays_frame(), collars=analytics.collars_frame(), grade_field=gradeField)
    import pandas as pd

    return swath_plots(analytics.blocks_frame(), pd.DataFrame(composite["composites"]), grade_field=gradeField, bins=bins)


@app.put("/api/v1/storage/upload")
async def local_upload(request: Request, key: str, token: str) -> dict:
    storage = get_storage()
    if not isinstance(storage, LocalStorageAdapter) or not storage.verify("PUT", key, token):
        raise HTTPException(status_code=403, detail="Invalid upload token")
    data=bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>settings.max_upload_bytes:
            raise HTTPException(413,"Uploaded object exceeds the size limit")
        data.extend(chunk)
    await run_in_threadpool(storage.put_bytes,key,data,request.headers.get("content-type","application/octet-stream"))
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
