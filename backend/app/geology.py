from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def _as_frame(rows: list[dict] | pd.DataFrame | None) -> pd.DataFrame:
    if rows is None:
        return pd.DataFrame()
    if isinstance(rows, pd.DataFrame):
        return rows.copy()
    return pd.DataFrame(rows)


def composite_drillholes(
    assays: list[dict] | pd.DataFrame,
    bench_length: float = 5.0,
    cutoff: float = 0.3,
    grade_field: str = "cu",
    min_width: float = 2.0,
    collars: list[dict] | pd.DataFrame | None = None,
) -> dict[str, Any]:
    """Length-weighted equal-length compositing and minimum-width ore intercepts."""
    frame = _as_frame(assays)
    if frame.empty:
        return {"composites": [], "intercepts": [], "benchLength": bench_length, "count": 0}
    required = {"hole_id", "from", "to", grade_field}
    missing = required - set(frame.columns)
    if missing and {"depth"}.issubset(frame.columns):
        frame = frame.sort_values(["hole_id", "depth"])
        frame["from"] = frame.groupby("hole_id")["depth"].shift(1).fillna(0.0)
        frame["to"] = frame["depth"]
    if grade_field not in frame.columns:
        raise ValueError(f"Missing grade field {grade_field}")
    if "from" not in frame.columns or "to" not in frame.columns:
        raise ValueError("Assay rows need from/to or depth")
    frame = frame.rename(columns={"from": "depth_from", "to": "depth_to"})

    composites: list[dict] = []
    intercepts: list[dict] = []
    collar_map = {}
    if collars is not None:
        cframe = _as_frame(collars)
        for row in cframe.itertuples(index=False):
            collar_map[str(getattr(row, "hole_id", getattr(row, "id", "")))] = row

    for hole_id, group in frame.groupby("hole_id"):
        group = group.sort_values("depth_from")
        max_depth = float(group["depth_to"].max())
        start = 0.0
        while start < max_depth - 1e-9:
            end = min(start + bench_length, max_depth)
            weights = []
            grades = []
            liths = []
            for row in group.itertuples(index=False):
                a = max(float(row.depth_from), float(start))
                b = min(float(row.depth_to), float(end))
                overlap = b - a
                if overlap <= 0:
                    continue
                weights.append(overlap)
                grades.append(float(getattr(row, grade_field)))
                liths.append(str(getattr(row, "lithology", "")))
            length = sum(weights)
            if length <= 0:
                start = end
                continue
            grade = float(np.average(grades, weights=weights))
            rec = {
                "hole_id": str(hole_id),
                "from": start,
                "to": end,
                "length": length,
                "grade": grade,
                grade_field: grade,
                "lithology": max(set(liths), key=liths.count) if liths else "",
            }
            collar = collar_map.get(str(hole_id))
            if collar is not None:
                rec["x"] = float(getattr(collar, "x", 0))
                rec["y"] = float(getattr(collar, "y", 0))
                rec["z"] = float(getattr(collar, "z", 0)) - (start + end) / 2
            composites.append(rec)
            start = end

        run_from = None
        run_to = None
        run_w = 0.0
        run_g = 0.0
        for row in group.itertuples(index=False):
            length = float(row.depth_to) - float(row.depth_from)
            grade = float(getattr(row, grade_field))
            if grade >= cutoff and length > 0:
                if run_from is None:
                    run_from = float(row.depth_from)
                    run_w = 0.0
                    run_g = 0.0
                run_to = float(row.depth_to)
                run_g += grade * length
                run_w += length
            elif run_from is not None:
                if run_w >= min_width:
                    intercepts.append(
                        {
                            "hole_id": str(hole_id),
                            "from": run_from,
                            "to": run_to,
                            "width": run_w,
                            "grade": run_g / run_w,
                            grade_field: run_g / run_w,
                        }
                    )
                run_from = None
        if run_from is not None and run_w >= min_width:
            intercepts.append(
                {
                    "hole_id": str(hole_id),
                    "from": run_from,
                    "to": run_to,
                    "width": run_w,
                    "grade": run_g / run_w,
                    grade_field: run_g / run_w,
                }
            )

    return {
        "composites": composites,
        "intercepts": intercepts,
        "benchLength": bench_length,
        "cutoff": cutoff,
        "gradeField": grade_field,
        "count": len(composites),
        "interceptCount": len(intercepts),
    }


