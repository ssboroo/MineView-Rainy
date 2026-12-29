from __future__ import annotations

import csv
import io
import json
import zipfile
from pathlib import Path
from typing import Any

import ezdxf
from ezdxf import recover
import laspy
import numpy as np
import omf
import pandas as pd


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
    units = str(project.units or "").strip().lower()
    if units not in {"","m","meter","meters","metre","metres","ft","feet","foot"}:
        raise ValueError(f"Unsupported OMF length unit: {units}")
    scale = 0.3048 if units in {"ft","feet","foot"} else 1.
    surfaces = []
    points = []
    lines = []
    volumes = []
    for element in project.elements:
        geom = element.geometry
        name = element.name
        offset = np.asarray(project.origin,dtype=float)+np.asarray(geom.origin,dtype=float)
        if isinstance(element, omf.SurfaceElement):
            verts = (np.asarray(geom.vertices, dtype=float).reshape(-1, 3)+offset)*scale
            tris = np.asarray(geom.triangles, dtype=int).reshape(-1, 3)
            surfaces.append({"name": name, "vertices": verts.tolist(), "triangles": tris.tolist()})
        elif isinstance(element, omf.PointSetElement):
            verts = (np.asarray(geom.vertices, dtype=float).reshape(-1, 3)+offset)*scale
            points.append({"name": name, "vertices": verts.tolist()})
        elif isinstance(element, omf.LineSetElement):
            verts = (np.asarray(geom.vertices, dtype=float).reshape(-1, 3)+offset)*scale
            segs = np.asarray(geom.segments, dtype=int).reshape(-1, 2)
            lines.append({"name": name, "vertices": verts.tolist(), "segments": segs.tolist()})
        elif isinstance(element, omf.VolumeElement):
            axes = np.asarray([geom.axis_u,geom.axis_v,geom.axis_w],dtype=float)
            tensors = [np.asarray(t,dtype=float)*scale for t in (geom.tensor_u,geom.tensor_v,geom.tensor_w)]
            if not np.allclose(axes@axes.T,np.eye(3),atol=1e-6) or not np.isfinite(offset).all():
                raise ValueError("Invalid volume origin or axes")
            if any(not len(t) or not np.isfinite(t).all() or np.any(t<=0) for t in tensors):
                raise ValueError("Expected positive cell dimensions")
            volumes.append({"name":name,"kind":"volume","origin":(offset*scale).tolist(),
                            "axes":axes.tolist(),"widths":[t.tolist() for t in tensors],
                            "cellCount":int(geom.num_cells),
                            "volumeM3":float(np.prod([t.sum() for t in tensors]))})
    return {
        "format": "omf",
        "name": project.name,
        "surfaces": surfaces,
        "pointSets": points,
        "lineSets": lines,
        "volumes": volumes,
    }


COLUMN_ALIASES = {
    "x": ["x", "easting", "east", "xc", "xcentre", "xmorig"],
    "y": ["y", "northing", "north", "yc", "ycentre", "ymorig"],
    "z": ["z", "elevation", "elev", "rl", "zc", "zcentre", "zmorig"],
    "dx": ["dx", "xinc", "sizex"],
    "dy": ["dy", "yinc", "sizey"],
    "dz": ["dz", "zinc", "sizez"],
    "cu": ["cu", "copper"],
    "au": ["au", "gold"],
    "fe": ["fe", "iron"],
    "hole_id": ["hole_id", "hole", "holeid", "bhid", "dhid"],
    "from": ["from", "depth_from", "from_m"],
    "to": ["to", "depth_to", "to_m"],
    "depth": ["depth", "at"],
    "lithology": ["lithology", "lith", "rock"],
    "density": ["density", "sg"],
}


def _norm(name: str) -> str:
    return "".join(ch for ch in name.lower() if ch.isalnum() or ch == "_")


def detect_mapping(headers: list[str], override: dict[str, str] | None = None) -> dict[str, str]:
    mapping: dict[str, str] = {}
    normalized = {_norm(h): h for h in headers}
    for field, aliases in COLUMN_ALIASES.items():
        if override and field in override:
            mapping[field] = override[field]
            continue
        for alias in aliases:
            if _norm(alias) in normalized:
                mapping[field] = normalized[_norm(alias)]
                break
    return mapping


def _bbox_from_xyz(frame: pd.DataFrame) -> dict[str, float] | None:
    if frame.empty or not {"x", "y", "z"}.issubset(frame.columns):
        return None
    return {
        "min_x": float(frame["x"].min()),
        "max_x": float(frame["x"].max()),
        "min_y": float(frame["y"].min()),
        "max_y": float(frame["y"].max()),
        "min_z": float(frame["z"].min()),
        "max_z": float(frame["z"].max()),
    }


