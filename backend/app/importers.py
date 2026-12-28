from __future__ import annotations

import io
from typing import Any

import ezdxf
from ezdxf import recover
import laspy
import numpy as np
import omf


def parse_las_bytes(data: bytes) -> dict[str, Any]:
    with laspy.open(io.BytesIO(data)) as reader:
        las = reader.read()
    x = np.asarray(las.x, dtype=float)
    y = np.asarray(las.y, dtype=float)
    z = np.asarray(las.z, dtype=float)
    intensity = np.asarray(getattr(las, "intensity", np.zeros(len(x))), dtype=float)
    count = int(len(x))
    step = max(1, count // 8000)
    points = [
        {"x": float(x[i]), "y": float(y[i]), "z": float(z[i]), "intensity": float(intensity[i])}
        for i in range(0, count, step)
    ]
    return {
        "format": "las",
        "pointCount": count,
        "returned": len(points),
        "bounds": {
            "min": [float(x.min()), float(y.min()), float(z.min())] if count else [0, 0, 0],
            "max": [float(x.max()), float(y.max()), float(z.max())] if count else [0, 0, 0],
        },
        "points": points,
    }


def _fallback_dxf(text: str) -> dict[str, Any]:
    lines = [line.strip() for line in text.splitlines()]
    layers: dict[str, dict[str, Any]] = {}
    i = 0
    while i < len(lines) - 1:
        if lines[i] != "0":
            i += 1
            continue
        kind = lines[i + 1]
        i += 2
        tags: dict[str, list[str]] = {}
        while i < len(lines) - 1 and lines[i] != "0":
            tags.setdefault(lines[i], []).append(lines[i + 1])
            i += 2
        layer = (tags.get("8") or ["0"])[0]
        bucket = layers.setdefault(layer, {"name": layer, "lines": [], "faces": [], "points": []})
        if kind == "LINE":
            bucket["lines"].append([
                [float(tags["10"][0]), float(tags["20"][0]), float((tags.get("30") or ["0"])[0])],
                [float(tags["11"][0]), float(tags["21"][0]), float((tags.get("31") or ["0"])[0])],
            ])
        elif kind in {"LWPOLYLINE", "POLYLINE"}:
            xs = [float(v) for v in tags.get("10", [])]
            ys = [float(v) for v in tags.get("20", [])]
            pts = [[x, y, 0.0] for x, y in zip(xs, ys)]
            for a, b in zip(pts, pts[1:]):
                bucket["lines"].append([a, b])
        elif kind == "POINT":
            bucket["points"].append([float(tags["10"][0]), float(tags["20"][0]), float((tags.get("30") or ["0"])[0])])
        elif kind == "3DFACE":
            bucket["faces"].append([
                [float(tags["10"][0]), float(tags["20"][0]), float((tags.get("30") or ["0"])[0])],
                [float(tags["11"][0]), float(tags["21"][0]), float((tags.get("31") or ["0"])[0])],
                [float(tags["12"][0]), float(tags["22"][0]), float((tags.get("32") or ["0"])[0])],
                [float(tags["13"][0]), float(tags["23"][0]), float((tags.get("33") or ["0"])[0])],
            ])
    return {"format": "dxf", "layers": list(layers.values()), "layerCount": len(layers)}


def parse_dxf_bytes(data: bytes) -> dict[str, Any]:
    text = data.decode("utf-8", errors="ignore")
    try:
        doc = ezdxf.read(io.StringIO(text))
    except Exception:
        try:
            doc, _auditor = recover.read(io.BytesIO(data))
        except Exception:
            return _fallback_dxf(text)
    layers: dict[str, dict[str, Any]] = {}
    for entity in doc.modelspace():
        layer = entity.dxf.layer if entity.dxf.hasattr("layer") else "0"
        bucket = layers.setdefault(layer, {"name": layer, "lines": [], "faces": [], "points": []})
        kind = entity.dxftype()
        if kind == "LINE":
            bucket["lines"].append([list(entity.dxf.start), list(entity.dxf.end)])
        elif kind in {"LWPOLYLINE", "POLYLINE"}:
            pts = [list(p)[:3] if len(p) >= 3 else [p[0], p[1], 0] for p in entity.get_points()] if kind == "LWPOLYLINE" else [list(v.dxf.location) for v in entity.vertices]
            for a, b in zip(pts, pts[1:]):
                bucket["lines"].append([a, b])
        elif kind == "POINT":
            bucket["points"].append(list(entity.dxf.location))
        elif kind == "3DFACE":
            bucket["faces"].append([list(entity.dxf.vtx0), list(entity.dxf.vtx1), list(entity.dxf.vtx2), list(entity.dxf.vtx3)])
        elif kind == "MESH":
            try:
                verts = [list(v) for v in entity.vertices]
                for face in entity.faces:
                    if len(face) >= 3:
                        bucket["faces"].append([verts[face[0]], verts[face[1]], verts[face[2]]])
            except Exception:
                continue
    return {"format": "dxf", "layers": list(layers.values()), "layerCount": len(layers)}


def parse_omf_bytes(data: bytes) -> dict[str, Any]:
    reader = omf.OMFReader(io.BytesIO(data))
    project = reader.get_project()
    surfaces = []
    points = []
    lines = []
    volumes = []
    for element in project.elements:
        geom = element.geometry
        name = element.name
        if isinstance(element, omf.SurfaceElement):
            verts = np.asarray(geom.vertices, dtype=float).reshape(-1, 3)
            tris = np.asarray(geom.triangles, dtype=int).reshape(-1, 3)
            surfaces.append({"name": name, "vertices": verts.tolist(), "triangles": tris.tolist()})
        elif isinstance(element, omf.PointSetElement):
            verts = np.asarray(geom.vertices, dtype=float).reshape(-1, 3)
            points.append({"name": name, "vertices": verts.tolist()})
        elif isinstance(element, omf.LineSetElement):
            verts = np.asarray(geom.vertices, dtype=float).reshape(-1, 3)
            segs = np.asarray(geom.segments, dtype=int).reshape(-1, 2)
            lines.append({"name": name, "vertices": verts.tolist(), "segments": segs.tolist()})
        elif isinstance(element, omf.VolumeElement):
            volumes.append({"name": name, "kind": "volume"})
    return {
        "format": "omf",
        "name": project.name,
        "surfaces": surfaces,
        "pointSets": points,
        "lineSets": lines,
        "volumes": volumes,
    }
