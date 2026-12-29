import {useState,useRef} from "react"
import type {Lang} from "./types"
import {t} from "./i18n"
import {link} from "./Brand"
import "./guide.css"

const copy={
  "mn": [
    "Зэсийн агуулгаар блок шүүх",
    "Доорх жишээнд босгыг өсгөж үзээрэй. Сонгосон хэмжээнээс бага зэсийн агуулгатай блокууд харагдахгүй болно.",
    "Жишээ өгөгдөл",
    "Жишээ CSV татах",
    "Заавраас хайх",
    "Дараагийн алхам",
    "Тохирох заавар олдсонгүй.",
    "Блок загвартай ажиллах",
    "Энд жишээг нэвтрэхгүй туршина. Өөрийн файлтай ажиллахдаа Программ нээх товчийг дарж, байгууллагаас олгосон имэйл, нууц үгээр нэвтэрнэ.",
    "Жишээ CSV файлыг татаж, Импорт цэсээр нээнэ. Эхний мөрийн нэрийг хэвээр үлдээнэ. xc, yc, zc нь блокийн төв, dx, dy, dz нь талуудын урт, cu нь зэсийн агуулгыг хувиар илэрхийлнэ.",
    "Зүүн самбараас оруулсан файлаа олно. Нүдний дүрсээр давхаргыг асааж, загвар дэлгэцээс гарсан бол Давхарга руу ойртох командыг сонгоно.",
    "Баруун самбарын Агуулга хэсэгт Cu сонгоно. Босгыг 0-ээс 0.50% болгоно. 0.50%-тай тэнцүү блокууд үлдэнэ. Бүх блок алга болбол босгыг буцааж бууруулна.",
    "Тайлан хэсэгт шүүлтийн өмнөх ба дараах блокийн тоог харьцуулна. Энэ жишээний блок бүр 10 × 10 × 5 м. Үлдсэн блокийн тоог 500 м³-ээр үржүүлж эзлэхүүнийг шалгана.",
    "Камерын өнцөг, давхаргаа тохируулна. Хуваалцах цэсэнд хүлээн авагчийн имэйл, үзэх эрх, хугацааг тохируулж холбоос үүсгэнэ. Серверт хадгалсан том загварын хувьд хуваалцах боломжгүй.",
    "Асуудал гарвал",
    "Файл нээгдэхгүй бол таслалаар тусгаарласан эсэх, бутархай тоонд цэг хэрэглэсэн эсэхийг шалгаарай. Давхаргууд зөрж байвал координатын систем, хэмжих нэгжийг эх өгөгдөлтэй тулгана."
  ],
  "en": [
    "Filter blocks by copper grade",
    "Raise the cutoff to hide blocks with less copper. See how much of the model remains.",
    "Sample data",
    "Download sample CSV",
    "Search the guide",
    "Next step",
    "No matching topics.",
    "Working with a block model",
    "Try the example here without signing in. For your own files, open Studio and sign in with your organization’s email and password.",
    "Download the CSV and choose Import. Keep the header row. xc, yc, zc mark the center of each block, dx, dy, dz are its dimensions and cu is copper grade in percent.",
    "Find your file in Layers on the left. Toggle the eye icon to show it. Use Focus layer if it is outside the current view.",
    "In Grade on the right, select Cu. Raise the cutoff from 0 to 0.50%. Blocks exactly at 0.50% remain. Lower the cutoff if nothing is visible.",
    "Compare block counts in Report before and after filtering. Each sample block is 10 × 10 × 5 m. Multiply the remaining count by 500 m³ to check the volume.",
    "Frame the view and select the layers. In Share, set the recipient email, viewing rights and expiry, then create the link. Large server models cannot be shared.",
    "Troubleshooting",
    "If import fails, check for comma separators and decimal points. If layers do not align, compare coordinate systems and units with the source."
  ],
  "zh": [
    "按铜品位筛选矿块",
    "提高边界品位，隐藏低于阈值的矿块。",
    "示例数据",
    "下载示例 CSV",
    "搜索指南",
    "下一步",
    "未找到相关主题",
    "块体模型指南",
    "无需登录即可在此试用。打开工作室，使用组织提供的邮箱和密码登录以处理自己的文件。",
    "下载 CSV，选择导入并保留表头。xc、yc、zc 是块体中心，dx、dy、dz 是尺寸，cu 是铜品位百分数。",
    "在左侧图层中找到文件，点击眼睛图标显示图层。若看不到模型，请聚焦图层。",
    "在右侧品位中选择 Cu。将边界品位从 0 提高到 0.50%，等于阈值的块仍会保留。若无显示，请降低阈值。",
    "在报告中比较筛选前后的块数。每块尺寸为 10 × 10 × 5 米，将剩余块数乘以 500 立方米即可核对体积。",
    "调整视角和图层。在分享中设置收件人邮箱、查看权限和有效期，然后创建链接。大型服务器模型无法分享。",
    "故障排查",
    "导入失败时检查逗号分隔符和小数点。图层错位时核对坐标系和单位。"
  ],
  "ru": [
    "Отбор блоков по содержанию меди",
    "Поднимите порог, чтобы скрыть блоки с меньшим содержанием меди.",
    "Пример данных",
    "Скачать пример CSV",
    "Поиск по справке",
    "Далее",
    "Ничего не найдено",
    "Работа с блочной моделью",
    "Пример доступен без входа. Для работы со своими файлами откройте Studio и введите рабочую почту и пароль.",
    "Скачайте CSV и выберите импорт. Сохраните заголовок. xc, yc, zc — центр блока, dx, dy, dz — размеры, cu — содержание меди в процентах.",
    "Найдите файл слева в слоях. Включите видимость значком глаза. Если модель за пределами экрана, приблизьте слой.",
    "На правой панели выберите Cu. Измените порог с 0 до 0,50%. Блоки на границе останутся. Если блоки исчезли, снизьте порог.",
    "Сравните число блоков в отчёте до и после отбора. Размер блока 10 × 10 × 5 м. Умножьте остаток на 500 м³ для проверки объёма.",
    "Настройте камеру и слои. Укажите почту получателя, права и срок доступа, затем создайте ссылку. Для больших серверных моделей ссылки недоступны.",
    "Решение проблем",
    "Проверьте разделители CSV и десятичные точки. При смещении слоёв сверьте системы координат и единицы."
  ],
  "fr": [
    "Filtrer les blocs par teneur en cuivre",
    "Augmentez le seuil pour masquer les blocs moins riches en cuivre.",
    "Données fictives",
    "Télécharger le CSV",
    "Rechercher dans le guide",
    "Suite",
    "Aucun résultat",
    "Utiliser un modèle de blocs",
    "Testez ici sans compte. Pour vos fichiers, ouvrez Studio et saisissez vos identifiants professionnels.",
    "Téléchargez le CSV et importez-le sans modifier les en-têtes. xc, yc, zc indiquent le centre, dx, dy, dz les dimensions et cu la teneur en cuivre en pourcentage.",
    "Repérez le fichier dans les calques à gauche. Activez l’œil et centrez le calque si le modèle est hors champ.",
    "À droite, choisissez Cu et passez de 0 à 0,50 %. Les blocs au seuil restent visibles. Baissez le seuil si tout disparaît.",
    "Comparez le nombre de blocs dans le rapport avant et après filtrage. Chaque bloc mesure 10 × 10 × 5 m. Multipliez le nombre restant par 500 m³ pour vérifier le volume.",
    "Réglez la vue et les calques. Dans le partage, indiquez le courriel, les droits et la durée avant de créer le lien. Le partage des grands modèles serveur est indisponible.",
    "Dépannage",
    "Vérifiez les virgules et les points décimaux. En cas de décalage, vérifiez les systèmes de coordonnées et les unités."
  ],
  "es": [
    "Filtrar bloques por ley de cobre",
    "Sube el umbral para ocultar bloques con menos cobre.",
    "Datos de ejemplo",
    "Descargar CSV",
    "Buscar en la guía",
    "Siguiente",
    "Sin resultados",
    "Trabajar con bloques",
    "Prueba sin iniciar sesión. Para usar tus archivos, abre Studio e introduce tu correo y contraseña de trabajo.",
    "Descarga e importa el CSV sin cambiar los encabezados. xc, yc, zc indican el centro, dx, dy, dz las dimensiones y cu el porcentaje de cobre.",
    "Busca el archivo en Capas a la izquierda. Activa el ojo y enfoca la capa si queda fuera de la vista.",
    "A la derecha elige Cu y sube el corte de 0 a 0,50 %. Los bloques iguales al límite permanecen. Baja el umbral si desaparecen todos.",
    "Compara el número de bloques en el informe antes y después del filtro. Cada bloque mide 10 × 10 × 5 m. Multiplica el número restante por 500 m³ para verificar el volumen.",
    "Ajusta la vista y las capas. En Compartir, configura correo, permisos y caducidad antes de crear el enlace. Los modelos grandes del servidor no se pueden compartir.",
    "Solución de problemas",
    "Verifica las comas y los puntos decimales. Si las capas no coinciden, comprueba las coordenadas y unidades."
  ],
  "de": [
    "Nach Kupfergehalt filtern",
    "Erhöhe den Grenzgehalt, um kupferärmere Blöcke auszublenden.",
    "Beispieldaten",
    "CSV herunterladen",
    "Anleitung durchsuchen",
    "Weiter",
    "Keine Treffer",
    "Mit Blockmodellen arbeiten",
    "Das Beispiel funktioniert ohne Anmeldung. Für eigene Dateien Studio öffnen und mit geschäftlicher E-Mail und Passwort anmelden.",
    "CSV herunterladen und mit Kopfzeile importieren. xc, yc, zc geben den Mittelpunkt an, dx, dy, dz die Maße und cu den Kupfergehalt in Prozent.",
    "Datei links in den Ebenen suchen. Über das Auge einblenden und die Ebene fokussieren, falls sie außerhalb der Ansicht liegt.",
    "Rechts Cu wählen und den Grenzgehalt von 0 auf 0,50 % erhöhen. Blöcke am Grenzwert bleiben sichtbar. Bei leerer Ansicht den Wert senken.",
    "Blockzahl im Bericht vor und nach dem Filtern vergleichen. Jeder Block misst 10 × 10 × 5 m. Für das Volumen die verbleibende Anzahl mit 500 m³ multiplizieren.",
    "Ansicht und Ebenen einstellen. Unter Freigabe Adresse, Rechte und Ablauf festlegen und Link erstellen. Große Servermodelle sind nicht teilbar.",
    "Fehlerbehebung",
    "Kommas und Dezimalpunkte prüfen. Bei versetzten Ebenen Koordinatensystem und Einheiten vergleichen."
  ],
  "pt": [
    "Filtrar blocos por teor de cobre",
    "Aumente o limite para ocultar blocos com menos cobre.",
    "Dados de exemplo",
    "Baixar CSV",
    "Pesquisar no guia",
    "Próximo",
    "Sem resultados",
    "Usar um modelo de blocos",
    "Teste sem entrar. Para usar seus arquivos, abra o Studio e entre com o e-mail e a senha da organização.",
    "Baixe e importe o CSV mantendo o cabeçalho. xc, yc, zc indicam o centro, dx, dy, dz as dimensões e cu a porcentagem de cobre.",
    "Encontre o arquivo nas camadas à esquerda. Ative o olho e focalize a camada se estiver fora da vista.",
    "À direita, escolha Cu e aumente o corte de 0 para 0,50 %. Blocos no limite permanecem. Reduza o corte se todos desaparecerem.",
    "Compare a contagem no relatório antes e depois do filtro. Cada bloco mede 10 × 10 × 5 m. Multiplique a quantidade restante por 500 m³ para conferir o volume.",
    "Ajuste a vista e as camadas. Em Compartilhar, defina e-mail, permissões e validade antes de criar o link. Modelos grandes do servidor não podem ser compartilhados.",
    "Solução de problemas",
    "Confira vírgulas e pontos decimais. Se as camadas não coincidirem, confira o sistema de coordenadas e as unidades."
  ]
}
const blocks=Array.from({length:288},(_,i)=>{
 const x=i%12,y=Math.floor(i/12)%8,z=Math.floor(i/96)
 const grade=Math.max(5,Math.round(130-18*Math.hypot(x-5.5,(y-2-x*.28)*1.6,z*1.5)))
 return {x,y,z,grade}
})
const csv=["xc,yc,zc,dx,dy,dz,cu",...blocks.map(({x,y,z,grade})=>[500000+10*x,5300000+10*y,1000+5*z,10,10,5,(grade/100).toFixed(2)].join(","))].join("\n")
const file="data:text/csv;charset=utf-8,"+encodeURIComponent(csv)
const keys=["login","upload","layers","tabGrade","tabReport","share"] as const
const ids=["access","import","layers","grade","report","share","support"]

