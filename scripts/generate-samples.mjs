import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const dir = path.resolve("frontend/public/samples");
await mkdir(dir, { recursive: true });

const points = ["x,y,z,cu"];
for (let i = 0; i < 180; i++) {
  const x = 452000 + (i % 18) * 8;
  const y = 5312000 + Math.floor(i / 18) * 8;
  const z = 1180 + Math.sin(i / 7) * 12;
  const cu = 0.15 + (i % 9) * 0.08;
  points.push(`${x},${y},${z.toFixed(2)},${cu.toFixed(3)}`);
}
await writeFile(path.join(dir, "points.csv"), points.join("\n"));

const blocks = ["xc,yc,zc,dx,dy,dz,cu,au"];
for (let z = 1140; z <= 1220; z += 10) {
  for (let y = 5311920; y <= 5312080; y += 12) {
    for (let x = 451920; x <= 452080; x += 12) {
      const dx = (x - 452000) / 70;
      const dy = (y - 5312000) / 55;
      const dz = (z - 1190) / 40;
      const cu = 0.1 + Math.exp(-(dx * dx + dy * dy + dz * dz)) * 1.3;
      if (cu < 0.22) continue;
      blocks.push(`${x},${y},${z},12,12,10,${cu.toFixed(3)},${(cu * 1.2).toFixed(3)}`);
    }
  }
}
await writeFile(path.join(dir, "blocks.csv"), blocks.join("\n"));

const obj = ["# pit shell sample", "o pit_shell"];
const verts = [];
const faces = [];
const rings = 10;
const segs = 24;
for (let r = 0; r <= rings; r++) {
  const t = r / rings;
  const radius = 40 + t * 90;
  const z = 1140 + t * 90;
  for (let s = 0; s < segs; s++) {
    const a = (s / segs) * Math.PI * 2;
    verts.push([452000 + Math.cos(a) * radius, 5312000 + Math.sin(a) * radius * 0.9, z]);
  }
}
for (const v of verts) obj.push(`v ${v[0].toFixed(3)} ${v[1].toFixed(3)} ${v[2].toFixed(3)}`);
for (let r = 0; r < rings; r++) {
  for (let s = 0; s < segs; s++) {
    const a = r * segs + s + 1;
    const b = r * segs + ((s + 1) % segs) + 1;
    const c = (r + 1) * segs + s + 1;
    const d = (r + 1) * segs + ((s + 1) % segs) + 1;
    faces.push(`f ${a} ${c} ${b}`, `f ${b} ${c} ${d}`);
  }
}
obj.push(...faces);
await writeFile(path.join(dir, "pit_shell.obj"), obj.join("\n"));

const dxf = `0
SECTION
2
ENTITIES
0
LINE
8
0
10
451900
20
5311900
30
1280
11
452100
21
5311900
31
1280
0
LINE
8
0
10
451900
20
5312100
30
1260
11
452100
21
5312100
31
1260
0
LWPOLYLINE
8
0
90
5
70
1
10
451940
20
5311940
10
452060
20
5311940
10
452080
20
5312060
10
451960
20
5312080
10
451940
20
5311940
0
POINT
8
0
10
452000
20
5312000
30
1275
0
3DFACE
8
0
10
451980
20
5311980
30
1240
11
452020
21
5311980
31
1240
12
452020
22
5312020
32
1230
13
451980
23
5312020
33
1230
0
ENDSEC
0
EOF
`;
await writeFile(path.join(dir, "strings.dxf"), dxf);

const str = `strings.str,28-Dec-26,
0,0.000,0.000,0.000
1,5311940.000,451940.000,1278.000,0
1,5312060.000,451960.000,1274.000,0
1,5312080.000,452080.000,1268.000,0
0,0.000,0.000,0.000
2,5311920.000,452000.000,1282.000,0
2,5312000.000,452040.000,1270.000,0
0,0.000,0.000,0.000
0,0.000,0.000,0.000
`;
await writeFile(path.join(dir, "strings.str"), str);

const dtmPoints = [];
const dtmTris = [];
let id = 1;
const ids = [];
for (let j = 0; j < 6; j++) {
  ids[j] = [];
  for (let i = 0; i < 6; i++) {
    const x = 451940 + i * 24;
    const y = 5311940 + j * 24;
    const z = 1240 + Math.sin(i / 2) * 8 + j;
    dtmPoints.push(`${id},${y.toFixed(3)},${x.toFixed(3)},${z.toFixed(3)}`);
    ids[j][i] = id;
    id += 1;
  }
}
let tid = 1;
for (let j = 0; j < 5; j++) {
  for (let i = 0; i < 5; i++) {
    const a = ids[j][i], b = ids[j][i + 1], c = ids[j + 1][i], d = ids[j + 1][i + 1];
    dtmTris.push(`${tid++},${a},${c},${b},0,0,0`);
    dtmTris.push(`${tid++},${b},${c},${d},0,0,0`);
  }
}
const dtm = ["pit.dtm,28-Dec-26,", "0,0.000,0.000,0.000", ...dtmPoints, "0,0.000,0.000,0.000", ...dtmTris, "0,0,0,0"].join("\n");
await writeFile(path.join(dir, "pit.dtm"), dtm);

const dat = ["xc\tyc\tzc\tdx\tdy\tdz\tcu\tau\tfe"];
for (const line of blocks.slice(1, 80)) {
  const [xc, yc, zc, dx, dy, dz, cu, au] = line.split(",");
  dat.push(`${xc}\t${yc}\t${zc}\t${dx}\t${dy}\t${dz}\t${cu}\t${au}\t${(Number(cu) * 18).toFixed(2)}`);
}
await writeFile(path.join(dir, "blocks.dat"), dat.join("\n"));

const geojson = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { id: "license-upload", name: "Uploaded license", kind: "polygon" },
      geometry: { type: "Polygon", coordinates: [[[106.84, 43.00], [106.86, 43.00], [106.86, 43.016], [106.84, 43.016], [106.84, 43.00]]] },
    },
  ],
};
await writeFile(path.join(dir, "gis.geojson"), JSON.stringify(geojson, null, 2));
console.log("Wrote sample files to", dir);
