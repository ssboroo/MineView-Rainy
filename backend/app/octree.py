from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq


@dataclass
class OctreeNode:
    id: str
    level: int
    bounds: tuple[float, float, float, float, float, float]
    indices: list[int] = field(default_factory=list)
    children: list[str] = field(default_factory=list)
    lod: int = 0
    geometric_error: float = 0.0
    parquet_path: str | None = None

    def to_dict(self) -> dict:
        xmin, ymin, zmin, xmax, ymax, zmax = self.bounds
        return {
            "id": self.id,
            "level": self.level,
            "lod": self.lod,
            "geometricError": self.geometric_error,
            "bounds": {
                "min": [xmin, ymin, zmin],
                "max": [xmax, ymax, zmax],
                "min_x": xmin,
                "min_y": ymin,
                "min_z": zmin,
                "max_x": xmax,
                "max_y": ymax,
                "max_z": zmax,
            },
            "count": len(self.indices),
            "children": self.children,
            "tile": self.parquet_path,
        }


def _bounds(points: np.ndarray) -> tuple[float, float, float, float, float, float]:
    mins = points.min(axis=0)
    maxs = points.max(axis=0)
    pad = 1e-6
    return (
        float(mins[0] - pad),
        float(mins[1] - pad),
        float(mins[2] - pad),
        float(maxs[0] + pad),
        float(maxs[1] + pad),
        float(maxs[2] + pad),
    )


def _diag(bounds: tuple[float, float, float, float, float, float]) -> float:
    xmin, ymin, zmin, xmax, ymax, zmax = bounds
    return float(np.sqrt((xmax - xmin) ** 2 + (ymax - ymin) ** 2 + (zmax - zmin) ** 2))


def _lod_for_level(level: int, max_depth: int) -> int:
    if max_depth <= 0:
        return 3
    ratio = level / max_depth
    if ratio < 0.25:
        return 0
    if ratio < 0.5:
        return 1
    if ratio < 0.75:
        return 2
    return 3


def build_octree(points: np.ndarray, max_depth: int = 4, max_leaf: int = 800) -> dict[str, OctreeNode]:
    nodes: dict[str, OctreeNode] = {}

    def split(indices: np.ndarray, bounds: tuple[float, float, float, float, float, float], level: int, node_id: str) -> None:
        node = OctreeNode(
            id=node_id,
            level=level,
            bounds=bounds,
            indices=indices.tolist(),
            lod=_lod_for_level(level, max_depth),
            geometric_error=_diag(bounds) / max(1, 2 ** level),
        )
        nodes[node_id] = node
        if level >= max_depth or len(indices) <= max_leaf:
            return
        xmin, ymin, zmin, xmax, ymax, zmax = bounds
        cx, cy, cz = (xmin + xmax) / 2, (ymin + ymax) / 2, (zmin + zmax) / 2
        pts = points[indices]
        masks = [
            (pts[:, 0] <= cx) & (pts[:, 1] <= cy) & (pts[:, 2] <= cz),
            (pts[:, 0] > cx) & (pts[:, 1] <= cy) & (pts[:, 2] <= cz),
            (pts[:, 0] <= cx) & (pts[:, 1] > cy) & (pts[:, 2] <= cz),
            (pts[:, 0] > cx) & (pts[:, 1] > cy) & (pts[:, 2] <= cz),
            (pts[:, 0] <= cx) & (pts[:, 1] <= cy) & (pts[:, 2] > cz),
            (pts[:, 0] > cx) & (pts[:, 1] <= cy) & (pts[:, 2] > cz),
            (pts[:, 0] <= cx) & (pts[:, 1] > cy) & (pts[:, 2] > cz),
            (pts[:, 0] > cx) & (pts[:, 1] > cy) & (pts[:, 2] > cz),
        ]
        child_bounds = [
            (xmin, ymin, zmin, cx, cy, cz),
            (cx, ymin, zmin, xmax, cy, cz),
            (xmin, cy, zmin, cx, ymax, cz),
            (cx, cy, zmin, xmax, ymax, cz),
            (xmin, ymin, cz, cx, cy, zmax),
            (cx, ymin, cz, xmax, cy, zmax),
            (xmin, cy, cz, cx, ymax, zmax),
            (cx, cy, cz, xmax, ymax, zmax),
        ]
        for i, mask in enumerate(masks):
            child_idx = indices[mask]
            if len(child_idx) == 0:
                continue
            child_id = f"{node_id}/{i}"
            node.children.append(child_id)
            split(child_idx, child_bounds[i], level + 1, child_id)

    if len(points) == 0:
        nodes["r"] = OctreeNode(id="r", level=0, bounds=(0, 0, 0, 1, 1, 1), lod=0, geometric_error=1.0)
        return nodes
    split(np.arange(len(points)), _bounds(points), 0, "r")
    return nodes