def idw_estimate(
    samples: np.ndarray,
    values: np.ndarray,
    targets: np.ndarray,
    power: float = 2.0,
    radius: float = 80.0,
    min_samples: int = 1,
) -> dict[str, Any]:
    estimates = []
    for target in targets:
        delta = samples - target
        dist = np.sqrt(np.sum(delta * delta, axis=1))
        mask = dist <= radius
        if int(mask.sum()) < min_samples:
            estimates.append({"x": float(target[0]), "y": float(target[1]), "z": float(target[2]), "grade": None, "samples": int(mask.sum())})
            continue
        d = dist[mask]
        v = values[mask]
        zero = d < 1e-9
        if np.any(zero):
            grade = float(v[zero][0])
        else:
            w = 1.0 / np.power(d, power)
            grade = float(np.sum(w * v) / np.sum(w))
        estimates.append(
            {
                "x": float(target[0]),
                "y": float(target[1]),
                "z": float(target[2]),
                "grade": grade,
                "samples": int(mask.sum()),
            }
        )
    grades = [e["grade"] for e in estimates if e["grade"] is not None]
    return {
        "method": "idw",
        "power": power,
        "radius": radius,
        "estimates": estimates,
        "mean": float(np.mean(grades)) if grades else None,
        "count": len(estimates),
    }


def experimental_variogram(points: np.ndarray, values: np.ndarray, n_lags: int = 12, max_dist: float | None = None) -> dict[str, Any]:
    n = len(points)
    if n < 2:
        return {"lags": [], "gamma": [], "counts": []}
    diffs = points[:, None, :] - points[None, :, :]
    dist = np.sqrt(np.sum(diffs * diffs, axis=2))
    iu = np.triu_indices(n, k=1)
    d = dist[iu]
    g = 0.5 * (values[iu[0]] - values[iu[1]]) ** 2
    max_d = float(max_dist or np.percentile(d, 80) or 1.0)
    bins = np.linspace(0, max_d, n_lags + 1)
    lags = []
    gamma = []
    counts = []
    for i in range(n_lags):
        mask = (d >= bins[i]) & (d < bins[i + 1])
        if not np.any(mask):
            continue
        lags.append(float(0.5 * (bins[i] + bins[i + 1])))
        gamma.append(float(np.mean(g[mask])))
        counts.append(int(mask.sum()))
    return {"lags": lags, "gamma": gamma, "counts": counts, "maxDist": max_d}


def fit_spherical(lags: list[float], gamma: list[float]) -> dict[str, float]:
    if not lags:
        return {"nugget": 0.0, "sill": 1.0, "range": 50.0}
    nugget = float(max(0.0, gamma[0] * 0.15))
    sill = float(max(gamma) if gamma else 1.0)
    target = nugget + 0.95 * (sill - nugget)
    range_ = float(lags[-1])
    for lag, g in zip(lags, gamma):
        if g >= target:
            range_ = float(lag)
            break
    range_ = max(range_, 1.0)
    return {"nugget": nugget, "sill": max(sill, nugget + 1e-6), "range": range_}


def spherical_gamma(h: np.ndarray, nugget: float, sill: float, range_: float) -> np.ndarray:
    h = np.asarray(h, dtype=float)
    out = np.empty_like(h)
    inside = h < range_
    hr = np.clip(h / range_, 0, 1)
    out[inside] = nugget + (sill - nugget) * (1.5 * hr[inside] - 0.5 * hr[inside] ** 3)
    out[~inside] = sill
    out[h <= 1e-12] = 0.0
    return out


def ordinary_kriging(
    samples: np.ndarray,
    values: np.ndarray,
    targets: np.ndarray,
    max_samples: int = 24,
) -> dict[str, Any]:
    vario = experimental_variogram(samples, values)
    model = fit_spherical(vario["lags"], vario["gamma"])
    estimates = []
    n = len(samples)
    for target in targets:
        dist = np.sqrt(np.sum((samples - target) ** 2, axis=1))
        idx = np.argsort(dist)[: min(max_samples, n)]
        pts = samples[idx]
        vals = values[idx]
        m = len(idx)
        dmat = np.sqrt(np.sum((pts[:, None, :] - pts[None, :, :]) ** 2, axis=2))
        gamma = spherical_gamma(dmat, model["nugget"], model["sill"], model["range"])
        A = np.zeros((m + 1, m + 1))
        A[:m, :m] = gamma
        A[:m, m] = 1.0
        A[m, :m] = 1.0
        d0 = np.sqrt(np.sum((pts - target) ** 2, axis=1))
        b = np.zeros(m + 1)
        b[:m] = spherical_gamma(d0, model["nugget"], model["sill"], model["range"])
        b[m] = 1.0
        try:
            weights = np.linalg.solve(A + np.eye(m + 1) * 1e-10, b)
        except np.linalg.LinAlgError:
            weights = np.linalg.lstsq(A, b, rcond=None)[0]
        grade = float(np.dot(weights[:m], vals))
        variance = float(max(0.0, np.dot(weights[:m], b[:m]) + weights[m]))
        estimates.append(
            {
                "x": float(target[0]),
                "y": float(target[1]),
                "z": float(target[2]),
                "grade": grade,
                "variance": variance,
                "samples": int(m),
            }
        )
    grades = [e["grade"] for e in estimates]
    return {
        "method": "ordinary_kriging",
        "variogram": vario,
        "model": model,
        "estimates": estimates,
        "mean": float(np.mean(grades)) if grades else None,
        "count": len(estimates),
    }


