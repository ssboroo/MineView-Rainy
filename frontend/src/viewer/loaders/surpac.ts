import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";

function numbers(line: string): number[] {
  return line
    .split(/[,\s]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

function isNullRecord(vals: number[]): boolean {
  return vals.length >= 3 && vals[0] === 0 && vals[1] === 0 && vals[2] === 0;
}

/** Surpac strings store Northing, Easting, Elevation (Y, X, Z). */
function surpacPoint(vals: number[]): Vector3 | null {
  if (vals.length < 4) return null;
  const northing = vals[1];
  const easting = vals[2];
  const elevation = vals[3];
  if (![easting, northing, elevation].every(Number.isFinite)) return null;
  return new Vector3(easting, northing, elevation);
}

export function parseSurpacStr(text: string): Group {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const group = new Group();
  group.name = "surpac-str";
  let current: Vector3[] = [];
  let started = false;

  const flush = () => {
    if (current.length >= 2) {
      const geo = new BufferGeometry().setFromPoints(current);
      const line = new Line(geo, new LineBasicMaterial({ color: "#7dd3fc" }));
      line.userData.layerId = "surpac-str";
      group.add(line);
    }
    current = [];
  };

  for (const line of lines) {
    const vals = numbers(line);
    if (!vals.length) continue;
    if (!started) {
      if (isNullRecord(vals) || (vals[0] === 0 && vals.length >= 4)) {
        started = true;
      }
      continue;
    }
    if (isNullRecord(vals) || (vals[0] === 0 && vals.length >= 3 && vals[1] === 0 && vals[2] === 0)) {
      flush();
      continue;
    }
    const pt = surpacPoint(vals);
    if (pt) current.push(pt);
  }
  flush();
  if (!group.children.length) {
    throw new Error("No Surpac string polylines found");
  }
  return group;
}

export function parseSurpacDtm(text: string): Group {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points = new Map<number, Vector3>();
  const triangles: Array<[number, number, number]> = [];
  let section: "header" | "points" | "triangles" = "header";
  let nulls = 0;

  for (const line of lines) {
    const vals = numbers(line);
    if (!vals.length) continue;
    if (section === "header") {
      if (isNullRecord(vals) || (vals[0] === 0 && vals.length >= 4)) section = "points";
      continue;
    }
    if (isNullRecord(vals) || (vals[0] === 0 && vals[1] === 0 && vals[2] === 0)) {
      nulls += 1;
      if (section === "points") section = "triangles";
      continue;
    }
    if (section === "points" && vals.length >= 4) {
      const id = vals[0];
      const pt = surpacPoint(vals);
      if (pt) points.set(id, pt);
    } else if (section === "triangles" && vals.length >= 4) {
      triangles.push([vals[1], vals[2], vals[3]]);
    }
  }

  if (!points.size || !triangles.length) {
    throw new Error("Surpac DTM is missing points or triangles");
  }

  const positions: number[] = [];
  for (const [a, b, c] of triangles) {
    const pa = points.get(a);
    const pb = points.get(b);
    const pc = points.get(c);
    if (!pa || !pb || !pc) continue;
    positions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z);
  }
  if (!positions.length) throw new Error("Surpac DTM triangles could not be resolved");

  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geo.computeVertexNormals();
  const mesh = new Mesh(
    geo,
    new MeshStandardMaterial({ color: "#c9843a", roughness: 0.78, metalness: 0.04, side: 2 }),
  );
  mesh.userData.layerId = "surpac-dtm";
  const group = new Group();
  group.name = "surpac-dtm";
  group.add(mesh);
  return group;
}
