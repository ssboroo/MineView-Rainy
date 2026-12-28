import {
  CylinderGeometry,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  BufferGeometry,
  Vector3,
  IcosahedronGeometry,
} from "three";
import { lithologyColor } from "../colors";
import type { DrillHole } from "./openPit";

const ORIGIN = { x: 455600, y: 5315400, z: 1345 };

function trace(hole: DrillHole, depth: number): Vector3 {
  const az = (hole.azimuth * Math.PI) / 180;
  const dip = (hole.dip * Math.PI) / 180;
  const horiz = Math.cos(dip) * depth;
  return new Vector3(
    hole.collar.x + Math.sin(az) * horiz,
    hole.collar.y + Math.cos(az) * horiz,
    hole.collar.z + Math.sin(dip) * depth,
  );
}

function surfaceZ(x: number, y: number): number {
  return ORIGIN.z + 12 * Math.sin(x / 90) * Math.cos(y / 110);
}

export function createExplorationScene(): { group: Group; holes: DrillHole[] } {
  const group = new Group();
  group.name = "exploration";
  const holes: DrillHole[] = [];
  const lithSeq = ["OVBN", "SAP", "GRD", "SCH", "QV", "ORE", "SCH"];

  let n = 1;
  for (let iy = -3; iy <= 3; iy++) {
    for (let ix = -3; ix <= 3; ix++) {
      if ((ix + iy) % 2 === 0 && Math.abs(ix) + Math.abs(iy) > 4) continue;
      const lx = ix * 36;
      const ly = iy * 34;
      const hole: DrillHole = {
        id: `EX-${String(n).padStart(3, "0")}`,
        collar: new Vector3(ORIGIN.x + lx, ORIGIN.y + ly, surfaceZ(lx, ly)),
        azimuth: 35 + ix * 6,
        dip: -65 - (Math.abs(iy) % 3) * 4,
        length: 140 + ((ix * iy + 20) % 7) * 6,
        intervals: [],
      };
      for (let d = 0; d < hole.length; d += 5) {
        const p = trace(hole, d + 2.5);
        const dx = (p.x - ORIGIN.x) / 80;
        const dy = (p.y - ORIGIN.y - 10) / 60;
        const dz = (p.z - (ORIGIN.z - 80)) / 40;
        const body = Math.exp(-(dx * dx + dy * dy + dz * dz));
        const cu = 0.04 + body * 1.6;
        hole.intervals.push({
          holeId: hole.id,
          from: d,
          to: Math.min(hole.length, d + 5),
          cu,
          au: cu * 1.15,
          lithology: cu > 0.4 ? "ORE" : lithSeq[Math.min(lithSeq.length - 1, Math.floor(d / 22))],
        });
      }
      holes.push(hole);
      n += 1;
    }
  }

  const collarGeo = new SphereGeometry(2.4, 12, 10);
  const collarMat = new MeshStandardMaterial({ color: "#f8fafc" });
  const intervalGeo = new CylinderGeometry(1.2, 1.2, 1, 8);
  intervalGeo.rotateX(Math.PI / 2);

  for (const hole of holes) {
    const collar = new Mesh(collarGeo, collarMat);
    collar.position.copy(hole.collar);
    collar.userData = { layerId: "collars", holeId: hole.id, kind: "collar" };
    group.add(collar);

    for (const iv of hole.intervals) {
      const a = trace(hole, iv.from);
      const b = trace(hole, iv.to);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const seg = new Mesh(
        intervalGeo,
        new MeshStandardMaterial({ color: lithologyColor(iv.lithology) }),
      );
      seg.position.copy(mid);
      seg.scale.set(1, 1, a.distanceTo(b));
      seg.lookAt(b);
      seg.userData = {
        layerId: "assays",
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
    const toe = trace(hole, hole.length);
    const line = new Line(
      new BufferGeometry().setFromPoints([hole.collar, toe]),
      new LineBasicMaterial({ color: "#94a3b8" }),
    );
    line.userData.layerId = "traces";
    group.add(line);
  }

  const shell = new Mesh(
    new IcosahedronGeometry(62, 2),
    new MeshStandardMaterial({
      color: "#e0b15a",
      wireframe: true,
      transparent: true,
      opacity: 0.85,
    }),
  );
  shell.scale.set(1.35, 0.9, 0.7);
  shell.position.set(ORIGIN.x, ORIGIN.y + 8, ORIGIN.z - 82);
  shell.userData.layerId = "orebody";
  group.add(shell);

  return { group, holes };
}
