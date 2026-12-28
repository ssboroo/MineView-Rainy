from __future__ import annotations

import numpy as np
import pandas as pd

from app.geology import classify_resources, experimental_variogram, fit_spherical, spherical_gamma
from app.octree import bbox_sql, build_octree, lod_indices
from app.sharing import normalize_role, parse_expiry


def test_octree_builds_hierarchy_and_lod():
    rng = np.random.default_rng(1)
    pts = rng.normal(size=(200, 3))
    nodes = build_octree(pts, max_depth=3, max_leaf=40)
    assert "r" in nodes
    assert nodes["r"].children
    assert nodes["r"].geometric_error > 0
    assert lod_indices(list(range(16)), "coarse") == list(range(0, 16, 8))
    assert lod_indices(list(range(9)), 2) == [0, 2, 4, 6, 8]


def test_bbox_sql_includes_all_axes():
    sql = bbox_sql(1, 2, 3, 4, 5, 6)
    assert "x >= 1.0" in sql and "z <= 6.0" in sql


def test_variogram_and_spherical_model():
    pts = np.array([[0.0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [0, 1, 0]])
    values = np.array([0.1, 0.2, 0.4, 0.8, 0.3])
    vario = experimental_variogram(pts, values, n_lags=4)
    assert vario["lags"]
    model = fit_spherical(vario["lags"], vario["gamma"])
    gamma = spherical_gamma(np.array([0.0, model["range"] * 2]), model["nugget"], model["sill"], model["range"])
    assert gamma[0] == 0
    assert gamma[1] == model["sill"]


def test_classify_resources_distance_rules():
    blocks = pd.DataFrame({"x": [0.0, 100.0], "y": [0.0, 100.0], "z": [0.0, 0.0], "dx": [10, 10], "dy": [10, 10], "dz": [10, 10], "density": [2.7, 2.7], "cu": [1.0, 0.2]})
    holes = pd.DataFrame({"hole_id": ["A", "B", "C"], "x": [0.0, 5.0, 8.0], "y": [0.0, 2.0, -3.0]})
    result = classify_resources(blocks, holes, measured_dist=20, indicated_dist=40, inferred_dist=80)
    classes = {row["class"] for row in result["blocks"]}
    assert "Measured" in classes


def test_share_role_normalization_and_expiry():
    assert normalize_role("commenter") == "comment"
    assert normalize_role("view_only") == "view_only"
    assert parse_expiry("never") is None
    assert parse_expiry("24h") is not None


def test_swath_and_composite_empty_safe():
    from app.geology import composite_drillholes, swath_plots

    empty = composite_drillholes([])
    assert empty["count"] == 0
    plots = swath_plots(pd.DataFrame(), pd.DataFrame())
    assert plots["eastWest"]["blocks"] == []
