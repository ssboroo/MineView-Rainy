from __future__ import annotations

import os
import threading
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd
import pyarrow as pa

from .config import get_settings
from .octree import OctreeNode, OctreeTileStore, bbox_sql, build_octree, lod_indices


class AnalyticsEngine:
    def __init__(self) -> None:
        data_dir = Path(get_settings().local_data_dir)
        data_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = Path(os.environ.get("MINEVIEW_DUCKDB", str(data_dir / "analytics.duckdb")))
        self.con = duckdb.connect(str(self.db_path), config={"threads": 1})
        self.lock = threading.Lock()
        self.spatial = False
        try:
            self.con.execute("INSTALL spatial; LOAD spatial;")
            self.spatial = True
        except Exception:
            self.spatial = False
        self.octrees: dict[str, dict[str, OctreeNode]] = {}
        self.tiles = OctreeTileStore(Path(get_settings().local_data_dir) / "octree")
        self.extra_tables: dict[str, str] = {}
        self._ensure_sample()

    def _ensure_sample(self) -> None:
        tables = {row[0] for row in self.con.execute("SHOW TABLES").fetchall()}
        rebuild = "blocks_openpit" not in tables
        if not rebuild:
            cols = {row[0] for row in self.con.execute("DESCRIBE blocks_openpit").fetchall()}
            rebuild = "fe" not in cols or "mined_period" not in cols or "rid" not in cols
        if rebuild:
            self._write_table("blocks_openpit", self._sample_blocks())
        point_cols = set()
        if "points_openpit" in tables:
            point_cols = {row[0] for row in self.con.execute("DESCRIBE points_openpit").fetchall()}
        if "points_openpit" not in tables or "rid" not in point_cols:
            self._write_table("points_openpit", self._sample_points())
        drill_cols = set()
        if "drill_openpit" in tables:
            drill_cols = {row[0] for row in self.con.execute("DESCRIBE drill_openpit").fetchall()}
        if "drill_openpit" not in tables or "rid" not in drill_cols:
            self._write_table("drill_openpit", self._sample_drill())
        tables = {row[0] for row in self.con.execute("SHOW TABLES").fetchall()}
        if "collars_openpit" not in tables:
            self._write_table("collars_openpit", self._sample_collars())
        if "assays_openpit" not in tables:
            self._write_table("assays_openpit", self._sample_assays())
        if "surveys_openpit" not in tables:
            self._write_table("surveys_openpit", self._sample_surveys())
        for dataset_id, table in (
            ("openpit-blocks", "blocks_openpit"),
            ("openpit-points", "points_openpit"),
        ):
            frame = self.con.execute(f"SELECT * FROM {table} ORDER BY rid").df()
            self.octrees[dataset_id] = build_octree(frame[["x", "y", "z"]].to_numpy())
            self.tiles.persist(dataset_id, self.octrees[dataset_id], frame)

    def _write_table(self, name: str, frame: pd.DataFrame) -> None:
        parquet = Path(get_settings().local_data_dir) / f"{name}.parquet"
        frame = frame.reset_index(drop=True)
        frame.insert(0, "rid", frame.index.astype(int))
        frame.to_parquet(parquet, index=False)
        self.con.execute(f"CREATE OR REPLACE TABLE {name} AS SELECT * FROM read_parquet('{parquet.as_posix()}')")

    def _sample_blocks(self) -> pd.DataFrame:
        rng = np.random.default_rng(7)
        rows = []
        origin = np.array([452000.0, 5312000.0, 1180.0])
        for z in np.arange(1130, 1230, 8):
            for y in np.arange(5311880, 5312120, 10):
                for x in np.arange(451880, 452120, 10):
                    dx = (x - origin[0]) / 70
                    dy = (y - origin[1]) / 55
                    dz = (z - 1180) / 40
                    body = np.exp(-(dx * dx + dy * dy + dz * dz))
                    cu = 0.12 + body * 1.45 + rng.normal(0, 0.03)
                    if cu < 0.18:
                        continue
                    fe = 8.0 + body * 22.0 + rng.normal(0, 0.4)
                    if z >= 1216:
                        mined = "2024 Q3"
                    elif z >= 1200:
                        mined = "2025 Q1"
                    elif z >= 1184:
                        mined = "2025 Q4"
                    elif z >= 1168:
                        mined = "2026 Q2"
                    else:
                        mined = "remaining"
                    rows.append(
                        {
                            "x": float(x),
                            "y": float(y),
                            "z": float(z),
                            "dx": 10.0,
                            "dy": 10.0,
                            "dz": 8.0,
                            "cu": float(max(cu, 0.0)),
                            "au": float(max(cu * 1.15, 0.0)),
                            "fe": float(max(fe, 0.0)),
                            "density": 2.72,
                            "lithology": "ORE" if cu > 0.45 else "WST",
                            "mined_period": mined,
                            "bench": int(z // 12 * 12),
                        }
                    )
        return pd.DataFrame(rows)

    def _sample_points(self) -> pd.DataFrame:
        rng = np.random.default_rng(11)
        n = 12000
        x = 452000 + rng.normal(0, 70, n)
        y = 5312000 + rng.normal(0, 60, n)
        z = 1200 + rng.normal(0, 25, n)
        intensity = rng.uniform(0.1, 1.0, n)
        cu = np.clip(0.2 + np.exp(-((x - 452000) ** 2 + (y - 5312000) ** 2) / 8000) * 1.2, 0, 2)
        return pd.DataFrame({"x": x, "y": y, "z": z, "intensity": intensity, "cu": cu})

    def _sample_drill(self) -> pd.DataFrame:
        rows = []
        for i, x in enumerate(range(451920, 452090, 40)):
            for j, y in enumerate(range(5311920, 5312090, 40)):
                hole = f"CU-{i}{j}"
                for depth in range(0, 140, 5):
                    z = 1280 - depth
                    cu = 0.15 + 0.9 * np.exp(-(((x - 452000) / 70) ** 2 + ((y - 5312000) / 55) ** 2 + ((z - 1180) / 40) ** 2))
                    rows.append(
                        {
                            "hole_id": hole,
                            "x": float(x),
                            "y": float(y),
                            "z": float(z),
                            "depth": float(depth),
                            "cu": float(cu),
                            "lithology": "ORE" if cu > 0.45 else "GRD",
                        }
                    )
        return pd.DataFrame(rows)

    def _sample_collars(self) -> pd.DataFrame:
        rows = []
        for i, x in enumerate(range(451920, 452090, 40)):
            for j, y in enumerate(range(5311920, 5312090, 40)):
                rows.append({"hole_id": f"CU-{i}{j}", "x": float(x), "y": float(y), "z": 1280.0, "depth": 140.0})
        return pd.DataFrame(rows)

    def _sample_surveys(self) -> pd.DataFrame:
        rows = []
        for hole in self._sample_collars()["hole_id"]:
            rows.append({"hole_id": hole, "depth": 0.0, "azimuth": 20.0, "dip": -75.0})
            rows.append({"hole_id": hole, "depth": 140.0, "azimuth": 20.0, "dip": -75.0})
        return pd.DataFrame(rows)

    def _sample_assays(self) -> pd.DataFrame:
        drill = self._sample_drill()
        rows = []
        for hole, group in drill.groupby("hole_id"):
            group = group.sort_values("depth")
            prev = 0.0
            for rec in group.itertuples(index=False):
                rows.append(
                    {
                        "hole_id": hole,
                        "from": prev,
                        "to": float(rec.depth) + 5.0,
                        "cu": float(rec.cu),
                        "au": float(rec.cu) * 1.15,
                        "lithology": rec.lithology,
                        "x": float(rec.x),
                        "y": float(rec.y),
                        "z": float(rec.z),
                    }
                )
                prev = float(rec.depth) if rec.depth else prev + 5
        return pd.DataFrame(rows)

    def table_for(self, dataset_id: str) -> str:
        mapping = {
            "openpit-blocks": "blocks_openpit",
            "openpit-points": "points_openpit",
            "openpit-drill": "drill_openpit",
            **self.extra_tables,
        }
        if dataset_id not in mapping:
            raise KeyError(dataset_id)
        return mapping[dataset_id]

    def blocks_frame(self) -> pd.DataFrame:
        with self.lock:
            return self.con.execute("SELECT * FROM blocks_openpit").df()

    def collars_frame(self) -> pd.DataFrame:
        with self.lock:
            return self.con.execute("SELECT * FROM collars_openpit").df()

    def assays_frame(self) -> pd.DataFrame:
        with self.lock:
            return self.con.execute("SELECT * FROM assays_openpit").df()

    def register_imported(self, dataset_id: str, frame: pd.DataFrame, kind: str = "blocks") -> str:
        table = "ds_" + "".join(ch if ch.isalnum() else "_" for ch in dataset_id)
        work = frame.copy()
        rename = {}
        for col in work.columns:
            low = str(col).lower()
            if low in {"x", "easting", "xc", "xcentre"}:
                rename[col] = "x"
            elif low in {"y", "northing", "yc", "ycentre"}:
                rename[col] = "y"
            elif low in {"z", "elevation", "zc", "zcentre", "rl"}:
                rename[col] = "z"
        work = work.rename(columns=rename)
        work = work.loc[:, ~work.columns.duplicated(keep="last")]
        for axis in ("x", "y", "z"):
            if axis in work.columns:
                work[axis] = pd.to_numeric(work[axis], errors="coerce")
        work = work.dropna(subset=["x", "y", "z"])
        for axis in ("x", "y", "z"):
            if axis not in work.columns:
                work[axis] = 0.0
        if "cu" not in work.columns:
            work["cu"] = 0.0
        self._write_table(table, work)
        self.extra_tables[dataset_id] = table
        coords = self.con.execute(f"SELECT * FROM {table} ORDER BY rid").df()
        self.octrees[dataset_id] = build_octree(coords[["x", "y", "z"]].to_numpy())
        self.tiles.persist(dataset_id, self.octrees[dataset_id], coords)
        return table

    def octree_manifest(self, dataset_id: str) -> dict:
        if dataset_id not in self.octrees:
            raise KeyError(dataset_id)
        manifest = self.tiles.load_manifest(dataset_id)
        if manifest:
            return manifest
        nodes = self.octrees[dataset_id]
        return {
            "datasetId": dataset_id,
            "root": "r",
            "totalBlocks": sum(len(n.indices) for n in nodes.values() if not n.children),
            "lodLevels": [0, 1, 2, 3],
            "nodes": [n.to_dict() for n in nodes.values()],
        }

    def octree_tile(self, dataset_id: str, node_id: str, lod=None, max_points=None, cutoff=None, grade_field: str = "cu") -> pa.Table:
        if dataset_id not in self.octrees:
            raise KeyError(dataset_id)
        try:
            return self.tiles.load_tile(dataset_id, node_id, lod=lod, max_points=max_points, cutoff=cutoff, grade_field=grade_field)
        except KeyError:
            return self.node_table(dataset_id, node_id, str(lod or "full"))

    def list_blocks(
        self,
        dataset_id: str,
        min_x=None,
        max_x=None,
        min_y=None,
        max_y=None,
        min_z=None,
        max_z=None,
        limit: int = 500,
        offset: int = 0,
        cursor: int | None = None,
    ) -> dict:
        table = self.table_for(dataset_id)
        where = bbox_sql(min_x, max_x, min_y, max_y, min_z, max_z)
        if cursor is not None:
            where += f" AND rid > {int(cursor)}"
        limit = max(1, min(int(limit), 5000))
        offset = max(0, int(offset))
        sql = f"SELECT * FROM {table} WHERE {where} ORDER BY rid LIMIT {limit} OFFSET {0 if cursor is not None else offset}"
        count_sql = f"SELECT COUNT(*) FROM {table} WHERE {bbox_sql(min_x, max_x, min_y, max_y, min_z, max_z)}"
        with self.lock:
            frame = self.con.execute(sql).df()
            total = int(self.con.execute(count_sql).fetchone()[0])
        rows = frame.to_dict(orient="records")
        next_cursor = int(rows[-1]["rid"]) if rows and "rid" in rows[-1] else None
        return {
            "datasetId": dataset_id,
            "total": total,
            "limit": limit,
            "offset": offset,
            "cursor": cursor,
            "nextCursor": next_cursor,
            "items": rows,
            "pruning": "duckdb-bbox",
        }

    def query(self, dataset_id: str, payload: dict) -> dict:
        with self.lock:
            return self._query(dataset_id, payload)

    def _query(self, dataset_id: str, payload: dict) -> dict:
        table = self.table_for(dataset_id)
        cutoff = float(payload.get("cutoff", 0.0))
        grade_field = payload.get("gradeField", "cu")
        bbox = payload.get("bbox")
        zmin = payload.get("zMin")
        zmax = payload.get("zMax")
        lithology = payload.get("lithology")
        clauses = ["1=1"]
        if grade_field in {"cu", "au", "fe"} and table != "points_openpit":
            clauses.append(f"{grade_field} >= {cutoff}")
        for extra, field in (("cuMin", "cu"), ("auMin", "au"), ("feMin", "fe")):
            if payload.get(extra) is not None and table == "blocks_openpit":
                clauses.append(f"{field} >= {float(payload[extra])}")
        stage = payload.get("stage")
        if stage and table == "blocks_openpit" and stage != "2026 Q2":
            order = ["2024 Q1", "2024 Q3", "2025 Q1", "2025 Q4", "2026 Q2"]
            if stage in order:
                mined_before = order[: order.index(stage) + 1]
                allowed = ",".join(f"'{s}'" for s in mined_before)
                # At a stage, show remaining plus blocks mined after this stage.
                clauses.append(f"(mined_period = 'remaining' OR mined_period NOT IN ({allowed}) OR mined_period = '{stage}')")
        elif table == "points_openpit":
            clauses.append(f"cu >= {cutoff}")
        if bbox and len(bbox) == 6:
            xmin, ymin, z0, xmax, ymax, z1 = bbox
            clauses.append(f"x BETWEEN {xmin} AND {xmax} AND y BETWEEN {ymin} AND {ymax} AND z BETWEEN {z0} AND {z1}")
        if zmin is not None:
            clauses.append(f"z >= {float(zmin)}")
        if zmax is not None:
            clauses.append(f"z <= {float(zmax)}")
        if lithology and table != "points_openpit":
            clauses.append(f"lithology = '{lithology}'")
        polygon = payload.get("polygon")
        if polygon and table == "blocks_openpit":
            clauses.append(self._polygon_clause(polygon))
        where = " AND ".join(clauses)
        if table == "blocks_openpit":
            sql = f"""
            SELECT
              COUNT(*) AS block_count,
              SUM(dx * dy * dz) AS volume,
              SUM(dx * dy * dz * density) AS tonnage,
              SUM(cu * dx * dy * dz * density) / NULLIF(SUM(dx * dy * dz * density), 0) AS avg_cu,
              SUM(au * dx * dy * dz * density) / NULLIF(SUM(dx * dy * dz * density), 0) AS avg_au,
              SUM(fe * dx * dy * dz * density) / NULLIF(SUM(dx * dy * dz * density), 0) AS avg_fe
            FROM {table}
            WHERE {where}
            """
            row = self.con.execute(sql).fetchone()
            if not row:
                row = (0, 0, 0, 0, 0, 0)
            curve = self._grade_tonnage(dataset_id, grade_field if grade_field in {"cu", "au", "fe"} else "cu")
            lith = self.con.execute(
                f"SELECT lithology, COUNT(*) AS n, SUM(dx*dy*dz*density) AS tonnage FROM {table} WHERE {where} GROUP BY lithology"
            ).df()
            bench = self.con.execute(
                f"SELECT bench, COUNT(*) AS n, SUM(dx*dy*dz*density) AS tonnage, AVG(cu) AS avg_cu FROM {table} WHERE {where} GROUP BY bench ORDER BY bench"
            ).df()
            tonnage = float(row[2] or 0)
            avg_cu = float(row[3] or 0)
            avg_au = float(row[4] or 0)
            avg_fe = float(row[5] or 0)
            return {
                "datasetId": dataset_id,
                "blockCount": int(row[0] or 0),
                "volume": float(row[1] or 0),
                "tonnage": tonnage,
                "averageGrade": avg_cu if grade_field == "cu" else avg_au if grade_field == "au" else avg_fe,
                "averageCu": avg_cu,
                "averageAu": avg_au,
                "averageFe": avg_fe,
                "containedCuT": tonnage * avg_cu / 100.0,
                "containedAuOz": tonnage * avg_au / 31.1035,
                "containedFeT": tonnage * avg_fe / 100.0,
                "gradeField": grade_field,
                "cutoff": cutoff,
                "gradeTonnage": curve,
                "lithology": lith.to_dict(orient="records"),
                "benches": bench.to_dict(orient="records"),
                "engine": "duckdb",
            }
        count = self.con.execute(f"SELECT COUNT(*) FROM {table} WHERE {where}").fetchone()[0]
        return {"datasetId": dataset_id, "count": int(count), "engine": "duckdb"}

    def grade_tonnage(self, dataset_id: str, grade_field: str = "cu") -> list[dict]:
        with self.lock:
            return self._grade_tonnage(dataset_id, grade_field)

    def _grade_tonnage(self, dataset_id: str, grade_field: str = "cu") -> list[dict]:
        table = self.table_for(dataset_id)
        if table != "blocks_openpit":
            return []
        rows = []
        max_cut = 40.0 if grade_field == "fe" else 2.4 if grade_field == "au" else 1.4
        min_cut = 5.0 if grade_field == "fe" else 0.05 if grade_field == "au" else 0.1
        for cutoff in np.linspace(min_cut, max_cut, 14):
            rec = self.con.execute(
                    f"""
                    SELECT
                      COUNT(*) AS n,
                      SUM(dx * dy * dz * density) AS tonnage,
                      SUM({grade_field} * dx * dy * dz * density) / NULLIF(SUM(dx * dy * dz * density), 0) AS avg
                    FROM {table}
                    WHERE {grade_field} >= {float(cutoff)}
                    """
                ).fetchone()
            if not rec:
                rec = (0, 0, 0)
            rows.append(
                {
                    "cutoff": float(cutoff),
                    "blockCount": int(rec[0] or 0),
                    "tonnage": float(rec[1] or 0),
                    "averageGrade": float(rec[2] or 0),
                }
            )
        return rows

    def octree_index(self, dataset_id: str) -> dict:
        nodes = self.octrees[dataset_id]
        return {"datasetId": dataset_id, "root": "r", "nodes": [n.to_dict() for n in nodes.values()]}

    def node_table(self, dataset_id: str, node_id: str, lod: str = "full") -> pa.Table:
        table = self.table_for(dataset_id)
        node = self.octrees[dataset_id][node_id]
        indices = lod_indices(node.indices, lod)
        if not indices:
            return pa.table({})
        ids = ",".join(str(int(i)) for i in indices)
        with self.lock:
            frame = self.con.execute(f"SELECT * FROM {table} WHERE rid IN ({ids}) ORDER BY rid").df()
        return pa.Table.from_pandas(frame, preserve_index=False)

    def volume(self, dataset_id: str = "openpit-blocks", grade_field: str = "cu", size: int = 24) -> dict:
        table = self.table_for(dataset_id)
        with self.lock:
            frame = self.con.execute(f"SELECT x, y, z, {grade_field} AS g FROM {table}").df()
        xs = np.linspace(frame.x.min(), frame.x.max(), size)
        ys = np.linspace(frame.y.min(), frame.y.max(), size)
        zs = np.linspace(frame.z.min(), frame.z.max(), size)
        grid = np.zeros((size, size, size), dtype=np.float32)
        for row in frame.itertuples(index=False):
            ix = int(np.clip(np.searchsorted(xs, row.x), 0, size - 1))
            iy = int(np.clip(np.searchsorted(ys, row.y), 0, size - 1))
            iz = int(np.clip(np.searchsorted(zs, row.z), 0, size - 1))
            grid[iz, iy, ix] = max(grid[iz, iy, ix], float(row.g))
        return {
            "size": size,
            "origin": [float(frame.x.min()), float(frame.y.min()), float(frame.z.min())],
            "spacing": [
                float((frame.x.max() - frame.x.min()) / max(size - 1, 1)),
                float((frame.y.max() - frame.y.min()) / max(size - 1, 1)),
                float((frame.z.max() - frame.z.min()) / max(size - 1, 1)),
            ],
            "values": grid.reshape(-1).tolist(),
            "min": float(grid.min()),
            "max": float(grid.max()),
        }

    def gis_layers(self) -> dict:
        origin = (106.8522, 43.0078)
        return {
            "type": "FeatureCollection",
            "crs": {"type": "name", "properties": {"name": "EPSG:4326"}},
            "features": [
                {
                    "type": "Feature",
                    "properties": {"id": "license", "name": "Mining license", "nameMn": "Ашиглалтын лиценз", "kind": "polygon"},
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [[
                            [106.838, 42.998], [106.868, 42.998], [106.870, 43.018],
                            [106.840, 43.020], [106.838, 42.998],
                        ]],
                    },
                },
                {
                    "type": "Feature",
                    "properties": {"id": "fault", "name": "Geological fault", "nameMn": "Хагарал", "kind": "line"},
                    "geometry": {"type": "LineString", "coordinates": [[106.842, 43.002], [106.851, 43.009], [106.863, 43.015]]},
                },
                {
                    "type": "Feature",
                    "properties": {"id": "haul", "name": "Haul road", "nameMn": "Тээврийн зам", "kind": "line"},
                    "geometry": {"type": "LineString", "coordinates": [[106.846, 43.004], [106.852, 43.008], [106.858, 43.006], [106.861, 43.012]]},
                },
                {
                    "type": "Feature",
                    "properties": {"id": "contour", "name": "Elevation contour", "nameMn": "Өндрийн шугам", "kind": "line"},
                    "geometry": {"type": "LineString", "coordinates": [[106.844, 43.006], [106.850, 43.007], [106.856, 43.006], [106.860, 43.008]]},
                },
                {
                    "type": "Feature",
                    "properties": {"id": "infra", "name": "Infrastructure", "nameMn": "Дэд бүтэц", "kind": "polygon"},
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [[[106.848, 43.012], [106.854, 43.012], [106.854, 43.016], [106.848, 43.016], [106.848, 43.012]]],
                    },
                },
            ],
            "origin": origin,
        }

    def drillholes(self) -> list[dict]:
        with self.lock:
            return self._drillholes()

    def _drillholes(self) -> list[dict]:
        frame = self.con.execute(
            """
            SELECT hole_id,
                   MIN(x) AS x, MIN(y) AS y, MAX(z) AS collar_z,
                   MAX(depth) AS depth,
                   AVG(cu) AS avg_cu, MAX(cu) AS max_cu
            FROM drill_openpit
            GROUP BY hole_id
            ORDER BY hole_id
            """
        ).df()
        holes = []
        for row in frame.itertuples(index=False):
            assays = self.con.execute(
                "SELECT depth, cu, lithology, z FROM drill_openpit WHERE hole_id = ? ORDER BY depth",
                [row.hole_id],
            ).df()
            holes.append(
                {
                    "id": row.hole_id,
                    "collar": {"x": float(row.x), "y": float(row.y), "z": float(row.collar_z)},
                    "depth": float(row.depth),
                    "azimuth": 20.0,
                    "dip": -75.0,
                    "avgCu": float(row.avg_cu),
                    "maxCu": float(row.max_cu),
                    "assays": assays.to_dict(orient="records"),
                }
            )
        return holes

    def timeline(self) -> list[dict]:
        with self.lock:
            return self._timeline()

    def _timeline(self) -> list[dict]:
        stages = ["2024 Q1", "2024 Q3", "2025 Q1", "2025 Q4", "2026 Q2"]
        order = {name: i for i, name in enumerate(stages)}
        rows = []
        for stage in stages:
            mined = self.con.execute(
                """
                SELECT COALESCE(SUM(dx*dy*dz*density),0) AS tonnage,
                       COALESCE(SUM(dx*dy*dz),0) AS volume,
                       COALESCE(AVG(cu),0) AS avg_cu
                FROM blocks_openpit
                WHERE mined_period != 'remaining' AND mined_period <= ?
                """,
                [stage],
            ).fetchone()
            # mined_period strings are not lexicographically ordered the same way; compute in Python instead
            rows.append({"stage": stage, "placeholder": True, "tonnage": float(mined[0]), "volume": float(mined[1]), "avgCu": float(mined[2])})
        # Recompute properly
        frame = self.con.execute("SELECT mined_period, dx, dy, dz, density, cu FROM blocks_openpit").df()
        out = []
        for stage in stages:
            mined_mask = frame.mined_period.map(lambda p: p != "remaining" and order.get(p, 99) <= order[stage])
            mined = frame[mined_mask]
            remaining = frame[~mined_mask]
            tonnage = float((mined.dx * mined.dy * mined.dz * mined.density).sum()) if len(mined) else 0.0
            volume = float((mined.dx * mined.dy * mined.dz).sum()) if len(mined) else 0.0
            avg = float(mined.cu.mean()) if len(mined) else 0.0
            out.append(
                {
                    "stage": stage,
                    "minedTonnage": tonnage,
                    "minedVolume": volume,
                    "minedAvgCu": avg,
                    "remainingBlocks": int(len(remaining)),
                    "remainingTonnage": float((remaining.dx * remaining.dy * remaining.dz * remaining.density).sum()) if len(remaining) else 0.0,
                    "pitDepth": 40 + order[stage] * 22,
                }
            )
        return out

    def compare(self, left: str, right: str) -> dict:
        stages = {row["stage"]: row for row in self.timeline()}
        a = stages.get(left) or stages["2024 Q1"]
        b = stages.get(right) or stages["2026 Q2"]
        return {
            "left": a,
            "right": b,
            "deltaTonnage": b["minedTonnage"] - a["minedTonnage"],
            "deltaVolume": b["minedVolume"] - a["minedVolume"],
            "deltaAvgCu": b["minedAvgCu"] - a["minedAvgCu"],
        }

    def _polygon_clause(self, polygon: list) -> str:
        ring = [(float(p[0]), float(p[1])) for p in polygon]
        if len(ring) < 3:
            return "1=1"
        if ring[0] != ring[-1]:
            ring.append(ring[0])
        if self.spatial:
            wkt = "POLYGON((" + ", ".join(f"{x} {y}" for x, y in ring) + "))"
            return f"ST_Contains(ST_GeomFromText('{wkt}'), ST_Point(x, y))"
        frame = self.con.execute("SELECT rid, x, y FROM blocks_openpit").df()
        keep = [int(r.rid) for r in frame.itertuples(index=False) if _point_in_ring(float(r.x), float(r.y), ring)]
        if not keep:
            return "1=0"
        return "rid IN (" + ",".join(str(i) for i in keep) + ")"

    def export_parquet(self, dataset_id: str, payload: dict | None = None) -> bytes:
        table = self.table_for(dataset_id)
        with self.lock:
            frame = self.con.execute(f"SELECT * FROM {table}").df()
        if payload and payload.get("polygon") and table == "blocks_openpit":
            ring = [(float(p[0]), float(p[1])) for p in payload["polygon"]]
            if ring and ring[0] != ring[-1]:
                ring.append(ring[0])
            frame = frame[frame.apply(lambda row: _point_in_ring(float(row.x), float(row.y), ring), axis=1)]
        sink = pa.BufferOutputStream()
        arrow = pa.Table.from_pandas(frame, preserve_index=False)
        metadata = dict(arrow.schema.metadata or {})
        metadata[b"mineview.crs"] = b"EPSG:32648"
        metadata[b"mineview.geoparquet"] = b"1"
        arrow = arrow.replace_schema_metadata(metadata)
        import pyarrow.parquet as pq
        pq.write_table(arrow, sink)
        return sink.getvalue().to_pybytes()

    def report(self, payload: dict) -> dict:
        query = self.query("openpit-blocks", payload)
        query["exportedAt"] = __import__("datetime").datetime.utcnow().isoformat() + "Z"
        return query

    def ai_query(self, question: str, lang: str = "mn") -> dict:
        q = question.lower()
        import re

        numbers = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", q)]
        field = "cu"
        if "au" in q or "алт" in q:
            field = "au"
        elif "fe" in q or "төмөр" in q:
            field = "fe"
        if any(token in q for token in ["өрөм", "drill", "цооног"]):
            holes = self.drillholes()
            best = max(holes, key=lambda h: h["maxCu"] if field == "cu" else h["avgCu"])
            answer = (
                f"{best['id']} цооног хамгийн өндөр агуулгатай (max Cu {best['maxCu']:.3f}%)."
                if lang == "mn"
                else f"{best['id']} is the highest-grade hole (max Cu {best['maxCu']:.3f}%)."
            )
            return {"answer": answer, "data": best, "action": {"type": "selectHole", "holeId": best["id"]}, "engine": "duckdb"}
        if ("2024" in q and "2026" in q) or "зөрүү" in q or "difference" in q or "compare" in q:
            diff = self.compare("2024 Q1", "2026 Q2")
            answer = (
                f"2024 Q1 vs 2026 Q2 олборлолтын зөрүү {diff['deltaTonnage']:.0f} т, эзлэхүүн {diff['deltaVolume']:.0f} м³."
                if lang == "mn"
                else f"Mined tonnage difference 2024 Q1 vs 2026 Q2 is {diff['deltaTonnage']:.0f} t ({diff['deltaVolume']:.0f} m³)."
            )
            return {"answer": answer, "data": diff, "action": {"type": "compare", "left": "2024 Q1", "right": "2026 Q2"}, "engine": "duckdb"}
        cutoff = numbers[0] if numbers else 0.3
        if cutoff > 5 and field != "fe":
            cutoff = cutoff / 100.0 if cutoff > 5 else cutoff
        result = self.query("openpit-blocks", {"cutoff": cutoff, "gradeField": field, "cuMin": cutoff if field == "cu" else None})
        answer = (
            f"{cutoff:g}{'%' if field != 'au' else ' г/т'}-аас дээш {field.upper()} агуулгатай нөөц {result['tonnage']:.0f} т, дундаж {result['averageGrade']:.3f}."
            if lang == "mn"
            else f"Above {cutoff:g} {field.upper()} cutoff: {result['tonnage']:.0f} t at average grade {result['averageGrade']:.3f}."
        )
        return {"answer": answer, "data": result, "action": {"type": "setCutoff", "field": field, "cutoff": cutoff}, "engine": "duckdb"}


def _point_in_ring(x: float, y: float, ring: list[tuple[float, float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i, (xi, yi) in enumerate(ring):
        xj, yj = ring[j]
        intersects = ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi)
        if intersects:
            inside = not inside
        j = i
    return inside


_engine: AnalyticsEngine | None = None


def get_analytics() -> AnalyticsEngine:
    global _engine
    if _engine is None:
        _engine = AnalyticsEngine()
    return _engine
