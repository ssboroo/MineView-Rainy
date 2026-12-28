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
  SphereGeometry,
  Vector3,
} from "three";
import { rampColor } from "../colors";
import { smoothNoise } from "../math";

export interface BlockRecord {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  cu: number;
  au: number;
  fe: number;
  lithology: string;
  density: number;
}

export interface DrillInterval {
  holeId: string;
  from: number;
  to: number;
  cu: number;
  au: number;
  lithology: string;
}

export interface DrillHole {
  id: string;
  collar: Vector3;
  azimuth: number;
  dip: number;
  length: number;
  intervals: DrillInterval[];
}

export interface OpenPitScene {
  group: Group;
  blocks: BlockRecord[];
  blockMesh: InstancedMesh;
  holes: DrillHole[];
  surface: Mesh;
}

const ORIGIN = { x: 452000, y: 5312000, z: 1280 };

function topo(x: number, y: number): number {
  return ORIGIN.z + 18 * smoothNoise(x / 180, y / 180) + 8 * smoothNoise(x / 70, y / 70);
}

function pitElevation(x: number, y: number): number {
  const r = Math.hypot(x, y * 0.92);
  const rim = 210;
  const floorR = 48;
  const floorZ = ORIGIN.z - 145;
  const surface = topo(x, y);
  if (r >= rim) return surface;
  const t = (rim - r) / (rim - floorR);
  const raw = surface - t * (surface - floorZ);
  const bench = 12;
  const stepped = Math.floor(raw / bench) * bench + 1.2;
  const roadAngle = Math.atan2(y, x);
  const roadR = rim - ((roadAngle + Math.PI) / (Math.PI * 2)) * (rim - floorR);
  const onRoad = Math.abs(r - roadR) < 9 && r < rim - 4;
  if (onRoad) {
    const roadZ = surface - ((rim - r) / (rim - floorR)) * (surface - floorZ);
    return roadZ;
  }
  return Math.max(floorZ, Math.min(surface, stepped));
}

