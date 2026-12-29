import io

import pyarrow.parquet as pq
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
url = "/api/v1/import/blocks/parquet"
block = dict(rid=7,x=10,y=20,z=-30,dx=2,dy=3,dz=4,density=None,
             cu=0.55,au=None,fe=None,lithology="Хүдэр")


def test_round_trip_order_nulls_and_empty_selection():
    for rows in ([block, dict(block,rid=13,dx=4,density=2.73)], []):
        response = client.post(url,json=rows)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        table = pq.read_table(io.BytesIO(response.content))
        assert table.to_pylist() == rows
        assert "lithology" in table.column_names
        assert b"density=t/m3" in table.schema.metadata[b"units"]


def test_bad_dimensions_and_invalid_density_are_rejected():
    for invalid in (dict(block,dz=0),dict(block,density=-2),dict(block,x=None)):
        assert client.post(url,json=[invalid]).status_code == 422


def test_export_keeps_schedule():
    response=client.post(url,json=[dict(block,stage="2026 Q4")])
    assert response.status_code==200
    assert pq.read_table(io.BytesIO(response.content)).column("stage").to_pylist()==["2026 Q4"]
