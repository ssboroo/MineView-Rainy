"""Offline synthetic fixture in normalized shard format. Use only in a NEW test directory."""
import json
import sys
import time
import uuid
from pathlib import Path

import duckdb
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

root = Path(sys.argv[1]).resolve() / "large-blocks"
root.mkdir(parents=True, exist_ok=False)
n = 1_000_000
base = np.arange(n, dtype=np.int64)
start = time.monotonic()
with duckdb.connect(config={"threads":2,"memory_limit":"768MB"}) as db:
    for tile in range(10):
        folder = root / uuid.uuid4().hex
        folder.mkdir()
        left = 600000 + tile*5000
        cols = dict(rid=base+1,x=left+(base%1000)*5,y=4768000+(base//1000)*5,
                    z=np.full(n,1150),dx=np.full(n,5),dy=np.full(n,5),dz=np.full(n,5),
                    density=np.full(n,2.5),cu=np.full(n,(tile+1)/10),
                    au=pa.nulls(n,pa.float64()),fe=pa.nulls(n,pa.float64()),
                    lithology=pa.repeat("ORE",n),stage=pa.repeat("1",n))
        path = folder/"blocks.parquet"
        with pq.ParquetWriter(path,pa.table(cols).schema,compression="zstd",
                              use_dictionary=["z","dx","dy","dz","density","cu","lithology","stage"],
                              column_encoding={k:"DELTA_BINARY_PACKED" for k in ("rid","x","y")}) as out:
            for bench in range(100):
                cols.update(rid=base+1+n*bench,z=np.full(n,1150-5*bench),
                            stage=pa.repeat(str(bench%10+1),n))
                out.write_table(pa.table(cols))
        assert pq.read_metadata(path).num_rows == 100_000_000
        db.read_parquet(str(path)).filter("hash(rid)%400=0").write_parquet(str(folder/"pool.parquet"))
        info=dict(name=f"Basin-{tile:02}",id=folder.name,total=100_000_000,
                  rocks=["ORE"],periods=[str(i) for i in range(1,11)],
                  bounds=[left-2.5,4767997.5,652.5,left+4997.5,4772997.5,1152.5],
                  metals=["cu"],maxima={"cu":(tile+1)/10,"au":0,"fe":0})
        (folder/"meta.json").write_text(json.dumps(dict(owner="guest",info=info)))
        print(tile,path.stat().st_size,round(time.monotonic()-start,1),flush=True)
