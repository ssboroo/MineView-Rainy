import {words} from "./Workspace"
import {Guide} from "./Guide"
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
const messages={
mn:"Демо хүсэлт|Хэрэглэгч нэмэх|Систем|Шинэчлэх|Хайх|Хадгалах|Нэр|Тайлбар|Нууц үг|Эрх|Шинэ төсөл|Тохирох мэдээлэл алга|Хадгалагдлаа|Холболт|Параметр|Хариу|Засах|Хуулах|Дахин нэвтэрнэ үү|Админ эрх шаардлагатай|Ижил бүртгэл байна|Түр хүлээгээд дахин оролдоно уу",
en:"Demo requests|Add user|System|Refresh|Search|Save|Name|Description|Password|Role|New project|No matches|Saved|Connect|Parameters|Responses|Edit|Copy|Sign in again|Admin access required|Already registered|Wait and retry",
zh:"演示申请|添加用户|系统|刷新|搜索|保存|名称|说明|密码|角色|新建项目|无结果|已保存|连接|参数|响应|编辑|复制|请重新登录|需要管理员权限|已注册|请稍后再试",
ru:"Заявки|Добавить пользователя|Система|Обновить|Поиск|Сохранить|Название|Описание|Пароль|Роль|Новый проект|Нет данных|Сохранено|Подключение|Параметры|Ответы|Изменить|Копировать|Войдите снова|Требуется администратор|Уже зарегистрирован|Повторите позже",
fr:"Demandes|Ajouter un utilisateur|Système|Actualiser|Rechercher|Enregistrer|Nom|Description|Mot de passe|Rôle|Nouveau projet|Aucun résultat|Enregistré|Connexion|Paramètres|Réponses|Modifier|Copier|Reconnectez-vous|Accès administrateur requis|Déjà inscrit|Réessayez plus tard",
de:"Anfragen|Benutzer anlegen|System|Aktualisieren|Suchen|Speichern|Name|Beschreibung|Passwort|Rolle|Neues Projekt|Keine Treffer|Gespeichert|Verbindung|Parameter|Antworten|Ändern|Kopieren|Erneut anmelden|Adminrechte erforderlich|Bereits registriert|Später versuchen",
es:"Solicitudes|Añadir usuario|Sistema|Actualizar|Buscar|Guardar|Nombre|Descripción|Contraseña|Rol|Nuevo proyecto|Sin resultados|Guardado|Conexión|Parámetros|Respuestas|Editar|Copiar|Vuelve a iniciar sesión|Se requiere administrador|Ya registrado|Inténtalo más tarde",
pt:"Pedidos|Adicionar usuário|Sistema|Atualizar|Buscar|Salvar|Nome|Descrição|Senha|Função|Novo projeto|Sem resultados|Salvo|Conexão|Parâmetros|Respostas|Editar|Copiar|Entre novamente|Exige administrador|Já registrado|Tente mais tarde"}
type Row=Record<string,any>
async function request(path:string,signal?:AbortSignal,body?:Row,method="POST"){
 const r=await fetch("/api/v1/"+path,{cache:"no-store",signal,...(body?{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})})
 if(!r.ok)throw Error(String(r.status))
 return r.json()
}
function ConsoleView({lang,api}:{lang:Lang,api:boolean}){
 const m=messages[lang].split("|"),mn=lang==="mn"
 const [data,set]=useState<Row>({}),[rev,refresh]=useState(0),[tab,choose]=useState(0),[q,search]=useState(""),[method,filter]=useState("")
 const [error,fail]=useState(""),[notice,tell]=useState(""),[busy,lock]=useState(false)
 const msg=(n:string)=>n+" · "+({401:m[18],403:m[19],409:m[20],429:m[21]}[n]||t(lang,"networkFailed"))
 useEffect(()=>{
  const ctrl=new AbortController(),get=(p:string)=>request(p,ctrl.signal)
  fail("")
  async function load(){
   if(api)return get("openapi.json")
   const me=await get("auth/me")
   if(me.role!=="admin")throw Error("403")
   const paths=["leads","projects","audit?limit=100","roles","health","ready","license","crs"]
   const entries=await Promise.all(paths.map(async path=>[path.split("?")[0],await get(path).catch(e=>({error:e.message}))]))
   return Object.fromEntries(entries)
  }
  load().then(v=>{if(!ctrl.signal.aborted)set(v)}).catch(e=>{if(!ctrl.signal.aborted){set({});fail(e.message)}})
  return ()=>ctrl.abort()
 },[api,rev])
 const tabs=api?[m[13],"OpenAPI"]:[m[0],labels[lang][1],t(lang,"audit")+" · 100",m[1],m[2]]
 const sources=api?[]:[data.leads,data.projects,data.audit,data.roles,data.health]
 const schema=data.components?.schemas||{}
 const ops=Object.entries<Row>(data.paths||{}).flatMap(([path,v])=>Object.entries<Row>(v).map(([verb,op])=>({path,verb:verb.toUpperCase(),op})))
 const matches=(r:Row)=>JSON.stringify(r).toLowerCase().includes(q.trim().toLowerCase())
 const rows:Row[]=(sources[tab]?.items||[]).filter(matches)
 const routes=ops.filter(r=>(!method||method===r.verb)&&matches(r))
 function form(user:boolean,row:Row={}){
 return <form className="mv-form" onSubmit={async e=>{
 e.preventDefault()
 const el=e.currentTarget,body:Row=Object.fromEntries(new FormData(el))
 if(!user){body.name=body.name.trim();if(!body.name)return;if(body.epsg)body.epsg=Number(body.epsg)}
 lock(true);tell("")
 try{
 await request(user?"auth/register":row.id?"projects/"+encodeURIComponent(row.id):"projects",undefined,body,row.id?"PATCH":"POST")
 if(!row.id)el.reset()
 tell(m[12]+" · "+(body.email||body.name));search("");refresh(x=>x+1)
 }catch(e){tell(msg((e as Error).message))}finally{lock(false)}
 }}>
 {user?<><label>Email<input name="email" type="email" autoComplete="off" required/></label><label>{m[8]} · ≥16<input name="password" type="password" autoComplete="new-password" minLength={16} required/></label><label>{m[9]}<select name="role" defaultValue="viewer">{(data.roles.roles||[]).map((r:string)=><option key={r}>{r}</option>)}</select></label></>:<>
 <label>{m[6]}<input name="name" required pattern=".*\S.*" defaultValue={row.name}/></label><label>{m[7]}<input name="description" defaultValue={row.description}/></label>
 {!row.id&&<label>EPSG<select name="epsg" required>{data.crs.items?.map((r:Row)=><option key={r.epsg} value={r.epsg}>{r.epsg} · {r.name}</option>)}</select></label>}</>}
 <button disabled={busy}>{busy?"…":m[5]}</button></form>}
 const demo='BASE="https://api.mineview.rainy.studio/api/v1"\ncurl -fsS "$BASE/health"\ncurl -fsS -H "Authorization: Bearer $MV_TOKEN" "$BASE/projects"'
 return <section className="mv-admin">
 <nav>{tabs.map((s,i)=><button key={s} disabled={busy} aria-pressed={tab===i} onClick={()=>{choose(i);search("");tell("")}}>{s} <b>{api?i?ops.length:"":sources[i]?.items?.length}</b></button>)}
 <button disabled={busy} onClick={()=>{set({});refresh(x=>x+1)}}>↻ {m[3]}</button></nav>
 {notice&&<p role="status">{notice}</p>}
 {error?<p role="alert">{msg(error)}</p>:!Object.keys(data).length?t(lang,"loading"):<>
 {((api&&tab===1)||(!api&&tab<3))&&<div className="flex gap-3"><input className="flex-1 min-w-0" aria-label={m[4]} type="search" value={q} placeholder={m[4]+" …"} onChange={e=>search(e.target.value)}/>{api&&<select aria-label="HTTP" value={method} onChange={e=>filter(e.target.value)}><option value="">HTTP</option>{[...new Set(ops.map(x=>x.verb))].map(x=><option key={x}>{x}</option>)}</select>}</div>}
 {api?tab===0?<article><h2>01　{m[13]} · v{data.info.version}</h2>
 <p>{mn?"Эхлээд health хүсэлтээр серверийг шалгана. POST /auth/login руу email, password талбартай JSON илгээнэ. Хариуны token утгыг зөвхөн өөрийн серверийн MV_TOKEN хувьсагчид хадгална. Нийтийн код, лог, зурагт бүү оруулаарай.":"GET health → POST auth/login (JSON: email, password) → token → MV_TOKEN (server only)"}</p>
 <pre>{demo}</pre><button onClick={async()=>{try{await navigator.clipboard.writeText(demo);tell("✓ "+m[17])}catch{tell("Ctrl+C")}}}>{m[17]}</button>
 <h2>02　{labels[lang][1]}</h2>
 <p>{mn?"Төслийн жагсаалтын items дотроос id-г сонгоно. Доорх зам дахь {project_id} хэсгийг тэр утгаар сольж өгөгдлийн багцыг шалгана. Шинээр төсөл үүсгэхдээ эх файлын EPSG кодыг GET /crs жагсаалттай тулгана.":"GET /crs → EPSG · GET /projects → items[].id → project_id"}</p>
 <pre>{'GET /projects/{project_id}/datasets\nPOST /projects  ·  engineer / admin\nContent-Type: application/json\n{"name":"Cu-01","epsg":32648}'}</pre>
 <h2>03　HTTP</h2>{["401 · "+m[18],"403 · "+m[9]+" / Origin","404 · project_id / dataset_id","422 · JSON / EPSG / "+m[14],"429 · Retry-After · "+m[21],"503 · GET /ready"].map(x=><p key={x}>{x}</p>)}<button onClick={()=>choose(1)}>OpenAPI ↗</button></article>:<>
 {!routes.length&&m[11]}{routes.map(({path,verb,op})=>{
 const ref=op.requestBody?.content?.["application/json"]?.schema
 return <details key={verb+path}><summary><b>{verb}</b> <code>{path}</code></summary><p>{op.summary}</p>
 {op.parameters?.length>0&&<h3>{m[14]}</h3>}{op.parameters?.map((p:Row)=><p key={p.in+p.name}>{p.name} {p.required?"*":""} · {p.in} · {p.schema?.type||JSON.stringify(p.schema)}</p>)}
 {op.requestBody&&<pre>{JSON.stringify(schema[ref?.$ref?.split("/").pop()]||op.requestBody,null,2)}</pre>}
 <h3>{m[15]}</h3>{Object.entries<Row>(op.responses||{}).map(([n,r])=><details key={n}><summary>{n} · {r.description}</summary><pre>{JSON.stringify(r.content,null,2)}</pre></details>)}</details>})}
 <details><summary>OpenAPI · schemas</summary><pre>{JSON.stringify(schema,null,2)}</pre></details></>:tab===4?<>{["health","ready","license"].map(k=><article key={k}><h2>{k}</h2>{Object.entries(data[k]).filter(([key,v])=>!(/secret|key|token/i.test(key))&&typeof v!=="object").map(([key,v])=><p key={key}>{key}　<b>{String(v)}</b></p>)}</article>)}</>:sources[tab]?.error?<p role="alert">{msg(sources[tab].error)}</p>:tab===3?<article><h2>{m[1]}</h2>{form(true)}<p>external · {t(lang,"share")}　/　viewer · 3D　/　engineer · {m[16]}　/　admin · {labels[lang][0]}</p></article>:<>
 {tab===1&&<details><summary>＋ {m[10]}</summary>{form(false)}</details>}
 {!rows.length&&<p>{m[11]}</p>}
 {rows.map(r=><details key={r.id+(r.updatedAt||"")}><summary>{r.action||r.name||r.email}　<b>{tab===0?r.notification||"—":tab===1?"EPSG "+r.epsg:r.actor}</b> <time>{new Date(r.updatedAt||r.createdAt).toLocaleString(lang)}</time></summary>
 {tab===0?<><a href={"mailto:"+encodeURIComponent(r.email)}>{r.email} ↗</a> · {r.company}<p className="whitespace-pre-wrap">{r.message}</p></>:tab===1?<><p>{r.id} · {(r.usedBytes/1048576).toFixed(1)} / {(r.quotaBytes/1048576).toFixed(1)} MiB</p><progress max={r.quotaBytes} value={r.usedBytes}/>{form(false,r)}</>:<pre>{JSON.stringify(r.detail,null,2)}</pre>}</details>)}</>}
 </>}
 </section>
}
export default function Portal({site}:{site:"docs"|"api"|"admin"}){
 const [lang,set]=useState(detectLang)
 const [admin]=labels[lang]
 const title=site==="docs"?words[lang][10]:site==="admin"?admin:"API"
 return <div className="portal h-screen overflow-auto">
 <header className="flex flex-wrap gap-5 items-center border-b border-[var(--line)] bg-[var(--header)] p-4">
 <a className="brand mr-auto" href={link("home",lang)}><Mark/></a>
 <a href={link("docs",lang)+"#support"}>{t(lang,"help")}</a><a href={link("api",lang)}>API</a>
 <a href={link("admin",lang)}>{admin}</a>
 <select className="language" aria-label="Language" value={lang} onChange={e=>{const l=e.target.value as Lang;persistLang(l);set(l)}}>
 {LANGS.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select>
 <a className="rounded-md bg-amber-500 px-4 py-2 text-black" href={link("app",lang)}>{t(lang,"landingOpen")}</a>
 {site!=="docs"&&<button onClick={async()=>{await fetch("/api/v1/auth/logout",{method:"POST"});location.reload()}}>{t(lang,"logout")}</button>}
 </header>
 <main className="mx-auto max-w-7xl px-5 py-6 space-y-5">
 <h1 className="text-2xl font-semibold">{title}</h1>
 <style>{`
.mv-admin{display:grid;gap:12px;min-width:0;padding-bottom:45px}
.mv-admin>*{min-width:0}
.mv-admin nav,.mv-form{display:flex;align-items:end;flex-wrap:wrap;gap:10px}
.mv-admin nav button:last-child{margin-left:auto}
.mv-admin :is(button,input,select,details){background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:9px;padding:11px 14px}
.mv-admin :is(button:hover,button[aria-pressed=true],details[open]){border-color:#479f87}
.mv-admin button[aria-pressed=true],.mv-form button{background:#14594e;color:white}
.mv-admin summary{overflow-wrap:anywhere;margin:0;padding:4px}
.mv-admin b,.mv-admin a{color:#d99054}
.mv-admin time{float:right;color:var(--muted);font-weight:400;font-size:12px}
.mv-admin p,.mv-admin pre,.mv-form{margin:14px 0;overflow-wrap:anywhere}
.mv-admin pre{background:#0b161b;color:#a7e1cf;padding:16px;border-radius:8px;white-space:pre-wrap}
.mv-form label{flex:1;min-width:min(200px,100%);display:grid;gap:6px}
.mv-form input,.mv-form select{min-width:0;width:100%;background:var(--bg)}
.mv-admin progress{accent-color:#47b193;width:100%}
.mv-admin h2{font-size:18px;margin-top:16px}
@media(max-width:680px){.mv-admin time{display:block;float:none}.mv-admin nav button{flex:auto}.portal header a[href*="admin"],.portal header a[href*="api"]{display:inline}}
`}</style>
 {site==="docs"?<Guide lang={lang}/>:<ConsoleView api={site==="api"} lang={lang}/>}
 </main></div>
}
