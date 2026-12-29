import {displaySelection,fetchSelection} from "./viewer/largeBlocks";
import {SavedModels} from "./components/SavedModels";
import {Schedule} from "./components/Schedule";
import {Volume} from "./components/Volume";
import {BlockReport} from "./components/BlockReport";
import { filterBlocks, type BlockFilter, type BlockResult, type BlockSource } from "./viewer/importedBlocks";
import { Grid2X2, Play, Pause, Maximize, X, Send, Mountain } from "lucide-react";
import "./studio.css";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Command } from "cmdk";
import {
  Box,
  Cloud,
  Columns2,
  Compass,
  Crosshair,
  Globe2,
  Layers,
  Map,
  Moon,
  MousePointer2,
  Orbit,
  Pin,
  Ruler,
  Scan,
  Share2,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { useLocation } from "react-router-dom";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { GradeCurve } from "./components/GradeCurve";
import { Button } from "./components/ui/button";
import { Select } from "./components/ui/select";
import { Slider } from "./components/ui/slider";
import { Switch } from "./components/ui/switch";
import { Tip, TooltipProvider } from "./components/ui/tooltip";
import { detectLang, LANGS, layerName, persistLang, t } from "./i18n";
import type {
  Annotation,
  Bounds3,
  ClippingState,
  DisplayMode,
  GradeField,
  HoverReadout,
  Lang,
  LayerState,
  MeasurementResult,
  MeasureMode,
  ProjectId,
  ResourceSummary,
  SelectionInfo,
  ShareRole,
  ToolMode,
  UnitSystem,
  Vec3,
  ViewMode,
} from "./types";
import { convertLength, convertMass, convertVolume, goldGrade, lengthUnit, massUnit } from "./units";
import { MineViewer, type PerfStats } from "./viewer/MineViewer";
import { storedToFile } from "./viewer/loaders/files";
import { applyAiAction } from "./lib/aiActions";
import { formatGrade, formatNsr, formatTonnes } from "./lib/geologyFormat";

const CesiumView = lazy(() => import("./engines/CesiumView"));
const VtkView = lazy(() => import("./engines/VtkView"));
const PointCloudView = lazy(() => import("./engines/PointCloudView"));

const SOFTWARE = [
  { id: "leapfrog", name: "Leapfrog", formats: ".obj .dxf .omf/json .csv", samples: ["points.csv", "pit_shell.obj"] },
  { id: "micromine", name: "Micromine", formats: ".dxf .str .dat/.csv .obj", samples: ["strings.str", "blocks.dat"] },
  { id: "deswik", name: "Deswik", formats: ".dxf .obj .glb .csv", samples: ["pit_shell.obj", "blocks.csv"] },
  { id: "vulcan", name: "Maptek Vulcan", formats: ".dxf .obj .csv", samples: ["strings.dxf", "blocks.csv"] },
  { id: "datamine", name: "Datamine", formats: ".dxf .obj .csv", samples: ["strings.dxf", "points.csv"] },
  { id: "geovia", name: "GEOVIA", formats: ".str .dtm .dxf .csv", samples: ["strings.str", "pit.dtm"] },
];

const CRS = [
  { epsg: 32648, label: "EPSG:32648 Mongolia UTM 48N", lon: 106.8522, lat: 43.0078 },
  { epsg: 32719, label: "EPSG:32719 Chile/Peru UTM 19S", lon: -69.07, lat: -22.3 },
  { epsg: 28350, label: "EPSG:28350 Western Australia", lon: 121.5, lat: -30.7 },
  { epsg: 26912, label: "EPSG:26912 North America", lon: -111.0, lat: 40.5 },
  { epsg: 4326, label: "EPSG:4326 WGS84", lon: 106.8522, lat: 43.0078 },
];

const STAGES = ["2024 Q1", "2024 Q3", "2025 Q1", "2025 Q4", "2026 Q2"];

function fmt(n: number, d = 2): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
}

