import {periods,type WindowMode} from "./schedule";
import { Color, Matrix4, type InstancedMesh } from "three";
import { rampColor } from "./colors";

export type Metal = "cu" | "au" | "fe";
export interface ImportedBlock {
  stage?: string;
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
  remoteId?: string;
  mesh: InstancedMesh;
  periods: string[];
  rows: ImportedBlock[];
  metals: Metal[];
  rocks: string[];
  maxima: Record<Metal, number>;
}

export function blockSource(id: string, name: string, mesh: InstancedMesh): BlockSource {
  const rows: ImportedBlock[] = mesh.userData.records;
  const remote=mesh.userData.remote?.info;
  if(remote)return {id,name,mesh,rows,remoteId:remote.id,periods:remote.periods,rocks:remote.rocks,metals:remote.metals,maxima:remote.maxima};
  const fields: Metal[] = ["cu","au","fe"];
  const metals = fields.filter(f => rows.every(b => b[f] !== null));
  const maxima = {cu:0,au:0,fe:0};
  for (const b of rows) for (const f of metals) maxima[f] = Math.max(maxima[f], b[f]!);
  const timeline=rows.some(b=>b.stage!==undefined)?periods(rows.map(b=>b.stage??"")):[];
  return {periods:timeline,id,name,mesh,rows,metals,maxima,rocks:[...new Set(rows.map(b=>b.lithology))].sort()};
}

export interface BlockFilter {
  metal: Metal | null;
  cutoff: number;
  stage?: string;
  mode?: WindowMode;
  window?: [number,number,number,number];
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
  const idx=filter.stage===undefined?-1:source.periods.indexOf(filter.stage);
  if(filter.stage!==undefined && idx<0)throw Error("Unknown stage");
  const allowed=idx<0?null:new Set(filter.mode==="remaining"?source.periods.slice(idx+1):
    filter.mode==="cumulative"?source.periods.slice(0,idx+1):[filter.stage]);
  for (const b of rows) {
    if(allowed && !allowed.has(b.stage))continue;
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
  const columns: (keyof ImportedBlock)[] = ["rid","x","y","z","dx","dy","dz","density","cu","au","fe","lithology"];
  if(result.selected[0]?.stage!==undefined)columns.push("stage");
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
