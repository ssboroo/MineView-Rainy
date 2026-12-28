from __future__ import annotations

import io
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.ai_assistant import validate_sql
from app.auth import hash_password, verify_password
from app.geology import classify_resources, composite_drillholes, idw_estimate, nsr_cutoff, ordinary_kriging, swath_plots
from app.importers import validate_bytes
from app.main import app
from app.migrations import run_migrations

client = TestClient(app)
SAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples"


def api_key() -> str:
    res = client.post("/api/v1/keys", json={"name": "upgrade"})
    assert res.status_code == 200
    return res.json()["key"]


def test_migrations_apply_once():
    first = run_migrations()
    second = run_migrations()
    assert "001_schema_migrations" in first["current"]
    assert second["applied"] == []


def test_password_scrypt_roundtrip():
    stored = hash_password("correct-horse")
    assert stored.startswith("scrypt$")
    assert verify_password("correct-horse", stored)
    assert not verify_password("wrong", stored)


def test_auth_register_login_me():
    email = f"eng{int(time.time())}@mineview.test"
    created = client.post("/api/v1/auth/register", json={"email": email, "password": "password1", "role": "engineer"})
    assert created.status_code == 200
    token = created.json()["token"]
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "password1"})
    assert login.status_code == 200
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == email
    bad = client.post("/api/v1/auth/login", json={"email": email, "password": "nope-nope"})
    assert bad.status_code == 401


def test_rbac_project_delete_requires_admin():
    key = api_key()
    created = client.post("/api/v1/projects", json={"name": "Temp pit"}, headers={"X-API-Key": key})
    assert created.status_code == 200
    project_id = created.json()["id"]
    denied = client.delete(f"/api/v1/projects/{project_id}")
    assert denied.status_code == 401
    email = f"view{int(time.time())}@mineview.test"
    viewer = client.post("/api/v1/auth/register", json={"email": email, "password": "password1", "role": "viewer"}).json()
    forbidden = client.delete(f"/api/v1/projects/{project_id}", headers={"Authorization": f"Bearer {viewer['token']}"})
    assert forbidden.status_code == 403
    admin_email = f"adm{int(time.time())}@mineview.test"
    admin = client.post("/api/v1/auth/register", json={"email": admin_email, "password": "password1", "role": "admin"}).json()
    ok = client.delete(f"/api/v1/projects/{project_id}", headers={"Authorization": f"Bearer {admin['token']}"})
    assert ok.status_code == 200


def test_project_dataset_crud_and_quota_fields():
    key = api_key()
    headers = {"X-API-Key": key}
    project = client.post("/api/v1/projects", json={"name": "Lifecycle", "epsg": 32648}, headers=headers).json()
    listed = client.get("/api/v1/projects", headers=headers).json()["items"]
    assert any(item["id"] == project["id"] for item in listed)
    patched = client.patch(f"/api/v1/projects/{project['id']}", json={"description": "updated"}, headers=headers)
    assert patched.json()["description"] == "updated"
    fetched = client.get(f"/api/v1/projects/{project['id']}", headers=headers)
    assert fetched.status_code == 200
    sample = (SAMPLES / "blocks.csv").read_bytes()
    uploaded = client.post(
        f"/api/v1/projects/{project['id']}/datasets",
        headers=headers,
        files={"file": ("blocks.csv", sample, "text/csv")},
        data={"sourceSoftware": "micromine"},
    )
    assert uploaded.status_code == 200
    datasets = client.get(f"/api/v1/projects/{project['id']}/datasets", headers=headers).json()["items"]
    assert datasets
    deleted = client.delete(f"/api/v1/projects/{project['id']}/datasets/{uploaded.json()['id']}", headers=headers)
    assert deleted.status_code == 200


def test_presign_upload_download_local_tokens():
    up = client.post("/api/v1/storage/presign-upload", json={"key": "uploads/test-block.bin", "contentType": "application/octet-stream"})
    assert up.status_code == 200
    assert "url" in up.json()
    down = client.get("/api/v1/storage/presign-download", params={"key": "uploads/test-block.bin"})
    assert down.status_code == 200
    assert down.json()["method"] == "GET"


