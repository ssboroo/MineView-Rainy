import proj4 from "proj4"
import {definitions} from "../../engines/project"
import {Line,LineBasicMaterial,Points,PointsMaterial,Vector3} from "three"

function geoLayer(data:any,epsg:number){
  if(!definitions[epsg])throw Error("Unsupported EPSG "+epsg)
  const project=proj4("EPSG:4326",definitions[epsg])
  const group=new Group()
  function point(c:number[]){
    if(!Array.isArray(c)||c.length<2||!c.every(Number.isFinite)||Math.abs(c[0])>180||Math.abs(c[1])>90)throw Error("GeoJSON: WGS84 longitude, latitude required")
    const [x,y]=project.forward([c[0],c[1]])
    return new Vector3(x,y,c[2]??0)
  }
  function draw(g:any){
    const c=g?.coordinates
    switch(g?.type){
      case "FeatureCollection":g.features.forEach(draw);break
      case "Feature":draw(g.geometry);break
      case "GeometryCollection":g.geometries.forEach(draw);break
      case "Point":case "MultiPoint":{
        const vertices=g.type==="Point"?[point(c)]:c.map(point)
        group.add(new Points(new BufferGeometry().setFromPoints(vertices),new PointsMaterial({color:0x6adbc3,size:4,sizeAttenuation:false})))
        break
      }
      case "LineString":case "Polygon":case "MultiLineString":{
        const rings=g.type==="LineString"?[c]:c
        for(const ring of rings){
          if(ring.length<2)throw Error("GeoJSON: short line")
          if(g.type==="Polygon"&&(ring.length<4||!ring[0].every((v:number,i:number)=>v===ring.at(-1)[i])))throw Error("GeoJSON: open polygon")
          group.add(new Line(new BufferGeometry().setFromPoints(ring.map(point)),new LineBasicMaterial({color:0x5bc6ac})))
        }
        break
      }
      case "MultiPolygon":for(const coordinates of c)draw({type:"Polygon",coordinates});break
      default:throw Error("Invalid GeoJSON geometry")
    }
  }
  draw(data)
  return group
}

function validateGroup(group:Group){
  let count=0
  group.traverse(obj=>{
    const geo=(obj as Mesh).geometry
    if(!geo)return
    const p=geo.getAttribute("position")
    if(!p?.count||p.itemSize!==3||!Number.isInteger(p.count))throw Error("Empty or incomplete XYZ data")
    for(let i=0;i<p.count;i++){
      if(!Number.isFinite(p.getX(i)+p.getY(i)+p.getZ(i)))throw Error("Invalid XYZ at vertex "+(i+1))
    }
    const index=geo.index
    if(index)for(let i=0;i<index.count;i++)if(index.getX(i)>=p.count)throw Error("Invalid vertex index")
    if((obj as Mesh).isMesh&&(index?.count??p.count)%3)throw Error("Incomplete triangle")
    count+=p.count
  })
  if(!count)throw Error("No geometry")
}
import {
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {loadLarge} from "../largeBlocks";
import {drillGroup} from "./drill";
import { csvToObject, parseCsv, detectCsv, type CsvTable } from "./csv";
import { parseDxf } from "./dxf";
import { parseDxfWithLibrary } from "./dxfParser";
import { parseLasFile } from "./las";
import { parseMeshJson } from "./meshjson";
import { parseSurpacDtm, parseSurpacStr } from "./surpac";

function tagLayer(root: Object3D, layerId: string): void {
  root.traverse((obj) => {
    obj.userData.layerId = layerId;
    const mesh = obj as Mesh;
    if (mesh.isMesh && mesh.geometry && !mesh.geometry.getAttribute("normal")) {
      mesh.geometry.computeVertexNormals();
    }
    if (mesh.isMesh && !mesh.material) {
      mesh.material = new MeshStandardMaterial({ color: "#c9843a", roughness: 0.7 });
    }
  });
}

function meshFromGeometry(geo: BufferGeometry, layerId: string, color: string): Mesh {
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const mesh = new Mesh(geo, new MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.04 }));
  mesh.userData.layerId = layerId;
  return mesh;
}

