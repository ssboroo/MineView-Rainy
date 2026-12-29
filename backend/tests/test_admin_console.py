from uuid import uuid4
from fastapi.testclient import TestClient
from app.main import app
from app.auth import register_user, login_user
from app.db import get_store


def test_admin_permissions_and_sessions():
    with TestClient(app) as client:
        password = uuid4().hex
        admin = register_user(uuid4().hex+"@example.test", password, "admin")
        user = register_user(uuid4().hex+"@example.test", password, "viewer")
        auth = {"Authorization":"Bearer "+admin["token"]}
        old = {"Authorization":"Bearer "+user["token"]}
        path = "/api/v1/admin/users"
        assert client.get(path,headers=old).status_code == 403
        listing = client.get(path,headers=auth)
        assert listing.status_code == 200 and "password_hash" not in listing.text
        assert client.patch(path+"/"+admin["id"],headers=auth,json={"disabled":True}).status_code==403
        url = path+"/"+user["id"]
        assert client.patch(url,headers=auth,json={"role":"admin"}).status_code==422
        assert client.patch(url,headers=auth,json={"role":"engineer"}).status_code==200
        assert client.get("/api/v1/auth/me",headers=old).status_code==401
        assert login_user(user["email"],password)["role"]=="engineer"
        assert client.patch(url,headers=auth,json={"disabled":True}).status_code==200
        assert client.post("/api/v1/auth/login",json={"email":user["email"],"password":password}).status_code==401
        uid=uuid4().hex
        get_store().put("lead",uid,{"id":uid,"createdAt":"2026-01-01"})
        lead="/api/v1/admin/leads/"+uid
        assert client.patch(lead,headers=old,json={"status":"closed"}).status_code==401
        assert client.patch(lead,headers=auth,json={"status":"contacted"}).json()["status"]=="contacted"
