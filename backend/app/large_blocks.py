"""Disk-backed block models. One bounded ingest and one analytical scan per worker."""
import asyncio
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
ADMISSION = BoundedSemaphore(5)


@contextmanager
def scan_slot():
    # At most one active and four waiting. Leave the thread pool available for other APIs.
    if not ADMISSION.acquire(False):
        raise HTTPException(429,"Model queue full",headers={"Retry-After":"2"})
    try:
        if not SCAN.acquire(timeout=15):
            raise HTTPException(503,"Model busy",headers={"Retry-After":"5"})
        try:
            yield
        finally:
            SCAN.release()
    finally:
        ADMISSION.release()


def reserve_space(folder,additional):
    if shutil.disk_usage(folder).free < get_settings().min_free_bytes+additional:
        raise HTTPException(507,"Insufficient free space")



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


def order_stages(stages):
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
        order_stages(stages)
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


@lru_cache(maxsize=128)
def totals(folder,where,params,metal):
    """One cold scan per model and non-temporal filter. Immutable UUID directories."""
    # Keep only unfiltered totals on disk. Immutable folders make restart reuse safe.
    cache=folder/f"totals-v1-{metal or 'mass'}.json"
    if where=="true" and cache.is_file():
        try:
            return json.loads(cache.read_text())
        except (ValueError, OSError):
            pass
    grade=metal or "NULL::DOUBLE"
    with engine(folder) as db:
        view(db,folder)
        result=db.execute(f"""
            SELECT stage,count(*),sum(v),count(*)-count(density),sum(v*density),
                   sum(v*density*{grade})
            FROM (SELECT dx*dy*dz AS v,* FROM blocks WHERE {where}) GROUP BY stage""",params).fetchall()


    if where=="true":
        temp=folder/(uuid.uuid4().hex+".tmp")
        try:
            temp.write_text(json.dumps(result,allow_nan=False))
            temp.replace(cache)
        except OSError:
            temp.unlink(missing_ok=True)
    return result


def candidate_parts(folder,info,f,included):
    offset=0
    for part in info.get("parts") or [info]:
        child=folder.parent/part["id"] if "parts" in info else folder
        if not (child/"blocks.parquet").is_file():
            raise HTTPException(409,"Missing partition")
        x,y,_,xx,yy,_=part["bounds"]
        outside=f.window and (xx<f.window[0] or x>f.window[1] or yy<f.window[2] or y>f.window[3])
        if not outside and (included is None or not included.isdisjoint(part["periods"])) and (
                f.rock is None or f.rock in part["rocks"]) and (
                not f.metal or f.cutoff<=part["maxima"][f.metal]):
            yield child,offset
        offset+=part["total"]


def query(folder,info,f):
    if f.metal and f.metal not in info["metals"]:
        raise ValueError("Grade not available")
    conditions=["true"]
    params=[]
    if f.rock is not None:
        conditions.append("lithology=?")
        params.append(f.rock)
    if f.metal and f.cutoff>0:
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
    count=missing=0
    vol=tonnes=weighted=0.
    matched=[]
    for child,offset in candidate_parts(folder,info,f,included):
        groups=[r for r in totals(child,base,values,f.metal) if included is None or r[0] in included]
        n,v,m,t,w=(sum(r[k] or 0 for r in groups) for k in range(1,6))
        if n:
            matched.append((child,offset,n))
            count+=n
            vol+=v
            missing+=m
            tonnes+=t
            weighted+=w

    def sample(db,path,limit,offset):
        sql=f"""SELECT * FROM read_parquet({quoted(path)}) WHERE {where}
                ORDER BY hash(rid,{offset+17}) LIMIT {limit}"""
        cur=db.execute(sql,params)
        fields=[d[0] for d in cur.description]
        return [dict(zip(fields,row)) for row in cur.fetchall()]

    rows=[]
    cumulative=0
    if matched:
        with engine(folder) as db:
            for child,offset,n in matched:
                # Cumulative allocation conserves the cap and weights unequal partitions by matches.
                cumulative+=n
                limit=cumulative*min(CAP,count)//count-len(rows)
                if not limit:
                    continue
                batch=sample(db,child/"pool.parquet",limit,offset) if n>limit else []
                if len(batch)<limit:
                    batch=sample(db,child/"blocks.parquet",limit,offset)
                if len(batch)!=limit:
                    raise HTTPException(409,"Partition changed; reimport the model")
                for row in batch:
                    row["rid"]+=offset
                rows.extend(batch)
    summary=dict(total=info["total"],blockCount=count,volumeM3=vol,missingDensity=missing,
                 tonnage=None if missing else tonnes,
                 averageGrade=weighted/tonnes if f.metal and tonnes and not missing else None,
                 gradeUnit="g/t" if f.metal=="au" else "%" if f.metal else None)
    return dict(summary=summary,selected=rows)


class Assembly(BaseModel):
    name: str = Field(min_length=1,max_length=255)
    ids: list[str] = Field(min_length=2,max_length=128)


