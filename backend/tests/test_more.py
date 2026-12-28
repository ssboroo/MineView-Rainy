from pathlib import Path

from fastapi.testclient import TestClient

from app.importers import validate_bytes
from app.main import app
from app.octree import sanitize_node_id

client = TestClient(app)
SAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples"


def test_points_octree_manifest():
    res = client.get("/api/v1/datasets/openpit-points/octree/manifest")
    assert res.status_code == 200
    assert res.json()["totalBlocks"] > 0


def test_unknown_dataset_404():
    assert client.get("/api/v1/datasets/missing/octree/manifest").status_code == 404
    assert client.get("/api/v1/datasets/missing/blocks").status_code == 404


def test_sanitize_node_id():
    assert sanitize_node_id("r/0/3") == "r_0_3"


def test_obj_stl_glb_validation():
    obj = validate_bytes("pit_shell.obj", (SAMPLES / "pit_shell.obj").read_bytes())
    assert obj["ok"] is True
    glb = validate_bytes("bad.glb", b"XXXX")
    assert glb["ok"] is False
    empty = validate_bytes("x.csv", b"")
    assert empty["ok"] is False


def test_omf_sample_import():
    sample = SAMPLES / "pit.omf"
    res = client.post("/api/v1/import/omf", files={"file": ("pit.omf", sample.read_bytes(), "application/octet-stream")})
    assert res.status_code == 200
    assert res.json()["format"] == "omf"


def test_las_import_endpoint():
    sample = SAMPLES / "survey.las"
    res = client.post("/api/v1/import/las", files={"file": ("survey.las", sample.read_bytes(), "application/octet-stream")})
    assert res.status_code == 200
    assert res.json()["pointCount"] > 0


def test_auth_me_guest():
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 200
    assert res.json()["kind"] == "guest"


def test_jwt_rejects_garbage():
    res = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert res.status_code == 401


def test_share_expired_link():
    created = client.post("/api/v1/shares", json={"expiresAt": "2000-01-01T00:00:00+00:00", "role": "view_only", "payload": {}}).json()
    res = client.get(f"/api/v1/shares/{created['id']}")
    assert res.status_code == 410


def test_geology_composite_endpoint_has_intercepts():
    res = client.post("/api/v1/geology/composite", json={"benchLength": 5, "cutoff": 0.35})
    assert res.status_code == 200
    assert res.json()["interceptCount"] >= 0
    assert res.json()["composites"]


def test_ai_cutoff_question_mn():
    res = client.post("/api/v1/ai/query", json={"question": "0.5%-аас дээш Cu агуулгатай нийт тонн хэд вэ?", "lang": "mn"})
    assert res.status_code == 200
    assert res.json()["engine"] == "duckdb"
    assert res.json()["actions"]


def test_blocks_offset_pagination():
    first = client.get("/api/v1/datasets/openpit-blocks/blocks", params={"limit": 5, "offset": 0}).json()
    second = client.get("/api/v1/datasets/openpit-blocks/blocks", params={"limit": 5, "offset": 5}).json()
    assert first["items"][0]["rid"] != second["items"][0]["rid"]


def test_tile_json_and_missing_node():
    ok = client.get("/api/v1/datasets/openpit-blocks/octree/tile/r?format=json&lod=0")
    assert ok.status_code == 200
    missing = client.get("/api/v1/datasets/openpit-blocks/octree/tile/does-not-exist?format=json")
    assert missing.status_code == 404
