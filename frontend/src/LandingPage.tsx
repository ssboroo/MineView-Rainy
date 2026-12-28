import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { detectLang, LANGS, persistLang } from "./i18n";
import type { Lang } from "./types";

const copy = {
  mn: {
    hero: "Уул уурхайн 3D өгөгдлийг браузераар нээж, хуваалцана",
    sub: "Блок модель, өрөмдлөг, LiDAR, нөөцийн тайланг нэг 3D студид нээж, аюулгүй холбоосоор хуваалцана.",
    launch: "3D Студи нээх",
    demo: "Байгууллагын демо захиалах",
    ecosystem: "Уул уурхайн программ хангамж",
    capabilities: "Үндсэн боломж",
    pricing: "Үнийн санал",
    monthly: "Сар бүр",
    annual: "Жил бүр −20%",
    trial: "Туршилт",
    pro: "Pro",
    enterprise: "Enterprise",
    trialPrice: "$0 / 30 хоног",
    custom: "Тохиролцоно",
    perMonth: "/ сар / талбай",
    request: "Демо хүсэлт",
    name: "Овог нэр",
    company: "Компани / уурхай",
    email: "Ажлын имэйл",
    software: "Үндсэн программ",
    plan: "Сонирхож буй багц",
    notes: "Тэмдэглэл",
    submit: "Хүсэлт илгээх",
    sent: "Хүсэлт хүлээн авлаа. Борлуулалтын баг удахгүй холбогдоно.",
    failed: "Хүсэлт илгээж чадсангүй. Мэдээллээ шалгана уу.",
    cards: [
      ["Блок модель ба хязгаарын агуулга", "Cu, Au, Fe шүүлтүүр, тонн, агуулга-тоннын муруй."],
      ["CesiumJS газарзүйн бөмбөрцөг", "Монголын уурхайн координат, лиценз, өрмийн ам."],
      ["Дроны LiDAR цэгийн үүл", "Octree/LOD урсгал, .las/.laz импорт."],
      ["DuckDB + Apache Arrow", "Сервер талын нөөцийн тооцоо, шахсан урсгал."],
      ["Хуваалцах холбоос", "/share/<id> үзэгч, хугацаа, нууц үг, embed."],
      ["Enterprise API + AWS S3", "Түлхүүр, аудит, олон бүсийн хадгалалт."],
    ],
    trialItems: ["Жишээ төсөл", "Браузерт файл оруулах", "Хуваалцах холбоос"],
    proItems: ["Хязгааргүй төсөл", "OMF/LAS/Surpac/DXF импорт", "DuckDB нөөцийн тайлан", "Хугацаатай холбоос", "15 хүртэл суудал"],
    entItems: ["AWS private cloud эсвэл on-prem Docker", "PostGIS + S3/CloudFront", "REST API ба webhook", "RBAC ба аудит", "SLA ба тусгай дэмжлэг", "Хязгааргүй суудал"],
  },
  en: {
    hero: "Open & Share 3D Mining Data in the Browser",
    sub: "Open block models, drillholes, LiDAR, and resource reports in one 3D studio, then share them with a secure link.",
    launch: "Launch Live 3D Demo",
    demo: "Request Enterprise Demo",
    ecosystem: "Mining software ecosystem",
    capabilities: "Core capabilities",
    pricing: "Pricing",
    monthly: "Monthly",
    annual: "Annual −20%",
    trial: "Evaluation / Trial",
    pro: "Pro",
    enterprise: "Enterprise",
    trialPrice: "$0 / 30 days",
    custom: "Custom",
    perMonth: "/ mo / site",
    request: "Demo request",
    name: "Full name",
    company: "Company / mine",
    email: "Work email",
    software: "Primary mining software",
    plan: "Plan interest",
    notes: "Notes",
    submit: "Send request",
    sent: "Request received. The sales team will contact you shortly.",
    failed: "Could not send the request. Check the form and try again.",
    cards: [
      ["3D block models & cutoff analysis", "Cu, Au, and Fe filters, tonnage, and grade-tonnage curves."],
      ["CesiumJS geospatial globe", "Mine coordinates, license boundaries, and drillhole collars."],
      ["Drone LiDAR point clouds", "Octree/LOD streaming and .las/.laz import."],
      ["DuckDB + Apache Arrow analytics", "Server-side resource queries and compressed streaming."],
      ["Dedicated share links", "/share/<id> viewer, expiry, passcode, and embed."],
      ["Enterprise API + AWS S3", "API keys, audit log, and multi-region storage."],
    ],
    trialItems: ["Sample projects", "Browser upload", "Share links"],
    proItems: ["Unlimited projects", "OMF/LAS/Surpac/DXF imports", "DuckDB resource reports", "Expiring share links", "Up to 15 seats"],
    entItems: ["AWS private cloud or on-prem Docker", "PostGIS + S3/CloudFront", "REST API & webhooks", "RBAC & audit log", "SLA & dedicated support", "Unlimited seats"],
  },
};