def test_async_ingest_job_pipeline():
    key = api_key()
    project = client.post("/api/v1/projects", json={"name": "Ingest"}, headers={"X-API-Key": key}).json()
    sample = (SAMPLES / "blocks.csv").read_bytes()
    job = client.post(
        "/api/v1/datasets/ingest",
        data={"projectId": project["id"], "sourceSoftware": "csv"},
        files={"file": ("blocks.csv", sample, "text/csv")},
    )
    assert job.status_code == 200
    job_id = job.json()["id"]
    status = None
    for _ in range(40):
        status = client.get(f"/api/v1/jobs/{job_id}").json()
        if status["status"] in {"ready", "failed"}:
            break
        time.sleep(0.1)
    assert status is not None
    assert status["status"] == "ready"
    assert status["progress"] == 100
    assert status["datasetId"]
    manifest = client.get(f"/api/v1/datasets/{status['datasetId']}/octree/manifest")
    assert manifest.status_code == 200
    assert manifest.json()["totalBlocks"] > 0


def test_octree_manifest_and_arrow_tile():
    manifest = client.get("/api/v1/datasets/openpit-blocks/octree/manifest")
    assert manifest.status_code == 200
    body = manifest.json()
    assert body["root"] == "r"
    assert body["totalBlocks"] > 0
    assert body["lodLevels"] == [0, 1, 2, 3]
    node = body["nodes"][0]
    assert "min_x" in node["bounds"]
    tile = client.get("/api/v1/datasets/openpit-blocks/octree/tile/r?format=arrow&max_points=20&lod=1", headers={"Accept-Encoding": "gzip"})
    assert tile.status_code == 200
    assert tile.headers["content-type"].startswith("application/vnd.apache.arrow.stream")
    js = client.get("/api/v1/datasets/openpit-blocks/octree/tile/r?format=json&cutoff=0.4")
    assert js.status_code == 200
    assert js.json()["rowCount"] >= 0


def test_duckdb_bbox_pruning_and_keyset_pagination():
    page = client.get(
        "/api/v1/datasets/openpit-blocks/blocks",
        params={"min_x": 451900, "max_x": 452050, "min_y": 5311900, "max_y": 5312100, "limit": 25},
    )
    assert page.status_code == 200
    body = page.json()
    assert body["pruning"] == "duckdb-bbox"
    assert body["total"] > 0
    assert len(body["items"]) <= 25
    nxt = client.get(
        "/api/v1/datasets/openpit-blocks/blocks",
        params={"min_x": 451900, "max_x": 452050, "limit": 10, "cursor": body["items"][-1]["rid"]},
    )
    assert nxt.status_code == 200
    if nxt.json()["items"]:
        assert nxt.json()["items"][0]["rid"] > body["items"][-1]["rid"]


def test_geology_compositing_and_intercepts():
    res = client.post("/api/v1/geology/composite", json={"benchLength": 10, "cutoff": 0.4, "minWidth": 5})
    assert res.status_code == 200
    body = res.json()
    assert body["count"] > 0
    assert body["composites"][0]["length"] > 0
    local = composite_drillholes(
        [
            {"hole_id": "H1", "from": 0, "to": 4, "cu": 0.2},
            {"hole_id": "H1", "from": 4, "to": 12, "cu": 0.9},
        ],
        bench_length=5,
        cutoff=0.5,
        min_width=4,
    )
    assert local["interceptCount"] >= 1


