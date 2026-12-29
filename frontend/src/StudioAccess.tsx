import { Mark } from "./Brand";
import { useEffect, useState } from "react";
import App from "./App";
import { detectLang, LANGS, persistLang, t } from "./i18n";
import type { Lang } from "./types";

export default function StudioAccess({children}:{children?:React.ReactElement}) {
  const [mode,setMode] = useState<"loading"|"local"|"login"|"active"|"error">("loading");
  const [lang,setLang] = useState(detectLang);
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    let active = true;
    (async()=>{
      const response = await fetch("/api/v1/health",{cache:"no-store"});
      if (!response.ok) throw Error();
      const status = await response.json();
      if (!status.privateStudio) {
        if(active) setMode("local");
        return;
      }
      const me = await fetch("/api/v1/auth/me",{cache:"no-store"});
      if(active) setMode(me.ok?"active":"login");
    })().catch(()=>{if(active) setMode("error")});
    return ()=>{active=false};
  },[]);
  if(mode==="local" || mode==="active") return children ?? <App privateStudio={mode==="active"}/>;
  return <main className="grid h-screen place-items-center px-5 md:justify-items-start md:pl-[7vw]" style={{background:"linear-gradient(90deg,#06090de6,transparent),url(/mineview-hero.webp) center/cover"}}>
    <form className="grid w-full max-w-sm gap-4 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-8"
      onSubmit={async e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        try {
          const response=await fetch("/api/v1/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({email:data.get("email"),password:data.get("password")})});
          if(response.ok){location.reload();return}
          setFailed(true);
        } catch {setMode("error")}
      }}>
      <div className="brand"><Mark/></div>
      {mode==="loading" && t(lang,"loading")}
      {mode==="error" && <button type="button" onClick={()=>location.reload()}>{t(lang,"networkFailed")} · {t(lang,"recoverView")}</button>}
      {mode==="login" && <>
        <select className="language" aria-label="Language" value={lang} onChange={e=>{const id=e.target.value as Lang;persistLang(id);setLang(id)}}>
          {LANGS.map(l=><option value={l.id} key={l.id}>{l.label}</option>)}
        </select>
        <input className="language max-w-full" type="email" autoComplete="username" name="email" placeholder="Email" required/>
        <input className="language max-w-full" type="password" autoComplete="current-password" name="password" placeholder={t(lang,"password")} required/>
        <button className="rounded bg-amber-500 p-2 text-black">{t(lang,"login")}</button>
        {failed && <span role="alert">{t(lang,"loginFailed")}</span>}
      </>}
      <a href="mailto:business@rainy.studio">business@rainy.studio</a>
    </form>
  </main>;
}
