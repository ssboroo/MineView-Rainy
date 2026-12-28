import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
} from "three";

export function omfToGroup(data: {
  surfaces: Array<{ name: string; vertices: number[][]; triangles: number[][] }>;
  pointSets: Array<{ name: string; vertices: number[][] }>;
  lineSets: Array<{ name: string; vertices: number[][]; segments: number[][] }>;
}): Group {
  const group = new Group();
  for (const surface of data.surfaces ?? []) {
    const positions: number[] = [];
    for (const tri of surface.triangles) {
      for (const idx of tri) {
        const v = surface.vertices[idx];
        positions.push(v[0], v[1], v[2]);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshStandardMaterial({ color: "#d4a054", side: 2 }));
    mesh.userData.layerId = surface.name;
    group.add(mesh);
  }
  for (const set of data.pointSets ?? []) {
    const positions = set.vertices.flat();
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
    const pts = new Points(geo, new PointsMaterial({ color: "#7dd3fc", size: 3 }));
    pts.userData.layerId = set.name;
    group.add(pts);
  }
  for (const set of data.lineSets ?? []) {
    const positions: number[] = [];
    for (const seg of set.segments) {
      const a = set.vertices[seg[0]];
      const b = set.vertices[seg[1]];
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
    const lines = new LineSegments(geo, new LineBasicMaterial({ color: "#f97316" }));
    lines.userData.layerId = set.name;
    group.add(lines);
  }
  return group;
}