def test_idw_and_ordinary_kriging_math():
    import numpy as np

    samples = np.array([[0.0, 0, 0], [10.0, 0, 0], [0.0, 10, 0], [0.0, 0, 10], [10.0, 10, 10]])
    values = np.array([0.2, 0.8, 0.4, 0.5, 1.1])
    targets = np.array([[5.0, 5.0, 5.0]])
    idw = idw_estimate(samples, values, targets, power=2, radius=30)
    assert idw["estimates"][0]["grade"] is not None
    krige = ordinary_kriging(samples, values, targets)
    assert krige["estimates"][0]["grade"] is not None
    assert krige["estimates"][0]["variance"] >= 0
    assert krige["model"]["range"] > 0
    api = client.post("/api/v1/geology/estimate", json={"method": "idw", "limit": 8})
    assert api.status_code == 200
    assert api.json()["count"] == 8
    ok = client.post("/api/v1/geology/estimate", json={"method": "kriging", "limit": 5})
    assert ok.json()["method"] == "ordinary_kriging"


def test_jorc_classification_and_nsr_swath():
    classified = client.post("/api/v1/geology/classify", json={})
    assert classified.status_code == 200
    names = {row["class"] for row in classified.json()["classes"]}
    assert {"Measured", "Indicated", "Inferred"} <= names
    nsr = client.post("/api/v1/geology/nsr", json={"cuPrice": 9000, "miningCost": 2.5, "processingCost": 11})
    assert nsr.status_code == 200
    body = nsr.json()
    assert body["oreTonnage"] > 0
    assert "strippingRatio" in body
    assert body["sensitivity"]
    swath = client.get("/api/v1/geology/swath?gradeField=cu")
    assert swath.status_code == 200
    assert swath.json()["eastWest"]["blocks"]
    local = nsr_cutoff(__import__("pandas").DataFrame({
        "dx": [10], "dy": [10], "dz": [10], "density": [2.7], "cu": [1.0], "au": [0.8], "fe": [10]
    }))
    assert local["oreTonnage"] > 0


def test_ai_sql_safety_blocks_injection():
    for sql in [
        "DROP TABLE blocks_openpit",
        "DELETE FROM blocks_openpit",
        "UPDATE blocks_openpit SET cu=0",
        "INSERT INTO blocks_openpit VALUES (1)",
        "SELECT * FROM blocks_openpit; DROP TABLE blocks_openpit",
        "COPY blocks_openpit TO 'x.csv'",
        "ATTACH 'x.db'",
        "PRAGMA version",
    ]:
        try:
            validate_sql(sql)
            raise AssertionError(f"should block {sql}")
        except ValueError:
            pass
        denied = client.post("/api/v1/ai/sql", json={"sql": sql})
        assert denied.status_code == 400
    ok = client.post("/api/v1/ai/sql", json={"sql": "SELECT COUNT(*) AS n FROM blocks_openpit"})
    assert ok.status_code == 200
    assert "LIMIT" in ok.json()["sql"].upper()
    assert ok.json()["rowCount"] == 1


def test_ai_multilingual_actions_and_session():
    questions = {
        "mn": "Cu > 0.8 AND Au > 0.4",
        "en": "compare benches",
        "ru": "литология",
        "zh": "钻孔 intercept",
        "es": "stripping ratio",
        "fr": "JORC classification",
    }
    session = "sess-upgrade"
    for lang, question in questions.items():
        res = client.post("/api/v1/ai/query", json={"question": question, "lang": lang, "sessionId": session})
        assert res.status_code == 200
        body = res.json()
        assert body["answer"]
        assert body["sql"]
        assert "actions" in body
    history = client.get(f"/api/v1/ai/sessions/{session}")
    assert len(history.json()["history"]) >= 2
    cutoff = client.post("/api/v1/ai/query", json={"question": "cutoff sensitivity 0.25", "lang": "en"})
    types = {a["type"] for a in cutoff.json()["actions"]}
    assert "set_cutoff" in types


