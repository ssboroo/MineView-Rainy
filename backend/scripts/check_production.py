"""Exercise an explicitly disposable, empty PostGIS instance only."""
import os
import secrets
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.config import get_settings
from app.production import validate_production

settings=get_settings()
validate_production(settings)
if not settings.mineview_production or os.getenv("DISPOSABLE_DATABASE")!="yes":
    raise SystemExit("Requires DISPOSABLE_DATABASE=yes and production configuration")
engine=create_engine(settings.database_url)
with engine.connect() as conn:
    if not os.getenv("RESTORE_CHECK") and conn.execute(text("SELECT to_regclass('public.kv')")).scalar():
        raise SystemExit("Use a fresh database")
engine.dispose()

from app.auth import register_user
from app.main import app
from app.db import get_store

def verify_project(client):
    projects=client.get("/api/v1/projects").json()["items"]
    p=next(p for p in projects if p["name"]=="MineView QA")
    assert p["quotaBytes"]==1024 and p["epsg"]==32719 and p["usedBytes"]==len(source)
    files=client.get("/api/v1/projects/"+p["id"]+"/datasets").json()["items"]
    assert len(files)==1 and files[0]["size"]==len(source) and files[0]["name"]=="model.csv"
    content=client.get("/api/v1/storage/objects/"+files[0]["objectKey"])
    assert content.status_code==200 and content.content==source
    print("PASS: project CRS, quota, metadata and file content")

source=b"x,y,z,dx,dy,dz,cu,density\n500000,6500000,1200,5,5,5,1,2.5\n"
base=settings.public_base_url
with TestClient(app,base_url=base,headers={"Origin":base}) as client:
    assert get_store().backend=="postgis"
    assert client.get("/api/v1/ready").status_code==200
    assert client.get("/api/v1/gis").status_code==401
    user={"email":"admin@example.test","password":os.getenv("DRILL_PASSWORD") or secrets.token_urlsafe(28)}
    if os.getenv("RESTORE_CHECK"):
        assert client.post("/api/v1/auth/login",json=user).status_code==200
        assert client.get("/api/v1/auth/me").json()["role"]=="admin"
        verify_project(client)
        links=get_store().list("share")
        assert len(links)==1 and links[0]["views"]==1 and links[0]["revoked"]
        assert client.get("/api/v1/shares/"+links[0]["id"]).status_code==410
        models=client.get("/api/v1/large-blocks").json()
        assert len(models)==1
        restored=client.post("/api/v1/large-blocks/"+models[0]["id"]+"/query",json={"metal":"cu"})
        assert restored.json()["summary"]["tonnage"]==312.5
        print("PASS: restored PostGIS account, revoked share, model and tonnage")
        raise SystemExit(0)
    register_user(**user,role="admin")
    assert client.post("/api/v1/auth/login",json=user).status_code==200
    assert client.get("/api/v1/auth/me").json()["role"]=="admin"
    assert client.post("/api/v1/keys",json={"name":"check"}).status_code==200
    project=client.post("/api/v1/projects",json={"name":"MineView QA","epsg":32719,"quotaBytes":1024})
    assert project.status_code==200,project.text
    upload="/api/v1/projects/"+project.json()["id"]+"/datasets"
    assert client.post(upload,files={"file":("model.csv",source,"text/csv")}).status_code==200
    assert client.post(upload,files={"file":("too-large.csv",b"x"*1024,"text/csv")}).status_code==413
    verify_project(client)
    created=client.post("/api/v1/shares",json={"maxViews":1,"payload":{"projectId":"custom"}})
    assert created.status_code==200
    path="/api/v1/shares/"+created.json()["id"]
    with ThreadPoolExecutor(12) as pool:
        codes=list(pool.map(lambda i:client.get(path).status_code,range(24)))
    assert codes.count(200)==1 and codes.count(410)==23, codes
    assert client.post(path+"/revoke").status_code==200
    csv="x,y,z,dx,dy,dz,density,cu,stage\n652000,4768000,1000,5,5,5,2.5,1,1\n"
    api="/api/v1/large-blocks"
    model=client.post(api+"?fmt=csv",content=csv)
    assert model.status_code==200,model.text
    query=api+"/"+model.json()["id"]+"/query"
    assert client.post(query,json={"metal":"cu"}).json()["summary"]["tonnage"]==312.5
    assert client.post("/api/v1/auth/logout").status_code==200
    assert client.post(query,json={}).status_code==401
print("PASS: PostGIS startup, admin, keys, concurrent views, model, logout")