function buildSurface(): Mesh {
  const n = 128;
  const extent = 280;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new Color();
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = -extent + (i / n) * extent * 2;
      const y = -extent + (j / n) * extent * 2;
      const z = pitElevation(x, y);
      positions.push(ORIGIN.x + x, ORIGIN.y + y, z);
      const t = (z - (ORIGIN.z - 150)) / 190;
      color.set("#625c58").lerp(new Color("#e2bb8b"), Math.min(1, t));
      color.multiplyScalar(0.85 + 0.16 * smoothNoise(x / 9, y / 9) + 0.08 * Math.sin(z * 1.4));
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      const b = a + 1;
      const c = a + (n + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  // Back and side strata leave a viewing window toward the ore body.
  const strata = ["#bf9466","#98674c","#74615c","#574849","#946954","#5c5458","#45424c"];
  for (const edge of [0,1,2,3]) {
    const start = positions.length/3;
    const samples = 32;
    for(let i=0;i<=n;i++){
      const u = extent*(2*i/n-1);
      const x = edge===0 ? -extent : edge===1 ? extent : u;
      const y = edge===2 ? extent : edge===3 ? -extent : u;
      const top = pitElevation(x,y);
      const base = edge===3 ? 1258 : 960;
      for(let j=0;j<=samples;j++){
        const z=top+(base-top)*j/samples;
        const band=Math.floor((top-z+6*Math.sin(u/33))/32);
        color.set(strata[Math.min(strata.length-1,Math.max(0,band))]);
        color.multiplyScalar(0.85+0.12*Math.sin(j*7+u/29));
        positions.push(ORIGIN.x+x,ORIGIN.y+y,z);
        colors.push(color.r,color.g,color.b);
        if(i && j){
          const a=start+i*(samples+1)+j, b=a-samples-1;
          indices.push(a,b,b-1,a,b-1,a-1);
        }
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
    flatShading: false,
  });
  const mesh = new Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = "pit-surface";
  mesh.userData.layerId = "surface";
  mesh.userData.elevationColors = colors.slice();
  return mesh;
}

function gradeAt(x: number, y: number, z: number): { cu: number; au: number; fe: number; lithology: string } {
  const dx = (x - ORIGIN.x - 12) / 70;
  const dy = (y - ORIGIN.y + 8) / 55;
  const dz = (z - (ORIGIN.z - 195) - 0.44*(x-ORIGIN.x)) / 56;
  const body = Math.exp(-(dx * dx + dy * dy + dz * dz));
  const vein = Math.exp(-(((x - ORIGIN.x + 30) / 28) ** 2 + ((y - ORIGIN.y - 20) / 80) ** 2 + ((z - (ORIGIN.z - 175)) / 46) ** 2));
  const cu = 0.12 + body * 1.45 + vein * 0.62 + 0.05 * smoothNoise(x / 25, y / 25);
  const au = 0.08 + body * 1.95 + vein * 1.05;
  const fe = 8 + body * 22 + vein * 4;
  return { cu, au, fe, lithology: cu > 0.45 ? "ORE" : "WST" };
}

function buildBlocks(): { records: BlockRecord[]; mesh: InstancedMesh } {
  const records: BlockRecord[] = [];
  const dx = 12;
  const dy = 12;
  const dz = 10;
  for (let z = ORIGIN.z - 300; z <= ORIGIN.z - 20; z += dz) {
    for (let y = ORIGIN.y - 120; y <= ORIGIN.y + 120; y += dy) {
      for (let x = ORIGIN.x - 130; x <= ORIGIN.x + 130; x += dx) {
        const g = gradeAt(x, y, z);
        if (g.cu < 0.22) continue;
        const localX = x - ORIGIN.x;
        const localY = y - ORIGIN.y;
        if (z > pitElevation(localX, localY) - 4) continue;
        records.push({ x, y, z, dx, dy, dz, cu: g.cu, au: g.au, fe: g.fe, lithology: g.lithology, density: 2.72 });
      }
    }
  }
  const geo = new BoxGeometry(dx * 0.92, dy * 0.92, dz * 0.92);
  const mat = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.08 });
  const mesh = new InstancedMesh(geo, mat, records.length);
  mesh.name = "block-model";
  mesh.userData.layerId = "blocks";
  mesh.instanceMatrix.setUsage(35048);
  const m = new Matrix4();
  const color = new Color();
  records.forEach((b, i) => {
    m.makeTranslation(b.x, b.y, b.z);
    mesh.setMatrixAt(i, m);
    rampColor((b.cu - 0.2) / 1.4, color);
    mesh.setColorAt(i, color);
  });
  mesh.instanceColor!.needsUpdate = true;
  return { records, mesh };
}

function holeTrace(hole: DrillHole, depth: number): Vector3 {
  const az = (hole.azimuth * Math.PI) / 180;
  const dip = (hole.dip * Math.PI) / 180;
  const horiz = Math.cos(dip) * depth;
  return new Vector3(
    hole.collar.x + Math.sin(az) * horiz,
    hole.collar.y + Math.cos(az) * horiz,
    hole.collar.z + Math.sin(dip) * depth,
  );
}

