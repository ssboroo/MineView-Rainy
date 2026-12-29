import numpy as np
import pytest
import omf
from app.volumes import calculate
from app.importers import parse_omf_bytes


def test_closed_and_open():
    v = np.array([[0,0,0],[2,0,0],[0,3,0],[0,0,4]], dtype="<f8")+[500000,5000000,900]
    t = v[[[0,2,1],[0,1,3],[1,2,3],[2,0,3]]]
    assert calculate(t.tobytes(),0)["volume"] == pytest.approx(4)
    with pytest.raises(ValueError):
        calculate(t[:-1].tobytes(),0)
    t[1] = t[1,::-1].copy()
    with pytest.raises(ValueError):
        calculate(t.tobytes(),0)


def test_crossing_tins():
    v = np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0]],dtype="<f8")
    a = v[[[0,1,2],[2,3,0]]]
    a[:,:,2] = a[:,:,0]-.5
    b = v[[[0,1,3],[1,2,3]]]
    result = calculate(a.tobytes()+b.tobytes(),2)
    assert result == pytest.approx(dict(area=1,volume=.25,cut=.125,fill=.125,net=0))
    b[:,:,0] += .5
    assert calculate(a.tobytes()+b.tobytes(),2)["volume"] == pytest.approx(.125)


def test_omf_grid(tmp_path):
    geom = omf.VolumeGridGeometry(origin=[2.,3.,4.],tensor_u=[1.,2.],tensor_v=[3.],tensor_w=[4.,5.])
    project = omf.Project(name="test",origin=[1.,1.,1.],elements=[omf.VolumeElement(name="grid",geometry=geom)])
    path = tmp_path/"grid.omf"
    omf.OMFWriter(project,str(path))
    grid = parse_omf_bytes(path.read_bytes())["volumes"][0]
    assert grid["origin"] == [3,4,5]
    assert (grid["cellCount"],grid["volumeM3"]) == (4,81)


def test_external_transfer(tmp_path,monkeypatch):
    import hashlib
    import secrets
    import json
    import struct
    from fastapi.testclient import TestClient
    from app.main import app, settings
    from app.auth import register_user
    from app.sharing import revoke_share

    base="https://example.test"
    with TestClient(app,base_url=base,headers={"Origin":base}) as client:
        monkeypatch.setattr(settings,"mineview_production",True)
        monkeypatch.setattr(settings,"public_base_url",base)
        monkeypatch.setattr(settings,"local_data_dir",str(tmp_path))
        def account(role):
            email=secrets.token_hex(10)+"@example.test"
            password=secrets.token_hex(20)
            register_user(email,password,role)
            return dict(email=email,password=password)
        recipient=account("external")
        def login(user):
            client.cookies.clear()
            assert client.post("/api/v1/auth/login",json=user).status_code==200
        login(account("engineer"))
        path=tmp_path/"large.stl"
        with path.open("wb") as f:
            f.write(bytes(80)+struct.pack("<I",1400000))
            triangle=struct.pack("<12fH",0,0,1,0,0,0,1,0,0,0,1,0,0)
            for _ in range(140):
                f.write(triangle*10000)
        metadata=dict(recipientEmail=recipient["email"],passcode="2468",maxViews=1,payload={"projectId":"custom"})
        with path.open("rb") as stream:
            created=client.post("/api/v1/shares/files",data={"metadata":json.dumps(metadata)},files={"files":("large.stl",stream)})
        assert created.status_code==200,created.text[:100]
        url="/api/v1/shares/"+created.json()["id"]
        file=url+"/files/0"
        assert client.get(url).status_code==403
        client.cookies.clear()
        assert client.get(url).status_code==401
        login(recipient)
        assert client.get("/api/v1/gis").status_code==403
        assert client.get(url).status_code==401
        headers={"X-Share-Passcode":"2468"}
        opened=client.get(url.replace("/v1",""),headers=headers).json()
        assert client.get(url,headers=headers).status_code==410
        assert client.get(file).status_code==403
        ticket={"X-Share-Ticket":opened["ticket"]}
        chunk=client.get(file,headers={**ticket,"Range":"bytes=80-83"})
        assert chunk.status_code==206 and chunk.content==struct.pack("<I",1400000)
        with path.open("rb") as stream:
            assert hashlib.sha256(client.get(file,headers=ticket).content).digest()==hashlib.file_digest(stream,"sha256").digest()
        revoke_share(created.json()["id"])
        assert client.get(file,headers=ticket).status_code==410
