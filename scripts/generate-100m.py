"""Create a deterministic 100M fixture. Set WIDE=1 for uncompressed mixed-grade input."""
import os
from pathlib import Path

import duckdb

wide = os.getenv("WIDE") == "1"
target = Path("Basin100M-wide.parquet" if wide else "Basin100M.parquet")
if target.exists():
    raise SystemExit(f"{target} already exists")
grade = "(hash(i)%10000)::DOUBLE/10000" if wide else "(i%100)::DOUBLE/100"
with duckdb.connect(config={"threads": 2, "memory_limit": "768MB"}) as db:
    db.execute(f"""
        COPY (SELECT (652000+i%1000*5)::INTEGER AS x,
                     (4768000+i//1000%1000*5)::INTEGER AS y,
                     (1150-i//1000000*5)::INTEGER AS z,
                     5 dx, 5 dy, 5 dz, {grade} cu, 2.5 density,
                     CASE WHEN i%2=0 THEN 'ORE' ELSE 'WST' END lithology,
                     (i%10+1)::INT stage
              FROM range(100000000) t(i))
        TO '{target}' (FORMAT parquet, COMPRESSION {'uncompressed' if wide else 'ZSTD'}, ROW_GROUP_SIZE 65536)
    """)
    assert db.execute(f"SELECT count(*) FROM '{target}'").fetchone()[0] == 100_000_000
print(target.resolve())
