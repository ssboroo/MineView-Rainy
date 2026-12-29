import {useEffect,useState} from "react";
import type {Lang} from "../types";
import {t} from "../i18n";

type Entry={name:string;total:number;id:string};
const api="/api/v1/large-blocks";
export function SavedModels({lang,open,active,busy}:{lang:Lang;open:(item:Entry)=>void;active:(string|undefined)[];busy:boolean}){
  const [items,setItems]=useState<Entry[]>([]);
  const [error,failed]=useState(false);
  useEffect(()=>{
    let live=true;
    fetch(api,{cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error();
      const list=await r.json();
      if(live)setItems(list);
    }).catch(()=>{if(live)failed(true)});
    return ()=>{live=false};
  },[]);
  async function remove(item:Entry){
    if(!window.confirm(t(lang,"removeModel")+" · "+item.name+"?"))return;
    const res=await fetch(api+"/"+item.id,{method:"DELETE"}).catch(()=>null);
    if(res?.ok)setItems(old=>old.filter(m=>m.id!==item.id));
    else failed(true);
  }
  return <div className="mb-4 grid gap-1 text-xs">
    <b className="text-orange-500">Parquet · CSV ≥ 8 MiB · {t(lang,"serverStore")}</b>
    {items.map(item=><div key={item.id} className="flex justify-between gap-3 rounded bg-[var(--card)] p-2">
      <button disabled={busy||active.includes(item.id)} className="truncate hover:underline" onClick={()=>open(item)}>
        {item.name} · {item.total.toLocaleString(lang)} ↗
      </button>
      <button disabled={busy||active.includes(item.id)} className="disabled:opacity-30" onClick={()=>remove(item)}>{t(lang,"removeModel")}</button>
    </div>)}
    {error && <span role="alert">{t(lang,"networkFailed")}</span>}
  </div>
}
