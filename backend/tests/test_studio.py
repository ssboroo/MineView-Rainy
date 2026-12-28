import io
import secrets
import uuid

import pyarrow.parquet as pq
import pytest
from fastapi.testclient import TestClient

from app.auth import register_user
from app.config import Settings
from app.main import app, settings
from app.production import COOKIE, validate_production


def test_production_config():
    with pytest.raises(RuntimeError):
        validate_production(Settings(mineview_production=True, public_base_url="http://localhost"))
    validate_production(Settings(
        mineview_production=True, mineview_require_auth=True,
        public_base_url="https://example.test", cors_origins="https://example.test",
        database_url="postgresql+psycopg://db/test", storage_provider="local", aws_s3_bucket="",
        mineview_jwt_secret=secrets.token_hex(32), local_signing_secret=secrets.token_hex(32),
        mineview_license_secret=secrets.token_hex(32)))


def test_private_workspace(monkeypatch):
    base="https://example.test"
    with TestClient(app,base_url=base) as client:
        monkeypatch.setattr(settings, "mineview_production", True)
        monkeypatch.setattr(settings, "public_base_url", base)
        email = f"{uuid.uuid4()}@example.test"
        password = secrets.token_hex(20)
        register_user(email,password,"engineer")
        assert client.get("/api/v1/gis").status_code == 401
        assert client.post("/api/v1/auth/register",json={}).status_code == 401
        response=client.post("/api/v1/auth/login",json={"email":email,"password":password})
        assert response.status_code==200 and COOKIE in client.cookies
        assert client.get("/api/v1/auth/me").json()["email"]==email
        headers={"Origin":base}
        assert client.post("/api/v1/keys",headers=headers,json={}).status_code==403
        assert client.post("/api/v1/auth/logout",headers=headers).status_code==200
        assert client.get("/api/v1/gis").status_code==401


@pytest.mark.parametrize("filters", [{"cutoff":1.0},{"cutoff":0.3,"lithology":"ORE","zMin":1140},{"stage":"2026 Q2"}])
def test_filtered_parquet_matches_report(filters):
    with TestClient(app) as client:
        endpoint="/api/v1/reports/resources/export"
        report=client.post(endpoint,json=filters).json()
        data=client.post(endpoint+"?format=parquet",json=filters)
        frame=pq.read_table(io.BytesIO(data.content)).to_pandas()
        assert len(frame)==report["blockCount"]>0
        if "cutoff" in filters:
            assert frame.cu.min()>=filters["cutoff"]
        if "stage" in filters:
            assert set(frame.mined_period)=={"remaining"}