export function Example({lang}:{lang:Lang}){
 const [cut,set]=useState(50)
 const [title,body,sample,download]=copy[lang]
 const rows=blocks.filter(b=>b.grade>=cut)
 return <section className="ore">
 <div className="ore-render">
 <div className="ore-meta"><span>◉　{sample}</span><span>Cu %</span></div>
 <svg viewBox="0 0 500 300" role="img" aria-label={t(lang,"blockModel")+" · "+rows.length}>
 <g fill="none" stroke="#273842">{Array.from({length:19},(_,i)=><path key={i} d={"M"+(210+20*i)+" "+(10+10*i)+"l-360 180 M"+(210-20*i)+" "+(10+10*i)+"l360 180"}/>)}</g>
 {rows.map(({x,y,z,grade})=><g key={x+12*y+96*z} transform={"translate("+(210+20*(x-y))+" "+(66+10*(x+y)-14*z)+")"} fill={grade<25?"#20505d":grade<50?"#318779":grade<75?"#8dc6ad":grade<100?"#e1b17c":"#e77c3b"} stroke="#0a151b" strokeWidth=".85">
 <path d="M-20 0L0 -10L20 0V14L0 24L-20 14Z"/>
 <path fill="#000" fillOpacity=".17" d="M-20 0L0 10V24L-20 14Z"/>
 <path fill="#000" fillOpacity=".4" d="M20 0L0 10V24L20 14Z"/>
 </g>)}</svg>
 <div className="ore-scale"><i/><div>{["0","0.25","0.50","0.75","1.00","1.30"].map(n=><span key={n}>{n}</span>)}</div></div>
 </div>
 <div className="ore-control"><h2>{title}</h2><p>{body}</p>
 <label>{t(lang,"cutoff")} <strong>{(cut/100).toFixed(2)}%</strong>
 <input type="range" min="0" max="130" step="5" value={cut} onChange={e=>set(+e.target.value)}/></label>
 <div aria-live="polite" className="ore-values"><span>{t(lang,"visibleBlocks")}<b>{rows.length} / 288</b></span><span>{t(lang,"volume")}<b>{(rows.length*500).toLocaleString(lang)} m³</b></span></div>
 <div className="ore-links"><a href={file} download="MineView-Cu.csv">↓　{download}</a><button onClick={()=>set(50)}>↺ {t(lang,"reset")}</button></div>
 </div></section>
}

