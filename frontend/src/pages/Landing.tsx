import {Workspace,Contact,words} from "../Workspace"
import { Mark, link } from "../Brand";
import { useState } from "react";
import { detectLang, LANGS, persistLang, t } from "../i18n";
import type { Lang } from "../types";

import {Guide} from "../Guide"

export default function Landing() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("mineview.theme") === "light" ? "light" : "dark"));
  const [failed,fail]=useState(false)
  const [busy,wait]=useState(false)
  const [sent, setSent] = useState(false);
  document.documentElement.dataset.theme = theme;

  const [,,,product,formats,open,demo]={
    mn:["Газрын","гүнд.","Уурхайн 3D өгөгдлийг шинжилж, хуваалцаарай.","Бүтээгдэхүүн","Формат","Программ нээх","Демо хүсэх"],
    en:["Beneath the","surface.","Explore and share 3D mining data.","Product","Formats","Open Studio","Request demo"],
    zh:["深入","地表之下。","探索并分享三维矿业数据。","产品","格式","打开工作室","申请演示"],
    ru:["Под","поверхностью.","Изучайте и делитесь 3D-данными месторождений.","Продукт","Форматы","Открыть","Запросить демо"],
    es:["Bajo la","superficie.","Explora y comparte datos mineros en 3D.","Producto","Formatos","Abrir Studio","Solicitar demo"],
    fr:["Sous la","surface.","Explorez et partagez vos données minières 3D.","Produit","Formats","Ouvrir Studio","Demander une démo"],
    de:["Unter der","Oberfläche.","3D-Bergbaudaten erkunden und teilen.","Produkt","Formate","Studio öffnen","Demo anfragen"],
    pt:["Sob a","superfície.","Explore e compartilhe dados de mineração em 3D.","Produto","Formatos","Abrir Studio","Solicitar demo"]
  }[lang]
  const launch=link("app",lang)
  return <div className="mv-site h-screen overflow-auto">
    <section className="mv-intro">
      <header>
        <a href={link("home",lang)} className="brand"><Mark/></a>
        <nav><a href="#product">{product}</a><a href="#demo">{demo}</a><a href={link("docs",lang)+"#support"}>{t(lang,"help")}</a></nav>
        <button aria-label={t(lang,theme==="dark"?"themeLight":"themeDark")} onClick={()=>{const next=theme==="dark"?"light":"dark";setTheme(next);localStorage.setItem("mineview.theme",next)}}>{theme==="dark"?"☾":"☀"}</button>
        <select aria-label="Language" value={lang} onChange={e=>{const id=e.target.value as Lang;persistLang(id);setLang(id)}}>
        {LANGS.map(item=><option key={item.id} value={item.id}>{item.id===lang?item.id.toUpperCase():item.label}</option>)}</select>
        <a href={launch} className="mv-start">{open} ↗</a>
      </header>
      <div className="mv-showcase"><div className="mv-title"><small>MineView　/　3D Studio</small>
        <h1>{words[lang][1]}<br/><span>{words[lang][2]}</span></h1>
        <p>{words[lang][3]}</p>
        <div><a className="mv-start" href={launch}>{open}</a><a href={link("docs",lang)}>{words[lang][10]} ↗</a></div>
      </div>
      <Workspace lang={lang}/></div><div id="formats"><small>{formats}</small>{["DXF","LAS","OMF","CSV","Parquet"].map(x=><span key={x}>{x}</span>)}</div>
    </section>
    <main id="product" className="mx-auto max-w-7xl px-6 py-10">
      <Guide lang={lang} summary/>
      <section className="lead-area" id="demo">
       <div><h2>{demo}</h2><p>{{
          mn:"Ямар файл дээр юу шалгахыг хүсэж байгаагаа бичээрэй. Жишээ нь, CSV загвар дээр зэсийн агуулгын босгыг 0.30%-аас 0.50% болгоход хэдэн блок үлдэхийг харуулж болно.",
          en:"Tell us your file format and the question you want to answer. For example, how many blocks remain when the copper cutoff rises from 0.30% to 0.50%?",
          zh:"请说明文件格式和想解决的问题。例如，铜边界品位从 0.30% 提高到 0.50% 后还剩多少矿块？",
          ru:"Укажите формат файла и задачу. Например, сколько блоков останется при повышении порога содержания меди с 0,30 до 0,50 %?",
          de:"Nenne Dateiformat und Ziel. Wie viele Blöcke bleiben zum Beispiel, wenn der Grenzgehalt von 0,30 auf 0,50 % Cu steigt?",
          fr:"Indiquez votre format de fichier et votre question. Combien de blocs reste-t-il si le seuil de cuivre passe de 0,30 à 0,50 % ?",
          es:"Indica el formato y tu pregunta. ¿Cuántos bloques quedan al subir la ley de corte de cobre del 0,30 al 0,50 %?",
          pt:"Indique o formato e a sua pergunta. Quantos blocos restam quando o teor de corte de cobre sobe de 0,30% para 0,50%?"
        }[lang]}</p><Contact lang={lang}/>　<a href={link("api",lang)}>API ↗</a></div>
       <form className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            wait(true); fail(false); setSent(false)
            try {const res = await fetch("/api/v1/leads", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: data.get("name"), email: data.get("email"), company: data.get("company"), message: data.get("message") }),
            });
            if(!res.ok) throw Error()
            setSent(true)} catch {fail(true)} finally {wait(false)}
          }}
        >
          
          <input name="name" required placeholder={t(lang, "leadName")} className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <input name="email" type="email" required placeholder="email" className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <input name="company" placeholder={t(lang, "leadCompany")} className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <textarea name="message" rows={3} placeholder={t(lang, "leadMessage")} className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <button disabled={busy} className="rounded-md bg-amber-500 px-4 py-2 font-medium text-slate-950" type="submit">{t(lang, "send")}</button>
          {sent && <p className="text-sm text-emerald-400">{t(lang, "leadThanks")}</p>}
        {failed && <p role="alert">{t(lang,"networkFailed")} · <a href="mailto:business@rainy.studio">business@rainy.studio</a></p>}
        </form></section>
        <footer className="mt-10 border-t border-[var(--line)] py-6">Rainy Studio · <a href="mailto:business@rainy.studio">business@rainy.studio</a></footer>
      </main>
    </div>
}
