import {useEffect,useState} from "react"
import {detectLang, LANGS, persistLang, t} from "./i18n"
import {Mark,link} from "./Brand"
import type {Lang} from "./types"

const labels = {
 mn:["Удирдлага","Төслүүд","Давхаргын жагсаалтаас загвараа сонгоод харагдацыг нүдний дүрсээр солино.","Хуваалцахын өмнө хандах эрх болон хугацааг шалгана."],
 en:["Administration","Projects","Select the model in Layers and toggle its eye icon.","Check permissions and expiry before sharing."],
 zh:["管理","项目","在图层中选择模型，点击眼睛图标切换显示。","分享前检查权限和有效期。"],
 fr:["Administration","Projets","Dans les calques, sélectionnez le modèle et cliquez sur l’œil.","Vérifiez les droits et la durée avant de partager."],
 ru:["Управление","Проекты","Выберите модель в слоях и нажмите значок глаза.","Перед отправкой проверьте права и срок доступа."],
 es:["Administración","Proyectos","Selecciona el modelo en Capas y pulsa el icono del ojo.","Comprueba los permisos y la caducidad antes de compartir."],
 de:["Verwaltung","Projekte","Modell in Ebenen auswählen und mit dem Augensymbol einblenden.","Vor dem Teilen Rechte und Ablauf prüfen."],
 pt:["Administração","Projetos","Selecione o modelo em Camadas e clique no ícone do olho.","Verifique as permissões e a validade antes de compartilhar."]
}
type Row = Record<string,unknown>
async function read(path:string,signal:AbortSignal){
 const res=await fetch("/api/v1/"+path,{cache:"no-store",signal})
 if(!res.ok) throw Error(String(res.status))
 return res.json()
}
export default function Portal({site}:{site:"docs"|"api"|"admin"}){
 const [lang,set]=useState(detectLang)
 const [admin,projects,layer,share]=labels[lang]
 const [error,fail]=useState("")
 const [groups,show]=useState<[string,Row[]][]>([])
 const [query,search]=useState("")
 useEffect(()=>{
  if(site==="docs")return
  const ctrl=new AbortController()
  const get=(path:string)=>read(path,ctrl.signal)
  async function load(){
   if(site==="api"){
    const schema=await get("openapi.json")
    show([["OpenAPI",Object.entries(schema.paths).map(([path,methods])=>({path,methods}))]])
   }else{
    const audit=await get("audit?limit=50")
    const data=await get("projects")
    show([[projects,data.items],[t(lang,"audit"),audit.items]])
   }
  }
  load().catch(e=>{if(!ctrl.signal.aborted)fail(String(e.message))})
  return ()=>ctrl.abort()
 },[site,lang,projects])
 const title=site==="docs"?t(lang,"help"):site==="admin"?admin:"API"
 return <div className="portal h-screen overflow-auto">
 <header className="flex flex-wrap gap-5 items-center border-b border-[var(--line)] bg-[var(--header)] p-4">
 <a className="brand mr-auto" href={link("home",lang)}><Mark/></a>
 <a href={link("docs",lang)}>{t(lang,"help")}</a><a href={link("api",lang)}>API</a>
 <a href={link("admin",lang)}>{admin}</a>
 <select className="language" aria-label="Language" value={lang} onChange={e=>{const l=e.target.value as Lang;persistLang(l);set(l)}}>
 {LANGS.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select>
 <a className="rounded-md bg-amber-500 px-4 py-2 text-black" href={link("app",lang)}>{t(lang,"landingOpen")}</a>
 {site!=="docs"&&<button onClick={async()=>{await fetch("/api/v1/auth/logout",{method:"POST"});location.reload()}}>{t(lang,"logout")}</button>}
 </header>
 <main className="mx-auto max-w-6xl px-5 py-10 space-y-6">
 <h1 className="text-4xl font-semibold">{title}</h1>
 {site==="docs"?<div className="grid gap-5 md:grid-cols-2">
 <article><h2>01 · {t(lang,"layers")}</h2>{layer}</article>
 <article><h2>02 · {t(lang,"share")}</h2>{share}</article>
 <img className="rounded-xl md:col-span-2" src="/copper.webp" alt={t(lang,"copper")}/>
 </div>:error?<p role="alert">{error} · {t(lang,"networkFailed")}</p>:!groups.length?t(lang,"loading"):<>
 <input className="language w-full !max-w-full" type="search" aria-label={title} value={query} onChange={e=>search(e.target.value)} placeholder={title+" …"}/>
 {groups.map(([name,rows])=><article key={name}><h2>{name} · {rows.length}</h2>
 {rows.filter(row=>JSON.stringify(row).toLowerCase().includes(query.toLowerCase())).map((row,i)=>
 <details className="py-2 border-t border-[var(--line)]" key={i}>
 <summary>{String(row.path??row.name??row.action??row.id??i)}</summary>
 <pre>{JSON.stringify(row,null,2)}</pre></details>)}</article>)}</>}
 </main></div>
}
