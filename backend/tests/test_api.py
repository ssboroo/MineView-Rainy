from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def api_key() -> str:
    res = client.post("/api/v1/keys", json={"name": "test"})
    assert res.status_code == 200
    return res.json()["key"]


def test_health_reports_local_stack():
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["storageProvider"] in {"local", "s3"}
    assert body["analytics"] == "duckdb"


def test_openapi_spec():
    res = client.get("/api/v1/openapi.json")
    assert res.status_code == 200
    spec = res.json()
    assert spec["openapi"].startswith("3.")
    assert "/api/v1/health" in spec["paths"]


def test_api_key_required_for_projects():
    assert client.get("/api/v1/projects").status_code == 401
    key = api_key()
    res = client.get("/api/v1/projects", headers={"Authorization": f"Bearer {key}"})
    assert res.status_code == 200
    assert res.json()["items"]


def test_duckdb_query_and_report():
    res = client.post("/api/v1/datasets/openpit-blocks/query", json={"cutoff": 0.4, "gradeField": "cu", "cuMin": 0.4})
    assert res.status_code == 200
    body = res.json()
    assert body["engine"] == "duckdb"
    assert body["blockCount"] > 0
    assert body["tonnage"] > 0
    assert body["gradeTonnage"]
    report = client.post("/api/v1/reports/resources", json={"cutoff": 0.3, "gradeField": "cu"})
    assert report.json()["volume"] > 0
    csv_export = client.post("/api/v1/reports/resources/export?format=csv", json={"cutoff": 0.3})
    assert csv_export.status_code == 200
    assert "tonnage" in csv_export.text


def test_arrow_octree_streaming_compressed():
    index = client.get("/api/v1/datasets/openpit-blocks/octree")
    assert index.status_code == 200
    node_id = index.json()["root"]
    res = client.get(f"/api/v1/datasets/openpit-blocks/octree/{node_id}?lod=coarse", headers={"Accept-Encoding": "gzip"})
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/vnd.apache.arrow.stream")
    assert int(res.headers["x-raw-bytes"]) >= int(res.headers["x-compressed-bytes"])
    assert len(res.content) > 0


def test_share_expiry_passcode_and_legacy_route():
    created = client.post(
        "/api/v1/shares",
        json={"expires": "7d", "role": "commenter", "passcode": "mine", "lang": "en", "payload": {"projectId": "openpit"}},
    )
    assert created.status_code == 200
    share_id = created.json()["id"]
    denied = client.get(f"/api/v1/shares/{share_id}")
    assert denied.status_code == 401
    ok = client.get(f"/api/shares/{share_id}", headers={"X-Share-Passcode": "mine"})
    assert ok.status_code == 200
    assert ok.json()["role"] == "commenter"


def test_ai_query_offline_parser():
    res = client.post("/api/v1/ai/query", json={"question": "0.5%-аас дээш Cu агуулгатай нийт тонн хэд вэ?", "lang": "mn"})
    assert res.status_code == 200
    body = res.json()
    assert body["engine"] == "duckdb"
    assert "answer" in body
    assert body["data"]["tonnage"] >= 0


def test_parquet_and_spatial_query():
    exported = client.get("/api/v1/datasets/openpit-blocks/export?format=parquet")
    assert exported.status_code == 200
    assert exported.content[:4] == b"PAR1"
    inside = client.post(
        "/api/v1/datasets/openpit-blocks/query",
        json={"cutoff": 0.0, "polygon": [[451800, 5311800], [452200, 5311800], [452200, 5312200], [451800, 5312200]]},
    )
    assert inside.status_code == 200
    assert inside.json()["blockCount"] >= 0


def test_dxf_import_endpoint():
    from pathlib import Path
    sample = Path(__file__).resolve().parents[2].joinpath("frontend/public/samples/strings.dxf").open("rb")
    try:
        res = client.post("/api/v1/import/dxf", files={"file": ("strings.dxf", sample, "application/dxf")})
    finally:
        sample.close()
    assert res.status_code == 200
    assert res.json()["layerCount"] >= 1


def test_ready_and_security_headers():
    ready = client.get("/api/v1/ready")
    assert ready.status_code == 200
    assert ready.json()["ok"] is True
    assert ready.json()["checks"]["duckdb"] is True
    health = client.get("/api/v1/health")
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["x-frame-options"] == "SAMEORIGIN"
    assert health.headers["referrer-policy"] == "strict-origin-when-cross-origin"


def test_upload_validation_rejects_empty_file():
    res = client.post("/api/v1/import/las", files={"file": ("empty.las", b"", "application/octet-stream")})
    assert res.status_code == 400


def test_license_issue_activate_and_reject_tampered_or_expired():
    from app.licensing import issue_license, reset_license_state, verify_license

    reset_license_state()
    current = client.get("/api/v1/license")
    assert current.status_code == 200
    assert current.json()["tier"] == "trial"

    key = issue_license("Erdenet Mining", "enterprise", 50, 365)
    verified = verify_license(key)
    assert verified["org"] == "Erdenet Mining"
    activated = client.post("/api/v1/license/activate", json={"key": key})
    assert activated.status_code == 200
    assert activated.json()["tier"] == "enterprise"
    assert "custom_branding" in activated.json()["features"]

    tampered = key[:-2] + ("A" if key[-2] != "A" else "B") + key[-1]
    denied = client.post("/api/v1/license/activate", json={"key": tampered})
    assert denied.status_code == 400

    expired = issue_license("Old Co", "pro", 5, -1)
    expired_res = client.post("/api/v1/license/activate", json={"key": expired})
    assert expired_res.status_code == 400
    reset_license_state()


def test_leads_create_validate_and_list():
    bad = client.post("/api/v1/leads", json={"name": "A", "company": "Mine", "email": "not-an-email", "software": "Leapfrog", "plan": "pro"})
    assert bad.status_code == 422
    created = client.post(
        "/api/v1/leads",
        json={
            "name": "Bat Erdene",
            "company": "Erdenet Mining",
            "email": "bat@erdenet.example",
            "software": "Leapfrog",
            "plan": "enterprise",
            "notes": "Need on-prem demo",
        },
    )
    assert created.status_code == 200
    lead_id = created.json()["id"]
    assert created.json()["ok"] is True
    assert client.get("/api/v1/leads").status_code == 401
    key = api_key()
    listed = client.get("/api/v1/leads", headers={"Authorization": f"Bearer {key}"})
    assert listed.status_code == 200
    assert any(item["id"] == lead_id and item["company"] == "Erdenet Mining" for item in listed.json()["items"])


def test_gis_timeline_compare_audit():
    assert client.get("/api/v1/gis").json()["features"]
    assert len(client.get("/api/v1/timeline").json()["items"]) == 5
    diff = client.get("/api/v1/compare?left=2024 Q1&right=2026 Q2").json()
    assert "deltaTonnage" in diff
    key = api_key()
    audit = client.get("/api/v1/audit", headers={"X-API-Key": key})
    assert audit.status_code == 200
    assert audit.json()["items"]