type Copy = {
  hero: string;
  sub: string;
  launch: string;
  demo: string;
  ecosystem: string;
  capabilities: string;
  pricing: string;
  monthly: string;
  annual: string;
  trial: string;
  pro: string;
  enterprise: string;
  trialPrice: string;
  custom: string;
  perMonth: string;
  request: string;
  name: string;
  company: string;
  email: string;
  software: string;
  plan: string;
  notes: string;
  submit: string;
  sent: string;
  failed: string;
  cards: string[][];
  trialItems: string[];
  proItems: string[];
  entItems: string[];
};

const localized: Partial<Record<Lang, Partial<Copy>>> = {
  ru: { hero: "Открывайте и делитесь 3D-данными горных работ в браузере", launch: "Открыть 3D-студию", demo: "Запросить демо", pricing: "Тарифы", request: "Заявка на демо", submit: "Отправить" },
  zh: { hero: "在浏览器中打开并共享三维矿业数据", launch: "打开三维工作室", demo: "申请企业演示", pricing: "价格", request: "演示申请", submit: "提交申请" },
  es: { hero: "Abra y comparta datos mineros 3D en el navegador", launch: "Abrir estudio 3D", demo: "Solicitar demo empresarial", pricing: "Precios", request: "Solicitud de demo", submit: "Enviar solicitud" },
  fr: { hero: "Ouvrez et partagez des données minières 3D dans le navigateur", launch: "Ouvrir le studio 3D", demo: "Demander une démo entreprise", pricing: "Tarifs", request: "Demande de démo", submit: "Envoyer" },
};

function text(lang: Lang): Copy {
  if (lang === "mn") return copy.mn as unknown as Copy;
  return { ...copy.en, ...(localized[lang] ?? {}) } as Copy;
}

const SOFTWARE = ["Leapfrog", "Micromine", "Deswik", "Maptek Vulcan", "Datamine", "GEOVIA"] as const;
const FORMATS = [".omf", ".dxf", ".str", ".dtm", ".las/.laz", ".glb", ".obj", ".ply", ".csv"];