export function Guide({lang,summary=false}:{lang:Lang,summary?:boolean}){
 const sheet=useRef<HTMLDivElement>(null)
 const c=copy[lang]
 const [q,search]=useState("")
 const initial=ids.indexOf(location.hash.slice(1))
 const [active,choose]=useState(initial<0?0:initial)
 const topics=[...keys.map(key=>t(lang,key)),c[14]].map((name,i)=>({name,i,body:c[i===6?15:8+i]}))
 const matches=topics.filter(x=>(x.name+" "+x.body).toLowerCase().includes(q.toLowerCase().trim()))
 const current=matches.find(x=>x.i===active)??matches[0]
 function select(i:number){
  search("");choose(i)
  if(!summary){history.replaceState(null,"","#"+ids[i]);sheet.current?.scrollIntoView({block:"start"})}
 }
 if(summary)return <>
 <Example lang={lang}/>
 <div className="tour"><h2>{c[7]}</h2><div>{[1,3,5].map((i,n)=><a key={i} href={link("docs",lang)+"#"+ids[i]}><small>0{n+1}　↗</small><h3>{topics[i].name}</h3><p>{topics[i].body}</p></a>)}</div></div></>
 return <div className="guide">
 <aside><input type="search" placeholder={c[4]} aria-label={c[4]} value={q} onChange={e=>search(e.target.value)}/>
 <nav>{matches.map(({i,name})=><button key={i} aria-current={current?.i===i?"step":undefined} onClick={()=>select(i)}>0{i+1}　{name}</button>)}</nav></aside>
 {!current?<p role="status">{c[6]}</p>:<div className="guide-sheet" ref={sheet}>
 <div className="ore-meta"><span>{c[7]}</span><span>0{current.i+1} / 07</span></div>
 <h2>{current.name}</h2><p>{current.body}</p>
 {current.i===1&&<pre>{csv.split("\n").slice(0,4).join("\n")}</pre>}
 {current.i===2&&<p className="trail">{t(lang,"layers")}　→　MineView-Cu.csv　→　{t(lang,"focusLayer")}</p>}
 {current.i===5&&<p className="trail">{t(lang,"share")}　→　{t(lang,"role")}　→　{t(lang,"expiry")}　→　{t(lang,"createShare")}</p>}
 {current.i===6&&<a href="mailto:business@rainy.studio">business@rainy.studio ↗</a>}
 {[0,1,3,4].includes(current.i)&&<Example lang={lang}/>}
 <div className="ore-links"><a href={link("app",lang)}>{t(lang,"landingOpen")} ↗</a>
 {current.i<6&&<button onClick={()=>select(current.i+1)}>{c[5]} · {topics[current.i+1].name} →</button>}</div>
 </div>}</div>
}
