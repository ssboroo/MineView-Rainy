"""Run on the isolated native fixture produced by generate-billion.py."""
import os
import resource
import sys
import time
from pathlib import Path

root = Path(sys.argv[1]).resolve()
os.environ["LOCAL_DATA_DIR"]=str(root)
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"backend"))
from app.large_blocks import Assembly, Selection, assemble, models, select, totals

owner={"id":"guest"}
parts=sorted([p for p in models(owner) if p["name"].startswith("Basin-")], key=lambda p:p["name"])
assert len(parts)==10
dataset=assemble(Assembly(name="Basin 1B",ids=[p["id"] for p in parts]),owner)
assert dataset["total"]==1_000_000_000
key=dataset["id"]
for attempt in range(2):
    totals.cache_clear()
    start=time.monotonic()
    r=select(key,Selection(metal="cu"),owner)
    print("all",attempt,time.monotonic()-start,r["summary"],flush=True)
    assert r["summary"]["blockCount"]==1_000_000_000
    assert r["summary"]["tonnage"]==312_500_000_000
    assert abs(r["summary"]["averageGrade"]-.55)<1e-7
    assert len(set(b["rid"] for b in r["selected"]))==8192
    assert len(set(b["cu"] for b in r["selected"]))==10
for i in (1,2,5,9,10):
    r=select(key,Selection(metal="cu",mode="cumulative",stage=str(i)),owner)
    assert r["summary"]["blockCount"]==i*100_000_000
    assert r["summary"]["tonnage"]==i*31_250_000_000
r=select(key,Selection(metal="cu",window=[600000,600005,4768000,4768005]),owner)
assert r["summary"]["blockCount"]==len(r["selected"])==400
print("1B PASS; peak RSS KiB",resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,flush=True)
