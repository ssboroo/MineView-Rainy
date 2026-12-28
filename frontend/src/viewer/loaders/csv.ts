import type { ImportedBlock } from "../importedBlocks";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { lithologyColor, rampColor } from "../colors";

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i+1] === '"') {cur += '"'; i++;}
      else q = !q;
    } else if (c === delimiter && !q) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  if (q) throw Error("Unclosed CSV field");
  out.push(cur.trim());
  return out;
}

export function parseCsv(text: string): CsvTable {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return { headers: [], rows: [] };
  // Decimal commas in semicolon and tab separated files are values, not columns.
  const delimiter = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const headers = splitCsvLine(lines[0],delimiter).map((h) => h.replace(/^"|"$/g, ""));
  const rows = lines.slice(1).map(line=>splitCsvLine(line,delimiter));
  return { headers, rows };
}

function norm(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function findCol(headers: string[], aliases: string[]): number {
  const normalized = headers.map(norm);
  for (const alias of aliases) {
    const i = normalized.indexOf(alias);
    if (i >= 0) return i;
  }
  return -1;
}

function num(row: string[], i: number): number {
  if (i < 0) return NaN;
  const value = row[i]?.trim();
  return value ? Number(value.replace(",", ".")) : NaN;
}

export type CsvKind = "points" | "blocks" | "collars" | "intervals" | "unknown";

export interface CsvMapping {
  kind: CsvKind;
  x: number;
  y: number;
  z: number;
  grade: number;
  hole: number;
  from: number;
  to: number;
  lith: number;
  dx: number;
  dy: number;
  dz: number;
}

export function detectCsv(table: CsvTable): CsvMapping {
  const h = table.headers;
  const x = findCol(h, ["x", "easting", "east", "xc", "xcentre", "xmorig"]);
  const y = findCol(h, ["y", "northing", "north", "yc", "ycentre", "ymorig"]);
  const z = findCol(h, ["z", "elevation", "elev", "rl", "zc", "zcentre", "zmorig"]);
  const grade = findCol(h, ["cu", "au", "grade", "ag", "zn", "pb", "cut", "gpt"]);
  const hole = findCol(h, ["hole", "holeid", "bhid", "dhid", "id"]);
  const from = findCol(h, ["from", "depthfrom", "fromm"]);
  const to = findCol(h, ["to", "depthto", "tom"]);
  const lith = findCol(h, ["lith", "lithology", "rock", "code"]);
  const dx = findCol(h, ["dx", "xinc", "sizex", "length"]);
  const dy = findCol(h, ["dy", "yinc", "sizey", "width"]);
  const dz = findCol(h, ["dz", "zinc", "sizez", "height"]);

  let kind: CsvKind = "unknown";
  if (hole >= 0 && from >= 0 && to >= 0) kind = "intervals";
  else if (x >= 0 && y >= 0 && z >= 0 && dx >= 0 && dy >= 0 && dz >= 0) kind = "blocks";
  else if (hole >= 0 && x >= 0 && y >= 0 && z >= 0 && from < 0) kind = "collars";
  else if (x >= 0 && y >= 0 && z >= 0 && (dx >= 0 || grade >= 0) && table.rows.length > 0 && dx >= 0)
    kind = "blocks";
  else if (x >= 0 && y >= 0 && z >= 0 && grade >= 0 && dx < 0) {
    const looksBlock = table.headers.some((name) => /inc|size|dx|xc|xcentre/i.test(name));
    kind = looksBlock ? "blocks" : "points";
  } else if (x >= 0 && y >= 0 && z >= 0) kind = "points";

  return { kind, x, y, z, grade, hole, from, to, lith, dx, dy, dz };
}

export function csvToObject(table: CsvTable, mapping = detectCsv(table)): Group {
  const group = new Group();
  group.name = "csv-layer";
  if (mapping.kind === "unknown") {
    throw new Error("CSV columns could not be mapped");
  }

  if (mapping.kind === "points") {
    const positions: number[] = [];
    const colors: number[] = [];
    const grades: number[] = [];
    const color = new Color();
    for (const row of table.rows) {
      const x = num(row, mapping.x);
      const y = num(row, mapping.y);
      const z = num(row, mapping.z);
      if (![x, y, z].every(Number.isFinite)) continue;
      positions.push(x, y, z);
      const g = num(row, mapping.grade);
      grades.push(Number.isFinite(g) ? g : 0);
    }
    const minG = Math.min(...grades, 0);
    const maxG = Math.max(...grades, 1);
    for (const g of grades) {
      rampColor((g - minG) / Math.max(1e-6, maxG - minG), color);
      colors.push(color.r, color.g, color.b);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
    const pts = new Points(
      geo,
      new PointsMaterial({ size: 4, vertexColors: true, sizeAttenuation: true }),
    );
    pts.userData.layerId = "csv-points";
    pts.userData.grades = grades;
    group.add(pts);
    return group;
  }

  if (mapping.kind === "blocks") {
    const records: ImportedBlock[] = [];
    const density = findCol(table.headers,["density","densitytm3","sg","bulkdensity","rho"]);
    const cu=findCol(table.headers,["cu","cupct","cupercent"]);
    const au=findCol(table.headers,["au","augt","augpt"]);
    const fe=findCol(table.headers,["fe","fepct","fepercent"]);
    for (const [i,row] of table.rows.entries()) {
      if (row.length !== table.headers.length) throw Error("CSV row "+(i+2)+": "+table.headers.length+" columns required");
      const read = (index:number) => {
        const value = num(row,index);
        return Number.isFinite(value) && value >= 0 ? value : null;
      };
      const x=num(row,mapping.x), y=num(row,mapping.y), z=num(row,mapping.z);
      const dx=num(row,mapping.dx), dy=num(row,mapping.dy), dz=num(row,mapping.dz);
      if (![x,y,z,dx,dy,dz,dx*dy*dz].every(Number.isFinite) || Math.min(dx,dy,dz)<=0) {
        throw Error("CSV row "+(i+2)+": X, Y, Z, DX, DY, DZ");
      }
      records.push({rid:i+1,x,y,z,dx,dy,dz,density:read(density)||null,
        cu:read(cu),au:read(au),fe:read(fe),lithology:row[mapping.lith] ?? ""});
    }
    if (!records.length) throw new Error("No block rows");
    const mesh = new InstancedMesh(
      new BoxGeometry(0.92,0.92,0.92),
      new MeshStandardMaterial({ roughness: 0.55 }),
      records.length,
    );
    const m = new Matrix4();
    records.forEach((b,i)=>{
      mesh.setMatrixAt(i,m.makeScale(b.dx,b.dy,b.dz).setPosition(b.x,b.y,b.z));
    });
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.userData.layerId = "csv-blocks";
    mesh.userData.records = records;
    group.add(mesh);
    return group;
  }

  const holes = new Map<string, { collar?: Vector3; intervals: Array<{ from: number; to: number; g: number; lith: string }> }>();
  if (mapping.kind === "collars") {
    for (const row of table.rows) {
      const id = row[mapping.hole] || `H${holes.size + 1}`;
      const x = num(row, mapping.x);
      const y = num(row, mapping.y);
      const z = num(row, mapping.z);
      if (![x, y, z].every(Number.isFinite)) continue;
      holes.set(id, { collar: new Vector3(x, y, z), intervals: [] });
    }
  } else {
    for (const row of table.rows) {
      const id = row[mapping.hole] || "H1";
      const entry = holes.get(id) ?? { intervals: [] };
      entry.intervals.push({
        from: num(row, mapping.from),
        to: num(row, mapping.to),
        g: Number.isFinite(num(row, mapping.grade)) ? num(row, mapping.grade) : 0,
        lith: mapping.lith >= 0 ? row[mapping.lith] : "default",
      });
      if (!entry.collar && mapping.x >= 0) {
        const x = num(row, mapping.x);
        const y = num(row, mapping.y);
        const z = num(row, mapping.z);
        if ([x, y, z].every(Number.isFinite)) entry.collar = new Vector3(x, y, z);
      }
      holes.set(id, entry);
    }
  }

  const collarGeo = new SphereGeometry(2, 10, 8);
  const collarMat = new MeshStandardMaterial({ color: "#f8fafc" });
  const intervalGeo = new CylinderGeometry(1, 1, 1, 8);
  intervalGeo.rotateX(Math.PI / 2);
  let auto = 0;
  for (const [id, hole] of holes) {
    const collar = hole.collar ?? new Vector3(auto * 20, 0, 0);
    auto += 1;
    const marker = new Mesh(collarGeo, collarMat);
    marker.position.copy(collar);
    marker.userData = { layerId: "csv-drill", holeId: id, kind: "collar" };
    group.add(marker);
    const maxDepth = hole.intervals.reduce((m, iv) => Math.max(m, iv.to), 80);
    const toe = collar.clone().add(new Vector3(0, 0, -maxDepth));
    group.add(
      new Line(new BufferGeometry().setFromPoints([collar, toe]), new LineBasicMaterial({ color: "#94a3b8" })),
    );
    for (const iv of hole.intervals) {
      if (!Number.isFinite(iv.from) || !Number.isFinite(iv.to)) continue;
      const a = collar.clone().add(new Vector3(0, 0, -iv.from));
      const b = collar.clone().add(new Vector3(0, 0, -iv.to));
      const seg = new Mesh(
        intervalGeo,
        new MeshStandardMaterial({
          color: iv.lith && iv.lith !== "default" ? lithologyColor(iv.lith) : rampColor(Math.min(1, iv.g)),
        }),
      );
      seg.position.copy(a.clone().add(b).multiplyScalar(0.5));
      seg.scale.set(1, 1, a.distanceTo(b));
      seg.lookAt(b);
      seg.userData = { layerId: "csv-drill", holeId: id, kind: "interval", cu: iv.g, lithology: iv.lith, from: iv.from, to: iv.to };
      group.add(seg);
    }
  }
  return group;
}
