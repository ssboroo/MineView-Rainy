"""Local, read-only burst on the 100M wide fixture, not for live services."""
import asyncio
import collections
import time

import httpx


async def main():
    async with httpx.AsyncClient(base_url="http://127.0.0.1:8000",trust_env=False,timeout=60) as client:
        models=(await client.get("/api/v1/large-blocks")).json()
        model=next(m for m in models if m["name"]=="Basin100M-wide.parquet")
        path="/api/v1/large-blocks/"+model["id"]+"/query"
        async def read(i):
            phase=i%10+1
            r=await client.post(path,json=dict(metal="cu",stage=str(phase),mode="cumulative"))
            if r.status_code in (429,503):
                assert int(r.headers["retry-after"])>0
            else:
                r.raise_for_status()
                answer=r.json()
                assert answer["summary"]["tonnage"]==phase*3125000000
                assert len(answer["selected"])==8192
            return r.status_code

        start=time.monotonic()
        tasks=[asyncio.create_task(read(i)) for i in range(32)]
        await asyncio.sleep(.1)
        probe=time.monotonic()
        health=await client.get("/api/v1/ready")
        health.raise_for_status()
        latency=time.monotonic()-probe
        codes=collections.Counter(await asyncio.gather(*tasks))
        assert codes[200]>0
        assert await read(9)==200
        print("32 concurrent",dict(codes),"elapsed",round(time.monotonic()-start,3),
              "ready seconds",round(latency,3),"recovery OK")


if __name__=="__main__":
    asyncio.run(main())