export default function LandingPage() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("mineview.theme") === "light" ? "light" : "dark"));
  const [annual, setAnnual] = useState(false);
  const [status, setStatus] = useState("");
  const [form, setForm] = useState({ name: "", company: "", email: "", software: "Leapfrog", plan: "enterprise", notes: "" });
  const t = useMemo(() => text(lang), [lang]);
  const proPrice = annual ? 392 : 490;

  function applyLang(next: Lang) {
    setLang(next);
    persistLang(next);
  }

  function applyTheme(next: "dark" | "light") {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem("mineview.theme", next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/v1/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setStatus(res.ok ? t.sent : t.failed);
  }

  return (
    <div className="h-screen overflow-auto bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[var(--line)] bg-[var(--header)] px-5">
        <img src="/favicon.svg" alt="" className="h-7 w-7" />
        <strong>MineView Cloud</strong>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex rounded-md border border-[var(--line)] p-0.5 text-[11px]">
            {LANGS.map((item) => (
              <button key={item.id} className={`rounded px-1.5 py-1 ${lang === item.id ? "bg-amber-500 text-slate-950" : "text-[var(--muted)]"}`} onClick={() => applyLang(item.id)}>
                {item.id.toUpperCase()}
              </button>
            ))}
          </div>
          <button className="grid h-8 w-8 place-items-center rounded-md border border-[var(--line)]" onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-12">
        <section className="max-w-3xl">
          <p className="text-xs uppercase tracking-[0.2em] text-amber-500">MineView Cloud</p>
          <h1 className="mt-3 text-4xl font-semibold leading-tight md:text-5xl">{t.hero}</h1>
          <p className="mt-4 max-w-2xl text-base text-[var(--muted)]">{t.sub}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/app" className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950">{t.launch}</Link>
            <a href="#demo" className="rounded-md border border-[var(--line)] px-4 py-2 text-sm">{t.demo}</a>
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-sm uppercase tracking-wide text-[var(--muted)]">{t.ecosystem}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {SOFTWARE.map((name) => <span key={name} className="rounded-full border border-[var(--line)] bg-[var(--card)] px-3 py-1 text-xs">{name}</span>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-[var(--muted)]">
            {FORMATS.map((item) => <span key={item}>{item}</span>)}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-xl font-medium">{t.capabilities}</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {t.cards.map(([title, body]) => (
              <article key={title} className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <h3 className="text-sm font-medium">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-12" id="pricing">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-medium">{t.pricing}</h2>
            <div className="flex rounded-md border border-[var(--line)] p-0.5 text-xs">
              <button className={`rounded px-2 py-1 ${!annual ? "bg-amber-500 text-slate-950" : ""}`} onClick={() => setAnnual(false)}>{t.monthly}</button>
              <button className={`rounded px-2 py-1 ${annual ? "bg-amber-500 text-slate-950" : ""}`} onClick={() => setAnnual(true)}>{t.annual}</button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <article className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
              <h3 className="font-medium">{t.trial}</h3>
              <p className="mt-2 text-2xl tabular">{t.trialPrice}</p>
              <ul className="mt-3 space-y-1 text-xs text-[var(--muted)]">{t.trialItems.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
            <article className="rounded-xl border border-amber-400/40 bg-[var(--card)] p-4">
              <h3 className="font-medium">{t.pro}</h3>
              <p className="mt-2 text-2xl tabular">${proPrice} <span className="text-sm text-[var(--muted)]">{t.perMonth}</span></p>
              <ul className="mt-3 space-y-1 text-xs text-[var(--muted)]">{t.proItems.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
            <article className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
              <h3 className="font-medium">{t.enterprise}</h3>
              <p className="mt-2 text-2xl">{t.custom}</p>
              <ul className="mt-3 space-y-1 text-xs text-[var(--muted)]">{t.entItems.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
          </div>
        </section>

        <section className="mt-12 mb-16" id="demo">
          <h2 className="text-xl font-medium">{t.request}</h2>
          <form className="mt-4 grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 md:grid-cols-2" onSubmit={(event) => void submit(event)}>
            <input required className="rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2 text-sm" placeholder={t.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input required className="rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2 text-sm" placeholder={t.company} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
            <input required type="email" className="rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2 text-sm" placeholder={t.email} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <select className="rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2 text-sm" value={form.software} onChange={(e) => setForm({ ...form, software: e.target.value })}>
              {SOFTWARE.map((name) => <option key={name}>{name}</option>)}
            </select>
            <select className="rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2 text-sm" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
              <option value="trial">{t.trial}</option>
              <option value="pro">{t.pro}</option>
              <option value="enterprise">{t.enterprise}</option>
            </select>
            <input className="rounded-md border border-[var(--line)] bg-[var(--input)] px-3 py-2 text-sm" placeholder={t.notes} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            <button className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 md:col-span-2" type="submit">{t.submit}</button>
            {status && <p className="text-sm text-emerald-500 md:col-span-2">{status}</p>}
          </form>
        </section>
      </main>
    </div>
  );
}
