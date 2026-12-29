"""Disk-backed block models. One bounded ingest and one analytical scan per worker."""
import json
import re
import shutil
import uuid
from contextlib import contextmanager
from datetime import date
from functools import lru_cache
from pathlib import Path
from threading import BoundedSemaphore
from typing import Literal

import duckdb
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from .auth import optional_principal
from .config import get_settings

router = APIRouter(prefix="/api/v1/large-blocks")
INGEST = BoundedSemaphore(1)
SCAN = BoundedSemaphore(1)
CAP = 8192
LIMIT = 16 * 1024**3
METALS = ("cu", "au", "fe")


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    metal: Literal["cu","au","fe"] | None = None
    cutoff: float = Field(default=0, ge=0)
    rock: str | None = None
    stage: str | None = None
    mode: Literal["period","remaining","cumulative"] = "period"
    # Optional plan window in the input CRS, inclusive block centres.
    window: tuple[float,float,float,float] | None = None


def directory():
    return Path(get_settings().local_data_dir)/"large-blocks"


@contextmanager
def engine(folder):
    con = duckdb.connect(config={"threads":2, "memory_limit":"768MB",
                                  "temp_directory":str(folder/"scratch"),
                                  "preserve_insertion_order":False,
                                  "autoinstall_known_extensions":False,
                                  "autoload_known_extensions":False})
    try:
        yield con
    finally:
        con.close()


def quoted(path):
    return "'"+str(path).replace("'","''")+"'"


def normalize(db, folder, fmt):
    raw=quoted(folder/"upload")
    reader=f"read_parquet({raw})" if fmt=="parquet" else (
        f"read_csv_auto({raw},header=true,all_varchar=true,sample_size=20480)")
    names=[d[0] for d in db.execute(f"SELECT * FROM {reader} LIMIT 0").description]
    cols={re.sub("[^a-z0-9]","",s.lower()):'"'+s.replace('"','""')+'"' for s in names}

    def column(keys, default="NULL"):
        return next((cols[k] for k in keys.split() if k in cols),default)

    parts=["row_number() over () AS rid"]
    for keys in ("x xc easting east xcentre xmorig", "y yc northing north ycentre ymorig",
                 "z zc rl elev elevation zcentre zmorig", "dx xinc sizex length",
                 "dy yinc sizey width", "dz zinc sizez height", "density densitytm3 sg bulkdensity rho",
                 "cu cupct cupercent", "au augt augpt", "fe fepct fepercent"):
        name=keys.split()[0]
        field=column(keys)
        if name in ("x","y","z","dx","dy","dz") and field=="NULL":
            raise ValueError(f"Missing {name}")
        expr=f"CAST({field} AS DOUBLE)"
        if name=="density":
            expr=f"CASE WHEN {expr}>0 AND isfinite({expr}) THEN {expr} END"
        elif name in METALS:
            expr=f"CASE WHEN {expr}>=0 AND isfinite({expr}) THEN {expr} END"
        parts.append(f"{expr} AS {name}")
    rock=column("lithology lith rock code")
    phase=column("stage phase period miningdate miningperiod")
    parts += [f"coalesce(trim({rock}::VARCHAR),'') AS lithology",
              f"upper(trim({phase}::VARCHAR)) AS stage"]
    db.execute(f"COPY (SELECT {','.join(parts)} FROM {reader}) TO {quoted(folder/'blocks.parquet')} "
               "(FORMAT PARQUET,COMPRESSION SNAPPY,ROW_GROUP_SIZE 122880)")
    (folder/"upload").unlink()
    return phase!="NULL"


def view(db,folder):
    db.execute(f"CREATE VIEW blocks AS SELECT * FROM read_parquet({quoted(folder/'blocks.parquet')})")