def classify_resources(
    blocks: pd.DataFrame,
    holes: pd.DataFrame,
    measured_dist: float = 25.0,
    indicated_dist: float = 50.0,
    inferred_dist: float = 90.0,
    min_holes_measured: int = 3,
    min_holes_indicated: int = 2,
    grade_field: str = "cu",
) -> dict[str, Any]:
    if blocks.empty:
        return {"classes": [], "blocks": []}
    hole_xy = holes[["x", "y"]].to_numpy() if not holes.empty else np.zeros((0, 2))
    hole_ids = holes["hole_id"].astype(str).to_numpy() if "hole_id" in holes.columns and not holes.empty else np.array([])
    classified = []
    for row in blocks.itertuples(index=False):
        if len(hole_xy) == 0:
            klass = "Inferred"
            nearest = None
            count = 0
        else:
            dxy = np.sqrt((hole_xy[:, 0] - float(row.x)) ** 2 + (hole_xy[:, 1] - float(row.y)) ** 2)
            nearest = float(dxy.min())
            count = int(np.sum(dxy <= indicated_dist))
            unique_near = len(set(hole_ids[dxy <= indicated_dist])) if len(hole_ids) else count
            if nearest <= measured_dist and unique_near >= min_holes_measured:
                klass = "Measured"
            elif nearest <= indicated_dist and unique_near >= min_holes_indicated:
                klass = "Indicated"
            elif nearest <= inferred_dist:
                klass = "Inferred"
            else:
                klass = "Unclassified"
        volume = float(getattr(row, "dx", 10) * getattr(row, "dy", 10) * getattr(row, "dz", 8))
        density = float(getattr(row, "density", 2.72))
        grade = float(getattr(row, grade_field, 0.0))
        classified.append(
            {
                "x": float(row.x),
                "y": float(row.y),
                "z": float(row.z),
                "class": klass,
                "nearestHole": nearest,
                "holeCount": count,
                "tonnage": volume * density,
                "grade": grade,
                "metal": volume * density * grade / 100.0,
            }
        )
    summary = []
    frame = pd.DataFrame(classified)
    for klass in ("Measured", "Indicated", "Inferred", "Unclassified"):
        subset = frame[frame["class"] == klass]
        tonnage = float(subset["tonnage"].sum()) if len(subset) else 0.0
        metal = float(subset["metal"].sum()) if len(subset) else 0.0
        avg = float((subset["grade"] * subset["tonnage"]).sum() / tonnage) if tonnage else 0.0
        summary.append(
            {
                "class": klass,
                "blocks": int(len(subset)),
                "tonnage": tonnage,
                "averageGrade": avg,
                "containedMetal": metal,
            }
        )
    return {"classes": summary, "blocks": classified, "gradeField": grade_field, "standard": "JORC / NI 43-101"}


