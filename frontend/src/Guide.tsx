import {libraryCopy} from "./components/ProjectLibrary"
import {useState,useRef} from "react"
import type {Lang} from "./types"
import {t} from "./i18n"
import {link} from "./Brand"
import "./guide.css"
import {Contact,Shot,words,Plate,blocks} from "./Workspace"

const globeGuide={
 mn:"Файл нээхээс өмнө эх өгөгдлийн EPSG кодыг сонгоно. UTM-д X нь зүүн тийш, Y нь хойд зүгт хэмжсэн зай. Z нь эллипсоидоос дээших өндөр (м). 4326-д X нь уртраг, Y нь өргөрөг. Давхаргын тоон дээр дарж тухайн хэсэгт ойртоно. Блок сонгоход координат, агуулга гарна. Хязгаарын агуулгыг өөрчлөхөд тайлан давхар шинэчлэгдэнэ. Зүүн талын тоо нь зурсан блок, баруун талынх нь шүүлтэд тэнцсэн нийт блок. 1 500-аас олон блок болон 4326 өгөгдлийг цэгээр үзүүлнэ. Хиймэл дагуулын зураг тасарвал Natural Earth суурь зураг үлдэнэ.",
 en:"Choose the source EPSG before import. UTM uses easting X and northing Y. EPSG:4326 uses longitude X and latitude Y. Z is ellipsoidal height in metres. Click a layer count to frame it, then a block for coordinates and grade. Cutoff also updates the report. Counts show rendered / matching blocks. More than 1,500 blocks or geographic coordinates use points. Natural Earth remains available when satellite tiles fail.",
 zh:"导入前选择源 EPSG。UTM 的 X、Y 为东距和北距，4326 为经度和纬度。Z 为椭球高（米）。点击图层计数定位，点击块查看坐标和品位。边界品位同步更新报表。计数为显示数 / 符合条件数。超过 1500 个块或使用 4326 时显示为点。卫星影像不可用时使用 Natural Earth。",
 ru:"До импорта выберите EPSG. Для UTM X — восток, Y — север. Для 4326 это долгота и широта. Z — высота над эллипсоидом в метрах. Нажмите число слоя для приближения и блок для просмотра координат и содержания. Порог обновляет отчёт. Показано / отобрано. При более чем 1500 блоках или 4326 используются точки. Резервная карта — Natural Earth.",
 fr:"Sélectionnez le code EPSG avant import. X et Y indiquent est et nord en UTM, longitude et latitude en 4326. Z est la hauteur ellipsoïdale en mètres. Cliquez sur le compteur pour cadrer la couche, puis sur un bloc pour lire sa teneur. Le seuil actualise le rapport. Le compteur indique les blocs affichés / retenus. Au-delà de 1 500 blocs ou en 4326, des points sont utilisés. Fond de secours Natural Earth.",
 de:"Vor dem Import EPSG wählen. UTM nutzt Ost- und Nordwert, 4326 Länge und Breite. Z ist die ellipsoidische Höhe in Metern. Ein Klick auf die Anzahl zentriert die Ebene. Ein Block zeigt Koordinaten und Gehalt. Der Grenzgehalt aktualisiert den Bericht. Anzahl der angezeigten / gefilterten Blöcke. Über 1500 Blöcke und 4326 erscheinen als Punkte. Ersatzkarte Natural Earth.",
 es:"Elige el EPSG antes de importar. X e Y son este y norte en UTM, longitud y latitud en 4326. Z es la altura elipsoidal en metros. Pulsa el contador para centrar la capa y un bloque para ver su ley. El corte actualiza el informe. El contador muestra bloques dibujados / seleccionados. Con más de 1500 bloques o en 4326 se usan puntos. Mapa alternativo Natural Earth.",
 pt:"Escolha o EPSG antes de importar. X e Y são leste e norte em UTM, longitude e latitude em 4326. Z é a altura elipsoidal em metros. Clique na contagem para centralizar a camada e no bloco para ver o teor. O corte atualiza o relatório. A contagem mostra blocos exibidos / selecionados. Acima de 1500 blocos ou em 4326 são usados pontos. Mapa alternativo Natural Earth."
}

