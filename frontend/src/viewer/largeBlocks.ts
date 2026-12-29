import {Box3,BoxGeometry,Group,InstancedMesh,MeshStandardMaterial,Sphere,Vector3} from "three";
import {filterBlocks,type BlockFilter,type BlockResult,type BlockSource,type Metal} from "./importedBlocks";

const endpoint="/api/v1/large-blocks";
interface Model {
  id:string; total:number; bounds:number[]; periods:string[]; rocks:string[];
  metals:Metal[]; maxima:Record<Metal,number>;
}
type Reply={selected:BlockResult["selected"];summary:Omit<BlockResult["summary"],"filter"|"source">};

async function request<T>(url:string,body:BodyInit,signal?:AbortSignal):Promise<T>{
  const response=await fetch(url,{method:"POST",body,signal,headers:typeof body==="string"?{"Content-Type":"application/json"}:undefined});
  if(!response.ok)throw Error((await response.json().catch(()=>null))?.detail??response.statusText);
  return response.json();
}

export function fetchSelection(id:string,f:BlockFilter,signal?:AbortSignal){
  return request<Reply>(endpoint+"/"+id+"/query",JSON.stringify(f),signal);
}

export function displaySelection(source:BlockSource,f:BlockFilter,data:Reply):BlockResult{
  source.rows=data.selected;
  source.mesh.userData.records=source.rows;
  // The server has already applied the filter to the full table.
  filterBlocks(source,{metal:f.metal,rock:null,cutoff:0});
  return {selected:source.rows,summary:{...data.summary,source:source.name,filter:f}};
}

export async function loadLarge(file:File,id?:string){
  const format=/\.parquet$/i.test(file.name)?"parquet":"csv";
  const info:Model=id?await fetch(endpoint+"/"+id,{cache:"no-store"}).then(r=>{
    if(!r.ok)throw Error(r.statusText);
    return r.json();
  }):await request<Model>(endpoint+"?fmt="+format+"&name="+encodeURIComponent(file.name),file);
  try{
    const filter={metal:info.metals[0]??null,rock:null,cutoff:0};
    const data=await fetchSelection(info.id,filter);
    const group=new Group();
    const mesh=new InstancedMesh(new BoxGeometry(.92,.92,.92),new MeshStandardMaterial({roughness:.6}),8192);
    mesh.boundingBox=new Box3(new Vector3().fromArray(info.bounds),new Vector3().fromArray(info.bounds,3));
    mesh.boundingSphere=mesh.boundingBox.getBoundingSphere(new Sphere());
    mesh.userData.records=data.selected;
    mesh.userData.remote={info,filter,data};
    group.add(mesh);
    return group;
  }catch(e){
    if(!id)void fetch(endpoint+"/"+info.id,{method:"DELETE"}).catch(()=>{});
    throw e;
  }
}