function buildHoles(): { group: Group; holes: DrillHole[] } {
  const group = new Group();
  group.name = "drillholes";
  const holes: DrillHole[] = [];
  const lith = ["OVBN", "SAP", "GRD", "ORE", "SCH"];
  let n = 1;
  for (let iy = -2; iy <= 2; iy++) {
    for (let ix = -2; ix <= 2; ix++) {
      const lx = ix * 42 + (iy % 2) * 12;
      const ly = iy * 40;
      const collar = new Vector3(ORIGIN.x + lx, ORIGIN.y + ly, pitElevation(lx, ly) + 0.4);
      const hole: DrillHole = {
        id: `CU-${String(n).padStart(3, "0")}`,
        collar,
        azimuth: 20 + ix * 8,
        dip: -72 - (iy + 2) * 2,
        length: 160 + ((ix + iy + 8) % 5) * 8,
        intervals: [],
      };
      for (let d = 0; d < hole.length; d += 4) {
        const p = holeTrace(hole, d + 2);
        const g = gradeAt(p.x, p.y, p.z);
        hole.intervals.push({
          holeId: hole.id,
          from: d,
          to: d + 4,
          cu: g.cu,
          au: g.au,
          lithology: g.cu > 0.45 ? "ORE" : lith[Math.min(4, Math.floor(d / 35))],
        });
      }
      holes.push(hole);
      n += 1;
    }
  }

  const collarGeo = new SphereGeometry(2.2, 12, 10);
  const collarMat = new MeshStandardMaterial({ color: "#f8fafc", roughness: 0.4 });
  const intervalGeo = new CylinderGeometry(1.15, 1.15, 1, 8);
  intervalGeo.rotateX(Math.PI / 2);

  for (const hole of holes) {
    const collar = new Mesh(collarGeo, collarMat);
    collar.position.copy(hole.collar);
    collar.userData = { layerId: "drillholes", holeId: hole.id, kind: "collar" };
    group.add(collar);

    for (const iv of hole.intervals) {
      const a = holeTrace(hole, iv.from);
      const b = holeTrace(hole, iv.to);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const len = a.distanceTo(b);
      const seg = new Mesh(intervalGeo, new MeshStandardMaterial({ color: rampColor((iv.cu - 0.15) / 1.4) }));
      seg.position.copy(mid);
      seg.scale.set(1, 1, len);
      seg.lookAt(b);
      seg.userData = {
        layerId: "drillholes",
        holeId: hole.id,
        kind: "interval",
        from: iv.from,
        to: iv.to,
        cu: iv.cu,
        au: iv.au,
        lithology: iv.lithology,
      };
      group.add(seg);
    }

    const toe = holeTrace(hole, hole.length);
    const lineGeo = new BufferGeometry().setFromPoints([hole.collar, toe]);
    const line = new Line(lineGeo, new LineBasicMaterial({ color: "#cbd5e1" }));
    line.userData.layerId = "drillholes";
    group.add(line);
  }
  return { group, holes };
}

export function createOpenPitScene(): OpenPitScene {
  const group = new Group();
  group.name = "openpit";
  const surface = buildSurface();
  const { records, mesh } = buildBlocks();
  const drills = buildHoles();
  group.add(surface, mesh, drills.group);
  return { group, blocks: records, blockMesh: mesh, holes: drills.holes, surface };
}

export function applyBlockCutoff(
  mesh: InstancedMesh,
  records: BlockRecord[],
  cutoff: number,
  field: "cu" | "au" | "fe",
  lithology?: string,
  ceiling = Infinity,
): { visible: number; tonnage: number; avg: number } {
  const m = new Matrix4();
  const hidden = new Matrix4().makeScale(0, 0, 0);
  let visible = 0;
  let tonnes = 0;
  let gradeSum = 0;
  records.forEach((b, i) => {
    const g = field === "cu" ? b.cu : field === "au" ? b.au : b.fe;
    if (b.z <= ceiling && g >= cutoff && (!lithology || lithology === "all" || b.lithology === lithology)) {
      m.makeTranslation(b.x, b.y, b.z);
      mesh.setMatrixAt(i, m);
      const vol = b.dx * b.dy * b.dz;
      const t = vol * b.density;
      tonnes += t;
      gradeSum += g * t;
      visible += 1;
    } else {
      hidden.makeTranslation(b.x, b.y, b.z);
      hidden.scale(new Vector3());
      mesh.setMatrixAt(i, hidden);
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  return { visible, tonnage: tonnes, avg: tonnes > 0 ? gradeSum / tonnes : 0 };
}

export function recolorBlocks(mesh: InstancedMesh, records: BlockRecord[], field: "cu" | "au" | "fe" | "lithology"): void {
  const color = new Color();
  records.forEach((b, i) => {
    if (field === "lithology") {
      color.set(b.lithology === "ORE" ? "#d4a054" : "#64748b");
    } else {
      const g = field === "cu" ? b.cu : field === "au" ? b.au : b.fe;
      const t = field === "cu" ? (g - 0.2) / 1.4 : field === "au" ? (g - 0.1) / 2.2 : (g - 8) / 24;
      rampColor(t, color);
    }
    mesh.setColorAt(i, color);
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
