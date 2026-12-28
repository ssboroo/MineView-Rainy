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


interface DxfEntity {
  type: string;
  props: Record<string, string[]>;
}

function parsePairs(text: string): Array<[number, string]> {
  const lines = text.replace(/\r/g, "").split("\n");
  const pairs: Array<[number, string]> = [];
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = Number(lines[i].trim());
    const value = lines[i + 1] ?? "";
    if (Number.isFinite(code)) pairs.push([code, value.trim()]);
  }
  return pairs;
}

function collectEntities(pairs: Array<[number, string]>): DxfEntity[] {
  const entities: DxfEntity[] = [];
  let inEntities = false;
  let current: DxfEntity | null = null;
  for (const [code, value] of pairs) {
    if (code === 0 && value === "SECTION") {
      current = { type: "SECTION", props: {} };
      continue;
    }
    if (code === 2 && current?.type === "SECTION") {
      inEntities = value === "ENTITIES";
      current = null;
      continue;
    }
    if (code === 0 && value === "ENDSEC") {
      if (current && inEntities) entities.push(current);
      current = null;
      inEntities = false;
      continue;
    }
    if (!inEntities) continue;
    if (code === 0) {
      if (current) entities.push(current);
      current = { type: value, props: {} };
      continue;
    }
    if (!current) continue;
    const key = String(code);
    current.props[key] ??= [];
    current.props[key].push(value);
  }
  if (current && inEntities) entities.push(current);
  return entities;
}

function n(entity: DxfEntity, code: string, i = 0): number {
  return Number(entity.props[code]?.[i] ?? NaN);
}

export function parseDxf(text: string): Group {
  const entities = collectEntities(parsePairs(text));
  const group = new Group();
  group.name = "dxf";
  const linePositions: number[] = [];
  const facePositions: number[] = [];
  const pointPositions: number[] = [];

  const pushLine = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    if ([x1, y1, z1, x2, y2, z2].every(Number.isFinite)) {
      linePositions.push(x1, y1, z1, x2, y2, z2);
    }
  };

  for (const e of entities) {
    if (e.type === "LINE") {
      pushLine(n(e, "10"), n(e, "20"), n(e, "30") || 0, n(e, "11"), n(e, "21"), n(e, "31") || 0);
    } else if (e.type === "POINT") {
      const x = n(e, "10");
      const y = n(e, "20");
      const z = n(e, "30") || 0;
      if ([x, y, z].every(Number.isFinite)) pointPositions.push(x, y, z);
    } else if (e.type === "3DFACE") {
      const pts = [0, 1, 2, 3].map((i) => [n(e, String(10 + i)), n(e, String(20 + i)), n(e, String(30 + i)) || 0]);
      const tri = (a: number[], b: number[], c: number[]) => {
        if ([...a, ...b, ...c].every(Number.isFinite)) facePositions.push(...a, ...b, ...c);
      };
      tri(pts[0], pts[1], pts[2]);
      if (pts[3][0] !== pts[2][0] || pts[3][1] !== pts[2][1] || pts[3][2] !== pts[2][2]) {
        tri(pts[0], pts[2], pts[3]);
      }
    } else if (e.type === "LWPOLYLINE" || e.type === "POLYLINE") {
      const xs = e.props["10"] ?? [];
      const ys = e.props["20"] ?? [];
      const zs = e.props["30"] ?? [];
      const elev = n(e, "38") || 0;
      const closed = (Number(e.props["70"]?.[0] ?? 0) & 1) === 1;
      const count = Math.min(xs.length, ys.length);
      for (let i = 0; i < count - 1; i++) {
        pushLine(Number(xs[i]), Number(ys[i]), Number(zs[i] ?? elev) || elev, Number(xs[i + 1]), Number(ys[i + 1]), Number(zs[i + 1] ?? elev) || elev);
      }
      if (closed && count > 2) {
        pushLine(Number(xs[count - 1]), Number(ys[count - 1]), Number(zs[count - 1] ?? elev) || elev, Number(xs[0]), Number(ys[0]), Number(zs[0] ?? elev) || elev);
      }
    }
  }

  // POLYLINE with VERTEX children
  let poly: Array<[number, number, number]> | null = null;
  let polyClosed = false;
  for (const e of entities) {
    if (e.type === "POLYLINE") {
      poly = [];
      polyClosed = (Number(e.props["70"]?.[0] ?? 0) & 1) === 1;
    } else if (e.type === "VERTEX" && poly) {
      poly.push([n(e, "10"), n(e, "20"), n(e, "30") || 0]);
    } else if (e.type === "SEQEND" && poly) {
      for (let i = 0; i < poly.length - 1; i++) {
        pushLine(poly[i][0], poly[i][1], poly[i][2], poly[i + 1][0], poly[i + 1][1], poly[i + 1][2]);
      }
      if (polyClosed && poly.length > 2) {
        const a = poly[poly.length - 1];
        const b = poly[0];
        pushLine(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
      poly = null;
    }
  }

  if (linePositions.length) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(linePositions, 3));
    const lines = new LineSegments(geo, new LineBasicMaterial({ color: "#7dd3fc" }));
    lines.userData.layerId = "dxf-lines";
    group.add(lines);
  }
  if (facePositions.length) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(facePositions), 3));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshStandardMaterial({ color: "#c9843a", side: 2, roughness: 0.7 }));
    mesh.userData.layerId = "dxf-faces";
    group.add(mesh);
  }
  if (pointPositions.length) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(pointPositions, 3));
    const pts = new Points(geo, new PointsMaterial({ color: "#f8fafc", size: 4 }));
    pts.userData.layerId = "dxf-points";
    group.add(pts);
  }
  if (!group.children.length) {
    throw new Error("No supported DXF entities found");
  }
  return group;
}