def nsr_cutoff(
    blocks: pd.DataFrame,
    cu_price: float = 8500.0,
    au_price: float = 2300.0,
    fe_price: float = 110.0,
    cu_rec: float = 0.88,
    au_rec: float = 0.72,
    fe_rec: float = 0.0,
    mining_cost: float = 2.4,
    processing_cost: float = 12.5,
    dilution: float = 0.05,
    cutoff_nsr: float | None = None,
) -> dict[str, Any]:
    if blocks.empty:
        return {"oreTonnage": 0, "wasteTonnage": 0, "strippingRatio": 0, "rows": []}
    frame = blocks.copy()
    volume = frame["dx"] * frame["dy"] * frame["dz"]
    tonnage = volume * frame.get("density", 2.72)
    cu = frame.get("cu", 0.0)
    au = frame.get("au", 0.0)
    fe = frame.get("fe", 0.0)
    # Cu % -> t/t; Au g/t -> oz/t; Fe % -> t/t
    nsr = (
        (cu / 100.0) * cu_price * cu_rec
        + (au / 31.1035) * au_price * au_rec
        + (fe / 100.0) * fe_price * fe_rec
    )
    nsr = nsr * (1.0 - dilution)
    frame = frame.assign(tonnage=tonnage, nsr=nsr)
    cost = mining_cost + processing_cost
    threshold = float(cutoff_nsr if cutoff_nsr is not None else cost)
    ore = frame[frame["nsr"] >= threshold]
    waste = frame[frame["nsr"] < threshold]
    ore_t = float(ore["tonnage"].sum()) if len(ore) else 0.0
    waste_t = float(waste["tonnage"].sum()) if len(waste) else 0.0
    strip = waste_t / ore_t if ore_t else 0.0
    revenue = float((ore["nsr"] * ore["tonnage"]).sum()) if len(ore) else 0.0
    opex = (ore_t + waste_t) * mining_cost + ore_t * processing_cost
    margin = revenue - opex
    return {
        "cutoffNsr": threshold,
        "oreTonnage": ore_t,
        "wasteTonnage": waste_t,
        "strippingRatio": strip,
        "averageNsr": float((ore["nsr"] * ore["tonnage"]).sum() / ore_t) if ore_t else 0.0,
        "revenue": revenue,
        "operatingCost": opex,
        "undiscountedMargin": margin,
        "inputs": {
            "cuPrice": cu_price,
            "auPrice": au_price,
            "fePrice": fe_price,
            "cuRecovery": cu_rec,
            "auRecovery": au_rec,
            "feRecovery": fe_rec,
            "miningCost": mining_cost,
            "processingCost": processing_cost,
            "dilution": dilution,
        },
        "sensitivity": [
            {
                "cutoff": float(c),
                "oreTonnage": float(frame.loc[frame["nsr"] >= c, "tonnage"].sum()),
                "margin": float((frame.loc[frame["nsr"] >= c, "nsr"] * frame.loc[frame["nsr"] >= c, "tonnage"]).sum())
                - ((float(frame.loc[frame["nsr"] >= c, "tonnage"].sum()) + float(frame.loc[frame["nsr"] < c, "tonnage"].sum())) * mining_cost)
                - float(frame.loc[frame["nsr"] >= c, "tonnage"].sum()) * processing_cost,
            }
            for c in np.linspace(max(1.0, threshold * 0.5), threshold * 1.6, 8)
        ],
    }


def swath_plots(blocks: pd.DataFrame, composites: pd.DataFrame, grade_field: str = "cu", bins: int = 12) -> dict[str, Any]:
    def profile(frame: pd.DataFrame, axis: str, value_col: str, weight_col: str | None = None) -> list[dict]:
        if frame.empty or axis not in frame.columns:
            return []
        series = frame[axis]
        edges = np.linspace(float(series.min()), float(series.max()) + 1e-6, bins + 1)
        rows = []
        for i in range(bins):
            mask = (series >= edges[i]) & (series < edges[i + 1])
            subset = frame[mask]
            if subset.empty:
                rows.append({"from": float(edges[i]), "to": float(edges[i + 1]), "grade": 0.0, "tonnage": 0.0, "count": 0})
                continue
            if weight_col and weight_col in subset.columns:
                w = subset[weight_col]
                grade = float((subset[value_col] * w).sum() / w.sum()) if w.sum() else 0.0
                tonnage = float(w.sum())
            else:
                grade = float(subset[value_col].mean())
                tonnage = float(len(subset))
            rows.append({"from": float(edges[i]), "to": float(edges[i + 1]), "grade": grade, "tonnage": tonnage, "count": int(len(subset))})
        return rows

    blocks = blocks.copy()
    if not blocks.empty and "tonnage" not in blocks.columns:
        blocks["tonnage"] = blocks["dx"] * blocks["dy"] * blocks["dz"] * blocks.get("density", 2.72)
    return {
        "gradeField": grade_field,
        "eastWest": {"blocks": profile(blocks, "x", grade_field, "tonnage"), "composites": profile(composites, "x", grade_field)},
        "northSouth": {"blocks": profile(blocks, "y", grade_field, "tonnage"), "composites": profile(composites, "y", grade_field)},
        "elevation": {"blocks": profile(blocks, "z", grade_field, "tonnage"), "composites": profile(composites, "z", grade_field)},
    }
