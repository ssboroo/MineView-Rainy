import { BufferAttribute, BufferGeometry, Color, Points, PointsMaterial } from "three";
import { parse } from "@loaders.gl/core";
import { LASLoader } from "@loaders.gl/las";
import { rampColor } from "../colors";

export async function parseLasFile(file: File): Promise<Points> {
  const data = await parse(await file.arrayBuffer(), LASLoader,{worker:false});
  const positions = data.attributes?.POSITION?.value as Float32Array | undefined;
  if (!positions?.length) throw new Error("LAS file has no positions");
  const intensity = data.attributes?.INTENSITY?.value as Uint16Array | undefined;
  const colors = new Float32Array(positions.length);
  const color = new Color();
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 2; i < positions.length; i += 3) {
    minZ = Math.min(minZ, positions[i]);
    maxZ = Math.max(maxZ, positions[i]);
  }
  for (let i = 0, p = 0; i < positions.length; i += 3, p++) {
    const t = intensity ? intensity[p] / 65535 : (positions[i + 2] - minZ) / Math.max(1e-6, maxZ - minZ);
    rampColor(t, color);
    colors[i] = color.r;
    colors[i + 1] = color.g;
    colors[i + 2] = color.b;
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(positions, 3));
  geo.setAttribute("color", new BufferAttribute(colors, 3));
  const cloud = new Points(geo, new PointsMaterial({ size: 2.2, vertexColors: true }));
  cloud.userData.layerId = "las-cloud";
  cloud.userData.pointCount = positions.length / 3;
  return cloud;
}
