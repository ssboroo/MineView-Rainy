import type { Lang } from "../types";

export const LANGS: Array<{ id: Lang; label: string }> = [
  { id: "mn", label: "Монгол" },
  { id: "en", label: "English" },
  { id: "ru", label: "Русский" },
  { id: "zh", label: "中文" },
  { id: "es", label: "Español" },
  { id: "fr", label: "Français" },
];

const dict = {
  appName: { mn: "MineView Cloud", en: "MineView Cloud", ru: "MineView Cloud", zh: "MineView Cloud", es: "MineView Cloud", fr: "MineView Cloud" },
  tagline: {
    mn: "Уул уурхайн 3D өгөгдлийг браузераар нээж, хуваалцана",
    en: "Open and share 3D mining data in the browser",
    ru: "Открывайте и делитесь 3D-данными горных работ в браузере",
    zh: "在浏览器中打开并共享三维矿业数据",
    es: "Abra y comparta datos mineros 3D en el navegador",
    fr: "Ouvrez et partagez des données minières 3D dans le navigateur",
  },
  layers: { mn: "Давхаргууд", en: "Layers", ru: "Слои", zh: "图层", es: "Capas", fr: "Couches" },
  inspector: { mn: "Шинж чанар", en: "Inspector", ru: "Инспектор", zh: "检查器", es: "Inspector", fr: "Inspecteur" },
  share: { mn: "Хуваалцах", en: "Share", ru: "Поделиться", zh: "共享", es: "Compartir", fr: "Partager" },
  upload: { mn: "Импорт", en: "Import", ru: "Импорт", zh: "导入", es: "Importar", fr: "Importer" },
  annotations: { mn: "Тэмдэглэгээ", en: "Annotations", ru: "Аннотации", zh: "标注", es: "Anotaciones", fr: "Annotations" },
  measurement: { mn: "Хэмжилт", en: "Measurement", ru: "Измерение", zh: "测量", es: "Medición", fr: "Mesure" },
  clipping: { mn: "Зүсэлт", en: "Cross section", ru: "Разрез", zh: "剖面", es: "Sección", fr: "Coupe" },
  cutoff: { mn: "Хязгаарын агуулга", en: "Cutoff grade", ru: "Бортовое содержание", zh: "边界品位", es: "Ley de corte", fr: "Teneur de coupure" },
  blockModel: { mn: "Блок модель", en: "Block model", ru: "Блочная модель", zh: "块体模型", es: "Modelo de bloques", fr: "Modèle de blocs" },
  openPit: { mn: "Ил уурхай", en: "Open pit", ru: "Карьер", zh: "露天矿", es: " rajo abierto", fr: "Mine à ciel ouvert" },
  underground: { mn: "Далд уурхайн зураг төсөл", en: "Underground design", ru: "Подземный рудник", zh: "地下矿山设计", es: "Diseño subterráneo", fr: "Conception souterraine" },
  drilling: { mn: "Өрөмдлөг", en: "Drillholes", ru: "Скважины", zh: "钻孔", es: "Sondajes", fr: "Sondages" },
  gis: { mn: "GIS давхаргууд", en: "GIS layers", ru: "ГИС-слои", zh: "GIS 图层", es: "Capas GIS", fr: "Couches SIG" },
  grade: { mn: "Агуулга", en: "Grade", ru: "Содержание", zh: "品位", es: "Ley", fr: "Teneur" },
  easting: { mn: "Зүүн X", en: "Easting X", ru: "Восток X", zh: "东坐标 X", es: "Este X", fr: "Est X" },
  northing: { mn: "Хойд Y", en: "Northing Y", ru: "Север Y", zh: "北坐标 Y", es: "Norte Y", fr: "Nord Y" },
  elevation: { mn: "Өндөр Z", en: "Elevation Z", ru: "Высота Z", zh: "高程 Z", es: "Cota Z", fr: "Altitude Z" },
  local3d: { mn: "Уурхайн 3D", en: "Local mine 3D", ru: "Локальная 3D", zh: "矿区三维", es: "3D local", fr: "3D locale" },
  globe: { mn: "Газарзүйн 3D орчин", en: "Geospatial globe", ru: "Глобус", zh: "地理三维", es: "Globo geoespacial", fr: "Globe géospatial" },
  pointcloud: { mn: "Цэгийн үүл", en: "Point cloud", ru: "Облако точек", zh: "点云", es: "Nube de puntos", fr: "Nuage de points" },
  scientific: { mn: "Шинжлэх ухааны 3D", en: "Scientific 3D", ru: "Научная 3D", zh: "科学可视化", es: "3D científico", fr: "3D scientifique" },
  compare: { mn: "Харьцуулах", en: "Compare", ru: "Сравнение", zh: "对比", es: "Comparar", fr: "Comparer" },
  report: { mn: "Нөөцийн тайлан", en: "Resource report", ru: "Отчёт по запасам", zh: "资源报告", es: "Informe de recursos", fr: "Rapport de ressources" },
  timeline: { mn: "Хугацаа", en: "Timeline", ru: "Хронология", zh: "时间轴", es: "Línea de tiempo", fr: "Chronologie" },
  ai: { mn: "AI туслах", en: "AI assistant", ru: "ИИ-помощник", zh: "AI 助手", es: "Asistente IA", fr: "Assistant IA" },
  terrain: { mn: "Гадаргуу", en: "Terrain", ru: "Рельеф", zh: "地形", es: "Terreno", fr: "Terrain" },
  drone: { mn: "Дроны зураглал", en: "Drone mapping", ru: "Дрон-съёмка", zh: "无人机测绘", es: "Mapeo con dron", fr: "Cartographie drone" },
  enterprise: { mn: "Байгууллагын API", en: "Enterprise API", ru: "Корпоративный API", zh: "企业 API", es: "API empresarial", fr: "API entreprise" },
  help: { mn: "Тусламж", en: "Help", ru: "Справка", zh: "帮助", es: "Ayuda", fr: "Aide" },
  unitsMetric: { mn: "Метр", en: "Metric", ru: "Метрическая", zh: "公制", es: "Métrico", fr: "Métrique" },
  unitsImperial: { mn: "Импер", en: "Imperial", ru: "Имперская", zh: "英制", es: "Imperial", fr: "Impérial" },
  crs: { mn: "Координатын систем", en: "CRS / EPSG", ru: "СК / EPSG", zh: "坐标系", es: "SRC / EPSG", fr: "SCR / EPSG" },
  viewerMode: { mn: "Үзэгчийн горим", en: "Viewer mode", ru: "Режим просмотра", zh: "查看模式", es: "Modo visor", fr: "Mode visionneuse" },
  copyLink: { mn: "Холбоос хуулах", en: "Copy link", ru: "Копировать ссылку", zh: "复制链接", es: "Copiar enlace", fr: "Copier le lien" },
  embed: { mn: "Embed код", en: "Embed snippet", ru: "Код встраивания", zh: "嵌入代码", es: "Código embed", fr: "Code d'intégration" },
  createShare: { mn: "Холбоос үүсгэх", en: "Create link", ru: "Создать ссылку", zh: "创建链接", es: "Crear enlace", fr: "Créer le lien" },
  close: { mn: "Хаах", en: "Close", ru: "Закрыть", zh: "关闭", es: "Cerrar", fr: "Fermer" },
  save: { mn: "Хадгалах", en: "Save", ru: "Сохранить", zh: "保存", es: "Guardar", fr: "Enregistrer" },
  cancel: { mn: "Цуцлах", en: "Cancel", ru: "Отмена", zh: "取消", es: "Cancelar", fr: "Annuler" },
  play: { mn: "Тоглуулах", en: "Play", ru: "Пуск", zh: "播放", es: "Reproducir", fr: "Lecture" },
  pause: { mn: "Зогсоох", en: "Pause", ru: "Пауза", zh: "暂停", es: "Pausa", fr: "Pause" },
  exportCsv: { mn: "CSV экспорт", en: "Export CSV", ru: "Экспорт CSV", zh: "导出 CSV", es: "Exportar CSV", fr: "Exporter CSV" },
  exportJson: { mn: "JSON экспорт", en: "Export JSON", ru: "Экспорт JSON", zh: "导出 JSON", es: "Exportar JSON", fr: "Exporter JSON" },
  askAi: { mn: "Асуулт бичнэ үү", en: "Ask a question", ru: "Задайте вопрос", zh: "请输入问题", es: "Haga una pregunta", fr: "Posez une question" },
  send: { mn: "Илгээх", en: "Send", ru: "Отправить", zh: "发送", es: "Enviar", fr: "Envoyer" },
  shortcuts: { mn: "Гарын товчлол", en: "Keyboard shortcuts", ru: "Горячие клавиши", zh: "快捷键", es: "Atajos", fr: "Raccourcis" },
  sourceSoftware: { mn: "Эх программ", en: "Source software", ru: "Исходное ПО", zh: "来源软件", es: "Software de origen", fr: "Logiciel source" },
  distance: { mn: "Зай", en: "Distance", ru: "Расстояние", zh: "距离", es: "Distancia", fr: "Distance" },
  area: { mn: "Талбай", en: "Area", ru: "Площадь", zh: "面积", es: "Área", fr: "Surface" },
  volume: { mn: "Эзлэхүүн", en: "Volume", ru: "Объём", zh: "体积", es: "Volumen", fr: "Volume" },
  lithology: { mn: "Литологи", en: "Lithology", ru: "Литология", zh: "岩性", es: "Litología", fr: "Lithologie" },
  passcode: { mn: "Нууц үг", en: "Passcode", ru: "Код доступа", zh: "访问口令", es: "Código", fr: "Code d'accès" },
  expiry: { mn: "Хугацаа", en: "Expiration", ru: "Срок", zh: "有效期", es: "Caducidad", fr: "Expiration" },
  role: { mn: "Эрх", en: "Role", ru: "Роль", zh: "权限", es: "Rol", fr: "Rôle" },
  never: { mn: "Хугацаагүй", en: "Never", ru: "Бессрочно", zh: "永久", es: "Nunca", fr: "Jamais" },
  projectOpenPit: { mn: "Ил уурхай — Зэс-Алт", en: "Open-Pit Copper-Gold Mine", ru: "Карьер — медь-золото", zh: "露天铜金矿", es: "Mina a rajo — cobre-oro", fr: "Mine à ciel ouvert — cuivre-or" },
  projectUg: { mn: "Далд уурхай — Налуу ам ба камер", en: "Underground Mine — Decline & Stopes", ru: "Подземный рудник", zh: "地下矿山", es: "Mina subterránea", fr: "Mine souterraine" },
  projectExpl: { mn: "Хайгуулын өрөмдлөг", en: "Exploration Drillholes", ru: "Разведочные скважины", zh: "勘探钻孔", es: "Sondajes de exploración", fr: "Sondages d'exploration" },
  customScene: { mn: "Хэрэглэгчийн өгөгдөл", en: "User data", ru: "Пользовательские данные", zh: "用户数据", es: "Datos de usuario", fr: "Données utilisateur" },
  hoverEmpty: { mn: "Курсорыг 3D дээр байрлуулна уу", en: "Hover the 3D scene", ru: "Наведите курсор на 3D", zh: "将光标移到三维场景", es: "Pase el cursor por la escena 3D", fr: "Survolez la scène 3D" },
  loading: { mn: "Ачаалж байна…", en: "Loading…", ru: "Загрузка…", zh: "加载中…", es: "Cargando…", fr: "Chargement…" },
  shareMissing: { mn: "Хуваалцсан үзэмж олдсонгүй", en: "Shared view not found", ru: "Ссылка не найдена", zh: "未找到共享视图", es: "Vista compartida no encontrada", fr: "Vue partagée introuvable" },
  solid: { mn: "Цул", en: "Solid", ru: "Тело", zh: "实体", es: "Sólido", fr: "Solide" },
  wireframe: { mn: "Утасан загвар", en: "Wireframe", ru: "Каркас", zh: "线框", es: "Alambre", fr: "Filaire" },
  xray: { mn: "Рентген", en: "X-Ray", ru: "Рентген", zh: "X 光", es: "Rayos X", fr: "Rayons X" },
  colorElevation: { mn: "Өндрөөр будах", en: "Color by Elevation", ru: "По высоте", zh: "按高程着色", es: "Color por cota", fr: "Couleur par altitude" },
  colorGrade: { mn: "Агуулгаар будах", en: "Color by Grade", ru: "По содержанию", zh: "按品位着色", es: "Color por ley", fr: "Couleur par teneur" },
  plan: { mn: "Дээрээс", en: "Plan", ru: "План", zh: "平面", es: "Planta", fr: "Plan" },
  north: { mn: "Хойд", en: "North", ru: "Север", zh: "北", es: "Norte", fr: "Nord" },
  east: { mn: "Зүүн", en: "East", ru: "Восток", zh: "东", es: "Este", fr: "Est" },
  isometric: { mn: "Изометр", en: "Isometric", ru: "Изометрия", zh: "轴测", es: "Isométrica", fr: "Isométrique" },
  reset: { mn: "Анхны байдал", en: "Reset", ru: "Сброс", zh: "重置", es: "Restablecer", fr: "Réinitialiser" },
  orbit: { mn: "Эргүүлэх", en: "Orbit", ru: "Орбита", zh: "旋转", es: "Órbita", fr: "Orbite" },
  opacity: { mn: "Тунгалагшил", en: "Opacity", ru: "Прозрачность", zh: "透明度", es: "Opacidad", fr: "Opacité" },
  zoomLayer: { mn: "Давхарга руу ойртох", en: "Zoom to layer", ru: "Приблизить слой", zh: "缩放到图层", es: "Acercar capa", fr: "Zoomer la couche" },
  resources: { mn: "Нөөцийн хураангуй", en: "Resource summary", ru: "Сводка запасов", zh: "资源摘要", es: "Resumen de recursos", fr: "Résumé des ressources" },
  noSelection: { mn: "3D объектоос сонголт хийнэ үү", en: "Select an object in the 3D view", ru: "Выберите объект", zh: "请选择三维对象", es: "Seleccione un objeto 3D", fr: "Sélectionnez un objet 3D" },
  dropFiles: { mn: "Файлаа энд чирж оруулна уу", en: "Drag and drop files here", ru: "Перетащите файлы сюда", zh: "将文件拖放到此处", es: "Arrastre archivos aquí", fr: "Déposez les fichiers ici" },
  snapshot: { mn: "PNG зураг", en: "PNG snapshot", ru: "Снимок PNG", zh: "PNG 截图", es: "Captura PNG", fr: "Capture PNG" },
  copied: { mn: "Хуулсан", en: "Copied", ru: "Скопировано", zh: "已复制", es: "Copiado", fr: "Copié" },
  audit: { mn: "Аудит бүртгэл", en: "Audit log", ru: "Журнал аудита", zh: "审计日志", es: "Registro de auditoría", fr: "Journal d'audit" },
  generateKey: { mn: "Туршилтын түлхүүр", en: "Generate test key", ru: "Создать ключ", zh: "生成测试密钥", es: "Generar clave", fr: "Générer une clé" },
} as const;

export type I18nKey = keyof typeof dict;

export function t(lang: Lang, key: I18nKey): string {
  return dict[key][lang] ?? dict[key].en;
}

export function detectLang(): Lang {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("lang") as Lang | null;
  if (fromUrl && LANGS.some((item) => item.id === fromUrl)) return fromUrl;
  const stored = localStorage.getItem("mineview.lang") as Lang | null;
  if (stored && LANGS.some((item) => item.id === stored)) return stored;
  return "mn";
}

export function persistLang(lang: Lang): void {
  localStorage.setItem("mineview.lang", lang);
  const url = new URL(window.location.href);
  url.searchParams.set("lang", lang);
  window.history.replaceState({}, "", url);
}

export function layerName(lang: Lang, mn: string, en: string): string {
  return lang === "mn" ? mn : en;
}
