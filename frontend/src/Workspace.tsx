import {useRef,useState} from "react"
import {ArrowUpRight,Expand,Mail,MessageCircle,BookOpen,X,ChevronRight} from "lucide-react"
import {t,type I18nKey} from "./i18n"
import type {Lang} from "./types"
import {link} from "./Brand"
import "@fontsource-variable/manrope"
import "./workspace.css"

export const words={
 mn:["Ажлын орчин","Уурхайн загвар","3D орчинд","Өрөмдлөгийн цооног, хүдрийн блокийг нэг дор харна. Зүсэлт хийж, зэсийн агуулгын босгыг өөрчлөхөд хүдрийн хэмжээ хэрхэн өөрчлөгдөхийг тооцоорой.","Зураг томруулах","Жишээ төсөл","Холбоо барих","Файлын бүтэц","Том загвар","Үр дүн хадгалах","Программын заавар"],
 en:["Workspace","Explore your mine","in 3D.","Overlay drillholes, surfaces and ore blocks. Cut a section and compare tonnage at different grades.","Enlarge image","Sample project","Contact support","File structure","Large models","Export results","Studio guide"],
 zh:["工作区","矿山模型","三维分析","叠加钻孔、地表和矿块，查看剖面并比较不同边界品位下的吨位。","放大图片","示例项目","联系支持","文件结构","大型模型","导出结果","操作指南"],
 ru:["Рабочая среда","Ваш рудник","в 3D.","Совмещайте скважины, поверхности и блоки. Стройте разрезы и сравнивайте тоннаж при разных порогах.","Увеличить","Пример проекта","Поддержка","Структура файла","Большие модели","Экспорт","Руководство"],
 de:["Arbeitsbereich","Bergbau in","3D erkunden.","Bohrungen, Flächen und Blöcke kombinieren. Schnitte erstellen und Tonnagen bei verschiedenen Grenzgehalten vergleichen.","Vergrößern","Beispielprojekt","Kontakt","Dateiaufbau","Große Modelle","Export","Anleitung"],
 es:["Espacio de trabajo","Explora tu mina","en 3D.","Combina sondeos, superficies y bloques. Traza secciones y compara tonelajes a distintas leyes de corte.","Ampliar","Proyecto de ejemplo","Contacto","Estructura","Modelos grandes","Exportar","Guía de uso"],
 fr:["Espace de travail","Votre mine","en 3D.","Superposez forages, surfaces et blocs. Créez des coupes et comparez les tonnages selon la teneur de coupure.","Agrandir","Exemple de projet","Assistance","Structure","Grands modèles","Exporter","Guide pratique"],
 pt:["Área de trabalho","Explore sua mina","em 3D.","Sobreponha furos, superfícies e blocos. Faça cortes e compare tonelagens por teor de corte.","Ampliar","Projeto de exemplo","Suporte","Estrutura","Grandes modelos","Exportar","Guia de uso"]
}
export function Shot({name,title,lang}:{name:string,title:string,lang:Lang}){
 const ref=useRef<HTMLDialogElement>(null)
 const graphic=<Plate name={name} lang={lang} title={title}/>
 return <figure className="mv-shot">
 <button type="button" aria-label={words[lang][4]+" · "+title} onClick={()=>ref.current?.showModal()}>{graphic}<i><Expand size={16}/></i></button>
 <dialog ref={ref} aria-label={title} onClick={()=>ref.current?.close()}><button aria-label={t(lang,"close")}><X/></button>{graphic}</dialog>
 </figure>
}
const views:[string,I18nKey,string][]=[["studio","openPit","layers"],["split","split","split"],["section","tabSection","section"],["grade","tabGrade","grade"],["report","tabReport","report"]]
export function Workspace({lang}:{lang:Lang}){
 const [index,set]=useState(0)
 const [name,key,id]=views[index]
 return <section className="mv-preview">
 <div className="mv-tabs">{views.map(([slug,label],i)=><button key={slug} aria-pressed={index===i} onClick={()=>set(i)}>{t(lang,label)}</button>)}</div>
 <Shot name={name} title={t(lang,key)} lang={lang}/>
 <div className="mv-caption"><span>MineView Studio · {words[lang][0]}</span><a href={link("docs",lang)+"#"+id}>{t(lang,"help")} <ArrowUpRight size={14}/></a></div>
 </section>
}
export function Contact({lang}:{lang:Lang}){
 const bot=String(import.meta.env.VITE_TELEGRAM_BOT||"").replace(/^@/,"")
 const valid=/^[a-z0-9_]{2,29}bot$/i.test(bot)
 return <div className="mv-contact">
 <a href={link("docs",lang)+"#support"}><BookOpen size={16}/>{t(lang,"help")}<ChevronRight size={14}/></a>
 <a href="mailto:business@rainy.studio?subject=MineView"><Mail size={16}/>business@rainy.studio</a>
 {valid&&<a href={"https://t.me/"+bot+"?start=mineview"} target="_blank" rel="noreferrer"><MessageCircle size={16}/>Telegram ↗</a>}
 </div>
}
export const blocks=Array.from({length:288},(_,i)=>{
 const x=i%12,y=Math.floor(i/12)%8,z=Math.floor(i/96)
 const grade=Math.max(5,Math.round(130-18*Math.hypot(x-5.5,(y-2-x*.28)*1.6,z*1.5)))
 return {x,y,z,grade}
})

export function Plate({lang,name,title}:{lang:Lang,name:string,title:string}){
 return <span style={{display:"block",position:"relative",background:"#10161b"}}>
 <img src={"/workspace/"+name+".jpg"} width="1420" height="860" loading={name==="studio"?"eager":"lazy"} alt={title+" · MineView Studio"}/>
 <span style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",padding:"10px 16px",fontSize:13,color:"#dcebe8",textAlign:"left",background:"#101a20"}}><strong>{title}</strong><span style={{color:"#8fdac7"}}>{words[lang][0]}</span></span>
 </span>
}
