from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException

from .audit import record_audit
from .crs import get_crs
from .db import get_store
from .storage import get_storage

DEFAULT_QUOTA_BYTES = 5 * 1024 * 1024 * 1024


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return secrets.token_urlsafe(8)


def ensure_demo_project() -> dict[str, Any]:
    items = get_store().list("project")
    if items:
        return items[0]
    demo = {
        "id": "oyu-tolgoi-demo",
        "name": "Oyu Tolgoi Demo",
        "description": "South Gobi copper-gold sample project",
        "createdAt": utcnow(),
        "updatedAt": utcnow(),
        "epsg": 32648,
        "lon": 106.8522,
        "lat": 43.0078,
        "elev": 1200,
        "quotaBytes": DEFAULT_QUOTA_BYTES,
        "usedBytes": 0,
    }
    get_store().put("project", demo["id"], demo)
    return demo


def list_projects() -> list[dict[str, Any]]:
    items = get_store().list("project")
    if not items and not get_store().settings.mineview_production:
        return [ensure_demo_project()]
    return items


def get_project(project_id: str) -> dict[str, Any]:
    record = get_store().get("project", project_id)
    if not record:
        raise HTTPException(status_code=404, detail="Project not found")
    return record


def create_project(body: dict[str, Any], actor: str = "api") -> dict[str, Any]:
    epsg = int(body.get("epsg") or 32648)
    project = {
        "id": new_id(),
        "name": body.get("name") or "Untitled project",
        "description": body.get("description") or "",
        "createdAt": utcnow(),
        "updatedAt": utcnow(),
        "epsg": epsg,
        "lon": float(body.get("lon") or get_crs(epsg)["lon"]),
        "lat": float(body.get("lat") or get_crs(epsg)["lat"]),
        "elev": float(body.get("elev") or 1200),
        "quotaBytes": int(body.get("quotaBytes") or DEFAULT_QUOTA_BYTES),
        "usedBytes": 0,
    }
    get_store().put("project", project["id"], project)
    record_audit("project.create", actor, {"id": project["id"]})
    return project


def patch_project(project_id: str, body: dict[str, Any], actor: str = "api") -> dict[str, Any]:
    project = get_project(project_id)
    if "quotaBytes" in body and (type(body["quotaBytes"]) is not int or body["quotaBytes"] < max(1,project.get("usedBytes",0))):
        raise HTTPException(422, "Invalid quota")
    for key in ("name", "description", "epsg", "lon", "lat", "elev", "quotaBytes"):
        if key in body and body[key] is not None:
            project[key] = body[key]
    project["updatedAt"] = utcnow()
    get_store().put("project", project_id, project)
    record_audit("project.update", actor, {"id": project_id})
    return project


def delete_project(project_id: str, actor: str = "api") -> dict[str, Any]:
    get_project(project_id)
    for dataset in list_datasets(project_id):
        get_store().delete("dataset", dataset["id"])
    get_store().delete("project", project_id)
    record_audit("project.delete", actor, {"id": project_id})
    return {"ok": True, "id": project_id}


def list_datasets(project_id: str) -> list[dict[str, Any]]:
    return [d for d in get_store().list("dataset") if d.get("projectId") == project_id]


def next_version(project_id: str, name: str) -> str:
    versions = [d.get("version", "v0") for d in list_datasets(project_id) if d.get("name") == name]
    nums = []
    for value in versions:
        try:
            nums.append(int(str(value).lstrip("v")))
        except ValueError:
            continue
    return f"v{(max(nums) if nums else 0) + 1}"


def create_dataset_record(project_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    project = get_project(project_id)
    size = int(payload.get("size") or 0)
    used = int(project.get("usedBytes") or 0) + size
    quota = int(project.get("quotaBytes") or DEFAULT_QUOTA_BYTES)
    if used > quota:
        raise HTTPException(status_code=413, detail="Project storage quota exceeded")
    record = {
        "id": payload.get("id") or new_id(),
        "projectId": project_id,
        "name": payload.get("name") or "dataset",
        "sourceSoftware": payload.get("sourceSoftware") or "generic",
        "format": payload.get("format") or "",
        "objectKey": payload.get("objectKey"),
        "size": size,
        "createdAt": utcnow(),
        "version": payload.get("version") or next_version(project_id, payload.get("name") or "dataset"),
        "crs": payload.get("crs") or project.get("epsg") or 32648,
        "bbox": payload.get("bbox"),
        "status": payload.get("status") or "ready",
        "kind": payload.get("kind") or "generic",
        "url": payload.get("url") or (get_storage().public_url(payload["objectKey"]) if payload.get("objectKey") else None),
        "rowCount": payload.get("rowCount"),
        "validation": payload.get("validation"),
    }
    get_store().put("dataset", record["id"], record)
    project["usedBytes"] = used
    project["updatedAt"] = utcnow()
    get_store().put("project", project_id, project)
    return record


def delete_dataset(project_id: str, dataset_id: str, actor: str = "api") -> dict[str, Any]:
    record = get_store().get("dataset", dataset_id)
    if not record or record.get("projectId") != project_id:
        raise HTTPException(status_code=404, detail="Dataset not found")
    get_store().delete("dataset", dataset_id)
    project = get_project(project_id)
    project["usedBytes"] = max(0, int(project.get("usedBytes") or 0) - int(record.get("size") or 0))
    get_store().put("project", project_id, project)
    record_audit("dataset.delete", actor, {"datasetId": dataset_id})
    return {"ok": True, "id": dataset_id}
