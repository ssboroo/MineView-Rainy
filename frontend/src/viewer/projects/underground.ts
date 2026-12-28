import {
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  TubeGeometry,
  Vector3,
} from "three";

const ORIGIN = { x: 448200, y: 5308600, z: 1210 };

function tube(points: Vector3[], radius: number, color: string, layerId: string): Mesh {
  const curve = new CatmullRomCurve3(points);
  const geo = new TubeGeometry(curve, Math.max(24, points.length * 8), radius, 10, false);
  const mesh = new Mesh(geo, new MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05 }));
  mesh.userData.layerId = layerId;
  return mesh;
}

function declinePoints(): Vector3[] {
  const pts: Vector3[] = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    const ang = t * Math.PI * 4.2;
    const r = 38;
    pts.push(
      new Vector3(
        ORIGIN.x + Math.cos(ang) * r,
        ORIGIN.y + Math.sin(ang) * r,
        ORIGIN.z - t * 168,
      ),
    );
  }
  return pts;
}

function levelDrift(z: number, yOff: number, length: number): Vector3[] {
  return [
    new Vector3(ORIGIN.x - length / 2, ORIGIN.y + yOff, z),
    new Vector3(ORIGIN.x + length / 2, ORIGIN.y + yOff, z),
  ];
}

export function createUndergroundScene(): Group {
  const group = new Group();
  group.name = "underground";

  const decline = tube(declinePoints(), 3.4, "#8b9bb0", "decline");
  group.add(decline);

  const levels = [ORIGIN.z - 40, ORIGIN.z - 80, ORIGIN.z - 120, ORIGIN.z - 155];
  levels.forEach((z, i) => {
    group.add(tube(levelDrift(z, 0, 180), 2.8, "#94a3b8", "drifts"));
    group.add(tube(levelDrift(z, 28, 140), 2.4, "#7c8aa0", "drifts"));
    group.add(
      tube(
        [
          new Vector3(ORIGIN.x, ORIGIN.y, z),
          new Vector3(ORIGIN.x, ORIGIN.y + 28, z),
        ],
        2.3,
        "#7c8aa0",
        "drifts",
      ),
    );
    const stopeGeo = new CylinderGeometry(10 + i, 12 + i, 22, 10);
    stopeGeo.rotateX(Math.PI / 2);
    const stope = new Mesh(
      stopeGeo,
      new MeshStandardMaterial({ color: "#b45309", roughness: 0.65, transparent: true, opacity: 0.82 }),
    );
    stope.position.set(ORIGIN.x + 46, ORIGIN.y + 14, z - 8);
    stope.userData.layerId = "stopes";
    group.add(stope);
    const stope2 = stope.clone();
    stope2.position.set(ORIGIN.x - 52, ORIGIN.y + 14, z - 8);
    group.add(stope2);
  });

  const shaftMat = new MeshStandardMaterial({ color: "#38bdf8", roughness: 0.45 });
  for (const [x, y] of [
    [ORIGIN.x + 70, ORIGIN.y - 36],
    [ORIGIN.x - 74, ORIGIN.y - 30],
  ]) {
    const shaftGeo = new CylinderGeometry(3.2, 3.2, 180, 12);
    shaftGeo.rotateX(Math.PI / 2);
    const shaft = new Mesh(shaftGeo, shaftMat);
    shaft.position.set(x, y, ORIGIN.z - 90);
    shaft.userData.layerId = "vent";
    group.add(shaft);
  }

  const oreGeo = new CylinderGeometry(18, 26, 130, 16, 1, true);
  oreGeo.rotateX(Math.PI / 2);
  const ore = new Mesh(
    oreGeo,
    new MeshStandardMaterial({
      color: "#d4a054",
      wireframe: true,
      transparent: true,
      opacity: 0.9,
    }),
  );
  ore.position.set(ORIGIN.x, ORIGIN.y + 16, ORIGIN.z - 95);
  ore.userData.layerId = "orebody";
  group.add(ore);

  const collarGeo = new CylinderGeometry(8, 10, 4, 16);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new Mesh(
    collarGeo,
    new MeshStandardMaterial({ color: "#64748b" }),
  );
  collar.position.set(ORIGIN.x + 38, ORIGIN.y, ORIGIN.z + 1);
  collar.userData.layerId = "decline";
  group.add(collar);

  group.userData.origin = ORIGIN;
  return group;
}
