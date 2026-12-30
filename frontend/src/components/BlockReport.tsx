import { useEffect, useState } from "react";
import { t } from "../i18n";
import type { Lang } from "../types";
import { reportBlob, type BlockFilter, type BlockResult, type BlockSource, type Metal } from "../viewer/importedBlocks";
import { Button } from "./ui/button";

interface Props {
  busy?:boolean;
  lang: Lang;
  sources: BlockSource[];
  active: BlockSource;
  result: BlockResult;
  selectSource: (id:string)=>void;
  windowAtTarget?:()=>void;
  change: (filter:BlockFilter)=>void;
  canExport: boolean;
  readOnly: boolean;
}

export function BlockReport({busy,windowAtTarget,lang,sources,active,result,selectSource,change,canExport,readOnly}:Props) {
  const [pending,setPending] = useState(false);
  const [error,setError] = useState(false);
  const s=result.summary;
  const {metal,rock,cutoff}=s.filter;
  const [draft,setDraft]=useState(String(cutoff));
  useEffect(()=>setDraft(String(cutoff)),[cutoff,active.id,metal]);
  const updateCutoff=(raw:string)=>{
    const value=Math.max(0,Number(raw));
    if(!Number.isFinite(value))return;
    setDraft(raw===""?"":String(value));
    change({metal,rock,cutoff:value});
  };
  const fmt = (x:number|null) => x===null?"—":x.toLocaleString(lang,{maximumFractionDigits:5});
  const save = async (format:"csv"|"json"|"parquet")=>{
    if(!canExport || pending || busy) return;
    setPending(true);
    setError(false);
    try {
      let blob:Blob;
      if(format==="parquet"){
        const response=await fetch("/api/v1/import/blocks/parquet",{
          method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(result.selected)
        });
        if(!response.ok) throw Error();
        blob=await response.blob();
      } else blob=reportBlob(result,format);
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);
      link.download=active.name.replace(/\.(csv|dat|tsv|parquet)$/i,"")+"-filtered."+format;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch {setError(true)} finally {setPending(false)}
  };
  return <section className="grid gap-3 text-xs" data-testid="block-report">
    <label>{t(lang,"blockModel")}
      <select className="block w-full rounded bg-[var(--card)] p-2" value={active.id} onChange={e=>selectSource(e.target.value)}>
        {sources.map((source,i)=><option key={source.id} value={source.id}>{i+1} · {source.name}</option>)}
      </select>
    </label>
    {active.remoteId && <div data-testid="large-count" className="rounded border border-orange-500/40 p-2">
      <b>3D · {t(lang,"sampled")} {result.selected.length} / {s.blockCount}</b>
      <p>{t(lang,"localOnly")}</p>
      {windowAtTarget && <Button className="mt-2" onClick={windowAtTarget}>{t(lang,"focusXY")}</Button>}
      {s.filter.window && <div className="mt-2">
        XY · {s.filter.window.map(n=>n.toFixed(1)).join(" / ")}
        <Button disabled={readOnly} onClick={()=>change({...s.filter,window:undefined})}>{t(lang,"entire")}</Button>
      </div>}
    </div>}
    <div className="flex gap-1">{active.metals.map(field=><Button key={field} disabled={readOnly} variant={field===metal?"active":"default"}
      onClick={()=>change({metal:field as Metal,cutoff:0,rock})}>{field.toUpperCase()}</Button>)}</div>
    {metal && <label>{t(lang,"cutoff")} · {metal.toUpperCase()} ({s.gradeUnit})
      <input aria-label={t(lang,"cutoff")} type="number" step="any" min="0" value={draft} disabled={readOnly}
        className="mt-1 w-full rounded border border-[var(--line)] p-2" onChange={e=>updateCutoff(e.target.value)}/>
      <input aria-label={metal} type="range" min="0" step="any" max={active.maxima[metal]||1} value={Number(draft)} disabled={readOnly}
        className="mt-2 w-full" onChange={e=>updateCutoff(e.target.value)}/>
    </label>}
    <select aria-label={t(lang,"lithology")} disabled={readOnly} className="w-full rounded bg-[var(--card)] p-2"
      value={rock===null?-1:active.rocks.indexOf(rock)} onChange={e=>change({metal,cutoff,rock:active.rocks[+e.target.value]??null})}>
      <option value="-1">{t(lang,"allLithology")}</option>
      {active.rocks.map((r,i)=><option key={r} value={i}>{r||"—"}</option>)}
    </select>
    <dl className="grid grid-cols-2 gap-2">
      {[[t(lang,"kpiBlocks"),s.blockCount+" / "+s.total],[t(lang,"volume"),fmt(s.volumeM3)+" m³"],
        [t(lang,"kpiTonnage"),fmt(s.tonnage)+" t"],[metal?.toUpperCase()??t(lang,"grade"),fmt(s.averageGrade)+" "+(s.gradeUnit??"")]]
        .map(([name,value])=><div key={name} className="rounded-lg bg-[var(--card)] p-3"><dt>{name}</dt><dd className="tabular mt-1 break-all text-amber-600">{value}</dd></div>)}
    </dl>
    {metal&&s.averageGrade!=null&&s.tonnage!=null&&<div className="rounded-lg border border-emerald-700/50 p-3">
      <div>{metal.toUpperCase()} · {metal==="au"?"t × g/t ÷ 1 000":"t × % ÷ 100"}</div>
      <b className="text-base tabular-nums">{fmt(s.tonnage*s.averageGrade/(metal==="au"?1000:100))} {metal==="au"?"kg":"t"}</b>
    </div>}
    {s.missingDensity>0 && <p role="status">{t(lang,"missingDensity")} · {s.missingDensity}</p>}
    {!metal && <p>{t(lang,"missingMetal")}</p>}
    {canExport && <div className="flex flex-wrap gap-1">{((active.remoteId?["json"]:["csv","json","parquet"]) as ("csv"|"json"|"parquet")[]).map(f=>
      <Button key={f} disabled={busy || pending || (f==="parquet" && s.blockCount>100000)} onClick={()=>void save(f)}>{f.toUpperCase()}</Button>)}</div>}
    {canExport && !active.remoteId && <small className="text-[var(--muted)]">Parquet · API · ≤ 100 000</small>}
    {error && <p role="alert">{t(lang,"networkFailed")}</p>}
  </section>;
}
