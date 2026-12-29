from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
import threading

from fastapi.testclient import TestClient
import pytest
from fastapi import HTTPException

from app.large_blocks import PENDING, get_settings
from app.main import app
from app.observability import METRICS
from app.storage import LocalStorageAdapter


def test_queue_saturation_and_recovery():
    with TestClient(app) as client:
        with ExitStack() as cleanup:
            for _ in range(32):
                assert PENDING.acquire(False)
                cleanup.callback(PENDING.release)
            r=client.post("/api/v1/large-blocks/unknown/query",json={})
            assert r.status_code==429 and r.headers["retry-after"]=="2"
            assert client.get("/api/v1/health").status_code==200
        assert client.post("/api/v1/large-blocks/unknown/query",json={}).status_code==404


def test_low_disk_space(monkeypatch,tmp_path):
    with TestClient(app) as client:
        monkeypatch.setattr(get_settings(),"local_data_dir",str(tmp_path))
        monkeypatch.setattr(get_settings(),"min_free_bytes",10**18)
        res=client.get("/api/v1/ready")
        assert res.status_code==503
        assert not res.json()["detail"]["checks"]["disk"]
        res=client.post("/api/v1/large-blocks?fmt=csv",content=b"x,y,z")
        assert res.status_code==507
        assert not list((tmp_path/"large-blocks").iterdir())


def test_request_labels_and_private_errors(monkeypatch):
    with TestClient(app) as client:
        client.get("/api/v1/large-blocks/unknown-model-id")
        assert "/api/v1/large-blocks/{key}" in METRICS.by_path
        assert "unknown-model-id" not in METRICS.render()
        monkeypatch.setattr(get_settings(),"mineview_production",True)
        res=client.get("/api/v1/gis")
        assert res.status_code==401 and res.headers["x-request-id"]
        assert "no-store" in res.headers["cache-control"]
        assert "details" not in client.get("/api/v1/ready").json()


def test_local_storage_isolation(monkeypatch,tmp_path):
    monkeypatch.setattr(get_settings(),"local_data_dir",str(tmp_path))
    storage=LocalStorageAdapter()
    storage.put_bytes("models/new.bin",b"valid","application/octet-stream")
    assert storage.get_bytes("models/new.bin")==b"valid"
    with pytest.raises(HTTPException):
        storage.put_bytes("models/../other",b"x","text/plain")
    assert not storage.verify("GET","models/new.bin","invalid.token")


def test_single_view_concurrent():
    with TestClient(app) as client:
        link=client.post("/api/v1/shares",json={"maxViews":1}).json()["id"]
        barrier=threading.Barrier(8)
        def read(_):
            barrier.wait(timeout=10)
            return client.get("/api/v1/shares/"+link).status_code
        with ThreadPoolExecutor(8) as pool:
            statuses=list(pool.map(read,range(8)))
        assert sorted(statuses)==[200]+[410]*7
