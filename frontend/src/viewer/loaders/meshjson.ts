import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";

interface MeshJson {
  vertices?: number[][] | number[];
  positions?: number[];
  faces?: number[][] | number[];
  indices?: number[];
  triangles?: number[][];
}

function flattenVertices(data: MeshJson): number[] {
  if (Array.isArray(data.positions) && data.positions.length) return data.positions;
  const verts = data.vertices;
  if (!verts) return [];
  if (typeof verts[0] === "number") return verts as number[];
  return (verts as number[][]).flat();
}

function flattenFaces(data: MeshJson): number[] {
  if (Array.isArray(data.indices) && data.indices.length) return data.indices;
  const faces = data.faces ?? data.triangles;
  if (!faces) return [];
  if (typeof faces[0] === "number") return faces as number[];
  return (faces as number[][]).flat();
}

export function parseMeshJson(text: string): Group {
  const data = JSON.parse(text) as MeshJson;
  const positions = flattenVertices(data);
  const indices = flattenFaces(data);
  if(positions.length%3||!positions.every(Number.isFinite)||indices.length%3||indices.some(i=>!Number.isInteger(i)||i<0||i>=positions.length/3))throw Error("Invalid mesh coordinates or triangle indices")
  if (positions.length < 9) throw new Error("JSON mesh has no vertices");
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  if (indices.length) geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, new MeshStandardMaterial({ color: "#d4a054", roughness: 0.7, side: 2 }));
  mesh.userData.layerId = "json-mesh";
  const group = new Group();
  group.add(mesh);
  return group;
}
