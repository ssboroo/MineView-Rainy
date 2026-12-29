import { useState } from "react";
import type { MineViewer } from "../viewer/MineViewer";
import { triangles } from "../viewer/geometry";
import type { Lang } from "../types";
import { t } from "../i18n";
import {Button} from "./ui/button";

export function Volume({viewer,lang}:{viewer:MineViewer;lang:Lang}){
  const meshes=viewer.volumeMeshes();
  const [a,setA]=useState(0),[b,setB]=useState(-1);
  const [result,setResult]=useState<Record<string,number>>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const first=meshes[a],second=meshes[b];
  const grid=first?.mesh.userData.gridVolume;
  const calculate=async()=>{
    setError("");setBusy(true);setResult(undefined);
    try{
      if(grid!=null){setResult({volume:grid});return;}
      const one=triangles(first.mesh), parts=[one];
      if(second)parts.push(triangles(second.mesh));
      const res=await fetch("/api/v1/geometry/volume?first_count="+(second?one.length/9:0),
        {method:"POST",body:new Blob(parts,{type:"application/octet-stream"})});
      const body=await res.json();
      if(!res.ok)throw Error(body.detail??res.statusText);
      setResult(body);
    }catch(e){setError(e instanceof Error?e.message:t(lang,"networkFailed"))}
    finally{setBusy(false)}
  };
  if(!first)return <p>{t(lang,"noSelection")} · OBJ / STL / DTM / OMF</p>;
  return <div className="grid gap-2 text-xs">
    <label>A <select className="w-full bg-[var(--card)] p-2" value={a} disabled={busy}
      onChange={e=>{setA(+e.target.value);setB(-1);setResult(undefined);setError("")}}>
      {meshes.map((item,i)=><option key={i} value={i}>{item.name}</option>)}
    </select></label>
    {grid==null && <label>B <select className="w-full bg-[var(--card)] p-2" value={b} disabled={busy}
      onChange={e=>{setB(+e.target.value);setResult(undefined);setError("")}}>
      <option value={-1}>{t(lang,"closedBody")}</option>
      {meshes.map((item,i)=>i!==a&&item.mesh.userData.gridVolume==null&&<option key={i} value={i}>{item.name}</option>)}
    </select></label>}
    <Button disabled={busy} onClick={()=>void calculate()}>{busy?t(lang,"loading"):t(lang,"volume")} · {grid!=null?"OMF":second?"A ↔ B":"A"}</Button>
    {result && Object.entries(result).map(([k,v])=><div key={k} className="tabular">{({volume:t(lang,"volume"),area:t(lang,"area"),cut:"A > B",fill:"B > A",net:"A − B"} as Record<string,string>)[k]} · {v.toLocaleString(lang,{maximumFractionDigits:6})} {k==="area"?"m²":"m³"}</div>)}
    {error && <div role="alert">{error}</div>}
  </div>;
}
