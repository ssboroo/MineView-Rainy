import { Color, Matrix4, type InstancedMesh } from "three";
import { rampColor } from "./colors";

export type Metal = "cu" | "au" | "fe";
export interface ImportedBlock {
  rid: number;
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  density: number | null;
  cu: number | null; au: number | null; fe: number | null;
  lithology: string;
}

export interface BlockSource {
  id: string;
  name: string;
  mesh: InstancedMesh;
  rows: ImportedBlock[];
  metals: Metal[];
  rocks: string[];
  maxima: Record<Metal, number>;
}

export function blockSource(id: string, name: string, mesh: InstancedMesh): BlockSource {
  const rows: ImportedBlock[] = mesh.userData.records;
  const fields: Metal[] = ["cu","au","fe"];
  const metals = fields.filter(f => rows.every(b => b[f] !== null));
  const maxima = {cu:0,au:0,fe:0};
  for (const b of rows) for (const f of metals) maxima[f] = Math.max(maxima[f], b[f]!);
  return {id,name,mesh,rows,metals,maxima,rocks:[...new Set(rows.map(b=>b.lithology))].sort()};
}

export interface BlockFilter {
  metal: Metal | null;
  cutoff: number;
  rock: string | null;
}

// Compact instances in the same order as the exported rows, preserving original row IDs.
export function filterBlocks(source: BlockSource, filter: BlockFilter) {
  const {mesh, rows} = source;
  const {metal, cutoff, rock} = filter;
  if (metal && !source.metals.includes(metal)) throw Error("Incomplete grade field");
  const selected: ImportedBlock[] = [];
  const matrix = new Matrix4();
  const color = new Color();
  let volume = 0, tonnes = 0, weighted = 0, missingDensity = 0;
  for (const b of rows) {
    if (rock !== null && b.lithology !== rock) continue;
    const grade = metal ? b[metal]! : 0;
    if (metal && grade < cutoff) continue;
    const v = b.dx*b.dy*b.dz;
    volume += v;
    if (b.density === null) missingDensity++;
    else {
      const mass = v*b.density;
      tonnes += mass;
      weighted += grade*mass;
    }
    matrix.makeScale(b.dx,b.dy,b.dz).setPosition(b.x,b.y,b.z);
    mesh.setMatrixAt(selected.length,matrix);
    if (metal) rampColor(grade/(source.maxima[metal] || 1),color);
    else color.set("#a0a8af");
    mesh.setColorAt(selected.length,color);
    selected.push(b);
  }
  mesh.userData.importMetal = metal;
  mesh.count = selected.length;
  mesh.userData.rows = selected;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  const summary = {
    source: source.name, filter, blockCount: selected.length, total: rows.length,
    volumeM3: volume, missingDensity, tonnage: missingDensity ? null : tonnes,
    averageGrade: metal && !missingDensity && tonnes > 0 ? weighted / tonnes : null,
    gradeUnit: metal === "au" ? "g/t" : metal ? "%" : null,
  };
  return {summary, selected};
}

export type BlockResult = ReturnType<typeof filterBlocks>;

export function reportBlob(result: BlockResult, format:"json"|"csv") {
  if (format==="json") return new Blob([JSON.stringify(result.summary,null,2)],{type:"application/json"});
  const columns = ["rid","x","y","z","dx","dy","dz","density","cu","au","fe","lithology"] as const;
  const parts = [columns.join(",")+"\r\n"];
  let chunk="";
  for (const b of result.selected) {
    chunk += columns.map(key=>{
      const value=b[key];
      if (typeof value!=="string") return value ?? "";
      const text = /^[=+@-]/.test(value) ? "'"+value : value;
      return '"'+text.replaceAll('"','""')+'"';
    }).join(",")+"\r\n";
    if(chunk.length>=262144){ parts.push(chunk);chunk=""; }
  }
  return new Blob([...parts,chunk],{type:"text/csv;charset=utf-8"});
}