def prepare(folder,fmt,owner,name="blocks"):
    with engine(folder) as db:
        has_stage=normalize(db,folder,fmt)
        view(db,folder)
        valid=" AND ".join(f"isfinite({k}) AND abs({k})<=1e12" for k in ("x","y","z","dx","dy","dz"))
        stats=db.execute(f"""SELECT count(*),count(*) FILTER(WHERE {valid} AND least(dx,dy,dz)>0),
            count(cu),count(au),count(fe),max(cu),max(au),max(fe),
            min(x-dx/2),min(y-dy/2),min(z-dz/2),max(x+dx/2),max(y+dy/2),max(z+dz/2)
            FROM blocks""").fetchone()
        total=stats[0]
        if not total or stats[1]!=total:
            raise ValueError("Invalid XYZ or dimensions")
        rocks=[r[0] for r in db.execute("SELECT DISTINCT lithology FROM blocks LIMIT 4097").fetchall()]
        stages=[r[0] for r in db.execute("SELECT DISTINCT stage FROM blocks LIMIT 4097").fetchall()] if has_stage else []
        if len(rocks)>4096 or len(stages)>4096 or any(len(r)>128 for r in rocks):
            raise ValueError("Maximum 4096 stages and lithologies; 128 characters per rock")
        if stages:
            if not all(stages):
                raise ValueError("Incomplete stages")
            if all(re.fullmatch(r"0|[1-9][0-9]{0,14}",v) for v in stages):
                stages.sort(key=int)
            elif all(re.fullmatch(r"[0-9]{4} Q[1-4]",v) for v in stages):
                stages.sort()
            elif len(set(map(len,stages)))==1 and all(re.fullmatch(r"[0-9]{4}-[0-9]{2}(-[0-9]{2})?",v) for v in stages):
                for v in stages:
                    date.fromisoformat(v+"-01" if len(v)==7 else v)
                stages.sort()
            else:
                raise ValueError("Invalid stage format")
        info=dict(name=name[:255],total=total,rocks=sorted(rocks),periods=stages,bounds=stats[8:14],
                  metals=[k for i,k in enumerate(METALS) if stats[2+i]==total],
                  maxima={k:stats[5+i] or 0 for i,k in enumerate(METALS)},id=folder.name)
        # Independent of input ordering and periodicity. Keep a reusable candidate pool.
        step=max(1,total//250000)
        db.execute(f"COPY (SELECT * FROM blocks WHERE hash(rid)%{step}=0) TO "
                   f"{quoted(folder/'pool.parquet')} (FORMAT PARQUET)")
        temp=folder/"draft.json"
        temp.write_text(json.dumps(dict(owner=owner,info=info)))
        temp.rename(folder/"meta.json")
        return info


@lru_cache(maxsize=16)
def totals(folder,where,params,metal):
    """One cold scan per model and non-temporal filter. Immutable UUID directories."""
    grade=metal or "NULL::DOUBLE"
    with engine(folder) as db:
        view(db,folder)
        return db.execute(f"""
            SELECT stage,count(*),sum(v),count(*)-count(density),sum(v*density),
                   sum(v*density*{grade})
            FROM (SELECT dx*dy*dz AS v,* FROM blocks WHERE {where}) GROUP BY stage""",params).fetchall()


def query(folder,info,f):
    if f.metal and f.metal not in info["metals"]:
        raise ValueError("Grade not available")
    conditions=["true"]
    params=[]
    if f.rock is not None:
        conditions.append("lithology=?")
        params.append(f.rock)
    if f.metal:
        conditions.append(f"{f.metal}>=?")
        params.append(f.cutoff)
    if f.window:
        conditions.append("x BETWEEN ? AND ? AND y BETWEEN ? AND ?")
        params.extend(f.window)
    base=" AND ".join(conditions)
    values=tuple(params)
    included=None
    if f.stage is not None:
        if f.stage not in info["periods"]:
            raise ValueError("Unknown stage")
        op={"period":"=","remaining":">","cumulative":"<="}[f.mode]
        phases=info["periods"]
        i=phases.index(f.stage)
        included=set(phases[:i+1] if f.mode=="cumulative" else phases[i+1:] if f.mode=="remaining" else [f.stage])
        numeric=f.stage.isdigit()
        conditions.append(("stage::BIGINT" if numeric else "stage")+op+"?")
        params.append(int(f.stage) if numeric else f.stage)
    where=" AND ".join(conditions)
    groups=[r for r in totals(folder,base,values,f.metal) if included is None or r[0] in included]
    count,vol,missing,tonnes,weighted=(sum(r[k] or 0 for r in groups) for k in range(1,6))
    avg=weighted/tonnes if f.metal and tonnes else None
    with engine(folder) as db:
        view(db,folder)
        def sample(table):
            # Different hash seed from the candidate pool.
            cur=db.execute(f"SELECT * FROM {table} WHERE {where} ORDER BY hash(rid,17) LIMIT {CAP}",params)
            fields=[d[0] for d in cur.description]
            return [dict(zip(fields,row)) for row in cur.fetchall()]

        rows=[]
        if count>CAP:
            rows=sample(f"read_parquet({quoted(folder/'pool.parquet')})")
        if len(rows)<min(count,CAP):
            rows=sample("blocks")
        summary=dict(total=info["total"],blockCount=count,volumeM3=vol,missingDensity=missing,
                     tonnage=None if missing else tonnes,averageGrade=None if missing else avg,
                     gradeUnit="g/t" if f.metal=="au" else "%" if f.metal else None)
        return dict(summary=summary,selected=rows)


@router.post("")
async def upload(request: Request, fmt: Literal["parquet","csv"], name:str="blocks", principal:dict=Depends(optional_principal)):
    if not INGEST.acquire(False):
        raise HTTPException(429,"Another import is running")
    folder=directory()/uuid.uuid4().hex
    try:
        folder.mkdir(parents=True)
        size=0
        with (folder/"upload").open("wb") as out:
            async for chunk in request.stream():
                size+=len(chunk)
                if size>LIMIT:
                    raise HTTPException(413,"16 GiB maximum")
                if chunk:
                    await run_in_threadpool(out.write,chunk)
        return await run_in_threadpool(prepare,folder,fmt,principal["id"],name)
    except BaseException as exc:
        shutil.rmtree(folder,ignore_errors=True)
        if isinstance(exc,(duckdb.Error,ValueError)):
            raise HTTPException(422,"Invalid block schema, stage or dimensions") from exc
        if isinstance(exc,OSError):
            raise HTTPException(507,"Storage unavailable") from exc
        raise
    finally:
        INGEST.release()


@router.get("")
def models(principal:dict=Depends(optional_principal)):
    found=[]
    for path in directory().glob("*/meta.json"):
        try:
            meta=json.loads(path.read_text())
        except (OSError, ValueError):
            continue
        if meta["owner"]==principal["id"]:
            data=meta["info"]
            found.append(dict(id=data["id"],name=data.get("name","blocks"),total=data["total"]))
    return found


@router.get("/{key}")
def metadata(key:str,principal:dict=Depends(optional_principal)):
    return owned(key,principal)[1]


def owned(key,principal):
    if re.fullmatch("[0-9a-f]{32}",key):
        folder=directory()/key
        path=folder/"meta.json"
        if path.is_file():
            meta=json.loads(path.read_text())
            if meta["owner"]==principal["id"]:
                return folder,meta["info"]
    raise HTTPException(404,"Model not found")


@router.post("/{key}/query")
def select(key:str,body:Selection,principal:dict=Depends(optional_principal)):
    with SCAN:
        folder,info=owned(key,principal)
        try:
            return query(folder,info,body)
        except (duckdb.Error,ValueError) as exc:
            raise HTTPException(422,"Invalid model selection") from exc


@router.delete("/{key}")
def remove(key:str,principal:dict=Depends(optional_principal)):
    with SCAN:
        folder,_=owned(key,principal)
        shutil.rmtree(folder)
        return {"deleted":True}
