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
const views:[string,I18nKey,string][]=[["studio","blockModel","layers"],["split","split","split"],["section","tabSection","section"],["csv","tabGrade","grade"],["report","tabReport","report"]]
export function Workspace({lang}:{lang:Lang}){
 const [index,set]=useState(0)
 const [name,key,id]=views[index]
 return <section className="mv-preview">
 <div className="mv-tabs">{views.map(([slug,label],i)=><button key={slug} aria-pressed={index===i} onClick={()=>set(i)}>{t(lang,label)}</button>)}</div>
 <Shot name={name} title={t(lang,key)} lang={lang}/>
 <div className="mv-caption"><span>{words[lang][5]} · {lang.toUpperCase()}</span><a href={"/workspace/"+name+".jpg"} target="_blank" rel="noopener">Studio · MN ↗</a><a href={link("docs",lang)+"#"+id}>{t(lang,"help")} <ArrowUpRight size={14}/></a></div>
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
 const f=(value:number,d=0)=>value.toLocaleString(lang,{minimumFractionDigits:d,maximumFractionDigits:d})
 const palette=["#254959","#197e80","#58bda4","#f1c186","#ed8349","#b74c35"]
 const color=(g:number)=>palette[Math.min(5,Math.floor(g/25))]
 const section=name==="section"||name==="measure"
 const plan=["split","grade","csv","import"].includes(name)
 const threshold=["grade","report","csv"].includes(name)?50:0
 const visible=blocks.filter(b=>(section?b.y===4:plan?b.z===1:true)&&b.grade>=threshold)
 const mass=visible.length*1300
 const metal=visible.reduce((s,b)=>s+b.grade*0.13,0)
 const report=name==="report"
 const caption=report?"Cu ≥ 0.50 %   ·   12 × 8 × 3":section?"A–A′   ·   Y = 5 300 040 m":plan?"XY   ·   Z = 1 005 m":"XYZ   ·   12 × 8 × 3"
 return <svg viewBox="0 0 800 474" role="img" aria-label={title+" · "+caption+" · "+words[lang][5]} style={{display:"block",width:"100%",maxHeight:"92vh",background:"#0c161c",color:"#dcebe8",fontSize:16,fontFamily:"inherit"}} fill="currentColor">
 <path d="M0 56H800M542 56V412M0 412H800" stroke="#31424b"/>
 <text x="22" y="35" fontWeight="700">{title}</text><text x="778" y="35" textAnchor="end" fill="#7edcc0">{words[lang][5]}</text>
 <g fontFamily="monospace" fontSize="15">
 <text x="24" y="86">{caption}</text>
 {report?<g>
 <text x="30" y="127">{t(lang,"cutoff")} %</text><text x="243" y="127">t</text><text x="355" y="127">Ø Cu %</text><text x="459" y="127">Cu t</text>
 {[0,25,50,75,100].map((g,i)=>{
 const subset=blocks.filter(b=>b.grade>=g),cu=subset.reduce((s,b)=>s+b.grade*.13,0)
 return <g transform={"translate(0 "+(163+i*49)+")"} key={g}>
 <rect x="24" y="-21" height="33" width={490*subset.length/288} fill={g===50?"#85532e":"#1a4949"}/>
 <text x="35">{f(g/100,2)}</text><text x="255" textAnchor="end">{f(subset.length*1300)}</text><text x="410" textAnchor="end">{f(cu/(subset.length*13),3)}</text><text x="510" textAnchor="end">{f(cu,1)}</text></g>})}</g>:plan||section?<>{blocks.filter(b=>section?b.y===4:b.z===1).map(b=>{
 const x=63+36*b.x,y=section?234-18*b.z:109+36*(7-b.y)
 return <rect key={x+"-"+y} x={x} y={y} width="35" height={section?17:35} fill={b.grade>=threshold?color(b.grade):"#1a2a34"}><title>{[500000+10*b.x,5300000+10*b.y,1000+5*b.z].join(" / ")} m · Cu {f(b.grade/100,2)}%</title></rect>})}
 <text x="62" y={section?282:127} fill="#fff" stroke="#10212c" strokeWidth="3" paintOrder="stroke">{section?"A   Z 1 000–1 010 m   A′":"↑ N"}</text>
 <path d="M381 78v6h108v-6" stroke="white" fill="none"/><text x="410" y="75">30 m</text>
 {section&&<text x="62" y="161">X   500 000 → 500 110 m</text>}
 </>:<>
 {blocks.slice().sort((a,b)=>a.x-a.y+a.z-(b.x-b.y+b.z)).map(b=><g key={b.x+12*b.y+96*b.z} transform={'translate('+(211+22*(b.x+b.y))+' '+(187+11*(b.x-b.y)-15*b.z)+')'} stroke="#0b161e" strokeWidth=".8" fill={color(b.grade)}>
 <path d="M-22 0L0 -11L22 0V15L0 26L-22 15Z"/><path d="M-22 0L0 11V26L-22 15Z" fill="#0003"/><path d="M22 0L0 11V26L22 15Z" fill="#0006"/></g>)}
 <path d="M64 342v-46m0 46l46 -23m-46 23l46 23" stroke="#86d5bd"/><text x="60" y="289">Z</text><text x="116" y="321">Y</text><text x="116" y="371">X</text></>}
 </g>
 {[[t(lang,"visibleBlocks"),f(visible.length)],[t(lang,"volume"),f(visible.length*500)+" m³"],["ρ · "+f(2.6,2)+" t/m³",f(mass)+" t"],["Cu ≥ "+f(threshold/100,2)+" %","Ø "+f(metal/mass*100,3)+" %"],["Cu",f(metal,2)+" t"]].map(([label,value],i)=><g key={i} transform={'translate(564 '+(89+i*65)+')'}><text fill="#a9bfc6" fontSize="15">{label}</text><text y="27" fontSize="23" fontWeight="700">{value}</text></g>)}
 <text x="22" y="449">Cu %</text>{palette.map((c,i)=><g key={c} transform={'translate('+(89+i*77)+' 429)'}><rect width="76" height="9" fill={c}/><text y="30" fontSize="14">≥{f(i/4,2)}</text></g>)}<text x="564" y="449">10 × 10 × 5 m</text>
 </svg>
}