def _csv_report(text: str, mapping_override: dict[str, str] | None = None) -> dict[str, Any]:
    warnings: list[dict] = []
    errors: list[dict] = []
    reader = csv.DictReader(io.StringIO(text))
    headers = reader.fieldnames or []
    mapping = detect_mapping(list(headers), mapping_override)
    rows = []
    for i, row in enumerate(reader, start=2):
        parsed = dict(row)
        bad = False
        for axis in ("x", "y", "z"):
            col = mapping.get(axis)
            if not col:
                continue
            try:
                parsed[axis] = float(str(row.get(col, "")).replace(",", "."))
            except ValueError:
                errors.append({"row": i, "message": f"Invalid {axis}"})
                bad = True
        if not bad:
            rows.append(parsed)
        elif len(errors) > 50:
            break
    frame = pd.DataFrame(rows)
    kind = "unknown"
    if "hole_id" in mapping and "from" in mapping:
        kind = "assays"
    elif "hole_id" in mapping and "x" in mapping:
        kind = "collars"
    elif "dx" in mapping or "cu" in mapping:
        kind = "blocks"
    elif "x" in mapping:
        kind = "points"
    if kind == "unknown":
        errors.append({"row": 1, "message": "Could not detect coordinate or hole columns"})
    return {
        "format": "csv",
        "kind": kind,
        "rowCount": len(rows),
        "vertexCount": len(rows),
        "bbox": _bbox_from_xyz(frame) if not frame.empty and "x" in frame.columns else None,
        "crs": 32648,
        "mapping": mapping,
        "warnings": warnings,
        "errors": errors,
        "ok": not errors,
        "frame": frame,
    }


def _surpac_str_report(text: str) -> dict[str, Any]:
    strings = 0
    points = 0
    xs, ys, zs = [], [], []
    errors = []
    for i, line in enumerate(text.splitlines(), start=1):
        parts = [p.strip() for p in line.replace(",", " ").split() if p.strip()]
        nums = []
        for part in parts:
            try:
                nums.append(float(part))
            except ValueError:
                continue
        if len(nums) >= 4 and not (nums[0] == 0 and nums[1] == 0 and nums[2] == 0):
            points += 1
            ys.append(nums[1])
            xs.append(nums[2])
            zs.append(nums[3])
        elif len(nums) >= 3 and nums[0] == 0:
            strings += 1
        elif line.strip() and i > 1 and not nums:
            errors.append({"row": i, "message": "Unparsed Surpac record"})
    bbox = None
    if xs:
        bbox = {"min_x": min(xs), "max_x": max(xs), "min_y": min(ys), "max_y": max(ys), "min_z": min(zs), "max_z": max(zs)}
    return {
        "format": "str",
        "kind": "strings",
        "rowCount": points,
        "vertexCount": points,
        "stringCount": strings,
        "bbox": bbox,
        "crs": 32648,
        "mapping": {"northing": "y", "easting": "x", "elevation": "z"},
        "warnings": [],
        "errors": errors[:20],
        "ok": points > 0,
    }


def _surpac_dtm_report(text: str) -> dict[str, Any]:
    report = _surpac_str_report(text)
    report["format"] = "dtm"
    report["kind"] = "surface"
    return report


def _geojson_report(text: str) -> dict[str, Any]:
    data = json.loads(text)
    features = data.get("features") or []
    xs, ys = [], []
    for feature in features:
        geom = feature.get("geometry") or {}
        coords = geom.get("coordinates")
        def walk(node):
            if isinstance(node, (list, tuple)) and node and isinstance(node[0], (int, float)):
                xs.append(float(node[0]))
                ys.append(float(node[1]))
            elif isinstance(node, (list, tuple)):
                for child in node:
                    walk(child)
        walk(coords)
    bbox = None
    if xs:
        bbox = {"min_x": min(xs), "max_x": max(xs), "min_y": min(ys), "max_y": max(ys), "min_z": 0, "max_z": 0}
    crs = 4326
    if isinstance(data.get("crs"), dict):
        name = str(data["crs"].get("properties", {}).get("name", ""))
        if "32648" in name:
            crs = 32648
    return {
        "format": "geojson",
        "kind": "gis",
        "rowCount": len(features),
        "vertexCount": len(xs),
        "bbox": bbox,
        "crs": crs,
        "mapping": {"lon": "x", "lat": "y"},
        "warnings": [],
        "errors": [] if features else [{"row": 0, "message": "No features"}],
        "ok": bool(features),
        "geojson": data,
    }


def _mesh_report(fmt: str, vertex_count: int, bbox: dict | None, warnings: list | None = None) -> dict[str, Any]:
    return {
        "format": fmt,
        "kind": "mesh",
        "rowCount": vertex_count,
        "vertexCount": vertex_count,
        "bbox": bbox,
        "crs": None,
        "mapping": {},
        "warnings": warnings or [],
        "errors": [] if vertex_count else [{"row": 0, "message": "No vertices"}],
        "ok": vertex_count > 0,
    }