export default function App({privateStudio=false}:{privateStudio?:boolean}) {
  const location = useLocation();
  const shareId = location.pathname.startsWith("/share/") ? location.pathname.split("/")[2] : null;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<MineViewer | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [lang, setLang] = useState<Lang>(() => detectLang());
  const [units, setUnits] = useState<UnitSystem>(() => (localStorage.getItem("mineview.units") as UnitSystem) || "metric");
  const [epsg, setEpsg] = useState(32648);
  const [viewMode, setViewMode] = useState<ViewMode>("local");
  const [projectId, setProjectId] = useState<ProjectId>("openpit");
  const [layers, setLayers] = useState<LayerState[]>([]);
  const [hover, setHover] = useState<HoverReadout | null>(null);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [measure, setMeasure] = useState<MeasurementResult | null>(null);
  const [resources, setResources] = useState<ResourceSummary | null>(null);
  const [demoReport, setServerReport] = useState<Record<string, unknown> | null>(null);
  const [bounds, setBounds] = useState<Bounds3 | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftTab, setLeftTab] = useState("layers");
  const [rightTab, setRightTab] = useState("inspect");
  const [displayMode, setDisplayMode] = useState<DisplayMode>("solid");
  const [tool, setTool] = useState<ToolMode>("orbit");
  const [measureMode, setMeasureMode] = useState<MeasureMode>("distance");
  const [cutoff, setCutoff] = useState(0.3);
  const [gradeField, setGradeField] = useState<GradeField>("cu");
  const [lithology, setLithology] = useState("all");
  const [clipping, setClipping] = useState<ClippingState>({ xEnabled: false, yEnabled: false, zEnabled: false, x: 0, y: 0, z: 0 });
  const [azimuth, setAzimuth] = useState(35);
  const [dip, setDip] = useState(0);
  const [offset,setOffset]=useState(0);
  const [sectionOn, setSectionOn] = useState(false);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [pendingPin, setPendingPin] = useState<Vec3 | null>(null);
  const [pinTitle, setPinTitle] = useState("");
  const [pinComment, setPinComment] = useState("");
  const [author, setAuthor] = useState("Engineer");
  const [dragOver, setDragOver] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [embed, setEmbed] = useState("");
  const [expires, setExpires] = useState("7d");
  const [shareRole, setShareRole] = useState<ShareRole>("viewer");
  const [passcode, setPasscode] = useState("");
  const [unlock,setUnlock] = useState({code:""});
  const [needPasscode, setNeedPasscode] = useState(false);
  const [shareRoleActive, setShareRoleActive] = useState<ShareRole>("editor");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [perf, setPerf] = useState<PerfStats | null>(null);
  const [holes, setHoles] = useState<Array<Record<string, unknown>>>([]);
  const [selectedHole, setSelectedHole] = useState<Record<string, unknown> | null>(null);
  const [gis, setGis] = useState<{ features: Array<{ properties: { id: string; name: string; nameMn: string } }> } | null>(null);
  const [stageIdx, setStageIdx] = useState(0);
  const [studio,setStudio] = useState<"model"|"quad"|"present">("model");
  const [cover,setCover] = useState(false);
  const quad = studio === "quad";
  const present = studio === "present";
  const globe = viewMode === "globe";
  const enterStudio = (mode: typeof studio) => {
    setViewMode("local");
    setPlaying(false);
    setStudio(mode);
    setCover(mode==="present" && projectId==="openpit" && !shareId && !uploadedRef.current.length);
  };
  const [playing, setPlaying] = useState(false);
  const [compareLeft, setCompareLeft] = useState("2024 Q1");
  const [compareRight, setCompareRight] = useState("2026 Q2");
  const [compare, setCompare] = useState<Record<string, number> | null>(null);
  const [aiText, setAiText] = useState("");
  const [aiLog, setAiLog] = useState<string[]>([]);
  const [apiKey, setApiKey] = useState("");
  const [audit, setAudit] = useState<Array<Record<string, unknown>>>([]);
  const [pcColor, setPcColor] = useState<"elevation" | "rgb" | "intensity">("elevation");
  const [budget, setBudget] = useState(8000);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [shadeOpen, setShadeOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [crsOpen, setCrsOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("mineview.theme") === "light" ? "light" : "dark"));
  const [storageProvider, setStorageProvider] = useState("local");
  const [toast, setToast] = useState("");
  const [viewEpoch, setViewEpoch] = useState(0);
  const [license, setLicense] = useState<{ tier: string; org: string; seats: number; expires_at: string; features: string[] } | null>(null);
  const [licenseKey, setLicenseKey] = useState("");
  const [geology, setGeology] = useState<Record<string, unknown> | null>(null);
  const [nsr, setNsr] = useState<Record<string, unknown> | null>(null);
  const [swath, setSwath] = useState<Record<string, unknown> | null>(null);
  const [aiResult, setAiResult] = useState<Record<string, unknown> | null>(null);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [watermark, setWatermark] = useState("");
  const [recipient,setRecipient]=useState("");
  const [maxViews, setMaxViews] = useState("");
  const [importReport, setImportReport] = useState<Record<string, unknown> | null>(null);
  const [cuPrice, setCuPrice] = useState(8500);
  const [auPrice, setAuPrice] = useState(2300);
  const [sources,setSources]=useState<BlockSource[]>([]);
  const [sourceId,setSourceId]=useState("");
  const [filters,setFilters]=useState<Record<string,BlockFilter>>({});
  const [results,setResults]=useState<Record<string,BlockResult>>({});
  const active=sources.find(item=>item.id===sourceId)??sources.at(-1);
  const imported=active ? results[active.id] : undefined;
  const serverReport=projectId==="openpit"?demoReport:null;
  const canExport=!shareId || shareRoleActive==="editor" || shareRoleActive==="download_report";
  const [uploading,setUploading]=useState(false);
  const [waiting,setWaiting]=useState<Record<string,boolean>>({});
  const pendingQueries=useRef(new globalThis.Map<string,AbortController>());
  function filterSource(source:BlockSource,filter:BlockFilter){
    if(source.remoteId){
      const id=source.id;
      pendingQueries.current.get(id)?.abort();
      const controller=new AbortController();
      pendingQueries.current.set(id,controller);
      setWaiting(old=>({...old,[id]:true}));
      window.setTimeout(async()=>{
        if(controller.signal.aborted)return;
        try{
          const reply=await fetchSelection(source.remoteId!,filter,controller.signal);
          if(!controller.signal.aborted && viewerRef.current?.importedSources().includes(source)){
            const result=displaySelection(source,filter,reply);
            setFilters(old=>({...old,[id]:filter}));
            setResults(old=>({...old,[id]:result}));
          }
        }catch(e){if(!controller.signal.aborted)setToast(String(e))}
        finally{
          if(!controller.signal.aborted){
            pendingQueries.current.delete(id);
            setWaiting(old=>({...old,[id]:false}));
          }
        }
      },180);
      return;
    }
    const result=filterBlocks(source,filter);
    setFilters(old=>({...old,[source.id]:filter}));
    setResults(old=>({...old,[source.id]:result}));
  }
  const uploadedRef = useRef<File[]>([]);

  const readOnly = Boolean(shareId) && (shareRoleActive === "viewer" || shareRoleActive === "view_only");
  const canComment = !shareId || shareRoleActive === "comment" || shareRoleActive === "commenter" || shareRoleActive === "editor" || shareRoleActive === "download_report";
  const crs = CRS.find((item) => item.epsg === epsg) ?? CRS[0];
  const viewer = () => viewerRef.current;

  const bindViewer = useCallback((instance: MineViewer) => {
    instance.setEvents({
      onHover: setHover,
      onSelect: setSelection,
      onMeasure: setMeasure,
      onLayers: setLayers,
      onResources: setResources,
      onImports: items=>{
        setSources(items);
        if(!items.length){
          for(const c of pendingQueries.current.values())c.abort();
          pendingQueries.current.clear();setWaiting({});
          setResults({});setFilters({});setSourceId("");return}
        const latest=items[items.length-1];
        setSourceId(latest.id);
        for(const source of items){
          if(source.mesh.userData.rows) continue;
          if(source.remoteId){
            const remote=source.mesh.userData.remote;
            const first=displaySelection(source,remote.filter,remote.data);
            delete remote.data;
            setFilters(old=>({...old,[source.id]:remote.filter}));
            setResults(old=>({...old,[source.id]:first}));
            continue;
          }
          filterSource(source,{metal:source.metals[0]??null,rock:null,cutoff:0});
        }
      },
      onBounds: (b) => {
        setBounds(b);
        setClipping(instance.getClipping());
      },
      onPerf: setPerf,
      onAnnotateRequest: (position) => {
        if (!canComment) return;
        setPendingPin(position);
        setPinTitle(t(lang, "annotations"));
        setPinComment("");
      },
    });
  }, [canComment, lang]);

  useEffect(() => {
    persistLang(lang);
  }, [lang]);

  useEffect(() => {
    if (rightTab === "geology") void loadGeology();
  }, [rightTab, cuPrice, auPrice]);

  useEffect(() => {
    localStorage.setItem("mineview.units", units);
  }, [units]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("mineview.theme", theme);
    viewerRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    void fetch("/api/v1/health").then((r) => r.json()).then((data) => {
      if (data.storageProvider) setStorageProvider(String(data.storageProvider));
    }).catch(() => setToast(t(lang, "networkFailed")));
    void fetch("/api/v1/license").then((r) => r.json()).then(setLicense).catch(() => undefined);
  }, [lang]);

  useEffect(() => {
    const onReject = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      setToast(t(lang, "networkFailed"));
    };
    window.addEventListener("unhandledrejection", onReject);
    return () => window.removeEventListener("unhandledrejection", onReject);
  }, [lang]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const instance = new MineViewer(canvas);
    viewerRef.current = instance;
    bindViewer(instance);
    instance.setReadOnly(readOnly);
    instance.setTheme(theme);
    let cancelled = false;
    (async () => {
      try {
        if (shareId) {
          const res = await fetch(`/api/shares/${shareId}`, {headers:unlock.code ? {"X-Share-Passcode":unlock.code} : {}});
          if (res.status === 401) {
            setNeedPasscode(true);
            return;
          }
          if (!res.ok) throw new Error("missing");
          const record = await res.json();
          if (cancelled) return;
          setShareRoleActive((record.role as ShareRole) || "viewer");
          if (LANGS.some(l=>l.id===record.lang)) setLang(record.lang);
          const received: File[]=[];
          for(const item of record.files??[]){
            const response=await fetch(`/api/v1/shares/${shareId}/files/${received.length}`,{headers:{"X-Share-Ticket":record.ticket}});
            if(!response.ok)throw Error("Transfer failed");
            const blob=await response.blob();
            if(blob.size!==item.size)throw Error("Incomplete transfer");
            if(cancelled)return;
            received.push(new File([blob],item.name));
          }
          await applyShare(instance, record.payload, received);
          if (record.watermark) setWatermark(String(record.watermark));
        } else {
          await instance.loadProject("openpit");
        }
        if(shareId || instance.importedSources().length) {
          if(!cancelled){setRightTab("report");setReady(true);}
          return;
        }
        void instance.refreshOctree();
        const gisData = await fetch("/api/v1/gis").then((r) => r.json());
        instance.addGisOverlays(gisData);
        setGis(gisData);
        const holeData = await fetch("/api/v1/drillholes").then((r) => r.json());
        setHoles(holeData.items ?? []);
        if (!instance.importedSources().length) await refreshReport(0.3, "cu");
        if (!cancelled) {
          setLayers(instance.getLayers());
          setClipping(instance.getClipping());
          setReady(true);
        }
      } catch {
        if (!cancelled) setError(t(lang, "shareMissing"));
      }
    })();
    return () => {
      cancelled = true;
      instance.dispose();
      viewerRef.current = null;
    };
  }, [shareId, unlock]);

  useEffect(() => {
    if (viewerRef.current) bindViewer(viewerRef.current);
    viewerRef.current?.setReadOnly(readOnly);
  }, [bindViewer, readOnly]);

  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return;
    v.showMapLayers(leftTab==="gis" && !present && !quad);
    v.split = quad;
    v.bearing = azimuth;
    v.resize();
  }, [quad, azimuth, viewEpoch, viewMode, ready, present, leftTab]);

  useEffect(()=>{
    viewerRef.current?.setArbitrarySection(azimuth,dip,offset,sectionOn);
  },[azimuth,dip,offset,sectionOn,bounds,ready]);

  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) { setPlaying(false);setStudio("model"); } };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStageIdx(idx => (idx + 1) % STAGES.length);
    }, 1400);
    return () => window.clearInterval(id);
  }, [playing]);
  useEffect(()=>{ if(ready) viewerRef.current?.setTimelineStage(STAGES[stageIdx]); },[stageIdx,ready,projectId]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).matches("input, textarea, select")) return;
      if (ev.key === "r" || ev.key === "R") viewer()?.cameraPreset("reset");
      if (ev.key === "m" || ev.key === "M") { setTool("measure"); viewer()?.setTool("measure"); }
      if (ev.key === "c" || ev.key === "C") { setSectionOn(true); setRightTab("section"); }
      if (ev.key === "a" || ev.key === "A") { setTool("annotate"); viewer()?.setTool("annotate"); }
      if (ev.key === "?") setHelpOpen(true);
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setCmdOpen(true);
      }
      if (ev.key === "Escape") {
        setPlaying(false);setStudio("model");
        setCmdOpen(false);
        setImportOpen(false);
        setShareOpen(false);
        setApiOpen(false);
        setAiOpen(false);
        setHelpOpen(false);
        setShadeOpen(false);
        setCameraOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function applyShare(instance: MineViewer, payload: { epsg?:number; section?:{azimuth:number;dip:number;offset:number;sectionOn:boolean}; sourceId?:string; blockFilters?:Record<string,BlockFilter>; projectId: ProjectId; displayMode: DisplayMode; cutoff: number; gradeField: GradeField; annotations: Annotation[]; uploadedFiles?: Array<{ name: string; mime: string; data: string }>; layers?: Array<Pick<LayerState, "id" | "visible" | "opacity" | "colorBy" | "pointSize">>; clipping: ClippingState; camera: { position: [number, number, number]; target: [number, number, number] } },received:File[]=[]) {
    if(payload.epsg && CRS.some(c=>c.epsg===payload.epsg))setEpsg(payload.epsg);
    setProjectId(payload.projectId);
    setDisplayMode(payload.displayMode);
    setCutoff(payload.cutoff);
    setGradeField(payload.gradeField);
    setAnnotations(payload.annotations ?? []);
    if (payload.projectId !== "custom") await instance.loadProject(payload.projectId);
    if (received.length || payload.uploadedFiles?.length) {
      uploadedRef.current=received.length?received:payload.uploadedFiles!.map(storedToFile);
      await instance.addFiles(uploadedRef.current,undefined,true);
      for (const source of instance.importedSources()) {
        const saved=payload.blockFilters?.[source.id];
        if(saved && (saved.metal===null || source.metals.includes(saved.metal)) && Number.isFinite(saved.cutoff))
          filterSource(source,saved);
      }
      if(payload.sourceId) setSourceId(payload.sourceId);
    }
    instance.setDisplayMode(payload.displayMode);
    instance.setGradeField(payload.gradeField);
    instance.setCutoff(payload.cutoff);
    instance.setClipping(payload.clipping);
    if(payload.section){
      setAzimuth(payload.section.azimuth);setDip(payload.section.dip);
      setOffset(payload.section.offset);setSectionOn(payload.section.sectionOn);
    }
    instance.setAnnotations(payload.annotations ?? []);
    for (const layer of payload.layers ?? []) {
      instance.setLayerVisible(layer.id, layer.visible);
      instance.setLayerOpacity(layer.id, layer.opacity);
      instance.setLayerColorBy(layer.id, layer.colorBy);
      instance.setLayerPointSize(layer.id, layer.pointSize);
    }
    instance.applyCamera(payload.camera);
    setClipping(payload.clipping);
  }

  async function refreshReport(nextCutoff = cutoff, field: GradeField = gradeField, rock = lithology) {
    if(viewer()?.importedSources().length) return;
    const body = {
      cutoff: nextCutoff,
      gradeField: field === "lithology" ? "cu" : field,
      cuMin: field === "cu" ? nextCutoff : undefined,
      auMin: field === "au" ? nextCutoff : undefined,
      feMin: field === "fe" ? nextCutoff : undefined,
      lithology: rock === "all" ? undefined : rock,
    };
    const res = await fetch("/api/v1/datasets/openpit-blocks/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) setServerReport(await res.json());
  }

  async function switchProject(id: ProjectId) {
    const instance = viewer();
    if (!instance || readOnly) return;
    setOffset(0);setSectionOn(false);setProjectId(id);
    if(id==="openpit"){setCutoff(0.3);setGradeField("cu");setLithology("all");instance.setGradeField("cu");instance.setLithology("all");}
    setImportReport(null);setStatus("");setStageIdx(0);setPlaying(false);
    setAnnotations([]);
    uploadedRef.current = [];
    await instance.loadProject(id);
    if(id==="openpit"){void refreshReport(0.3,"cu","all");void fetch("/api/v1/drillholes").then(r=>r.json()).then(body=>setHoles(body.items??[])).catch(()=>setHoles([]));}
    const gisData = await fetch("/api/v1/gis").then((r) => r.json());
    instance.addGisOverlays(gisData);
    setLayers(instance.getLayers());
    setClipping(instance.getClipping());
  }

  async function ingestFiles(files: FileList | File[],savedId?:string) {
    const instance = viewer();
    if (!instance || readOnly || uploading) return;
    setUploading(true);
    try {
      const list = Array.from(files);
      if(!list.length)return;
      await instance.addFiles(list,savedId);
      uploadedRef.current = [...uploadedRef.current, ...list];
      setImportOpen(false);setImportReport(null);setError("");
      setPlaying(false);setStudio("model");setViewMode("local");
      setClipping(instance.getClipping());
      if(instance.importedSources().length){setRightOpen(true);setRightTab("report");}
      setOffset(0);setSectionOn(false);setProjectId("custom");
      setLayers(instance.getLayers());
      setStatus(list.map((f) => f.name).join(", "));
      setHoles([]);setGis(null);
      if(instance.importedSources().length || instance.getLayers().some(l=>l.kind==="drillholes")) {
        return;
      }
      const form = new FormData();
      form.append("file", list[0]);
      const report = await fetch("/api/v1/import/validate", { method: "POST", body: form }).then((r) => r.json()).catch(() => null);
      if (report) setImportReport(report);
    } catch (err) {
      setError(t(lang, "uploadFailed"));
      setToast(err instanceof Error ? err.message : t(lang, "uploadFailed"));
    }finally{setUploading(false)}
  }

  async function loadSample(name: string) {
    try {
      const res = await fetch(`/samples/${name}`);
      if (!res.ok) throw new Error(t(lang, "uploadFailed"));
      const blob = await res.blob();
      await ingestFiles([new File([blob], name)]);
    } catch (err) {
      setError(t(lang, "uploadFailed"));
      setToast(err instanceof Error ? err.message : t(lang, "uploadFailed"));
    }
  }

  async function createShare() {
    if(sources.some(s=>s.remoteId)){setShareOpen(false);setToast(t(lang,"localOnly"));return}
    const instance = viewer();
    if (!instance) return;
    const metadata=JSON.stringify({
        recipientEmail:recipient.trim()||undefined,
        expires,
        role: shareRole,
        passcode: passcode || undefined,
        lang,
        watermark: watermark || undefined,
        maxViews: maxViews ? Number(maxViews) : undefined,
        viewOnly: shareRole === "viewer" || shareRole === "view_only",
        payload: {
          projectId,
          epsg,section:{azimuth,dip,offset,sectionOn},sourceId, blockFilters:filters,
          camera: instance.getCameraState(),
          layers: instance.getLayers(),
          clipping,
          cutoff,
          gradeField,
          displayMode,
          annotations,
        },
      });
    const form=new FormData();
    form.append("metadata",metadata);
    for(const file of uploadedRef.current)form.append("files",file);
    const res=await (uploadedRef.current.length
      ?fetch("/api/v1/shares/files",{method:"POST",body:form})
      :fetch("/api/v1/shares",{method:"POST",headers:{"Content-Type":"application/json"},body:metadata})
    ).catch(()=>null);
    if(!res){setToast(t(lang,"networkFailed"));return;}
    if(!res.ok){setToast(t(lang,"networkFailed"));return;}
    const data = await res.json();
    const url = `${window.location.origin}/share/${data.id}?lang=${lang}`;
    setShareUrl(url);
    setEmbed(`<iframe src="${url}" width="100%" height="640" title="MineView Rainy"></iframe>`);
  }

  async function askAi() {
    const res = await fetch("/api/v1/ai/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: aiText, lang }),
    });
    const data = await res.json();
    setAiLog((log) => [...log, data.answer]);
    setAiResult(data);
    const actions = (data.actions as Array<Record<string, unknown>> | undefined) ?? (data.action ? [data.action] : []);
    for (const action of actions) {
      if(action.type==="compare"){
        setPlaying(false);setStudio("model");setViewMode("compare");
        const query=new URLSearchParams({left:String(action.left),right:String(action.right)});
        const response=await fetch("/api/v1/compare?"+query);
        if(response.ok) setCompare(await response.json());
        continue;
      }
      applyAiAction(action as never, {
        setCutoff: (value) => { setCutoff(value); viewer()?.setCutoff(value); void refreshReport(value, gradeField); },
        setGradeField: (field) => { setGradeField(field); viewer()?.setGradeField(field); },
        highlightHole: (holeId) => viewer()?.highlightHole(holeId),
        flyToHole: (holeId) => {
          const hole = holes.find((item) => String(item.id) === holeId);
          const collar = hole?.collar as { x: number; y: number; z: number } | undefined;
          if (collar) viewer()?.flyToPoint(collar.x, collar.y, collar.z);
        },
        focusBench: (bench) => viewer()?.focusBench(bench),
        setLayerVisible: (id, visible) => viewer()?.setLayerVisible(id, visible),
        flyTo: (x, y, z) => viewer()?.flyToPoint(x, y, z),
      });
    }
  }

  async function loadGeology() {
    const [classified, nsrBody, swathBody] = await Promise.all([
      fetch("/api/v1/geology/classify", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => r.json()),
      fetch("/api/v1/geology/nsr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cuPrice, auPrice }) }).then((r) => r.json()),
      fetch("/api/v1/geology/swath?gradeField=cu").then((r) => r.json()),
    ]);
    setGeology(classified);
    setNsr(nsrBody);
    setSwath(swathBody);
  }

  async function exportReport(format: "csv" | "json" | "parquet") {
    if(!canExport || projectId!=="openpit") return;
    const res = await fetch(`/api/v1/reports/resources/export?format=${format}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cutoff, gradeField: gradeField === "lithology" ? "cu" : gradeField, lithology: lithology==="all"?undefined:lithology }),
    });
    if (!res.ok) { setToast(t(lang,"networkFailed"));return; }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mineview-DEMO-openpit-blocks.${format}`;
    a.click();
  }

  const clipRange = useMemo(() => {
    if (!bounds) return { x: [0, 1], y: [0, 1], z: [0, 1] };
    return { x: [bounds.min.x, bounds.max.x], y: [bounds.min.y, bounds.max.y], z: [bounds.min.z, bounds.max.z] };
  }, [bounds]);

  const lengthLabel = lengthUnit(units);
  const massLabel = massUnit(units);

  const curve = Array.isArray(serverReport?.gradeTonnage)
    ? (serverReport?.gradeTonnage as Array<{ cutoff: number; tonnage: number }>)
    : [];
  const lithRows = Array.isArray(serverReport?.lithology)
    ? (serverReport?.lithology as Array<{ lithology: string; n: number; tonnage: number }>)
    : [];
  const benchRows = Array.isArray(serverReport?.benches)
    ? (serverReport?.benches as Array<{ bench: number; n: number; tonnage: number; avg_cu: number }>)
    : [];
  const projectLabel = projectId === "openpit" ? t(lang, "projectOpenPit") : projectId === "underground" ? t(lang, "projectUg") : projectId === "exploration" ? t(lang, "projectExpl") : t(lang, "customScene");
  const chosen=imported?.summary.filter.metal;
  const legend = active && chosen ? {title:chosen.toUpperCase()+" ("+imported?.summary.gradeUnit+")",min:0,max:active.maxima[chosen]} : displayMode === "elevation"
    ? { title: t(lang, "legendElevation"), min: bounds ? convertLength(bounds.min.z, units) : 0, max: bounds ? convertLength(bounds.max.z, units) : 1 }
    : gradeField === "au"
      ? { title: t(lang, "legendAu"), min: 0.05, max: 2.2 }
      : gradeField === "fe"
        ? { title: t(lang, "legendFe"), min: 8, max: 32 }
        : gradeField === "lithology"
          ? { title: t(lang, "legendLithology"), min: 0, max: 1 }
          : { title: t(lang, "legendCu"), min: 0.05, max: 1.2 };
  const detailLabel = (label: string) => {
    if (label === "Easting X") return t(lang, "easting");
    if (label === "Northing Y") return t(lang, "northing");
    if (label === "Elevation Z") return t(lang, "elevation");
    if (label === "Lithology") return t(lang, "lithology");
    if (label === "Hole") return t(lang, "hole");
    if (label === "Depth") return t(lang, "depth");
    if (label === "Grade") return t(lang, "grade");
    return label;
  };
  const languageMenu = <select aria-label="Language" value={lang} onChange={e=>setLang(e.target.value as Lang)} className="language">
    {LANGS.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
  </select>;
  const logo = <a className="brand" href="mailto:business@rainy.studio" title="Rainy Studio · business@rainy.studio">
    <img src="/favicon.svg" alt="" width="34"/><span>MineView <em>Rainy</em><small>RAINY STUDIO</small></span>
  </a>;
  const layerSwatch = (kind: LayerState["kind"]) => (
    kind === "blocks" ? "#f59e0b" : kind === "drillholes" ? "#22d3ee" : kind === "surface" ? "#34d399" : kind === "lines" ? "#fb923c" : kind === "points" ? "#a78bfa" : "#94a3b8"
  );
  const toolLabel = tool === "measure" ? t(lang, "measurement") : tool === "annotate" ? t(lang, "annotations") : t(lang, "orbit");

  return (
    <TooltipProvider>
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <header className="studio-head">
        {logo}
        <nav>
        {!present && <>
        <button className={quad?"hot":""} title={t(lang,"split")} aria-label={t(lang,"split")} onClick={()=>enterStudio(quad?"model":"quad")}><Grid2X2 size={17}/>{t(lang,"split")}</button>
        <button className="hot" onClick={()=>enterStudio("present")}><Play size={15}/>{t(lang,"present")}</button>
        </>}
        {present && <>
          {projectId==="openpit" && !shareId && !uploadedRef.current.length && <button onClick={()=>{setPlaying(false);setCover(!cover)}}>{cover?t(lang,"local3d"):t(lang,"cover")}</button>}
          <button aria-label="Fullscreen" onClick={()=>void document.documentElement.requestFullscreen()?.catch(()=>setToast(t(lang,"viewFailed")))}><Maximize size={17}/></button>
          <button onClick={()=>{if(document.fullscreenElement) void document.exitFullscreen(); enterStudio("model")}}><X size={16}/>{t(lang,"close")}</button>
        </>}
        {!present && !quad && <>
        <Select
          value={projectId}
          disabled={readOnly}
          onValueChange={(value) => void switchProject(value as ProjectId)}
          options={[
            { value: "openpit", label: t(lang, "projectOpenPit") },
            { value: "underground", label: t(lang, "projectUg") },
            { value: "exploration", label: t(lang, "projectExpl") },
            { value: "custom", label: t(lang, "customScene") },
          ]}
          className="max-w-[168px]"
        />
        <button className="rounded-md border border-[var(--line)] bg-[var(--hover)] px-2 py-1 text-[11px] text-cyan-600" onClick={() => setCrsOpen((v) => !v)}>
          EPSG:{epsg} · {units === "metric" ? "m/t" : "ft/st"}
        </button>
        <div className="mx-auto flex items-center rounded-lg border border-[var(--line)] bg-[var(--hover)] p-0.5">
          {([
            ["local", Box, "mode3d"],
            ["globe", Globe2, "modeGlobe"],
            ["pointcloud", Cloud, "modeCloud"],
            ["scientific", Scan, "modeVtk"],
            ["compare", Columns2, "modeCompare"],
          ] as const).map(([mode, Icon, key]) => (
            <button
              key={mode} title={t(lang, key)} aria-label={t(lang, key)}
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] ${viewMode === mode ? "bg-amber-500/20 text-amber-600" : "text-[var(--muted)] hover:bg-[var(--hover)]"}`}
              onClick={() => setViewMode(mode)}
            >
              <Icon className="h-3.5 w-3.5" />
              {mode==="globe"?"CesiumJS 3D":t(lang, key)}
            </button>
          ))}
        </div>
        {!readOnly && <Button onClick={() => setImportOpen(true)}><Upload className="h-3.5 w-3.5" />{t(lang, "upload")}</Button>}
        <Button onClick={() => setAiOpen(true)} aria-label={t(lang, "ai")}><Sparkles className="h-3.5 w-3.5" />AI</Button>
        <Button onClick={() => setApiOpen(true)}>API</Button>
        <Button variant="primary" disabled={sources.some(s=>!!s.remoteId)} title={sources.some(s=>s.remoteId)?t(lang,"localOnly"):undefined} onClick={() => setShareOpen(true)}><Share2 className="h-3.5 w-3.5" />{t(lang, "share")}</Button>
        <Button variant="ghost" onClick={() => setCmdOpen(true)}>⌘K</Button>
        </>}
        </nav>
        <Tip label={theme === "dark" ? t(lang, "themeLight") : t(lang, "themeDark")}>
          <Button variant="ghost" size="icon" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </Tip>
        {languageMenu}
        {privateStudio && <button onClick={async()=>{
          const result=await fetch("/api/v1/auth/logout",{method:"POST"});
          if(result.ok) window.location.replace("/"); else setToast(t(lang,"networkFailed"));
        }}>{t(lang,"logout")}</button>}
      </header>

      {!present && !quad && crsOpen && (
        <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--panel)] px-3 py-2">
          <Select value={String(epsg)} onValueChange={(value) => setEpsg(Number(value))} options={CRS.map((item) => ({ value: String(item.epsg), label: item.label }))} />
          <Button onClick={() => setUnits(units === "metric" ? "imperial" : "metric")}>{units === "metric" ? t(lang, "unitsMetric") : t(lang, "unitsImperial")}</Button>
        </div>
      )}

      <div className="workspace flex min-h-0 min-w-0 flex-1" data-studio={globe?"globe":studio}>
        {quad && <div className="rail">
          <button title={t(lang,"local3d")} onClick={()=>enterStudio("model")}><Box/></button>
          <button title={t(lang,"globe")} onClick={()=>{setStudio("model");setViewMode("globe")}}><Globe2/></button>
          {(["iso","plan","north","east","reset"] as const).map((v,i)=><button key={v} title={v} onClick={()=>viewer()?.cameraPreset(v)}>{[<Mountain/>,<Map/>, "N","E",<Crosshair/>][i]}</button>)}
        </div>}
        {present && <section className="summary">
          <h1>{projectId==="openpit"?t(lang,"copper"):projectLabel}</h1>
          {projectId==="openpit" && <p>{STAGES[stageIdx]}</p>}
          {imported && <><p className="break-all">{imported.summary.source}</p>
            <div>{t(lang,"kpiBlocks")}<strong>{imported.summary.blockCount}</strong></div>
            <div>{t(lang,"kpiTonnage")}<strong>{imported.summary.tonnage?.toLocaleString(lang)??"—"} t</strong></div></>}
          {resources && <><div>{t(lang,"kpiTonnage")}<strong>{(resources.tonnage/1e6).toLocaleString(lang,{maximumFractionDigits:3})} Mt</strong></div>
          <div>{resources.gradeLabel}<strong>{resources.averageGrade.toFixed(2)} {resources.gradeUnit}</strong></div></>}
          <small>{projectId!=="custom"?"DEMO · ":""}{cover?t(lang,"cover"):projectLabel}</small>
          <a href="mailto:business@rainy.studio">business@rainy.studio</a>
        </section>}
        <aside className={`flex shrink-0 flex-col border-r border-[var(--line)] bg-[var(--panel)] ${leftOpen ? "w-[272px]" : "w-10"}`}>
          <div className="flex h-9 items-center justify-between px-2 text-[11px] uppercase tracking-wide text-[var(--muted)]">
            {leftOpen && <span>{t(lang, "layers")}</span>}
            <button onClick={() => setLeftOpen((v) => !v)}>{leftOpen ? "⟨" : "⟩"}</button>
          </div>
          {leftOpen && (
            <>
              <div className="flex gap-1 px-2 pb-2">
                {([["layers", "layers"], ["gis", "gisTab"], ["holes", "drilling"], ["time", "timeline"]] as const).map(([tab, key]) => (
                  <button key={tab} className={`rounded px-1.5 py-1 text-[11px] ${leftTab === tab ? "bg-[var(--hover)] text-[var(--text)]" : "text-[var(--muted)]"}`} onClick={() => setLeftTab(tab)}>
                    {t(lang, key)}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 space-y-1.5 overflow-auto px-2 pb-3">
                {leftTab === "layers" && layers.map((layer) => (
                  <div key={layer.id} className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: layerSwatch(layer.kind) }} />
                      <span className="min-w-0 flex-1 truncate text-xs">{layerName(lang, layer.nameMn, layer.nameEn)}</span>
                      <span className="tabular text-[10px] text-[var(--muted)]">{Math.round(layer.opacity * 100)}%</span>
                      <Tip label={t(lang, "focusLayer")}>
                        <button className="grid h-6 w-6 place-items-center rounded text-[var(--muted)] hover:bg-[var(--hover)]" onClick={() => viewer()?.zoomToLayer(layer.id)}>
                          <Crosshair className="h-3.5 w-3.5" />
                        </button>
                      </Tip>
                      <Switch checked={layer.visible} onCheckedChange={(checked) => viewer()?.setLayerVisible(layer.id, checked)} />
                    </div>
                    <Slider className="mt-1" min={0.05} max={1} step={0.01} value={layer.opacity} onValueChange={(value) => viewer()?.setLayerOpacity(layer.id, value)} />
                  </div>
                ))}
                {leftTab === "gis" && (gis?.features ?? []).map((feature) => (
                  <div key={feature.properties.id} className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-2 text-xs">
                    {lang === "mn" ? feature.properties.nameMn : feature.properties.name}
                  </div>
                ))}
                {leftTab === "holes" && holes.map((hole) => (
                  <button key={String(hole.id)} className="w-full rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-2 text-left text-xs" onClick={() => setSelectedHole(hole)}>
                    {String(hole.id)} · {fmt(Number(hole.depth), 0)} {lengthLabel}
                  </button>
                ))}
                {leftTab==="time" && projectId==="custom" && <p className="p-3 text-xs">4D · {active?.periods.length?active.name:"CSV + Stage / Period / MiningDate"}</p>}
                {leftTab === "time" && projectId!=="custom" && (
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2">
                    <div className="mb-2 flex items-center justify-between">
                      <Button size="sm" onClick={() => setPlaying((v) => !v)}>{playing ? t(lang, "pause") : t(lang, "play")}</Button>
                      <span className="tabular text-xs">{STAGES[stageIdx]}</span>
                    </div>
                    <Slider min={0} max={4} step={1} value={stageIdx} onValueChange={(value) => { setStageIdx(value); }} />
                  </div>
                )}
              </div>
            </>
          )}
        </aside>

        <div
          className="stage relative min-w-0 flex-1 bg-[var(--viewport)]"
          onDragOver={(e) => { e.preventDefault(); if (!readOnly) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) void ingestFiles(e.dataTransfer.files); }}
        >
          <ErrorBoundary key={`three-${viewEpoch}`} title={t(lang, "viewFailed")} retryLabel={t(lang, "recoverView")} onReset={() => setViewEpoch((n) => n + 1)}>
            <canvas ref={canvasRef} className="viewport-canvas" style={{ display: !(present && cover) && (viewMode === "local" || viewMode === "compare") ? "block" : "none" }} />
          </ErrorBoundary>
          {present && cover && <img className="hero" alt={t(lang,"cover")} src="/copper.webp"/>}
          {quad && <div className="quadrants">
            <div>{t(lang,"perspective")}</div><div>{t(lang,"xray")}</div>
            <div>{t(lang,"plan")}<i style={{transform:"rotate("+(azimuth-90)+"deg)"}}>A<span>A′</span></i></div>
            <div>{t(lang,"live")}<label>{azimuth}° <input aria-label={t(lang,"azimuth")} type="range" min="0" max="360" value={azimuth} onChange={e=>setAzimuth(+e.target.value)}/></label></div>
          </div>}
          <Suspense fallback={<div className="absolute left-3 top-3 rounded bg-black/50 px-2 py-1 text-xs">{t(lang, "loading")}</div>}>
            <ErrorBoundary key={`globe-${viewEpoch}`} title={t(lang, "viewFailed")} retryLabel={t(lang, "recoverView")} onReset={() => setViewEpoch((n) => n + 1)}>
              {viewMode === "globe" && <CesiumView custom={projectId==="custom"} epsg={epsg} source={active} result={imported} lang={lang} openSection={()=>enterStudio("quad")} epsgLon={crs.lon} epsgLat={crs.lat} siteLabel={t(lang, "mineSite")} />}
            </ErrorBoundary>
            <ErrorBoundary key={`vtk-${viewEpoch}`} title={t(lang, "viewFailed")} retryLabel={t(lang, "recoverView")} onReset={() => setViewEpoch((n) => n + 1)}>
              {viewMode === "scientific" && <VtkView gradeField={gradeField} />}
            </ErrorBoundary>
            <ErrorBoundary key={`cloud-${viewEpoch}`} title={t(lang, "viewFailed")} retryLabel={t(lang, "recoverView")} onReset={() => setViewEpoch((n) => n + 1)}>
              {viewMode === "pointcloud" && <PointCloudView colorMode={pcColor} budget={budget} onStats={(raw, compressed) => viewer()?.setStreamStats(raw, compressed)} />}
            </ErrorBoundary>
          </Suspense>
          {shareId && <div className="absolute left-3 top-3 z-10 rounded-full border border-emerald-400/40 bg-emerald-950/80 px-2 py-1 text-[11px] text-emerald-200">{t(lang, "viewerMode")}</div>}
          {watermark && <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center text-4xl font-semibold text-white/15">{watermark}</div>}
          {importReport && <div className="absolute bottom-10 left-3 z-10 rounded border border-[var(--line)] bg-[var(--card)] px-2 py-1 text-[11px]">{t(lang, "importReport")}: {String(importReport.format)} · {String(importReport.rowCount ?? 0)}</div>}
          <div className="compass absolute right-3 top-3 z-10 grid h-12 w-12 place-items-center rounded-full border border-[var(--line)] bg-[var(--dock)]">
            <Compass className="h-5 w-5 text-rose-400" />
          </div>
          {!quad && !present && (!active || chosen) && (viewMode === "local" || viewMode === "compare") && (
            <div className="absolute bottom-[4.5rem] right-3 z-10 w-28 rounded-lg border border-[var(--line)] bg-[var(--dock)] p-2 shadow-lg backdrop-blur-md">
              <div className="mb-1 text-[10px] text-[var(--muted)]">{legend.title}</div>
              <div className="h-2 rounded-full" style={{ background: "linear-gradient(90deg,#313695,#74add1,#fee090,#f46d43,#a50026)" }} />
              <div className="mt-1 flex justify-between text-[10px] tabular text-[var(--muted)]">
                <span>{fmt(legend.min, 2)}</span>
                <span>{fmt((legend.min + legend.max) / 2, 2)}</span>
                <span>{fmt(legend.max, 2)}</span>
              </div>
            </div>
          )}
          {!quad && !present && (viewMode === "local" || viewMode === "compare") && (
            <div className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--dock)] p-1 shadow-2xl backdrop-blur-md">
              <Tip label={t(lang, "orbit")}><Button variant={tool === "orbit" ? "active" : "ghost"} size="icon" onClick={() => { setTool("orbit"); viewer()?.setTool("orbit"); }}><Orbit className="h-4 w-4" /></Button></Tip>
              <Tip label={t(lang, "selectTool")}><Button variant="ghost" size="icon" onClick={() => { setTool("orbit"); viewer()?.setTool("orbit"); }}><MousePointer2 className="h-4 w-4" /></Button></Tip>
              {!readOnly && <Tip label={t(lang, "measurement")}><Button variant={tool === "measure" ? "active" : "ghost"} size="icon" onClick={() => { setTool("measure"); viewer()?.setTool("measure"); }}><Ruler className="h-4 w-4" /></Button></Tip>}
              <Tip label={t(lang, "clipping")}><Button variant={sectionOn ? "active" : "ghost"} size="icon" onClick={() => { setSectionOn(true); setRightTab("section"); }}><Crosshair className="h-4 w-4" /></Button></Tip>
              {!readOnly && <Tip label={t(lang, "annotations")}><Button variant={tool === "annotate" ? "active" : "ghost"} size="icon" onClick={() => { setTool("annotate"); viewer()?.setTool("annotate"); }}><Pin className="h-4 w-4" /></Button></Tip>}
              <div className="relative">
                <Button variant="ghost" size="sm" onClick={() => setShadeOpen((v) => !v)}><Layers className="h-3.5 w-3.5" />{t(lang, "shade")}</Button>
                {shadeOpen && (
                  <div className="absolute bottom-10 left-0 w-40 rounded-lg border border-[var(--line)] bg-[var(--card)] p-1 shadow-xl">
                    {([
                      ["solid", "solid"],
                      ["wireframe", "wireframe"],
                      ["xray", "xray"],
                      ["elevation", "colorElevation"],
                      ["grade", "colorGrade"],
                    ] as const).map(([mode, key]) => (
                      <button key={mode} className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-[var(--hover)]" onClick={() => { setDisplayMode(mode); viewer()?.setDisplayMode(mode); setShadeOpen(false); }}>{t(lang, key)}</button>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative">
                <Button variant="ghost" size="sm" onClick={() => setCameraOpen((v) => !v)}><Map className="h-3.5 w-3.5" />{t(lang, "camera")}</Button>
                {cameraOpen && (
                  <div className="absolute bottom-10 right-0 w-32 rounded-lg border border-[var(--line)] bg-[var(--card)] p-1 shadow-xl">
                    {([
                      ["plan", "plan"],
                      ["north", "north"],
                      ["east", "east"],
                      ["iso", "isometric"],
                      ["reset", "reset"],
                    ] as const).map(([preset, key]) => (
                      <button key={preset} className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-[var(--hover)]" onClick={() => { viewer()?.cameraPreset(preset); setCameraOpen(false); }}>{t(lang, key)}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {viewMode === "compare" && projectId!=="custom" && (
            <div className="absolute left-3 top-12 z-10 flex gap-2 rounded-lg border border-[var(--line)] bg-[var(--dock)] p-2">
              <Select value={compareLeft} onValueChange={setCompareLeft} options={STAGES.map((s) => ({ value: s, label: s }))} />
              <Select value={compareRight} onValueChange={setCompareRight} options={STAGES.map((s) => ({ value: s, label: s }))} />
              <Button size="sm" onClick={async () => {
                const diff = await fetch(`/api/v1/compare?left=${encodeURIComponent(compareLeft)}&right=${encodeURIComponent(compareRight)}`).then((r) => r.json());
                setCompare(diff);
                viewer()?.setTimelineStage(compareRight);
              }}>{t(lang, "compare")}</Button>
              {compare && <span className="tabular text-xs">Δ {fmt(convertMass(Number(compare.deltaTonnage || 0), units), 0)} {massLabel}</span>}
            </div>
          )}
          {dragOver && <div className="absolute inset-0 z-20 grid place-items-center border-2 border-dashed border-amber-400 bg-black/50">{t(lang, "dropFiles")}</div>}
        </div>

        {quad && <section className="copilot">
          <h2><Sparkles color="#ff701f"/>AI Copilot</h2>
          <small>DEMO · {t(lang,"projectOpenPit")}</small>
          <div className="conversation">{aiLog.map((line,i)=><p key={i}>{line}</p>)}</div>
          <b>{legend.title}</b>
          <div className="spectrum"></div>
          <div className="flex justify-between"><span>{legend.min}</span><span>{legend.max}</span></div>
          <form onSubmit={e=>{e.preventDefault();if(aiText.trim()){setAiLog(log=>[...log,aiText]);void askAi().catch(()=>setAiLog(log=>[...log,t(lang,"networkFailed")]));setAiText("")}}}>
            <input value={aiText} placeholder={t(lang,"askAi")} onChange={e=>setAiText(e.target.value)}/>
            <button aria-label={t(lang,"send")}><Send size={18}/></button>
          </form>
        </section>}
        <aside className={`flex shrink-0 flex-col border-l border-[var(--line)] bg-[var(--panel)] ${rightOpen ? "w-[304px]" : "w-10"}`}>
          <div className="flex h-9 items-center justify-between px-2 text-[11px] uppercase tracking-wide text-[var(--muted)]">
            <button onClick={() => setRightOpen((v) => !v)}>{rightOpen ? "⟩" : "⟨"}</button>
            {rightOpen && <span>{t(lang, "inspector")}</span>}
          </div>
          {rightOpen && (
            <>
              <div className="flex flex-wrap gap-1 px-2 pb-2">
                {([
                  ["inspect", "tabInspect"],
                  ["grade", "tabGrade"],
                  ["section", "tabSection"],
                  ["measure", "tabMeasure"],
                  ["report", "tabReport"],
                  ["geology", "tabGeology"],
                ] as const).map(([tab, key]) => (
                  <button key={tab} className={`rounded px-1.5 py-1 text-[11px] ${rightTab === tab ? "bg-[var(--hover)] text-[var(--text)]" : "text-[var(--muted)]"}`} onClick={() => setRightTab(tab)}>
                    {t(lang, key)}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-auto px-2 pb-3">
                {error && <div className="text-xs text-rose-400">{error}</div>}
                {rightTab === "inspect" && (
                  <div className="space-y-2">
                    {status && <div className="text-xs text-emerald-500">{status}</div>}
                    {!ready && !error && <div className="text-xs text-[var(--muted)]">{t(lang, "loading")}</div>}
                    {selection ? (
                      <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2 text-xs">
                        <div className="mb-1 font-medium">{selection.title === "Selection" ? t(lang, "selection") : selection.title}</div>
                        {selection.details.map((d) => <div key={d.label} className="flex justify-between gap-2"><span className="text-[var(--muted)]">{detailLabel(d.label)}</span><span className="tabular">{d.value}</span></div>)}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-xs">
                        <div className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{t(lang, "siteOverview")}</div>
                        <div className="mt-1 text-sm font-medium">{projectLabel}</div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {projectId==="openpit" && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-600">{t(lang, "commodity")}: {t(lang, "commodityCuAu")}</span>}
                          <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px]">EPSG:{epsg}</span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div><div className="text-[10px] text-[var(--muted)]">{t(lang, "kpiBlocks")}</div><div className="tabular">{imported?.summary.total ?? resources?.blockCount ?? (serverReport?.blockCount != null ? String(serverReport.blockCount) : "—")}</div></div>
                          <div><div className="text-[10px] text-[var(--muted)]">{t(lang, "drillholeCount")}</div><div className="tabular">{projectId==="openpit"?holes.length:"—"}</div></div>
                          <div><div className="text-[10px] text-[var(--muted)]">{t(lang, "activeLayers")}</div><div className="tabular">{layers.filter((layer) => layer.visible).length}</div></div>
                          <div><div className="text-[10px] text-[var(--muted)]">{t(lang, "visibleBlocks")}</div><div className="tabular">{imported ? imported.summary.blockCount+" / "+imported.summary.total : resources ? `${resources.visibleBlocks} / ${resources.blockCount}` : "—"}</div></div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1">
                          <Button size="sm" onClick={() => setRightTab("grade")}>{t(lang, "jumpCutoff")}</Button>
                          <Button size="sm" onClick={() => setRightTab("report")}>{t(lang, "jumpReport")}</Button>
                        </div>
                      </div>
                    )}
                    {selectedHole && <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2 text-xs tabular">{String(selectedHole.id)} · {fmt(Number(selectedHole.depth), 1)} {lengthLabel}</div>}
                  </div>
                )}
                {(rightTab==="grade" || rightTab==="report") && projectId!=="openpit" && (
                  active && imported ? <BlockReport lang={lang} active={active} sources={sources} result={imported}
                    windowAtTarget={viewMode==="local"?()=>{
                      const camera=viewer()?.getCameraState();
                      if(!camera)return;
                      const [x,y]=camera.target;
                      const radius=Math.hypot(...camera.position.map((n,i)=>n-camera.target[i]))/4;
                      filterSource(active,{...imported.summary.filter,window:[x-radius,x+radius,y-radius,y+radius]});
                    }:undefined}
                    change={filter=>filterSource(active,{...imported.summary.filter,...filter})} selectSource={setSourceId} readOnly={readOnly} canExport={canExport}/>
                  : <p className="text-xs">{t(lang,"blockModel")} · {t(lang,"noSelection")}</p>
                )}
                {rightTab === "grade" && projectId==="openpit" && (
                  <div className="space-y-2">
                    <div className="flex gap-1">
                      {(["cu", "au", "fe", "lithology"] as GradeField[]).map((field) => (
                        <Button key={field} size="sm" variant={gradeField === field ? "active" : "default"} onClick={() => { setGradeField(field); viewer()?.setGradeField(field); void refreshReport(cutoff, field); }}>{field === "lithology" ? t(lang, "lithology") : field.toUpperCase()}</Button>
                      ))}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">{t(lang, "cutoff")} {cutoff.toFixed(2)}</div>
                    <Slider min={gradeField === "fe" ? 5 : 0.05} max={gradeField === "fe" ? 35 : gradeField === "au" ? 2.4 : 1.4} step={0.01} value={cutoff} disabled={readOnly} onValueChange={(value) => { setCutoff(value); viewer()?.setCutoff(value); void refreshReport(value, gradeField); }} />
                    <Select value={lithology} onValueChange={(value) => { setLithology(value); viewer()?.setLithology(value); void refreshReport(cutoff,gradeField,value); }} options={[{ value: "all", label: t(lang, "allLithology") }, { value: "ORE", label: "ORE" }, { value: "WST", label: "WST" }]} />
                    {serverReport && <b>DEMO · openpit-blocks</b>}
                    {serverReport && (
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          [t(lang, "kpiBlocks"), String(serverReport.blockCount ?? 0)],
                          [t(lang, "kpiTonnage"), `${fmt(convertMass(Number(serverReport.tonnage || 0), units), 0)} ${massLabel}`],
                          [t(lang, "kpiCu"), `${fmt(Number(serverReport.averageCu || 0), 3)}%`],
                          [t(lang, "kpiAu"), `${fmt(goldGrade(Number(serverReport.averageAu || 0), units).value, 3)}`],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2">
                            <div className="text-[10px] text-[var(--muted)]">{label}</div>
                            <div className="tabular text-sm text-amber-600">{value}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {rightTab === "section" && (
                  <div className="space-y-2 text-xs">
                    {(["x", "y", "z"] as const).map((axis) => (
                      <div key={axis} className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2">
                        <div className="mb-2 flex items-center justify-between"><span>{axis.toUpperCase()}</span><Switch checked={clipping[`${axis}Enabled`]} disabled={readOnly} onCheckedChange={(checked) => { const next = { ...clipping, [`${axis}Enabled`]: checked }; setClipping(next); viewer()?.setClipping(next); }} /></div>
                        <Slider min={clipRange[axis][0]} max={clipRange[axis][1]} step={0.5} value={clipping[axis]} disabled={!clipping[`${axis}Enabled`]} onValueChange={(value) => { const next = { ...clipping, [axis]: value }; setClipping(next); viewer()?.setClipping(next); }} />
                      </div>
                    ))}
                    <div className="text-[var(--muted)]">{t(lang, "azimuth")} {azimuth}°</div>
                    <Slider min={0} max={360} step={1} value={azimuth} onValueChange={setAzimuth} />
                    <div className="text-[var(--muted)]">{t(lang, "dip")} {dip}°</div>
                    <Slider min={-90} max={90} step={1} value={dip} onValueChange={setDip} />
                    <label>Δ (m) <input type="number" step="any" className="w-24 rounded bg-[var(--card)] p-2" value={offset} onChange={e=>setOffset(+e.target.value)}/></label>
                    <div className="flex items-center justify-between"><span>{t(lang, "arbitrarySection")}</span><Switch checked={sectionOn} onCheckedChange={(checked) => { setSectionOn(checked); }} /></div>
                  </div>
                )}
                {rightTab === "measure" && (
                  <div className="space-y-2">
                    <div className="flex gap-1">
                      {(["distance", "area", "volume"] as MeasureMode[]).map((mode) => (
                        <Button key={mode} size="sm" variant={measureMode === mode ? "active" : "default"} onClick={() => { setMeasureMode(mode); viewer()?.setMeasureMode(mode); const next=mode==="volume"?"orbit":"measure";setTool(next);viewer()?.setTool(next); }}>{t(lang, mode)}</Button>
                      ))}
                    </div>
                    {measureMode==="volume" && viewerRef.current && <Volume key={layers.map(l=>l.id).join("|")} lang={lang} viewer={viewerRef.current}/>}
                    {measureMode!=="volume" && measure && <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2 text-xs tabular">{measure.distance3d != null ? `${fmt(convertLength(measure.distance3d, units))} ${lengthLabel}` : `${fmt(measure.areaM2 ?? 0)} m²`}</div>}
                  </div>
                )}
                {rightTab === "report" && serverReport && <b>DEMO · openpit-blocks</b>}
                {rightTab === "report" && serverReport && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        [t(lang, "kpiVolume"), fmt(convertVolume(Number(serverReport.volume || 0), units), 0)],
                        [t(lang, "kpiTonnage"), `${fmt(convertMass(Number(serverReport.tonnage || 0), units), 0)} ${massLabel}`],
                        [t(lang, "kpiCuMetal"), `${fmt(Number(serverReport.containedCuT || 0), 1)} t`],
                        [t(lang, "kpiFe"), `${fmt(Number(serverReport.averageFe || 0), 2)}%`],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2">
                          <div className="text-[10px] text-[var(--muted)]">{label}</div>
                          <div className="tabular text-sm">{value}</div>
                        </div>
                      ))}
                    </div>
                    <GradeCurve rows={curve} xLabel={t(lang, "curveCutoff")} yLabel={t(lang, "curveTonnage")} />
                    <div className="overflow-hidden rounded-lg border border-[var(--line)]">
                      <table className="w-full text-[11px]">
                        <thead className="bg-[var(--hover)] text-[var(--muted)]">
                          <tr><th className="px-2 py-1 text-left font-medium">{t(lang, "lithologyBreakdown")}</th><th className="px-2 py-1 text-right font-medium">{t(lang, "kpiBlocks")}</th><th className="px-2 py-1 text-right font-medium">{t(lang, "kpiTonnage")}</th></tr>
                        </thead>
                        <tbody>
                          {lithRows.map((row) => (
                            <tr key={row.lithology} className="border-t border-[var(--line)]">
                              <td className="px-2 py-1">{row.lithology}</td>
                              <td className="px-2 py-1 text-right tabular">{row.n}</td>
                              <td className="px-2 py-1 text-right tabular">{fmt(convertMass(row.tonnage, units), 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-[var(--line)]">
                      <table className="w-full text-[11px]">
                        <thead className="bg-[var(--hover)] text-[var(--muted)]">
                          <tr><th className="px-2 py-1 text-left font-medium">{t(lang, "benchBreakdown")}</th><th className="px-2 py-1 text-right font-medium">{t(lang, "kpiTonnage")}</th><th className="px-2 py-1 text-right font-medium">Cu</th></tr>
                        </thead>
                        <tbody>
                          {benchRows.slice(0, 6).map((row) => (
                            <tr key={row.bench} className="border-t border-[var(--line)]">
                              <td className="px-2 py-1 tabular">{row.bench}</td>
                              <td className="px-2 py-1 text-right tabular">{fmt(convertMass(row.tonnage, units), 0)}</td>
                              <td className="px-2 py-1 text-right tabular">{fmt(row.avg_cu, 3)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {canExport && <div className="flex gap-2">
                      <Button size="sm" onClick={() => void exportReport("csv")}>CSV</Button>
                      <Button size="sm" onClick={() => void exportReport("json")}>JSON</Button>
                      <Button size="sm" onClick={() => void exportReport("parquet")}>{t(lang, "exportParquet")}</Button>
                    </div>}
                  </div>
                )}
                {rightTab==="geology" && <b>DEMO · openpit-blocks</b>}
                {rightTab === "geology" && (
                  <div className="space-y-3 text-xs">
                    <button className="rounded border border-[var(--line)] px-2 py-1" onClick={() => void loadGeology()}>{t(lang, "tabGeology")}</button>
                    <button className="ml-2 rounded border border-[var(--line)] px-2 py-1" onClick={() => void fetch("/api/v1/geology/composite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ benchLength: 10 }) }).then((r) => r.json()).then((body) => setStatus(`${t(lang, "runComposite")}: ${body.count}`))}>{t(lang, "runComposite")}</button>
                    <button className="ml-2 rounded border border-[var(--line)] px-2 py-1" onClick={() => void fetch("/api/v1/geology/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method: "kriging", limit: 12 }) }).then((r) => r.json()).then((body) => setStatus(`${t(lang, "runEstimate")}: ${body.mean?.toFixed?.(3) ?? ""}`))}>{t(lang, "runEstimate")}</button>
                    <label className="block text-[var(--muted)]">Cu $/t <input className="ml-2 w-20 rounded border border-[var(--line)] bg-[var(--input)] px-1" type="number" value={cuPrice} onChange={(e) => setCuPrice(Number(e.target.value))} /></label>
                    <label className="block text-[var(--muted)]">Au $/oz <input className="ml-2 w-20 rounded border border-[var(--line)] bg-[var(--input)] px-1" type="number" value={auPrice} onChange={(e) => setAuPrice(Number(e.target.value))} /></label>
                    {geology && Array.isArray(geology.classes) && (
                      <div>
                        <div className="mb-1 font-medium">{t(lang, "jorcTitle")}</div>
                        <table className="w-full text-[11px]">
                          <thead><tr><th className="text-left">Class</th><th>t</th><th>Cu</th></tr></thead>
                          <tbody>
                            {(geology.classes as Array<{ class: string; tonnage: number; averageGrade: number }>).map((row) => (
                              <tr key={row.class}><td>{row.class}</td><td className="text-right tabular">{formatTonnes(row.tonnage)}</td><td className="text-right">{formatGrade(row.averageGrade)}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {nsr && (
                      <div className="rounded border border-[var(--line)] p-2">
                        <div className="font-medium">{t(lang, "nsrTitle")}</div>
                        <div>NSR {formatNsr(Number(nsr.averageNsr || 0))}</div>
                        <div>{formatTonnes(Number(nsr.oreTonnage || 0))} / SR {Number(nsr.strippingRatio || 0).toFixed(2)}</div>
                      </div>
                    )}
                    {swath && Array.isArray((swath.eastWest as { blocks?: unknown[] })?.blocks) && (
                      <div>
                        <div className="mb-1 font-medium">{t(lang, "swathTitle")}</div>
                        {((swath.eastWest as { blocks: Array<{ from: number; grade: number }> }).blocks).slice(0, 8).map((row) => (
                          <div key={row.from} className="flex items-center gap-2"><span className="w-16 tabular">{row.from.toFixed(0)}</span><span className="h-2 rounded bg-amber-500" style={{ width: `${Math.min(100, row.grade * 80)}%` }} /></div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {viewMode === "pointcloud" && (
                  <div className="space-y-2">
                    <Select value={pcColor} onValueChange={(value) => setPcColor(value as typeof pcColor)} options={[{ value: "elevation", label: t(lang, "colorElevationShort") }, { value: "rgb", label: t(lang, "colorRgb") }, { value: "intensity", label: t(lang, "colorIntensity") }]} />
                    <div className="text-[11px] text-[var(--muted)]">{t(lang, "pointBudget")} {budget}</div>
                    <Slider min={1000} max={12000} step={500} value={budget} onValueChange={setBudget} />
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {active && imported && active.periods.length>0 && <Schedule key={active.id} source={active} busy={waiting[active.id]} result={imported} change={filter=>filterSource(active,filter)} lang={lang}/>}
      {(quad || present) && projectId!=="custom" && resources && <div className="timebar">
        <b>4D · {t(lang,"timeline")}</b>
        <button aria-label={playing?t(lang,"pause"):t(lang,"play")} onClick={()=>{setCover(false);setPlaying(!playing)}}>{playing?<Pause/>:<Play/>}</button>
        <div><div className="flex justify-between">{STAGES.map((v,i)=><span key={v} className={stageIdx===i?"current":""}>{v}</span>)}</div>
        <input type="range" aria-label={t(lang,"timeline")} min={0} max={STAGES.length-1} value={stageIdx} onChange={e=>{setPlaying(false);setCover(false);setStageIdx(+e.target.value)}}/></div>
      </div>}
      {!present && <footer className="flex h-7 shrink-0 items-center justify-between gap-3 overflow-hidden whitespace-nowrap border-t border-[var(--line)] bg-[var(--status)] px-3 font-mono text-xs text-[var(--muted)]">
        <a href="mailto:business@rainy.studio">Rainy Studio · business@rainy.studio</a>
        <div className="tabular">
          {hover
            ? `E ${fmt(convertLength(hover.easting, units))}  N ${fmt(convertLength(hover.northing, units))}  Z ${fmt(convertLength(hover.elevation, units))} ${lengthLabel}`
            : `E —  N —  Z — ${lengthLabel}`}
          <span className="ml-2">EPSG:{epsg}</span>
        </div>
        <div>{t(lang, "statusTool")}: {toolLabel} · {t(lang, "statusSelection")}: {selection ? 1 : 0}</div>
        <div className="tabular">
          FPS {perf ? perf.fps.toFixed(0) : "—"} · {t(lang, "drawCalls")} {perf?.drawCalls ?? "—"} · {t(lang, "triangles")} {perf?.triangles ?? "—"} · {t(lang, "octreeTiles")} {perf?.octreeTiles ?? 0} · LOD {perf?.lod ?? "—"} · BVH {perf?.bvhEnabled ? t(lang, "bvhOn") : t(lang, "bvhOff")} · {storageProvider === "s3" ? t(lang, "storageS3") : t(lang, "storageLocal")}
        </div>
      </footer>}

      <input ref={fileRef} className="hidden" type="file" multiple accept=".parquet,.glb,.gltf,.obj,.stl,.ply,.dxf,.csv,.dat,.tsv,.str,.dtm,.json,.geojson,.omf,.las,.laz" onChange={(e) => { if (e.target.files) void ingestFiles(e.target.files); e.target.value = ""; }} />

      {(uploading || (active && waiting[active.id])) && <div role="status" className="fixed left-1/2 top-20 z-50 rounded bg-black/90 px-5 py-3 text-orange-400">◌ {t(lang,"loading")} · {uploading?t(lang,"upload"): "4D"}</div>}
      {toast && <button className="fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs shadow-lg" onClick={() => setToast("")}>{toast}</button>}

      {cmdOpen && (
        <div className="fixed inset-0 z-50 grid place-items-start bg-black/45 pt-24 backdrop-blur-sm" onClick={() => setCmdOpen(false)}>
          <Command className="mx-auto w-[min(520px,calc(100%-24px))] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--text)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <Command.Input placeholder={t(lang, "searchPalette")} className="h-11 w-full border-b border-[var(--line)] bg-transparent px-3 text-sm outline-none" />
            <Command.List className="max-h-72 overflow-auto p-2 text-sm">
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { void switchProject("openpit"); setCmdOpen(false); }}>{t(lang, "projectOpenPit")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { void switchProject("underground"); setCmdOpen(false); }}>{t(lang, "projectUg")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setStudio("model"); setPlaying(false); setViewMode("globe"); setCmdOpen(false); }}>{t(lang, "modeGlobe")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setStudio("model"); setPlaying(false); setViewMode("pointcloud"); setCmdOpen(false); }}>{t(lang, "modeCloud")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setStudio("model"); setPlaying(false); setViewMode("scientific"); setCmdOpen(false); }}>{t(lang, "modeVtk")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setImportOpen(true); setCmdOpen(false); }}>{t(lang, "upload")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setShareOpen(true); setCmdOpen(false); }}>{t(lang, "share")}</Command.Item>
              <Command.Item className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setAiOpen(true); setCmdOpen(false); }}>{t(lang, "ai")}</Command.Item>
              {LANGS.map((item) => <Command.Item key={item.id} className="rounded px-2 py-1.5 data-[selected=true]:bg-[var(--hover)]" onSelect={() => { setLang(item.id); setCmdOpen(false); }}>{item.label}</Command.Item>)}
            </Command.List>
          </Command>
        </div>
      )}

      {(shareOpen || importOpen || apiOpen || helpOpen || aiOpen || pendingPin || needPasscode) && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/45 p-4 backdrop-blur-sm" onClick={() => { setShareOpen(false); setImportOpen(false); setApiOpen(false); setHelpOpen(false); setAiOpen(false); setPendingPin(null); }}>
          <div className="max-h-[80vh] w-[min(720px,100%)] overflow-auto rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 text-[var(--text)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {needPasscode && (<><h2 className="mb-3 text-sm font-medium">{t(lang, "passcode")}</h2><input className="mb-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5" type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} /><Button variant="primary" onClick={() => {setNeedPasscode(false);setUnlock({code:passcode})}}>{t(lang, "save")}</Button></>)}
            {pendingPin && (<><h2 className="mb-3 text-sm font-medium">{t(lang, "annotations")}</h2><input className="mb-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5" value={author} onChange={(e) => setAuthor(e.target.value)} /><input className="mb-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5" value={pinTitle} onChange={(e) => setPinTitle(e.target.value)} /><textarea className="mb-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5" value={pinComment} onChange={(e) => setPinComment(e.target.value)} /><div className="flex justify-end gap-2"><Button onClick={() => setPendingPin(null)}>{t(lang, "cancel")}</Button><Button variant="primary" onClick={() => { const pin: Annotation = { id: crypto.randomUUID(), title: pinTitle || t(lang, "annotations"), comment: pinComment, position: pendingPin, author, status: "open", createdAt: new Date().toISOString(), replies: [] }; const next = [...annotations, pin]; setAnnotations(next); viewer()?.setAnnotations(next); setPendingPin(null); }}>{t(lang, "save")}</Button></div></>)}
            {importOpen && (<><SavedModels busy={uploading} lang={lang} active={sources.map(s=>s.remoteId)}
              open={m=>void ingestFiles([new File([],m.name)],m.id)}/><h2 className="mb-3 text-sm font-medium">{t(lang, "sourceSoftware")}</h2><div className="grid grid-cols-2 gap-3 md:grid-cols-3">{SOFTWARE.map((item) => <div key={item.id} className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-xs"><strong>{item.name}</strong><div className="mt-1 text-[var(--muted)]">{item.formats}</div><div className="mt-2 flex flex-wrap gap-1">{item.samples.map((name) => <Button key={name} size="sm" onClick={() => { void loadSample(name); setImportOpen(false); }}>{name}</Button>)}</div></div>)}</div><div className="mt-4 flex justify-end gap-2"><Button onClick={() => fileRef.current?.click()}>{t(lang, "upload")}</Button><Button onClick={() => setImportOpen(false)}>{t(lang, "close")}</Button></div></>)}
            {shareOpen && (<><h2 className="mb-3 text-sm font-medium">{t(lang, "share")}</h2><input className="mb-2 w-full rounded border bg-transparent p-2" type="email" placeholder="recipient@example.com" aria-label="Recipient email" value={recipient} onChange={e=>setRecipient(e.target.value)}/><Select value={expires} onValueChange={setExpires} options={[{ value: "24h", label: "24h" }, { value: "7d", label: "7d" }, { value: "30d", label: "30d" }, { value: "never", label: t(lang, "never") }]} /><div className="h-2" /><Select value={shareRole} onValueChange={(value) => setShareRole(value as ShareRole)} options={[{ value: "view_only", label: t(lang, "roleViewOnly") }, { value: "measure_and_slice", label: t(lang, "roleMeasure") }, { value: "comment", label: t(lang, "roleComment") }, { value: "download_report", label: t(lang, "roleDownload") }, { value: "viewer", label: t(lang, "roleViewer") }, { value: "commenter", label: t(lang, "roleCommenter") }, { value: "editor", label: t(lang, "roleEditor") }]} /><input className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" value={passcode} onChange={(e) => setPasscode(e.target.value)} placeholder={t(lang, "passcode")} /><input className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" value={watermark} onChange={(e) => setWatermark(e.target.value)} placeholder={t(lang, "watermark")} /><input className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" value={maxViews} onChange={(e) => setMaxViews(e.target.value)} placeholder={t(lang, "maxViews")} />{!shareId && <Button className="mt-2" variant="primary" onClick={() => void createShare()}>{t(lang, "createShare")}</Button>}{shareUrl && <><input className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" readOnly value={shareUrl} /><textarea className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" readOnly rows={2} value={embed} /></>}<div className="mt-3 flex justify-end"><Button onClick={() => setShareOpen(false)}>{t(lang, "close")}</Button></div></>)}
            {apiOpen && (<><h2 className="mb-3 text-sm font-medium">{t(lang, "enterprise")}</h2><Button variant="primary" onClick={async () => { const data = await fetch("/api/v1/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "ui" }) }).then((r) => r.json()); setApiKey(data.key); const log = await fetch("/api/v1/audit", { headers: { Authorization: `Bearer ${data.key}` } }).then((r) => r.json()); setAudit(log.items ?? []); }}>{t(lang, "generateKey")}</Button>{apiKey && <input className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" readOnly value={apiKey} />}<div className="mt-2 text-xs text-[var(--muted)]">{audit.slice(0, 6).map((item) => <div key={String(item.id)}>{String(item.action)}</div>)}</div><div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--card)] p-3 text-xs"><div className="mb-2 font-medium">{t(lang, "licenseTitle")}</div>{license && <div className="space-y-1 text-[var(--muted)]"><div>{t(lang, "licenseTier")}: {license.tier}</div><div>{t(lang, "licenseOrg")}: {license.org}</div><div>{t(lang, "licenseSeats")}: {license.seats}</div><div>{t(lang, "licenseExpires")}: {license.expires_at}</div><div>{t(lang, "licenseFeatures")}: {license.features.join(", ")}</div></div>}<input className="mt-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5" value={licenseKey} onChange={(e) => setLicenseKey(e.target.value)} placeholder={t(lang, "licenseKey")} /><Button className="mt-2" variant="primary" onClick={async () => { const res = await fetch("/api/v1/license/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: licenseKey }) }); if (!res.ok) { setToast(t(lang, "licenseInvalid")); return; } setLicense(await res.json()); setToast(t(lang, "licenseActive")); }}>{t(lang, "licenseActivate")}</Button></div><Button className="mt-3" onClick={() => setApiOpen(false)}>{t(lang, "close")}</Button></>)}
            {aiOpen && (<><h2 className="mb-3 text-sm font-medium">{t(lang, "ai")} · DEMO</h2><textarea className="mb-2 w-full rounded-md border border-[var(--line)] bg-[var(--input)] px-2 py-1.5 text-xs" rows={3} value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder={t(lang, "askAi")} /><Button variant="primary" onClick={() => void askAi()}>{t(lang, "send")}</Button>{aiLog.map((line, i) => <p key={i} className="mt-2 text-xs">{line}</p>)}{aiResult && Array.isArray(aiResult.table) && (<table className="mt-2 w-full text-[11px]"><tbody>{(aiResult.table as Array<Record<string, unknown>>).slice(0, 6).map((row, i) => <tr key={i}>{Object.values(row).slice(0, 4).map((cell, j) => <td key={j} className="border-t border-[var(--line)] px-1 py-0.5">{String(cell)}</td>)}</tr>)}</tbody></table>)}{aiResult?.sql ? <button className="mt-2 rounded border border-[var(--line)] px-2 py-1 text-[11px]" onClick={() => setSqlOpen((v) => !v)}>{t(lang, "sqlBadge")}</button> : null}{sqlOpen && aiResult?.sql ? <pre className="mt-2 overflow-auto rounded bg-[var(--card)] p-2 text-[11px]">{String(aiResult.sql)}</pre> : null}<div className="mt-2 flex flex-wrap gap-1">{((aiResult?.actions as Array<{ type: string }>) ?? []).map((action, i) => <button key={i} className="rounded-full border border-amber-500/40 px-2 py-0.5 text-[11px]" onClick={() => applyAiAction(action as never, { setCutoff: (value) => { setCutoff(value); viewer()?.setCutoff(value); }, highlightHole: (id) => viewer()?.highlightHole(id), flyToHole: (id) => { const hole = holes.find((item) => String(item.id) === id); const collar = hole?.collar as { x: number; y: number; z: number } | undefined; if (collar) viewer()?.flyToPoint(collar.x, collar.y, collar.z); }, focusBench: (bench) => viewer()?.focusBench(bench), setLayerVisible: (id, visible) => viewer()?.setLayerVisible(id, visible) })}>{t(lang, "actionChip")}: {action.type}</button>)}</div><Button className="mt-3" onClick={() => setAiOpen(false)}>{t(lang, "close")}</Button></>)}
            {helpOpen && (<><h2 className="mb-3 text-sm font-medium">{t(lang, "shortcuts")}</h2><p className="text-xs">R · M · C · A · ⌘K</p><Button className="mt-3" onClick={() => setHelpOpen(false)}>{t(lang, "close")}</Button></>)}
          </div>
        </div>
      )}
    </div>
    </TooltipProvider>
  );
}
