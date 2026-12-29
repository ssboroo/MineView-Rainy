import io

import pyarrow as pa
import pyarrow.parquet as pq
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.large_blocks import directory, get_settings, optional_principal

api="/api/v1/large-blocks"


@pytest.fixture()
def client(monkeypatch,tmp_path):
    with TestClient(app) as session:
        monkeypatch.setattr(get_settings(),"local_data_dir",str(tmp_path))
        yield session
    app.dependency_overrides.pop(optional_principal,None)


def test_parquet_totals_sampling_and_access(client):
    stream=io.BytesIO()
    n=30000
    pq.write_table(pa.table(dict(x=range(n),y=[100]*n,z=[900]*n,dx=[2]*n,dy=[1]*n,dz=[1]*n,
                     Cu=[.25,.75]*(n//2),Stage=list(range(1,11))*(n//10),
                     density=[3]*n,Rock=["A","B"]*(n//2))),stream)
    uploaded=client.post(api+"?fmt=parquet&name=grid",content=stream.getvalue())
    assert uploaded.status_code==200,uploaded.text
    info=uploaded.json()
    assert info["total"]==n and info["periods"][-1]=="10"
    path=api+"/"+info["id"]
    assert client.get(path).json()==info
    def query(**params):
        result=client.post(path+"/query",json={"metal":"cu",**params})
        assert result.status_code==200
        return result.json()
    full=query()
    assert len(full["selected"])==8192
    assert len({r["stage"] for r in full["selected"]})==10
    assert full["summary"]["tonnage"]==n*6
    assert full["summary"]["averageGrade"]==.5
    assert query(stage="2",mode="cumulative")["summary"]["blockCount"]==6000
    assert query(stage="2",mode="remaining")["summary"]["blockCount"]==24000
    assert query(stage="2",cutoff=.5,rock="B")["summary"]["tonnage"]==18000
    assert query(stage="2",cutoff=.5,rock="A")["summary"]["tonnage"]==0
    assert len(query(window=[3,8,0,200])["selected"])==6
    assert client.post(path+"/query",json={"stage":"99"}).status_code==422
    app.dependency_overrides[optional_principal]=lambda:{"id":"other"}
    assert client.get(api).json()==[]
    assert client.get(path).status_code==404
    assert client.post(path+"/query",json={}).status_code==404
    assert client.delete(path).status_code==404
    app.dependency_overrides.pop(optional_principal)
    assert client.delete(path).status_code==200
    assert not list(directory().iterdir())


def test_csv_dates_and_cleanup(client):
    header="X,Y,Z,DX,DY,DZ,Density,Period\n"
    valid="500000,4800000,1000,5,5,5,,2024-02-29\n"
    for bad in [valid.replace("2024","2025"),valid.replace("500000","NaN"),valid.replace(",5,",",-1,")]:
        assert client.post(api+"?fmt=csv",content=header+bad).status_code==422
        assert not list(directory().iterdir())
    r=client.post(api+"?fmt=csv",content=header+valid)
    assert r.status_code==200,r.text
    selection=client.post(api+"/"+r.json()["id"]+"/query",json={}).json()
    assert selection["summary"]["volumeM3"]==125
    assert selection["summary"]["tonnage"] is None


def test_assembly_disjoint_parts_and_pruning(client):
    def upload(x, stage, density=2):
        header="X,Y,Z,DX,DY,DZ,Density,Stage,Cu\n"
        data=f"{x},1,1,2,1,1,{density},{stage},{stage if isinstance(stage,int) else 1}\n"
        res=client.post(api+"?fmt=csv",content=header+data)
        assert res.status_code==200
        return res.json()["id"]

    a=upload(10,2)
    b=upload(12,10,3)
    c=upload(11,1)
    def combine(*ids):
        return client.post(api+"/combine",json={"name":"joined","ids":ids})
    assert combine(a,a).status_code==422
    assert combine(a,c).status_code==422
    assert combine(a,upload(20,"2025 Q1")).status_code==422
    joined=combine(a,b).json()
    assert joined["total"]==2 and joined["periods"]==["2","10"]
    assert combine(joined["id"],c).status_code==422
    url=api+"/"+joined["id"]
    assert client.delete(api+"/"+b).status_code==409

    def query(**kwargs):
        return client.post(url+"/query",json={"metal":"cu",**kwargs}).json()
    assert query(window=[8,10,0,5])["summary"]["blockCount"]==1
    assert not (directory()/b/"totals-v1-cu.json").exists()
    full=query()
    assert full["summary"]["tonnage"]==10
    assert full["summary"]["averageGrade"]==pytest.approx(6.8)
    assert sorted(r["rid"] for r in full["selected"])==[1,2]
    assert query(stage="2",mode="remaining")["selected"][0]["rid"]==2
    assert query(stage="2",mode="cumulative")["summary"]["tonnage"]==4
    assert query(cutoff=11)["summary"]["blockCount"]==0
    app.dependency_overrides[optional_principal]=lambda:{"id":"other"}
    assert combine(a,b).status_code==404
    assert client.post(url+"/query",json={}).status_code==404
    app.dependency_overrides.pop(optional_principal)
    assert client.delete(url).status_code==200
    assert client.delete(api+"/"+b).status_code==200
    assert client.get(api+"/"+a).status_code==200


def test_cached_totals_survive_restart_and_missing_density(client,monkeypatch):
    from app.large_blocks import totals
    csv="x,y,z,dx,dy,dz,density,cu\n0,0,0,1,1,1,2,1\n2,0,0,1,1,1,,3\n"
    key=client.post(api+"?fmt=csv",content=csv).json()["id"]
    url=api+"/"+key+"/query"
    first=client.post(url,json={"metal":"cu"}).json()
    assert first["summary"]["tonnage"] is None
    assert first["summary"]["averageGrade"] is None
    totals.cache_clear()
    monkeypatch.setattr("app.large_blocks.view",lambda *args:pytest.fail("unexpected full scan"))
    assert client.post(url,json={"metal":"cu"}).json()==first