def validate_bytes(filename: str, data: bytes, mapping: dict[str, str] | None = None) -> dict[str, Any]:
    ext = Path(filename).suffix.lower().lstrip(".")
    if not data:
        return {"format": ext, "ok": False, "errors": [{"row": 0, "message": "Empty file"}], "warnings": [], "rowCount": 0}
    try:
        if ext in {"csv", "dat"}:
            return _csv_report(data.decode("utf-8", errors="replace"), mapping)
        if ext == "str":
            return _surpac_str_report(data.decode("utf-8", errors="replace"))
        if ext == "dtm":
            return _surpac_dtm_report(data.decode("utf-8", errors="replace"))
        if ext == "dxf":
            parsed = parse_dxf_bytes(data)
            verts = sum(len(layer.get("points") or []) + 2 * len(layer.get("lines") or []) for layer in parsed["layers"])
            return {
                "format": "dxf",
                "kind": "cad",
                "rowCount": parsed["layerCount"],
                "vertexCount": verts,
                "bbox": None,
                "crs": None,
                "mapping": {},
                "warnings": [],
                "errors": [],
                "ok": parsed["layerCount"] > 0,
                "layers": parsed["layers"],
            }
        if ext == "omf":
            parsed = parse_omf_bytes(data)
            verts = sum(len(s.get("vertices") or []) for s in parsed.get("surfaces") or [])
            return {
                "format": "omf",
                "kind": "omf",
                "rowCount": len(parsed["surfaces"])+len(parsed["pointSets"])+len(parsed["lineSets"])+sum(v["cellCount"] for v in parsed["volumes"]),
                "vertexCount": verts,
                "bbox": None,
                "crs": None,
                "mapping": {},
                "warnings": [],
                "errors": [],
                "ok": True,
                "project": parsed,
            }
        if ext in {"las", "laz"}:
            parsed = parse_las_bytes(data)
            b = parsed["bounds"]
            bbox = {"min_x": b["min"][0], "min_y": b["min"][1], "min_z": b["min"][2], "max_x": b["max"][0], "max_y": b["max"][1], "max_z": b["max"][2]}
            return {
                "format": ext,
                "kind": "points",
                "rowCount": parsed["pointCount"],
                "vertexCount": parsed["pointCount"],
                "bbox": bbox,
                "crs": None,
                "mapping": {"x": "x", "y": "y", "z": "z"},
                "warnings": [],
                "errors": [],
                "ok": parsed["pointCount"] > 0,
                "points": parsed["points"],
            }
        if ext in {"geojson", "json"}:
            text = data.decode("utf-8", errors="replace")
            parsed = json.loads(text)
            if parsed.get("type") == "FeatureCollection" or parsed.get("features"):
                return _geojson_report(text)
            return _mesh_report("json", len(parsed.get("vertices") or parsed.get("positions") or []), None)
        if ext in {"parquet", "geoparquet"}:
            frame = pd.read_parquet(io.BytesIO(data))
            mapping_found = detect_mapping(list(frame.columns), mapping)
            return {
                "format": "geoparquet" if ext == "geoparquet" else "parquet",
                "kind": "table",
                "rowCount": int(len(frame)),
                "vertexCount": int(len(frame)),
                "bbox": _bbox_from_xyz(frame.rename(columns={v: k for k, v in mapping_found.items() if v in frame.columns})) if mapping_found else None,
                "crs": 32648,
                "mapping": mapping_found,
                "warnings": [],
                "errors": [],
                "ok": len(frame) > 0,
                "frame": frame,
            }
        if ext == "obj":
            verts = sum(1 for line in data.decode("utf-8", errors="ignore").splitlines() if line.startswith("v "))
            return _mesh_report("obj", verts, None)
        if ext == "stl":
            text = data[:5].decode("ascii", errors="ignore")
            if text.lower().startswith("solid"):
                verts = data.decode("utf-8", errors="ignore").lower().count("vertex")
            else:
                verts = int.from_bytes(data[80:84], "little") * 3 if len(data) >= 84 else 0
            return _mesh_report("stl", verts, None)
        if ext in {"glb", "gltf"}:
            if ext == "glb" and data[:4] != b"glTF":
                return {"format": "glb", "ok": False, "errors": [{"row": 0, "message": "Invalid GLB header"}], "warnings": [], "rowCount": 0}
            return _mesh_report(ext, 1, None, warnings=["Mesh vertex count is resolved by the viewer"])
        return {"format": ext or "unknown", "ok": False, "errors": [{"row": 0, "message": f"Unsupported format {ext}"}], "warnings": [], "rowCount": 0}
    except Exception as exc:
        return {"format": ext, "ok": False, "errors": [{"row": 0, "message": str(exc)}], "warnings": [], "rowCount": 0}


def public_report(report: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in report.items() if k not in {"frame", "geojson", "layers", "project", "points"}}

