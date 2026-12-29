import {useEffect,useState} from "react";
import type {Lang} from "../types";
import {t} from "../i18n";

type Entry={name:string;total:number;id:string;parts:number};
const api="/api/v1/large-blocks";
export function SavedModels({lang,open,active,busy}:{lang:Lang;open:(item:Entry)=>void;active:(string|undefined)[];busy:boolean}){
  const [items,setItems]=useState<Entry[]>([]);
  const [error,failed]=useState("");
  const [ids,choose]=useState<string[]>([]);
  const [name,rename]=useState("");
  const [joining,join]=useState(false);
  const locked=joining||busy;
  const size=items.reduce((n,item)=>n+(ids.includes(item.id)?item.total:0),0);
  async function combine(){
    join(true);failed("");
    try{
      const res=await fetch(api+"/combine",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name:name.trim(),ids})});
      const body=await res.json();
      if(!res.ok){failed(String(body.detail));return}
      setItems(old=>[{...body,parts:ids.length},...old]);
      choose([]);rename("");
    }catch{failed(t(lang,"networkFailed"))}
    finally{join(false)}
  }
  useEffect(()=>{
    let live=true;
    fetch(api,{cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error();
      const list=await r.json();
      if(live)setItems(list);
    }).catch(()=>{if(live)failed(t(lang,"networkFailed"))});
    return ()=>{live=false};
  },[lang]);
  async function remove(item:Entry){
    if(!window.confirm(t(lang,"removeModel")+" · "+item.name+"?"))return;
    const res=await fetch(api+"/"+item.id,{method:"DELETE"}).catch(()=>null);
    if(res?.ok){
      setItems(old=>old.filter(m=>m.id!==item.id));
      choose(old=>old.filter(id=>id!==item.id));
    }else if(res?.status===409)failed(t(lang,"linkedPart"));
    else failed(t(lang,"networkFailed"));
  }
  return <div className="mb-4 grid gap-1 text-xs">
    <b className="text-orange-500">Parquet · CSV ≥ 8 MiB · {t(lang,"serverStore")}</b>
    {items.filter(item=>!item.parts).length>1 && <div className="grid gap-2 rounded border border-[var(--line)] p-2">
      <small>{t(lang,"partHint")}</small>
      <div className="flex gap-2">
        <input className="min-w-0 flex-1 rounded bg-[var(--card)] px-2" maxLength={255} value={name} placeholder={t(lang,"blockModel")} onChange={e=>rename(e.target.value)}/>
        <button data-testid="combine" className="rounded bg-orange-600 p-2 text-white disabled:opacity-50"
          disabled={locked||ids.length<2||!name.trim()} onClick={()=>void combine()}>
          {t(lang,"combineParts")} · {size.toLocaleString(lang)}
        </button>
      </div>
    </div>}
    {error && <span role="alert">{error}</span>}
    <div className="grid max-h-56 gap-1 overflow-y-auto">
    {items.map(item=><div key={item.id} className="flex justify-between gap-3 rounded bg-[var(--card)] p-2">
      {!item.parts?<input type="checkbox" aria-label={item.name} checked={ids.includes(item.id)}
        disabled={locked||(!ids.includes(item.id)&&ids.length>=128)}
        onChange={e=>choose(e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))}/>:<b>×{item.parts}</b>}
      <button disabled={locked||active.includes(item.id)} className="flex-1 truncate text-left hover:underline" onClick={()=>open(item)}>
        {item.name} · {item.total.toLocaleString(lang)} ↗
      </button>
      <button disabled={locked||active.includes(item.id)} className="disabled:opacity-30" onClick={()=>remove(item)}>{t(lang,"removeModel")}</button>
    </div>)}
    </div>
  </div>
}