export async function loadUserFile(file: File,epsg=32648): Promise<{ group: Group; layerName: string }> {
  const name = file.name;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const group = new Group();
  group.name = name;

  if (ext === "csv" || ext === "tsv" || ext === "dat") {
    const table = parseCsv(await file.text());
    const obj = csvToObject(table);
    group.add(obj);
    return { group, layerName: name };
  }
  if (ext === "str") {
    group.add(parseSurpacStr(await file.text()));
    return { group, layerName: name };
  }
  if (ext === "dtm") {
    group.add(parseSurpacDtm(await file.text()));
    return { group, layerName: name };
  }
  if (ext === "json" || ext === "geojson") {
    const text = await file.text();
    const parsed = JSON.parse(text) as { type?: string; features?: unknown };
    if (ext==="geojson" || parsed.type || parsed.features) {
      group.add(geoLayer(parsed,epsg));
      return { group, layerName: name };
    }
    group.add(parseMeshJson(text));
    return { group, layerName: name };
  }
  if (ext === "omf") {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch("/api/v1/import/omf", { method: "POST", body });
    if (!res.ok) throw new Error("OMF import failed");
    const omf = await res.json() as {
      surfaces: Array<{ name: string; vertices: number[][]; triangles: number[][] }>;
      pointSets: Array<{ name: string; vertices: number[][] }>;
      lineSets: Array<{ name: string; vertices: number[][]; segments: number[][] }>;
    };
    const { omfToGroup } = await import("./omf");
    group.add(omfToGroup(omf));
    return { group, layerName: name };
  }
  if (ext === "las" || ext === "laz") {
    group.add(await parseLasFile(file));
    return { group, layerName: name };
  }
  if (ext === "dxf") {
    const text = await file.text();
    try {
      group.add(parseDxfWithLibrary(text));
    } catch {
      group.add(parseDxf(text));
    }
    return { group, layerName: name };
  }
  if (ext === "obj") {
    const text = await file.text();
    const obj = new OBJLoader().parse(text);
    tagLayer(obj, `file-${name}`);
    group.add(obj);
    return { group, layerName: name };
  }
  if (ext === "stl") {
    const geo = new STLLoader().parse(await file.arrayBuffer());
    group.add(meshFromGeometry(geo, `file-${name}`, "#94a3b8"));
    return { group, layerName: name };
  }
  if (ext === "ply") {
    const geo = new PLYLoader().parse(await file.arrayBuffer());
    group.add(meshFromGeometry(geo, `file-${name}`, "#7dd3fc"));
    return { group, layerName: name };
  }
  if (ext === "glb" || ext === "gltf") {
    const loader = new GLTFLoader();
    const buffer = await file.arrayBuffer();
    const gltf = await loader.parseAsync(buffer, "");
    tagLayer(gltf.scene, `file-${name}`);
    group.add(gltf.scene);
    return { group, layerName: name };
  }
  throw new Error(`Unsupported file type: ${ext}`);
}

export async function fileToStored(file: File): Promise<{ name: string; mime: string; data: string }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { name: file.name, mime: file.type || "application/octet-stream", data: btoa(binary) };
}

export function storedToFile(stored: { name: string; mime: string; data: string }): File {
  const binary = atob(stored.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], stored.name, { type: stored.mime });
}

export async function loadBatch(files: File[],savedId?:string,shared=false,epsg=32648) {
  const batch=[];
  if(!files.length)throw Error("No files");
  const drill:CsvTable[]=[];
  const names:string[]=[];
  for(const file of files){
    try{
    if(!file.size&&!savedId)throw Error("Empty file");
    const tableFile=/\.(csv|dat|tsv)$/i.test(file.name);
    const bigTable=!shared && tableFile && file.size>=8*1024*1024;
    if(shared && /\.parquet$/i.test(file.name))throw Error("Server model sharing unavailable");
    if(savedId || /\.parquet$/i.test(file.name) || (bigTable && detectCsv(parseCsv(await file.slice(0,8192).text())).kind==="blocks")){
      if(files.length!==1)throw Error("Import one large block model at a time");
      batch.push({file,loaded:{group:await loadLarge(file,savedId),layerName:file.name}});
    }else if(tableFile){
      const table=parseCsv(await file.text());
      if(!table.rows.length)throw Error("No data rows")
      const headers=table.headers.map(h=>h.trim().toLowerCase())
      if(headers.some(h=>!h)||new Set(headers).size!==headers.length)throw Error("Empty or duplicate column")
      const bad=table.rows.findIndex(r=>r.length!==headers.length)
      if(bad!==-1)throw Error("Row "+(bad+2)+": expected "+headers.length+" columns")
      const mapping=detectCsv(table);
      if(["collars","survey","intervals"].includes(mapping.kind)){
        drill.push(table);names.push(file.name);continue;
      }
      batch.push({file,loaded:{group:csvToObject(table,mapping),layerName:file.name}});
    }else batch.push({file,loaded:await loadUserFile(file,epsg)});
    validateGroup(batch[batch.length-1].loaded.group)
    }catch(e){throw Error(file.name+" · "+(e instanceof Error?e.message:String(e)))}

  }
  if(drill.length){
    const name=names.join(" + ");
    const group=drillGroup(drill);
    validateGroup(group);group.userData.drill=true;
    batch.push({file:{name},loaded:{group,layerName:name}});
  }
  return batch;
}
