import { Mark, link } from "../Brand";
import { useState } from "react";
import { detectLang, LANGS, persistLang, t, type I18nKey } from "../i18n";
import type { Lang } from "../types";

const FEATURES: I18nKey[] = ["landingFeat1", "landingFeat2", "landingFeat3", "landingFeat4"];

export default function Landing() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("mineview.theme") === "light" ? "light" : "dark"));
  const [sent, setSent] = useState(false);
  document.documentElement.dataset.theme = theme;

  return (
    <div className="h-screen overflow-auto bg-[var(--bg)] text-[var(--text)]">
      <header className="flex flex-wrap gap-3 items-center justify-between border-b border-[var(--line)] px-6 py-4">
        <a className="brand" href="mailto:business@rainy.studio"><Mark/></a>
        <div className="flex items-center gap-2"><a href={link("docs",lang)}>{t(lang,"help")}</a><a href={link("api",lang)}>API</a>
          <button className="rounded-md border border-[var(--line)] px-3 py-1 text-sm" onClick={() => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); localStorage.setItem("mineview.theme", next); }}>
            {theme === "dark" ? t(lang, "themeLight") : t(lang, "themeDark")}
          </button>
          <select className="language" aria-label="Language" value={lang} onChange={(e) => { const next = e.target.value as Lang; setLang(next); persistLang(next); }}>
            {LANGS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <a className="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-medium text-slate-950" href={link("app",lang)}>{t(lang, "landingOpen")}</a>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-12">
        <div className="grid items-center gap-8 lg:grid-cols-2"><div>
        <p className="text-sm uppercase tracking-[0.2em] text-amber-500">{t(lang, "tagline")}</p>
        <h1 className="mt-3 text-4xl lg:text-6xl font-semibold tracking-tight">{t(lang, "landingTitle")}</h1>
        <p className="mt-4 max-w-2xl text-[var(--muted)]">{t(lang, "landingBody")}</p>
        <div className="mt-8 flex gap-3">
          <a className="rounded-md bg-amber-500 px-4 py-2 font-medium text-slate-950" href={link("app",lang)}>{t(lang, "landingOpen")}</a>
          <a className="rounded-md border border-[var(--line)] px-4 py-2" href="#demo">{t(lang, "landingDemo")}</a>
        </div>
        </div><a href={link("app",lang)}><img className="rounded-xl shadow-2xl" src="/copper.webp" alt={t(lang,"copper")}/></a></div>
        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {FEATURES.map((key) => (
            <div key={key} className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">{t(lang, key)}</div>
          ))}
        </div>
        <form
          id="demo"
          className="mt-12 max-w-lg space-y-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const res = await fetch("/api/v1/leads", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: data.get("name"), email: data.get("email"), company: data.get("company"), message: data.get("message") }),
            });
            if (res.ok) setSent(true);
          }}
        >
          <h2 className="text-lg font-medium">{t(lang, "landingDemo")}</h2>
          <input name="name" required placeholder={t(lang, "leadName")} className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <input name="email" type="email" required placeholder="email" className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <input name="company" placeholder={t(lang, "leadCompany")} className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <textarea name="message" rows={3} placeholder={t(lang, "leadMessage")} className="w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2" />
          <button className="rounded-md bg-amber-500 px-4 py-2 font-medium text-slate-950" type="submit">{t(lang, "send")}</button>
          {sent && <p className="text-sm text-emerald-400">{t(lang, "leadThanks")}</p>}
        </form>
        <footer className="mt-10 border-t border-[var(--line)] py-6">Rainy Studio · <a href="mailto:business@rainy.studio">business@rainy.studio</a></footer>
      </main>
    </div>
  );
}