def combine(parts):
    if any("parts" in p for p in parts):
        raise ValueError("Nested models are not supported")
    if len({p["id"] for p in parts})!=len(parts):
        raise ValueError("Duplicate partition")
    if len({bool(p["periods"]) for p in parts})>1:
        raise ValueError("Cannot mix scheduled and unscheduled partitions")
    stages=sorted({s for p in parts for s in p["periods"]})
    rocks=sorted({s for p in parts for s in p["rocks"]})
    if len(rocks)>4096 or len(stages)>4096:
        raise ValueError("Too many categories")
    order_stages(stages)
    boxes=[p["bounds"] for p in parts]
    for i,a in enumerate(boxes):
        for b in boxes[:i]:
            if all(min(a[k+3],b[k+3])>max(a[k],b[k]) for k in range(3)):
                raise ValueError("Overlapping partition bounds")
    bounds=[(min if k<3 else max)(b[k] for b in boxes) for k in range(6)]
    return dict(parts=parts,total=sum(p["total"] for p in parts),bounds=bounds,
                metals=[m for m in METALS if all(m in p["metals"] for p in parts)],
                maxima={m:max(p["maxima"][m] for p in parts) for m in METALS},
                rocks=rocks,periods=stages)


@router.post("/combine")
def assemble(body:Assembly,principal:dict=Depends(optional_principal)):
    with scan_slot():
        parts=[owned(key,principal)[1] for key in body.ids]
        try:
            info=combine(parts)
        except ValueError as exc:
            raise HTTPException(422,str(exc)) from exc
        folder=directory()/uuid.uuid4().hex
        info.update(name=body.name,id=folder.name)
        folder.mkdir()
        try:
            temp=folder/"draft.json"
            temp.write_text(json.dumps(dict(owner=principal["id"],info=info)))
            temp.rename(folder/"meta.json")
        except OSError as exc:
            shutil.rmtree(folder,ignore_errors=True)
            raise HTTPException(507,"Storage unavailable") from exc
        return info


@router.post("")
async def upload(request: Request, fmt: Literal["parquet","csv"], name:str="blocks", principal:dict=Depends(optional_principal)):
    if not INGEST.acquire(False):
        raise HTTPException(429,"Another import is running")
    folder=directory()/uuid.uuid4().hex
    try:
        folder.mkdir(parents=True)
        length=request.headers.get("content-length","")
        if length.isdigit() and int(length)>LIMIT:
            raise HTTPException(413,"16 GiB maximum")
        reserve_space(folder,int(length) if length.isdigit() else 0)
        size=0
        check_at=0
        with (folder/"upload").open("wb") as out:
            async for chunk in request.stream():
                size+=len(chunk)
                if size>LIMIT:
                    raise HTTPException(413,"16 GiB maximum")
                if size>=check_at:
                    reserve_space(folder,len(chunk))
                    check_at=size+16*1024**2
                if chunk:
                    await run_in_threadpool(out.write,chunk)
        reserve_space(folder,0)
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
            found.append(dict(id=data["id"],name=data.get("name","blocks"),total=data["total"],parts=len(data.get("parts",[]))))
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


# Wait asynchronously so a burst does not exhaust Starlette's shared thread pool.
PENDING=BoundedSemaphore(32)


@router.post("/{key}/query")
async def handle_selection(key:str,body:Selection,request:Request,
                           principal:dict=Depends(optional_principal)):
    if not PENDING.acquire(False):
        raise HTTPException(429,"Model queue full",headers={"Retry-After":"2"})
    try:
        loop=asyncio.get_running_loop()
        state=request.app.state
        if getattr(state,"scan_loop",None) is not loop:
            state.scan_loop=loop
            state.scan_slots=asyncio.Semaphore(1)
        slots=state.scan_slots
        try:
            await asyncio.wait_for(slots.acquire(),timeout=15)
        except asyncio.TimeoutError:
            raise HTTPException(503,"Model busy",headers={"Retry-After":"5"}) from None
        try:
            if await request.is_disconnected():
                raise HTTPException(499,"Request cancelled")
            return await run_in_threadpool(select,key,body,principal)
        finally:
            slots.release()
    finally:
        PENDING.release()


def select(key:str,body:Selection,principal:dict=Depends(optional_principal)):
    with scan_slot():
        folder,info=owned(key,principal)
        try:
            return query(folder,info,body)
        except (duckdb.Error,ValueError) as exc:
            raise HTTPException(422,"Invalid model selection") from exc


@router.delete("/{key}")
def remove(key:str,principal:dict=Depends(optional_principal)):
    with scan_slot():
        folder,_=owned(key,principal)
        for path in directory().glob("*/meta.json"):
            meta=json.loads(path.read_text())
            if any(part["id"]==key for part in meta["info"].get("parts",[])):
                raise HTTPException(409,"Remove combined model first")
        shutil.rmtree(folder)
        return {"deleted":True}
