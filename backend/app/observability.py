from __future__ import annotations

import json
import logging
import threading
import time
import uuid
import shutil
import re
from .config import get_settings
from collections import defaultdict
from typing import Any

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger("mineview")


class MetricsRegistry:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.requests = 0
        self.errors = 0
        self.by_path: dict[str, int] = defaultdict(int)
        self.latency_sum = 0.0
        self.latency_count = 0
        self.latency_buckets = {0.05: 0, 0.1: 0, 0.25: 0, 0.5: 0, 1.0: 0, 2.5: 0, 5.0: 0}
        self.duckdb_seconds = 0.0
        self.duckdb_count = 0
        self.active_datasets = 3

    def observe(self, path: str, status: int, seconds: float) -> None:
        with self.lock:
            self.requests += 1
            self.by_path[path] += 1
            self.latency_sum += seconds
            self.latency_count += 1
            if status >= 400:
                self.errors += 1
            for bound in self.latency_buckets:
                if seconds <= bound:
                    self.latency_buckets[bound] += 1

    def observe_duckdb(self, seconds: float) -> None:
        with self.lock:
            self.duckdb_seconds += seconds
            self.duckdb_count += 1

    def render(self) -> str:
        with self.lock:
            lines = [
                "# HELP mineview_requests_total Total HTTP requests",
                "# TYPE mineview_requests_total counter",
                f"mineview_requests_total {self.requests}",
                "# HELP mineview_errors_total HTTP responses with status >= 400",
                "# TYPE mineview_errors_total counter",
                f"mineview_errors_total {self.errors}",
                "# HELP mineview_request_latency_seconds Request latency",
                "# TYPE mineview_request_latency_seconds histogram",
            ]
            cumulative = 0
            for bound, count in self.latency_buckets.items():
                cumulative = count
                lines.append(f'mineview_request_latency_seconds_bucket{{le="{bound}"}} {cumulative}')
            lines.append(f'mineview_request_latency_seconds_bucket{{le="+Inf"}} {self.latency_count}')
            lines.append(f"mineview_request_latency_seconds_sum {self.latency_sum}")
            lines.append(f"mineview_request_latency_seconds_count {self.latency_count}")
            lines.extend(
                [
                    "# HELP mineview_request_latency_seconds_summary Latency summary",
                    "# TYPE mineview_request_latency_seconds summary",
                    f"mineview_request_latency_seconds_summary_sum {self.latency_sum}",
                    f"mineview_request_latency_seconds_summary_count {self.latency_count}",
                    "# HELP mineview_active_datasets Active datasets",
                    "# TYPE mineview_active_datasets gauge",
                    f"mineview_active_datasets {self.active_datasets}",
                    "# HELP mineview_duckdb_query_seconds DuckDB query time",
                    "# TYPE mineview_duckdb_query_seconds summary",
                    f"mineview_duckdb_query_seconds_sum {self.duckdb_seconds}",
                    f"mineview_duckdb_query_seconds_count {self.duckdb_count}",
                ]
            )
            for path, count in sorted(self.by_path.items()):
                safe = path.replace('"', "")
                lines.append(f'mineview_requests_path_total{{path="{safe}"}} {count}')
            return "\n".join(lines) + "\n"


METRICS = MetricsRegistry()


def route_label(request):
    return getattr(request.scope.get("route"),"path","unmatched")


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("x-request-id","")
        if not re.fullmatch("[a-zA-Z0-9_.-]{1,80}",request_id):
            request_id=uuid.uuid4().hex
        request.state.request_id = request_id
        started = time.perf_counter()
        try:
            response: Response = await call_next(request)
        except Exception:
            METRICS.observe(route_label(request), 500, time.perf_counter() - started)
            logger.exception(json.dumps({"requestId": request_id, "path": route_label(request), "error": "unhandled"}))
            raise
        elapsed = time.perf_counter() - started
        METRICS.observe(route_label(request), response.status_code, elapsed)
        response.headers["X-Request-ID"] = request_id
        logger.info(
            json.dumps(
                {
                    "requestId": request_id,
                    "method": request.method,
                    "path": route_label(request),
                    "status": response.status_code,
                    "ms": round(elapsed * 1000, 2),
                }
            )
        )
        return response


def deep_ready(store, analytics, storage) -> dict[str, Any]:
    checks = {"database": False, "duckdb": False, "storage": False}
    details: dict[str, Any] = {}
    try:
        store.ping()
        checks["database"] = True
        details["database"] = store.backend
    except Exception:
        details["database"] = "unavailable"
    try:
        with analytics.lock:
            analytics.con.execute("SELECT 1").fetchone()
        checks["duckdb"] = True
    except Exception:
        details["duckdb"] = "unavailable"
    try:
        key = "health/ready.txt"
        payload = b"mineview-ready"
        storage.put_bytes(key, payload, "text/plain")
        read = storage.get_bytes(key)
        checks["storage"] = read == payload
        details["storage"] = storage.provider
    except Exception:
        details["storage"] = "unavailable"
    config=get_settings()
    try:
        checks["disk"]=shutil.disk_usage(config.local_data_dir).free >= config.min_free_bytes
    except OSError:
        checks["disk"]=False
    return {"ok": all(checks.values()), "checks": checks, "details": details}
