"""Format the studio's selected block rows without reading a sample table."""
import io
from typing import Annotated

import pyarrow as pa
import pyarrow.parquet as pq
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError
from starlette.concurrency import run_in_threadpool

router = APIRouter()
Positive = Annotated[float, Field(gt=0)]
Grade = Annotated[float, Field(ge=0)]
MAX_BYTES = 32 * 1024 * 1024


class SelectedBlock(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    rid: int = Field(gt=0, le=9223372036854775807)
    x: float
    y: float
    z: float
    dx: Positive
    dy: Positive
    dz: Positive
    density: Positive | None
    cu: Grade | None
    au: Grade | None
    fe: Grade | None
    stage: str | None = Field(default=None,max_length=32)
    lithology: str = Field(max_length=1024)


selection = TypeAdapter(Annotated[list[SelectedBlock], Field(max_length=100_000)])
schema = pa.schema([
    ("rid", pa.int64()),
    *((name, pa.float64()) for name in ("x", "y", "z", "dx", "dy", "dz", "density", "cu", "au", "fe")),
    ("lithology", pa.string()),
], metadata={"units": "xyz=m;dx/dy/dz=m;density=t/m3;cu/fe=percent;au=g/t"})


def encode_selection(data: bytes) -> bytes:
    try:
        rows = selection.validate_json(data)
    except ValidationError as exc:
        raise HTTPException(422, "Expected up to 100000 valid block records") from exc
    sink = io.BytesIO()
    output = schema.append(pa.field("stage",pa.string())) if any(r.stage is not None for r in rows) else schema
    with pq.ParquetWriter(sink, output, compression="zstd") as writer:
        for start in range(0, len(rows), 8192):
            batch = [row.model_dump() for row in rows[start:start+8192]]
            writer.write_table(pa.Table.from_pylist(batch, schema=output))
    return sink.getvalue()


@router.post("/api/v1/import/blocks/parquet")
async def export_selected_blocks(request: Request) -> Response:
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Selection exceeds 32 MiB")
        data.extend(chunk)
    content = await run_in_threadpool(encode_selection, bytes(data))
    return Response(content, media_type="application/vnd.apache.parquet",
                    headers={"Cache-Control": "no-store", "Content-Disposition": "attachment; filename=blocks.parquet"})