const projectGuide={
 mn:"Импорт цэсээр эх файлаа нээгээд давхарга, координат, хэмжээгээ шалгана. Дахин Импорт руу орж админы үүсгэсэн төслийг сонгоно. Файлын нэрийн хажуу дахь «Төсөлд хадгалах» товчоор эх файлаа илгээнэ. Дараа нь жагсаалтаас нэг буюу хэд хэдэн файлыг тэмдэглээд «Сонгосныг нээх» товчийг дарна. Өрмийн ам, чиглэл, сорьцын хүснэгтүүдийг хамтад нь сонгоорой.",
 en:"Import a file and verify its coordinates and layers. Reopen Import, choose the project and select Save to project beside each original. To restore, check the files and choose Open selection. Select collar, survey and assay tables together.",
 zh:"导入后检查坐标和图层。重新打开导入，选择项目，在每个原文件旁点击保存到项目。勾选文件后打开所选文件。请同时选择孔口、测斜和化验表。",
 ru:"Проверьте координаты и слои после импорта. Снова откройте импорт, выберите проект и сохраните нужные оригиналы. Отметьте файлы для открытия. Устья, инклинометрию и пробы открывайте вместе.",
 fr:"Vérifiez les couches et les coordonnées. Rouvrez l’import, sélectionnez le projet et enregistrez chaque original. Cochez les fichiers à rouvrir. Sélectionnez ensemble les tables de collets, de déviation et d’analyses.",
 de:"Nach dem Import Koordinaten und Ebenen prüfen. Import erneut öffnen, Projekt wählen und Originale einzeln speichern. Zum Öffnen Dateien markieren. Bohransatz, Verlauf und Analysen gemeinsam auswählen.",
 es:"Comprueba capas y coordenadas. Abre Importar de nuevo, elige el proyecto y guarda cada original. Marca los archivos para abrirlos. Selecciona juntos los datos de bocas, trayectorias y ensayos.",
 pt:"Verifique as camadas e coordenadas. Abra Importar novamente, escolha o projeto e salve cada original. Marque os arquivos para abri-los. Selecione juntas as tabelas de bocas, desvios e análises."
}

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
    "Программ нээх товчийг дарж байгууллагын бүртгэлээр нэвтэрнэ. Ажлын талбар хоосон нээгдэнэ. Файл оруулахаасаа өмнө эх өгөгдлийн EPSG кодыг сонгоно.",
    "Жишээ CSV файлыг татаж, Импорт цэсээр нээнэ. Эхний мөрийн нэрийг хэвээр үлдээнэ. xc, yc, zc нь блокийн төв, dx, dy, dz нь талуудын урт, cu нь зэсийн агуулгыг хувиар илэрхийлнэ.",
    "Зүүн самбараас оруулсан файлаа олно. Нэрийн хажуугийн товчоор давхаргыг асааж, загвар дэлгэцээс гарсан бол Давхарга руу ойртох командыг сонгоно.",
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
    "Studio starts empty. Choose your source EPSG before importing. For your own files, open Studio and sign in with your organization’s email and password.",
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
const csv=["xc,yc,zc,dx,dy,dz,cu,density",...blocks.map(({x,y,z,grade})=>[500000+10*x,5300000+10*y,1000+5*z,10,10,5,(grade/100).toFixed(2),2.6].join(","))].join("\n")
const file="data:text/csv;charset=utf-8,"+encodeURIComponent(csv)
const details={
  "mn": [
    "Блокийн төвийн X, Y, Z болон талуудын DX, DY, DZ хэмжээг метрээр өгнө. Талын урт эерэг байна. Нягт (density) т/м³, Cu ба Fe %, Au г/т. Нэг мөрөнд нэг блок бичнэ. Давхардсан координатыг систем автоматаар хасахгүй.",
    "Зүүн дээд цонхонд загварыг эргүүлэхэд баруун дээд харагдац дагаж эргэнэ. Доод хоёр цонхонд план ба зүсэлтийг харьцуулна. Азимутыг өөрчилж A–A′ шугамын чиглэлийг шалгаарай.",
    "C дарж зүсэлтийг нээнэ. X, Y эсвэл Z тэнхлэгийг асааж гулсуурыг хөдөлгөнө. Ташуу огтлолд азимут, налалт, Δ зайг тохируулна. Зүсэлт нь зөвхөн харагдацыг өөрчилнө. Тайлангийн тооцоог өөрчлөхдөө агуулга, чулуулгаар шүүнэ.",
    "M дарж Хэмжих цэснээс зай эсвэл талбай сонгоно. Загвар дээр цэгүүдээ сонгоод хэмжих нэгжээ шалгана. Эзлэхүүн тооцохдоо хаалттай биет ашиглана.",
    "Parquet болон 8 МиБ-аас багагүй хэмжээтэй блокийн хүснэгтийг сервер боловсруулна. Нэг удаад нэг файл оруулна. Дэлгэцэд 8,192 хүртэл төвийг харуулж, тайланд шүүлтэд тэнцсэн бүх мөрийг тооцно. Эх файлаа хадгалаарай.",
    "Жижиг загварт CSV нь шүүсэн мөрүүдийг, JSON нь шүүлтүүр ба нийлбэрийг хадгална. Parquet хөрвүүлэлт нэг хүсэлтэд 100,000 мөр, 32 МиБ хүртэл. Серверийн том загварт зөвхөн JSON тайлан гарна.",
    "Хуваалцахад эх файл бүх мөртэйгөө очно. Шүүсэн харагдац нь үлдсэн мөрийг нуудаггүй. Хүлээн авагч нэвтрэх эрхтэй байх шаардлагатай.",
    "Тонн харагдахгүй бол нягт дутуу эсвэл тэг утгатай мөрийг шалга. Агуулгын сонголт байхгүй бол тухайн металлын баганад хоосон эсвэл сөрөг утга байгаа эсэхийг шалга."
  ],
  "en": [
    "Use metres for X, Y, Z centers and positive DX, DY, DZ dimensions. Use density in t/m³, Cu and Fe in %, Au in g/t. One block per row. Duplicate coordinates are counted twice.",
    "Orbit in the upper left. The translucent view follows. Compare the plan and section below and rotate the A–A′ line with azimuth.",
    "Press C. Enable X, Y or Z and adjust the slider. Set azimuth, dip and Δ for an oblique plane. Clipping affects the view only. Filter by grade or rock to change totals.",
    "Press M, select distance or area and pick points on the model. Check units. Use a closed solid for volume.",
    "Import one Parquet or large block table at a time. Parquet and block tables ≥8 MiB use server storage. The view samples up to 8,192 centers. The report counts all matches. Keep the original.",
    "CSV exports filtered rows and JSON records totals and filters. Parquet conversion accepts up to 100,000 rows and 32 MiB. Large server models export JSON summaries only.",
    "Sharing includes all original rows, even those filtered out. Recipients must sign in.",
    "Check for missing or nonpositive density if tonnage is blank. Missing or negative metal values disable that grade filter."
  ],
  "zh": [
    "中心 X/Y/Z 和正尺寸 DX/DY/DZ 用米。密度 t/m³，Cu、Fe 用 %，Au 用 g/t。每行一块，重复坐标也会计入。",
    "旋转左上视图，右上视图同步变化。下方对比平面和剖面，调整方位角旋转 A–A′。",
    "按 C，开启 X、Y 或 Z 后拖动滑块。斜面可设置方位、倾角和偏移。裁剪不改变报告总量。",
    "按 M，选择距离或面积并点选模型。核对单位，体积使用封闭实体。",
    "逐个导入 Parquet 或大型块表。Parquet 和 ≥8 MiB 的块表由服务器处理，最多显示 8192 个中心，报告统计所有匹配行。",
    "CSV 导出筛选行，JSON 保存汇总和筛选。Parquet 限 10 万行和 32 MiB。大型服务器模型仅导出 JSON。",
    "分享包含原始文件的所有行。接收者须登录。",
    "检查密度是否缺失或非正数，以及品位是否缺失或为负数。"
  ],
  "ru": [
    "Центры X/Y/Z и положительные размеры DX/DY/DZ задаются в метрах. Плотность т/м³, Cu и Fe в %, Au в г/т. Одна строка на блок. Дубли учитываются.",
    "Вращайте модель слева сверху. Справа вид синхронный. Снизу сравните план и разрез, меняя азимут A–A′.",
    "Нажмите C, включите ось и сдвиньте ползунок. Для наклонной плоскости настройте азимут, угол и Δ. Срез не меняет отчёт.",
    "Нажмите M, выберите расстояние или площадь и укажите точки. Для объёма нужно замкнутое тело.",
    "Загружайте по одному файлу. Parquet и таблицы блоков от 8 МиБ обрабатываются на сервере. Видно до 8192 центров, отчёт охватывает все совпадения.",
    "CSV для строк, JSON для итогов и фильтров. Parquet до 100 000 строк и 32 МиБ. Для больших серверных моделей только JSON.",
    "Ссылка включает все исходные строки. Получатель должен войти.",
    "Проверьте плотность на пропуски и значения ≤0, а содержание на пропуски и отрицательные значения."
  ],
  "fr": [
    "Centres X/Y/Z et dimensions positives DX/DY/DZ en mètres. Densité en t/m³, Cu et Fe en %, Au en g/t. Un bloc par ligne, doublons compris.",
    "Faites pivoter la vue en haut à gauche. Comparez le plan et la coupe en bas en modifiant l’azimut A–A′.",
    "Appuyez sur C et activez un axe. Réglez azimut, pendage et Δ. La coupe ne change pas les totaux.",
    "Appuyez sur M et sélectionnez distance ou aire, puis les points. Utilisez un solide fermé pour le volume.",
    "Un fichier à la fois. Parquet et tables de blocs ≥8 Mio sont traités sur le serveur. La vue affiche au plus 8 192 centres, le rapport couvre toutes les correspondances.",
    "CSV pour les lignes, JSON pour le bilan et les filtres. Parquet limité à 100 000 lignes et 32 Mio. Grands modèles serveur en JSON uniquement.",
    "Le partage inclut toutes les lignes sources. Le destinataire doit se connecter.",
    "Vérifiez les densités absentes ou ≤0 et les teneurs absentes ou négatives."
  ],
  "de": [
    "Mittelpunkte X/Y/Z und positive Maße DX/DY/DZ in Metern. Dichte in t/m³, Cu und Fe in %, Au in g/t. Eine Zeile je Block. Duplikate zählen mit.",
    "Oben links drehen. Die zweite Ansicht folgt. Unten Grundriss und Schnitt vergleichen und den Azimut A–A′ ändern.",
    "C drücken, Achse aktivieren und Regler bewegen. Azimut, Neigung und Δ einstellen. Schnitte ändern keine Summen.",
    "M drücken, Abstand oder Fläche auswählen und Punkte setzen. Für Volumen einen geschlossenen Körper verwenden.",
    "Parquet und Blocktabellen ab 8 MiB einzeln laden. Servermodelle zeigen bis zu 8.192 Mittelpunkte. Der Bericht erfasst alle Treffer.",
    "CSV für Zeilen, JSON für Summen und Filter. Parquet bis 100.000 Zeilen und 32 MiB. Große Servermodelle nur als JSON.",
    "Freigaben enthalten alle Originalzeilen. Empfänger müssen sich anmelden.",
    "Dichte auf Lücken und Werte ≤0 prüfen. Gehalte müssen vollständig und nicht negativ sein."
  ],
  "es": [
    "Centros X/Y/Z y medidas positivas DX/DY/DZ en metros. Densidad en t/m³, Cu y Fe en %, Au en g/t. Un bloque por fila. Los duplicados cuentan.",
    "Gira la vista superior izquierda. Compara planta y sección abajo y ajusta el azimut A–A′.",
    "Pulsa C, activa un eje y mueve el control. Ajusta azimut, inclinación y Δ. El corte no altera los totales.",
    "Pulsa M y elige distancia o área. Marca los puntos. Usa un sólido cerrado para el volumen.",
    "Carga por separado los archivos Parquet y las tablas de bloques de 8 MiB o más. Se muestran hasta 8192 centros y el informe cuenta todas las coincidencias.",
    "CSV para filas, JSON para totales y filtros. Parquet hasta 100 000 filas y 32 MiB. Solo JSON para modelos grandes del servidor.",
    "Se comparten todas las filas originales. El destinatario debe iniciar sesión.",
    "Comprueba si faltan densidades o hay valores ≤0. Las leyes deben estar completas y no ser negativas."
  ],
  "pt": [
    "Centros X/Y/Z e dimensões positivas DX/DY/DZ em metros. Densidade em t/m³, Cu e Fe em %, Au em g/t. Um bloco por linha. Duplicatas contam.",
    "Gire a vista superior esquerda. Compare a planta e o corte abaixo, ajustando o azimute A–A′.",
    "Pressione C, ative um eixo e mova o controle. Ajuste azimute, inclinação e Δ. O corte não altera os totais.",
    "Pressione M, escolha distância ou área e marque pontos. Use um sólido fechado para volume.",
    "Carregue um arquivo por vez. Parquet e tabelas de blocos ≥8 MiB usam o servidor. Até 8192 centros aparecem na tela. O relatório inclui todos os resultados.",
    "CSV para linhas, JSON para totais e filtros. Parquet até 100 mil linhas e 32 MiB. Modelos grandes do servidor permitem apenas JSON.",
    "O compartilhamento inclui todas as linhas originais. O destinatário deve entrar.",
    "Verifique densidades ausentes ou ≤0 e teores ausentes ou negativos."
  ]
}
export function Guide({lang,summary=false}:{lang:Lang,summary?:boolean}){
 const sheet=useRef<HTMLDivElement>(null)
 const c=copy[lang]
 const [q,search]=useState("")
 const w=words[lang], d=details[lang]
 const topics=[
  ["access",t(lang,"login"),c[8],""],
  ["schema",w[7],d[0],""],
  ["import",t(lang,"upload"),c[9],"import"],
  ["layers",t(lang,"layers"),c[10],"studio"],
  ["split",t(lang,"split"),d[1],"split"],
  ["section",t(lang,"tabSection"),d[2],"section"],
  ["measure",t(lang,"tabMeasure"),d[3],"measure"],
  ["grade",t(lang,"tabGrade"),c[11],"grade"],
  ["report",t(lang,"tabReport"),c[12],"report"],
  ["cesium","CesiumJS 3D",globeGuide[lang],""],
  ["projects",libraryCopy[lang].split("|")[0],projectGuide[lang],""],
  ["large",w[8],d[4],""],
  ["export",w[9],d[5],"report"],
  ["share",t(lang,"share"),c[13],"share"],
  ["keys",t(lang,"shortcuts"),"",""],
  ["support",c[14],c[15],""]
 ].map(([id,name,body,shot],i)=>({id,name,body,shot,i}))
 const [active,choose]=useState(()=>Math.max(0,topics.findIndex(v=>v.id===location.hash.slice(1))))
 const matches=topics.filter(x=>[x.name,x.id,x.body,x.id==="support"?d[7]:"",x.id==="share"?d[6]:""].join(" ").toLowerCase().includes(q.trim().toLowerCase()))
 const current=matches.find(x=>x.i===active)??matches[0]
 function select(i:number){
  search("");choose(i)
  history.replaceState(null,"","#"+topics[i].id)
  sheet.current?.scrollIntoView({block:"start"})
 }
 if(summary)return <>
 <div className="tour"><h2>{w[10]}</h2><div>{[2,5,8].map(i=><a key={i} href={link("docs",lang)+"#"+topics[i].id}>
 <Plate lang={lang} name={topics[i].shot} title={topics[i].name}/><h3>{topics[i].name} ↗</h3><p>{topics[i].body}</p></a>)}</div></div>

 </>
 const number=(n:number)=>String(n+1).padStart(2,"0")
 const id=current?.id
 return <div className="guide">
 <aside><input type="search" placeholder={c[4]} aria-label={c[4]} value={q} onChange={e=>search(e.target.value)}/>
 <select className="mobile-topic" aria-label={w[10]} value={current?.i??""} onChange={e=>select(Number(e.target.value))}>{matches.map(x=><option key={x.id} value={x.i}>{number(x.i)} · {x.name}</option>)}</select>
 <nav>{matches.map(({i,name})=><button key={i} aria-current={current?.i===i?"step":undefined} onClick={()=>select(i)}><span>{number(i)}</span>{name}</button>)}</nav></aside>
 {!current?<p role="status">{c[6]}</p>:<div className="guide-sheet" ref={sheet}>
 <div className="ore-meta"><span>{w[10]}</span><span>{number(current.i)} / {topics.length}</span></div>
 <h2>{current.name}</h2>{current.body&&<p>{current.body}</p>}
 {["import","schema"].includes(id)&&<><pre>{csv.split("\n").slice(0,4).join("\n")}</pre><a className="csv-link" href={file} download="MineView-Cu.csv">↓ {c[3]}</a></>}
 {id==="share"&&<p className="trail">{d[6]}</p>}
 {id==="support"&&<><p>{d[7]}</p><Contact lang={lang}/></>}
 {id==="keys"&&<dl className="keys">{([["R","reset"],["M","measurement"],["C","clipping"],["A","annotations"],["Ctrl / ⌘ + K","searchPalette"],["?","help"],["Esc","close"]] as const).map(([key,label])=><div key={key}><dt><kbd>{key}</kbd></dt><dd>{t(lang,label)}</dd></div>)}</dl>}
 {id==="report"&&<><p className="trail">{c[2]} · Cu ≥ 0.50%　·　94 / 288　·　47 000 m³ × 2.6 t/m³ = 122 200 t</p><pre>Cu, Fe (t) = t × % ÷ 100{"\n"}Au (kg) = t × (g/t) ÷ 1 000</pre></>}
 {id==="projects"&&<><p className="trail">{libraryCopy[lang].split("|")[7]}</p><pre>EPSG · ≤64 MiB{"\n"}viewer → {libraryCopy[lang].split("|")[2]}{"\n"}engineer / admin → {libraryCopy[lang].split("|")[3]}</pre><a href={link("admin",lang)+"#projects"}>{libraryCopy[lang].split("|")[9]} ↗</a></>}
 {id==="large"&&<pre>Parquet · CSV · DAT · TSV{"\n"}X Y Z · DX DY DZ · Density · Cu · Lithology · Stage{"\n"}Stage → 2026 Q1 / 2026-01 / 2026-01-01</pre>}
 {current.shot&&<><Shot name={current.shot} title={current.name} lang={lang}/></>}

 <div className="ore-links"><a href={link("app",lang)}>{t(lang,"landingOpen")} ↗</a>
 {current.i<topics.length-1&&<button onClick={()=>select(current.i+1)}>{c[5]} · {topics[current.i+1].name} →</button>}</div>
 </div>}</div>
}
