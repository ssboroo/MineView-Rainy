import {useEffect,useState} from "react";
import {t} from "../i18n";
import type {Lang} from "../types";
import type {BlockFilter,BlockResult,BlockSource} from "../viewer/importedBlocks";

export function Schedule({source,result,change,lang,busy}:{busy?:boolean;source:BlockSource;result:BlockResult;change:(f:BlockFilter)=>void;lang:Lang}){
  const [run,start]=useState(false),[speed,setSpeed]=useState(1);
  const {periods}=source,{filter,tonnage,volumeM3,blockCount}=result.summary;
  const index=periods.indexOf(filter.stage??"");
  function seek(i:number){
    change({...filter,stage:periods[i],mode:filter.mode??"period"});
  }
  useEffect(()=>{
    if(!run||busy)return;
    if(index===periods.length-1){start(false);return}
    const timer=setTimeout(()=>seek(index+1),1500/speed);
    return ()=>clearTimeout(timer);
  },[run,index,speed,result,busy]);
  const fmt=(n:number)=>n.toLocaleString(lang,{maximumFractionDigits:2});
  return <section data-testid="schedule" className="flex flex-wrap items-center gap-3 border-t border-[var(--line)] bg-[var(--panel)] px-5 py-3 text-xs tabular-nums">
    <b className="max-w-44 truncate text-orange-500">4D · {source.name}</b>
    <button onClick={()=>{if(!run && index===periods.length-1)seek(0);start(!run && periods.length>1)}}>{run?t(lang,"pause"):t(lang,"play")}</button>
    <select aria-label="Speed" className="bg-[var(--card)]" value={speed} onChange={e=>setSpeed(+e.target.value)}>{[.5,1,2,4].map(n=><option key={n} value={n}>{n}×</option>)}</select>
    <select aria-label="4D" className="bg-[var(--card)]" value={filter.mode??"period"} onChange={e=>change({...filter,mode:e.target.value as BlockFilter["mode"],stage:filter.stage??periods[0]})}>
      {(["period","cumulative","remaining"] as const).map(m=><option key={m} value={m}>{t(lang,m)}</option>)}
    </select>
    <input className="min-w-32 flex-1 accent-orange-500" aria-label={t(lang,"timeline")} type="range" min={-1} max={periods.length-1} value={index} onChange={e=>{start(false);seek(+e.target.value)}}/>
    <select aria-label="Stage" className="bg-[var(--card)]" value={index} onChange={e=>{start(false);seek(+e.target.value)}}>
      <option value={-1}>{t(lang,"entire")}</option>{periods.map((v,i)=><option key={v} value={i}>{v}</option>)}
    </select>
    <span>{fmt(blockCount)} · {fmt(volumeM3)} m³ · {tonnage===null?"—":fmt(tonnage)} t</span>
  </section>
}
