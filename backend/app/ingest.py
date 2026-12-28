from __future__ import annotations

import secrets
import threading
from datetime import datetime, timezone
from typing import Any

from .analytics import get_analytics
from .db import get_store
from .importers import public_report, validate_bytes
from .projects import create_dataset_record, get_project
from .storage import get_storage

_jobs_lock = threading.Lock()


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_job(kind: str, detail: dict[str, Any]) -> dict[str, Any]:
    job = {
        "id": secrets.token_urlsafe(8),
        "kind": kind,
        "status": "queued",
        "progress": 0,
        "detail": detail,
        "error": None,
        "createdAt": utcnow(),
        "updatedAt": utcnow(),
        "datasetId": None,
    }
    get_store().put("job", job["id"], job)
    return job


def update_job(job_id: str, **fields: Any) -> dict[str, Any]:
    job = get_store().get("job", job_id)
    if not job:
        raise KeyError(job_id)
    job.update(fields)
    job["updatedAt"] = utcnow()
    get_store().put("job", job_id, job)
    return job


def get_job(job_id: str) -> dict[str, Any] | None:
    return get_store().get("job", job_id)


def run_ingest(job_id: str) -> None:
    job = get_job(job_id)
    if not job:
        return
    try:
        update_job(job_id, status="processing", progress=10)
        detail = job.get("detail") or {}
        object_key = detail["objectKey"]
        filename = detail["filename"]
        project_id = detail["projectId"]
        get_project(project_id)
        data = get_storage().get_bytes(object_key)
        if data is None:
            raise RuntimeError("Uploaded object is missing")
        update_job(job_id, progress=30)
        report = validate_bytes(filename, data, detail.get("mapping"))
        if not report.get("ok"):
            update_job(job_id, status="failed", progress=100, error=report.get("errors"), detail={**detail, "validation": public_report(report)})
            return
        update_job(job_id, progress=55)
        dataset_id = secrets.token_urlsafe(8)
        analytics = get_analytics()
        frame = report.get("frame")
        kind = report.get("kind")
        if frame is not None and hasattr(frame, "empty") and not frame.empty and {"x", "y", "z"}.issubset(set(getattr(frame, "columns", []))):
            analytics.register_imported(dataset_id, frame, kind=kind or "blocks")
        elif report.get("points"):
            import pandas as pd

            analytics.register_imported(dataset_id, pd.DataFrame(report["points"]), kind="points")
        update_job(job_id, progress=80)
        record = create_dataset_record(
            project_id,
            {
                "id": dataset_id,
                "name": filename,
                "format": report.get("format"),
                "objectKey": object_key,
                "size": len(data),
                "crs": report.get("crs") or 32648,
                "bbox": report.get("bbox"),
                "status": "ready",
                "kind": kind,
                "rowCount": report.get("rowCount"),
                "validation": public_report(report),
                "sourceSoftware": detail.get("sourceSoftware") or "generic",
            },
        )
        update_job(job_id, status="ready", progress=100, datasetId=record["id"], detail={**detail, "validation": public_report(report)})
    except Exception as exc:
        update_job(job_id, status="failed", progress=100, error=str(exc))