def lod_indices(indices: Iterable[int], lod: str | int) -> list[int]:
    values = list(indices)
    if lod in {"coarse", 0, "0"}:
        return values[::8] or values[:1]
    if lod in {"medium", 1, "1"}:
        return values[::3] or values[:1]
    if lod in {2, "2"}:
        return values[::2] or values[:1]
    return values


def sanitize_node_id(node_id: str) -> str:
    return node_id.replace("/", "_")


class OctreeTileStore:
    """Parquet-backed octree tiles with a JSON manifest."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def dataset_dir(self, dataset_id: str) -> Path:
        path = self.root / dataset_id
        path.mkdir(parents=True, exist_ok=True)
        return path

    def persist(self, dataset_id: str, nodes: dict[str, OctreeNode], frame: pd.DataFrame) -> dict:
        folder = self.dataset_dir(dataset_id)
        records = frame.reset_index(drop=True)
        for node in nodes.values():
            tile = records.iloc[node.indices] if node.indices else records.iloc[0:0]
            rel = f"{sanitize_node_id(node.id)}.parquet"
            pq.write_table(pa.Table.from_pandas(tile, preserve_index=False), folder / rel)
            node.parquet_path = rel
        manifest = {
            "datasetId": dataset_id,
            "root": "r",
            "totalBlocks": int(len(records)),
            "lodLevels": [0, 1, 2, 3],
            "nodeCount": len(nodes),
            "nodes": [n.to_dict() for n in nodes.values()],
        }
        (folder / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        duck = folder / "tiles.duckdb"
        try:
            import duckdb

            con = duckdb.connect(str(duck))
            con.execute("CREATE TABLE IF NOT EXISTS manifest AS SELECT * FROM read_json_auto(?)", [str(folder / "manifest.json")])
            con.close()
        except Exception:
            pass
        return manifest

    def load_manifest(self, dataset_id: str) -> dict | None:
        path = self.dataset_dir(dataset_id) / "manifest.json"
        if not path.exists():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    def load_tile(
        self,
        dataset_id: str,
        node_id: str,
        lod: int | str | None = None,
        max_points: int | None = None,
        cutoff: float | None = None,
        grade_field: str = "cu",
    ) -> pa.Table:
        folder = self.dataset_dir(dataset_id)
        path = folder / f"{sanitize_node_id(node_id)}.parquet"
        if not path.exists():
            raise KeyError(node_id)
        table = pq.read_table(path)
        frame = table.to_pandas()
        if cutoff is not None and grade_field in frame.columns:
            frame = frame[frame[grade_field] >= float(cutoff)]
        if lod is not None:
            keep = lod_indices(range(len(frame)), lod)
            frame = frame.iloc[keep] if len(frame) else frame
        if max_points is not None and len(frame) > max_points:
            step = max(1, len(frame) // int(max_points))
            frame = frame.iloc[::step].head(int(max_points))
        return pa.Table.from_pandas(frame.reset_index(drop=True), preserve_index=False)


def bbox_sql(min_x=None, max_x=None, min_y=None, max_y=None, min_z=None, max_z=None) -> str:
    clauses = ["1=1"]
    if min_x is not None:
        clauses.append(f"x >= {float(min_x)}")
    if max_x is not None:
        clauses.append(f"x <= {float(max_x)}")
    if min_y is not None:
        clauses.append(f"y >= {float(min_y)}")
    if max_y is not None:
        clauses.append(f"y <= {float(max_y)}")
    if min_z is not None:
        clauses.append(f"z >= {float(min_z)}")
    if max_z is not None:
        clauses.append(f"z <= {float(max_z)}")
    return " AND ".join(clauses)
