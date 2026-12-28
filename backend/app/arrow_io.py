from __future__ import annotations

import gzip

import pyarrow as pa
import zstandard as zstd
from fastapi import Request, Response


ARROW_MIME = "application/vnd.apache.arrow.stream"


def table_to_ipc(table: pa.Table) -> bytes:
    sink = pa.BufferOutputStream()
    with pa.ipc.new_stream(sink, table.schema) as writer:
        writer.write_table(table)
    return sink.getvalue().to_pybytes()


def compressed_arrow_response(table: pa.Table, request: Request) -> Response:
    raw = table_to_ipc(table)
    accept = request.headers.get("accept-encoding", "")
    headers = {
        "X-Raw-Bytes": str(len(raw)),
        "X-Row-Count": str(table.num_rows),
        "Access-Control-Expose-Headers": "X-Raw-Bytes, X-Compressed-Bytes, X-Row-Count, Content-Encoding",
    }
    # Prefer gzip for browsers: fetch() decompresses gzip automatically.
    # Use zstd only when the client asks for zstd without gzip.
    if "zstd" in accept and "gzip" not in accept:
        payload = zstd.ZstdCompressor(level=3).compress(raw)
        headers["Content-Encoding"] = "zstd"
        headers["X-Compressed-Bytes"] = str(len(payload))
        return Response(content=payload, media_type=ARROW_MIME, headers=headers)
    payload = gzip.compress(raw)
    headers["Content-Encoding"] = "gzip"
    headers["X-Compressed-Bytes"] = str(len(payload))
    return Response(content=payload, media_type=ARROW_MIME, headers=headers)
