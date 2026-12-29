"""Mesh volumes in a common metre-based Cartesian coordinate system."""
import numpy as np
from shapely import STRtree, polygons
from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

router = APIRouter()
MAX_TRIANGLES = 300_000


def solid(tris):
    # Weld equal vertices and require two opposite directed uses of each edge.
    points, ids = np.unique(tris.reshape(-1, 3), axis=0, return_inverse=True)
    faces = ids.reshape(-1, 3)
    edges = np.stack([faces, np.roll(faces, -1, axis=1)], axis=-1).reshape(-1, 2)
    _, inverse, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True, return_inverse=True)
    if np.any(counts != 2):
        raise ValueError("Open or non-manifold mesh")
    if np.any(np.bincount(inverse.ravel(), weights=np.sign(edges[:, 0]-edges[:, 1]))):
        raise ValueError("Inconsistent face orientation")
    # One connected shell only. Disjoint shells and cavities require explicit semantics.
    pairs = np.argsort(inverse.ravel()).reshape(-1, 2) // 3
    neighbors = [[] for _ in faces]
    for i, j in pairs:
        neighbors[i].append(j)
        neighbors[j].append(i)
    seen, stack = {0}, [0]
    while stack:
        for other in neighbors[stack.pop()]:
            if other not in seen:
                seen.add(other)
                stack.append(other)
    if len(seen) != len(faces):
        raise ValueError("Select one connected shell")
    a, b, c = (tris - points.mean(axis=0)).transpose(1, 0, 2)
    normals = np.cross(b-a, c-a)
    if np.any(np.linalg.norm(normals, axis=1) == 0):
        raise ValueError("Degenerate face")
    volume = abs(np.einsum("ij,ij->", a, normals)) / 6
    if not np.isfinite(volume) or volume <= 0:
        raise ValueError("No enclosed volume")
    return {"volume": float(volume)}


def terrain(tris):
    faces = polygons(tris[:, :, :2])
    normals = np.cross(tris[:,1]-tris[:,0], tris[:,2]-tris[:,0])
    if np.any(np.abs(normals[:,2]) <= 1e-12):
        raise ValueError("Vertical or degenerate triangle")
    tree = STRtree(faces)
    for i, face in enumerate(faces):
        for j in tree.query(face):
            if j > i and face.relate_pattern(faces[j], "2********"):
                raise ValueError("Surface overlaps itself in XY")
    return faces, tree, -normals[:,:2]/normals[:,2,None]


def positive_integral(area, heights):
    # Linear height over a triangle. Split exactly where the two surfaces cross.
    a,b,c = sorted(heights)
    total = area*(a+b+c)/3
    if a >= 0:
        return total
    if c <= 0:
        return 0.
    if b <= 0:
        return area*c/3*(c/(c-a))*(c/(c-b))
    return total - area*a/3*(a/(a-b))*(a/(a-c))


def between(first, second):
    origin = first[0,0]
    first, second = first-origin, second-origin
    a, _, sa = terrain(first)
    b, index, sb = terrain(second)
    cut = fill = area = 0.
    for i, face in enumerate(a):
        for j in index.query(face):
            region = face.intersection(b[j])
            if region.area <= 0:
                continue
            xy = np.asarray(region.exterior.coords)[:-1]
            z1 = first[i,0,2]+(xy-first[i,0,:2])@sa[i]
            z2 = second[j,0,2]+(xy-second[j,0,:2])@sb[j]
            dz = z1-z2
            for k in range(1,len(xy)-1):
                u,v = xy[k]-xy[0],xy[k+1]-xy[0]
                part = abs(u[0]*v[1]-u[1]*v[0])/2
                z = dz[[0,k,k+1]]
                cut += positive_integral(part,z)
                fill += positive_integral(part,-z)
                area += part
    if not area:
        raise ValueError("No common XY footprint")
    return {"cut":float(cut),"fill":float(fill),"net":float(cut-fill),
            "volume":float(cut+fill),"area":float(area)}


def calculate(data, first_count):
    if not data or len(data)%72:
        raise ValueError("Expected 9 little-endian doubles per triangle")
    tris = np.frombuffer(data,dtype="<f8").reshape(-1,3,3)
    if not np.isfinite(tris).all() or np.any(np.abs(tris)>1e12):
        raise ValueError("Invalid coordinates")
    if first_count == 0:
        return solid(tris)
    if not 0 < first_count < len(tris):
        raise ValueError("Two surfaces required")
    return between(tris[:first_count],tris[first_count:])


@router.post("/api/v1/geometry/volume")
async def geometry_volume(request: Request, first_count: int=0):
    data = bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>72*MAX_TRIANGLES:
            raise HTTPException(413, "Maximum 300000 triangles")
        data.extend(chunk)
    try:
        return await run_in_threadpool(calculate,data,first_count)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
