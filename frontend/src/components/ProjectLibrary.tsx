import {useEffect,useState} from "react"
import {link} from "../Brand"
import {t} from "../i18n"
import type {Lang} from "../types"

export const libraryCopy={
 mn:"Төслийн файл|Төсөл сонгох|Сонгосныг нээх|Төсөлд хадгалах|Төсөлд файл алга|Сул зай|Эх файл байгууллагын серверт хадгалагдана. Ижил нэртэй файл тусдаа хувилбар болж нэмэгдэнэ.|Эхний файлаа нээхээс өмнө төслийн EPSG кодыг сонгоно уу.|Хадгалагдлаа|Төслийн удирдлага",
 en:"Project files|Choose a project|Open selection|Save to project|No project files|Free space|Originals are saved on your organization’s server. Matching names create separate copies.|Select the project EPSG before opening the first file.|Saved|Manage projects",
 zh:"项目文件|选择项目|打开所选文件|保存到项目|暂无文件|可用空间|原文件将保存到组织服务器，同名文件将另存。|打开首个文件前请选择项目 EPSG。|已保存|管理项目",
 ru:"Файлы проекта|Выберите проект|Открыть выбранное|Сохранить в проект|Нет файлов|Свободно|Оригиналы сохраняются на сервере организации. Одноимённые файлы сохраняются отдельно.|До открытия первого файла выберите EPSG проекта.|Сохранено|Проекты",
 fr:"Fichiers du projet|Choisir un projet|Ouvrir la sélection|Enregistrer dans le projet|Aucun fichier|Espace libre|Les originaux sont stockés sur le serveur de votre organisation. Les homonymes sont conservés séparément.|Choisissez l’EPSG du projet avant le premier fichier.|Enregistré|Projets",
 de:"Projektdateien|Projekt wählen|Auswahl öffnen|Im Projekt speichern|Keine Dateien|Freier Speicher|Originale werden auf dem Firmenserver gespeichert. Gleiche Namen erzeugen separate Kopien.|Vor dem ersten Öffnen Projekt-EPSG wählen.|Gespeichert|Projekte",
 es:"Archivos del proyecto|Elegir proyecto|Abrir selección|Guardar en proyecto|Sin archivos|Espacio libre|Los originales se guardan en el servidor de la organización. Los nombres repetidos crean copias.|Selecciona el EPSG del proyecto antes del primer archivo.|Guardado|Proyectos",
 pt:"Arquivos do projeto|Escolher projeto|Abrir seleção|Salvar no projeto|Sem arquivos|Espaço livre|Os originais ficam no servidor da organização. Nomes iguais geram cópias separadas.|Selecione o EPSG do projeto antes do primeiro arquivo.|Salvo|Projetos"
}
type Project={id:string;name:string;epsg:number;quotaBytes:number;usedBytes:number}
type Entry={id:string;name:string;size:number;createdAt:string;objectKey:string}
const base="/api/v1/projects"
const route=(id:string)=>base+"/"+encodeURIComponent(id)+"/datasets"
async function checked(url:string,options:RequestInit={}){
 const r=await fetch(url,{cache:"no-store",...options})
 if(!r.ok)throw Error("HTTP "+r.status+" · "+r.statusText)
 return r
}
export function objectPath(key:string){
 const parts=key.split("/")
 if(!key||parts.some(x=>!x||x==="."||x===".."))throw Error("Invalid file path")
 return "/api/v1/storage/objects/"+parts.map(encodeURIComponent).join("/")
}
export async function restoreFile(item:Entry){
 const blob=await (await checked(objectPath(item.objectKey))).blob()
 if(!item.size||blob.size!==Number(item.size))throw Error(item.name+" · "+blob.size+" / "+item.size+" B")
 return new File([blob],item.name)
}
export async function storeFile(project:Project,file:File){
 if(!file.size||file.size>Math.min(64*1024**2,project.quotaBytes-project.usedBytes))throw Error(file.name+" · 413")
 const body=new FormData()
 body.append("file",file)
 body.append("sourceSoftware","MineView Studio")
 const item:Entry=await (await checked(route(project.id),{method:"POST",body})).json()
 if(!item.id||Number(item.size)!==file.size)throw Error(file.name+" · "+item.size+" / "+file.size+" B")
 return item
}
type Props={lang:Lang;epsg:number;files:File[];busy:boolean;open:(files:File[])=>Promise<void>;initial:string;select:(id:string)=>void;locked:(v:boolean)=>void}
export function ProjectLibrary({lang,epsg,files,busy,open,initial,select,locked}:Props){
 const l=libraryCopy[lang].split("|")
 const [projects,list]=useState<Project[]>([]),[entries,update]=useState<Entry[]>([]),[selected,choose]=useState<string[]>([])
 const [status,set]=useState(""),[error,fail]=useState(""),[role,as]=useState(""),[loading,load]=useState(true)
 const current=projects.find(p=>p.id===initial)
 const format=(bytes:number)=>(bytes/1048576).toLocaleString(lang,{maximumFractionDigits:2})+" MiB"
 const handle=(e:unknown)=>fail(t(lang,"networkFailed")+" · "+String(e))
 useEffect(()=>{
  const c=new AbortController()
  const get=async(url:string)=>(await checked(url,{signal:c.signal})).json()
  Promise.all([get(base),get("/api/v1/auth/me")]).then(([data,user])=>{
    if(!c.signal.aborted){list(data.items);as(user.role)}
  }).catch(e=>{if(!c.signal.aborted)handle(e)}).finally(()=>{if(!c.signal.aborted)load(false)})
  return ()=>c.abort()
 },[])
 useEffect(()=>{
  choose([]);update([]);set("")
  if(!initial)return
  const c=new AbortController()
  fail("");load(true)
  checked(route(initial),{signal:c.signal}).then(r=>r.json()).then(data=>{
   if(!c.signal.aborted)update(data.items)
  }).catch(e=>{if(!c.signal.aborted)handle(e)}).finally(()=>{if(!c.signal.aborted)load(false)})
  return ()=>c.abort()
 },[initial])
 const same=current?.epsg===epsg
 async function run(action:()=>Promise<void>){
  if(busy||loading||!same)return
  locked(true);fail("");set("")
  try{await action()}catch(e){handle(e)}finally{locked(false)}
 }
 return <section className="my-4 grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-xs">
 <div className="flex justify-between"><b className="text-emerald-500">{l[0]}</b>{role==="admin"&&<a href={link("admin",lang)+"#projects"} target="_blank" rel="noopener">{l[9]} ↗</a>}</div>
 <select disabled={busy||loading} className="w-full rounded bg-[var(--panel)] p-2" aria-label={l[1]} value={initial} onChange={e=>select(e.target.value)}>
 <option value="">{l[1]}</option>{projects.map(p=><option value={p.id} key={p.id}>{p.name} · EPSG:{p.epsg}</option>)}</select>
 {loading&&<span>{t(lang,"loading")}</span>}
 {current&&<>
 <span>{l[5]} · {format(current.quotaBytes-current.usedBytes)} / {format(current.quotaBytes)}</span>
 {!same&&<p className="text-amber-500">{l[7]} EPSG:{current.epsg}</p>}
 {!loading&&!entries.length&&!error&&<span>{l[4]}</span>}
 <div className="max-h-44 overflow-y-auto">{entries.map(x=><label key={x.id} className="flex items-center gap-2 border-b border-[var(--line)] py-2">
 <input type="checkbox" disabled={!same||busy} checked={selected.includes(x.id)} onChange={e=>choose(e.target.checked?[...selected,x.id]:selected.filter(id=>x.id!==id))}/>
 <span className="min-w-0 flex-1 break-all">{x.name}<small className="block opacity-70">{new Date(x.createdAt).toLocaleString(lang)}</small></span>{format(x.size)}</label>)}</div>
 {!!selected.length&&<button className="rounded bg-emerald-800 p-2 text-white" disabled={!same||busy} onClick={()=>void run(async()=>{
 const batch:File[]=[]
 for(const entry of entries.filter(x=>selected.includes(x.id)))batch.push(await restoreFile(entry))
 await open(batch)
 })}>{l[2]} · {selected.length}</button>}
 {["engineer","admin"].includes(role)&&files.length>0&&<>
 <p>{l[6]} · ≤64 MiB</p>
 {files.map((file,i)=><div key={i} className="flex flex-wrap items-center justify-between gap-2"><span className="break-all">{file.name} · {format(file.size)}</span>
 <button className="rounded border border-emerald-600 px-3 py-2 disabled:opacity-50" disabled={busy||!same||loading||!file.size||file.size>Math.min(67108864,current.quotaBytes-current.usedBytes)}
 onClick={()=>void run(async()=>{
 const item=await storeFile(current,file)
 update(old=>[item,...old]);list(old=>old.map(p=>p.id===current.id?{...p,usedBytes:p.usedBytes+file.size}:p))
 set(l[8]+" · "+file.name)
 })}>{l[3]}</button></div>)}</>}
 </>}
 {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
 </section>
}
