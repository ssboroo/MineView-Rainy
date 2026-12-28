from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable

import numpy as np


@dataclass
class OctreeNode:
    id: str
    level: int
    bounds: tuple[float, float, float, float, float, float]
    indices: list[int] = field(default_factory=list)
    children: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        xmin, ymin, zmin, xmax, ymax, zmax = self.bounds
        return {
            "id": self.id,
            "level": self.level,
            "bounds": {
                "min": [xmin, ymin, zmin],
                "max": [xmax, ymax, zmax],
            },
            "count": len(self.indices),
            "children": self.children,
            "lod": "full" if self.level >= 3 else "medium" if self.level >= 1 else "coarse",
        }


def _bounds(points: np.ndarray) -> tuple[float, float, float, float, float, float]:
    mins = points.min(axis=0)
    maxs = points.max(axis=0)
    return (float(mins[0]), float(mins[1]), float(mins[2]), float(maxs[0]), float(maxs[1]), float(maxs[2]))


def build_octree(points: np.ndarray, max_depth: int = 4, max_leaf: int = 800) -> dict[str, OctreeNode]:
    nodes: dict[str, OctreeNode] = {}

    def split(indices: np.ndarray, bounds: tuple[float, float, float, float, float, float], level: int, node_id: str) -> None:
        node = OctreeNode(id=node_id, level=level, bounds=bounds, indices=indices.tolist())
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
        nodes["r"] = OctreeNode(id="r", level=0, bounds=(0, 0, 0, 1, 1, 1))
        return nodes
    split(np.arange(len(points)), _bounds(points), 0, "r")
    return nodes


def lod_indices(indices: Iterable[int], lod: str) -> list[int]:
    values = list(indices)
    if lod == "coarse":
        return values[::8] or values[:1]
    if lod == "medium":
        return values[::3] or values[:1]
    return values
