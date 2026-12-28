import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
} from "three";
import DxfParser from "dxf-parser";

export function parseDxfWithLibrary(text: string): Group {
  const parser = new DxfParser();
  const dxf = parser.parseSync(text);
  const group = new Group();
  group.name = "dxf-parser";
  const lines: number[] = [];
  const faces: number[] = [];
  const points: number[] = [];

  for (const raw of dxf?.entities ?? []) {
    const entity = raw as {
      type: string;
      layer?: string;
      shape?: boolean;
      vertices?: Array<{ x: number; y: number; z?: number }>;
      position?: { x: number; y: number; z?: number };
    };
    const layer = entity.layer || "0";
    if (entity.type === "LINE" && (entity.vertices?.length ?? 0) >= 2) {
      const a = entity.vertices![0];
      const b = entity.vertices![1];
      lines.push(a.x, a.y, a.z || 0, b.x, b.y, b.z || 0);
    } else if ((entity.type === "LWPOLYLINE" || entity.type === "POLYLINE") && entity.vertices?.length) {
      const verts = entity.vertices;
      for (let i = 0; i < verts.length - 1; i++) {
        lines.push(verts[i].x, verts[i].y, verts[i].z || 0, verts[i + 1].x, verts[i + 1].y, verts[i + 1].z || 0);
      }
      if (entity.shape && verts.length > 2) {
        const a = verts[verts.length - 1];
        const b = verts[0];
        lines.push(a.x, a.y, a.z || 0, b.x, b.y, b.z || 0);
      }
    } else if (entity.type === "POINT" && entity.position) {
      points.push(entity.position.x, entity.position.y, entity.position.z || 0);
    } else if (entity.type === "3DFACE" && (entity.vertices?.length ?? 0) >= 3) {
      const v = entity.vertices!;
      faces.push(v[0].x, v[0].y, v[0].z || 0, v[1].x, v[1].y, v[1].z || 0, v[2].x, v[2].y, v[2].z || 0);
      if (v[3]) faces.push(v[0].x, v[0].y, v[0].z || 0, v[2].x, v[2].y, v[2].z || 0, v[3].x, v[3].y, v[3].z || 0);
    }
    void layer;
  }

  if (lines.length) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(lines, 3));
    const obj = new LineSegments(geo, new LineBasicMaterial({ color: "#7dd3fc" }));
    obj.userData.layerId = "dxf-lines";
    group.add(obj);
  }
  if (faces.length) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(faces), 3));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshStandardMaterial({ color: "#c9843a", side: 2 }));
    mesh.userData.layerId = "dxf-faces";
    group.add(mesh);
  }
  if (points.length) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(points, 3));
    const pts = new Points(geo, new PointsMaterial({ color: "#f8fafc", size: 4 }));
    pts.userData.layerId = "dxf-points";
    group.add(pts);
  }
  if (!group.children.length) throw new Error("dxf-parser found no supported entities");
  return group;
}