def test_share_permissions_passcode_views_revoke_camera():
    created = client.post(
        "/api/v1/shares",
        json={
            "expires": "7d",
            "role": "measure_and_slice",
            "passcode": "pit-secret",
            "maxViews": 2,
            "watermark": "CONFIDENTIAL",
            "payload": {"projectId": "openpit", "camera": {"position": [1, 2, 3], "target": [0, 0, 0]}, "cutoff": 0.4, "gradeField": "cu"},
        },
    )
    assert created.status_code == 200
    share_id = created.json()["id"]
    assert created.json()["permission"] == "measure_and_slice"
    assert created.json()["hasPasscode"] is True
    denied = client.get(f"/api/v1/shares/{share_id}")
    assert denied.status_code == 401
    first = client.get(f"/api/v1/shares/{share_id}", headers={"X-Share-Passcode": "pit-secret"})
    assert first.status_code == 200
    assert first.json()["camera"]["position"] == [1, 2, 3]
    assert first.json()["watermark"] == "CONFIDENTIAL"
    second = client.get(f"/api/v1/shares/{share_id}?passcode=pit-secret")
    assert second.status_code == 200
    third = client.get(f"/api/v1/shares/{share_id}?passcode=pit-secret")
    assert third.status_code == 410
    analytics = client.get(f"/api/v1/shares/{share_id}/analytics")
    assert analytics.json()["views"] >= 2
    other = client.post("/api/v1/shares", json={"role": "comment", "payload": {"camera": {"position": [4, 5, 6], "target": [0, 0, 0]}}}).json()
    revoked = client.post(f"/api/v1/shares/{other['id']}/revoke")
    assert revoked.status_code == 200
    gone = client.get(f"/api/v1/shares/{other['id']}")
    assert gone.status_code == 410
    rotated = client.post("/api/v1/shares", json={"role": "download_report", "expires": "never"}).json()
    rot = client.post(f"/api/v1/shares/{rotated['id']}/rotate")
    assert rot.status_code == 200
    assert rot.json()["token"]


def test_importers_validation_reports():
    csv_ok = client.post("/api/v1/import/validate", files={"file": ("blocks.csv", (SAMPLES / "blocks.csv").read_bytes(), "text/csv")})
    assert csv_ok.status_code == 200
    assert csv_ok.json()["ok"] is True
    assert csv_ok.json()["mapping"]["x"]
    dxf = validate_bytes("strings.dxf", (SAMPLES / "strings.dxf").read_bytes())
    assert dxf["ok"] is True
    geo = validate_bytes("gis.geojson", (SAMPLES / "gis.geojson").read_bytes())
    assert geo["format"] == "geojson"
    bad = validate_bytes("broken.csv", b"foo,bar\n1,2\n")
    assert bad["ok"] is False
    malformed = client.post("/api/v1/import/validate", files={"file": ("bad.dxf", b"not a dxf", "application/dxf")})
    assert malformed.status_code == 200
    las = validate_bytes("survey.las", (SAMPLES / "survey.las").read_bytes())
    assert las["ok"] is True
    st = validate_bytes("strings.str", (SAMPLES / "strings.str").read_bytes())
    assert st["ok"] is True
    dtm = validate_bytes("pit.dtm", (SAMPLES / "pit.dtm").read_bytes())
    assert dtm["format"] == "dtm"


def test_metrics_ready_rate_limit_and_leads():
    metrics = client.get("/metrics")
    assert metrics.status_code == 200
    assert "mineview_requests_total" in metrics.text
    ready = client.get("/api/v1/ready")
    assert ready.json()["checks"]["storage"] is True
    health = client.get("/api/v1/health")
    assert health.headers["x-ratelimit-limit"]
    assert health.headers["x-request-id"]
    lead = client.post("/api/v1/leads", json={"name": "Bat", "email": "bat@mine.mn", "company": "OT", "message": "demo"})
    assert lead.status_code == 200
    missing = client.post("/api/v1/leads", json={"name": "No email"})
    assert missing.status_code == 400


def test_legacy_share_commenter_still_works():
    created = client.post("/api/v1/shares", json={"expires": "7d", "role": "commenter", "passcode": "mine", "payload": {"projectId": "openpit"}})
    share_id = created.json()["id"]
    ok = client.get(f"/api/shares/{share_id}", headers={"X-Share-Passcode": "mine"})
    assert ok.status_code == 200
    assert ok.json()["role"] == "commenter"
