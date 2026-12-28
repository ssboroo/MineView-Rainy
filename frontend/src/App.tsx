import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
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
import { convertArea, convertLength, convertMass, convertVolume, goldGrade, lengthUnit, massUnit } from "./units";
import { MineViewer, type PerfStats } from "./viewer/MineViewer";
import { fileToStored, storedToFile } from "./viewer/loaders/files";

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

export default function App() {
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
  const [serverReport, setServerReport] = useState<Record<string, unknown> | null>(null);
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
  const [needPasscode, setNeedPasscode] = useState(false);
  const [shareRoleActive, setShareRoleActive] = useState<ShareRole>("editor");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [perf, setPerf] = useState<PerfStats | null>(null);
  const [holes, setHoles] = useState<Array<Record<string, unknown>>>([]);
  const [selectedHole, setSelectedHole] = useState<Record<string, unknown> | null>(null);
  const [gis, setGis] = useState<{ features: Array<{ properties: { id: string; name: string; nameMn: string } }> } | null>(null);
  const [stageIdx, setStageIdx] = useState(4);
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
  const uploadedRef = useRef<File[]>([]);

  const readOnly = Boolean(shareId) && shareRoleActive === "viewer";
  const canComment = !shareId || shareRoleActive !== "viewer";
  const crs = CRS.find((item) => item.epsg === epsg) ?? CRS[0];
  const viewer = () => viewerRef.current;

  const bindViewer = useCallback((instance: MineViewer) => {
    instance.setEvents({
      onHover: setHover,
      onSelect: setSelection,
      onMeasure: setMeasure,
      onLayers: setLayers,
      onResources: setResources,
      onBounds: (b) => {
        setBounds(b);
        setClipping(instance.getClipping());
      },
      onPerf: setPerf,
      onAnnotateRequest: (position) => {
        if (!canComment) return;
        setPendingPin(position);
        setPinTitle(lang === "mn" ? "Тэмдэглэгээ" : "Note");
        setPinComment("");
      },
    });
  }, [canComment, lang]);

  useEffect(() => {
    persistLang(lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem("mineview.units", units);
  }, [units]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const instance = new MineViewer(canvas);
    viewerRef.current = instance;
    bindViewer(instance);
    instance.setReadOnly(readOnly);
    let cancelled = false;
    (async () => {
      try {
        if (shareId) {
          const res = await fetch(`/api/shares/${shareId}${passcode ? `?passcode=${encodeURIComponent(passcode)}` : ""}`);
          if (res.status === 401) {
            setNeedPasscode(true);
            return;
          }
          if (!res.ok) throw new Error("missing");
          const record = await res.json();
          if (cancelled) return;
          setShareRoleActive((record.role as ShareRole) || "viewer");
          if (record.lang) setLang(record.lang);
          await applyShare(instance, record.payload);
        } else {
          await instance.loadProject("openpit");
        }
        const gisData = await fetch("/api/v1/gis").then((r) => r.json());
        instance.addGisOverlays(gisData);
        setGis(gisData);
        const holeData = await fetch("/api/v1/drillholes").then((r) => r.json());
        setHoles(holeData.items ?? []);
        await refreshReport(0.3, "cu");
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
  }, [shareId, passcode]);

  useEffect(() => {
    if (viewerRef.current) bindViewer(viewerRef.current);
    viewerRef.current?.setReadOnly(readOnly);
  }, [bindViewer, readOnly]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStageIdx((idx) => {
        const next = (idx + 1) % STAGES.length;
        viewer()?.setTimelineStage(STAGES[next]);
        return next;
      });
    }, 1400);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).matches("input, textarea, select")) return;
      if (ev.key === "r" || ev.key === "R") viewer()?.cameraPreset("reset");
      if (ev.key === "m" || ev.key === "M") { setTool("measure"); viewer()?.setTool("measure"); }
      if (ev.key === "c" || ev.key === "C") { setSectionOn(true); setRightTab("section"); }
      if (ev.key === "a" || ev.key === "A") { setTool("annotate"); viewer()?.setTool("annotate"); }
      if (ev.key === "?") setHelpOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function applyShare(instance: MineViewer, payload: { projectId: ProjectId; displayMode: DisplayMode; cutoff: number; gradeField: GradeField; annotations: Annotation[]; uploadedFiles?: Array<{ name: string; mime: string; data: string }>; layers?: Array<Pick<LayerState, "id" | "visible" | "opacity" | "colorBy" | "pointSize">>; clipping: ClippingState; camera: { position: [number, number, number]; target: [number, number, number] } }) {
    setProjectId(payload.projectId);
    setDisplayMode(payload.displayMode);
    setCutoff(payload.cutoff);
    setGradeField(payload.gradeField);
    setAnnotations(payload.annotations ?? []);
    if (payload.projectId !== "custom") await instance.loadProject(payload.projectId);
    if (payload.uploadedFiles?.length) await instance.addFiles(payload.uploadedFiles.map(storedToFile));
    instance.setDisplayMode(payload.displayMode);
    instance.setGradeField(payload.gradeField);
    instance.setCutoff(payload.cutoff);
    instance.setClipping(payload.clipping);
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

  async function refreshReport(nextCutoff = cutoff, field: GradeField = gradeField) {
    const body = {
      cutoff: nextCutoff,
      gradeField: field === "lithology" ? "cu" : field,
      cuMin: field === "cu" ? nextCutoff : undefined,
      auMin: field === "au" ? nextCutoff : undefined,
      feMin: field === "fe" ? nextCutoff : undefined,
      lithology: lithology === "all" ? undefined : lithology,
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
    setProjectId(id);
    setAnnotations([]);
    uploadedRef.current = [];
    await instance.loadProject(id);
    const gisData = await fetch("/api/v1/gis").then((r) => r.json());
    instance.addGisOverlays(gisData);
    setLayers(instance.getLayers());
    setClipping(instance.getClipping());
  }

  async function ingestFiles(files: FileList | File[]) {
    const instance = viewer();
    if (!instance || readOnly) return;
    try {
      const list = Array.from(files);
      uploadedRef.current = [...uploadedRef.current, ...list];
      await instance.addFiles(list);
      setProjectId("custom");
      setLayers(instance.getLayers());
      setStatus(list.map((f) => f.name).join(", "));
    } catch (err) {
      setError(err instanceof Error ? err.message : "upload");
    }
  }

  async function loadSample(name: string) {
    const res = await fetch(`/samples/${name}`);
    const blob = await res.blob();
    await ingestFiles([new File([blob], name)]);
  }

  async function createShare() {
    const instance = viewer();
    if (!instance) return;
    const uploadedFiles = [];
    for (const file of uploadedRef.current) uploadedFiles.push(await fileToStored(file));
    const res = await fetch("/api/v1/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expires,
        role: shareRole,
        passcode: passcode || undefined,
        lang,
        viewOnly: shareRole === "viewer",
        payload: {
          projectId,
          camera: instance.getCameraState(),
          layers: instance.getLayers(),
          clipping,
          cutoff,
          gradeField,
          displayMode,
          annotations,
          uploadedFiles: uploadedFiles.length ? uploadedFiles : undefined,
        },
      }),
    });
    const data = await res.json();
    const url = `${window.location.origin}/share/${data.id}?lang=${lang}`;
    setShareUrl(url);
    setEmbed(`<iframe src="${url}" width="100%" height="640" title="MineView Cloud"></iframe>`);
  }

  async function askAi() {
    const res = await fetch("/api/v1/ai/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: aiText, lang }),
    });
    const data = await res.json();
    setAiLog((log) => [...log, data.answer]);
    if (data.action?.type === "setCutoff") {
      setCutoff(data.action.cutoff);
      viewer()?.setCutoff(data.action.cutoff);
      void refreshReport(data.action.cutoff, data.action.field);
    }
    if (data.action?.type === "compare") {
      setViewMode("compare");
      const diff = await fetch(`/api/v1/compare?left=${encodeURIComponent(data.action.left)}&right=${encodeURIComponent(data.action.right)}`).then((r) => r.json());
      setCompare(diff);
    }
  }

  async function exportReport(format: "csv" | "json") {
    const res = await fetch(`/api/v1/reports/resources/export?format=${format}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cutoff, gradeField: gradeField === "lithology" ? "cu" : gradeField }),
    });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mineview-report.${format}`;
    a.click();
  }

  const clipRange = useMemo(() => {
    if (!bounds) return { x: [0, 1], y: [0, 1], z: [0, 1] };
    return { x: [bounds.min.x, bounds.max.x], y: [bounds.min.y, bounds.max.y], z: [bounds.min.z, bounds.max.z] };
  }, [bounds]);

  const lengthLabel = lengthUnit(units);
  const massLabel = massUnit(units);

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <img src="/favicon.svg" alt="" />
          <div>
            <strong>{t(lang, "appName")}</strong>
            <span>{t(lang, "tagline")}</span>
          </div>
        </div>
        <select className="project-select" value={projectId} disabled={readOnly} onChange={(e) => void switchProject(e.target.value as ProjectId)}>
          <option value="openpit">{t(lang, "projectOpenPit")}</option>
          <option value="underground">{t(lang, "projectUg")}</option>
          <option value="exploration">{t(lang, "projectExpl")}</option>
          <option value="custom">{t(lang, "customScene")}</option>
        </select>
        <select value={epsg} onChange={(e) => setEpsg(Number(e.target.value))} title={t(lang, "crs")}>
          {CRS.map((item) => <option key={item.epsg} value={item.epsg}>{item.label}</option>)}
        </select>
        <div className="header-spacer" />
        <button className="btn" onClick={() => setUnits(units === "metric" ? "imperial" : "metric")}>
          {units === "metric" ? t(lang, "unitsMetric") : t(lang, "unitsImperial")}
        </button>
        {!readOnly && <button className="btn" onClick={() => setImportOpen(true)}>{t(lang, "upload")}</button>}
        <button className="btn" onClick={() => setApiOpen(true)}>{t(lang, "enterprise")}</button>
        <button className="btn" onClick={() => setAiOpen(true)}>{t(lang, "ai")}</button>
        <button className="btn" onClick={() => setHelpOpen(true)}>?</button>
        <button className="btn primary" onClick={() => setShareOpen(true)}>{t(lang, "share")}</button>
        <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">
          {LANGS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </header>

      <div className="modebar">
        {(["local", "globe", "pointcloud", "scientific", "compare"] as ViewMode[]).map((mode) => (
          <button key={mode} className={`tool-btn ${viewMode === mode ? "active" : ""}`} onClick={() => setViewMode(mode)}>
            {mode === "local" ? t(lang, "local3d") : mode === "globe" ? t(lang, "globe") : mode === "pointcloud" ? t(lang, "pointcloud") : mode === "scientific" ? t(lang, "scientific") : t(lang, "compare")}
          </button>
        ))}
      </div>

      <div className="workspace">
        <aside className={`side ${leftOpen ? "" : "collapsed"}`}>
          <div className="side-head">
            <span className="side-title">{t(lang, "layers")}</span>
            <button className="icon-btn" onClick={() => setLeftOpen((v) => !v)}>{leftOpen ? "⟨" : "⟩"}</button>
          </div>
          <div className="tabs">
            {["layers", "gis", "holes", "time"].map((tab) => (
              <button key={tab} className={leftTab === tab ? "active" : ""} onClick={() => setLeftTab(tab)}>
                {tab === "layers" ? t(lang, "layers") : tab === "gis" ? t(lang, "gis") : tab === "holes" ? t(lang, "drilling") : t(lang, "timeline")}
              </button>
            ))}
          </div>
          <div className="side-body">
            {leftTab === "layers" && layers.map((layer) => (
              <div className="layer-item" key={layer.id}>
                <div className="layer-row">
                  <h4>{layerName(lang, layer.nameMn, layer.nameEn)}</h4>
                  <input type="checkbox" checked={layer.visible} onChange={(e) => viewer()?.setLayerVisible(layer.id, e.target.checked)} />
                </div>
                <input type="range" min={0.05} max={1} step={0.01} value={layer.opacity} onChange={(e) => viewer()?.setLayerOpacity(layer.id, Number(e.target.value))} />
                <button className="btn" onClick={() => viewer()?.zoomToLayer(layer.id)}>{t(lang, "zoomLayer")}</button>
              </div>
            ))}
            {leftTab === "gis" && (gis?.features ?? []).map((feature) => (
              <div className="layer-item" key={feature.properties.id}>{lang === "mn" ? feature.properties.nameMn : feature.properties.name}</div>
            ))}
            {leftTab === "holes" && holes.map((hole) => (
              <button key={String(hole.id)} className="layer-item" onClick={() => setSelectedHole(hole)}>
                {String(hole.id)} · {fmt(Number(hole.depth), 0)} {lengthLabel}
              </button>
            ))}
            {leftTab === "time" && (
              <div className="section">
                <div className="row">
                  <button className="btn" onClick={() => setPlaying((v) => !v)}>{playing ? t(lang, "pause") : t(lang, "play")}</button>
                  <span className="mono">{STAGES[stageIdx]}</span>
                </div>
                <input type="range" min={0} max={4} value={stageIdx} onChange={(e) => {
                  const idx = Number(e.target.value);
                  setStageIdx(idx);
                  viewer()?.setTimelineStage(STAGES[idx]);
                }} />
              </div>
            )}
            {leftTab === "layers" && (
              <div className="section">
                <h3>{t(lang, "annotations")}</h3>
                {annotations.map((pin) => (
                  <div className="pin-item" key={pin.id}>
                    <div className="layer-row">
                      <strong>{pin.title}</strong>
                      <button className="btn" onClick={() => viewer()?.flyToAnnotation(pin.id)}>→</button>
                    </div>
                    <div className="muted">{pin.author} · {pin.status ?? "open"}</div>
                    <div className="muted">{pin.comment}</div>
                    {(pin.replies ?? []).map((reply) => <div key={reply.id} className="muted">↳ {reply.author}: {reply.text}</div>)}
                    {canComment && (
                      <button className="btn" onClick={() => {
                        const text = prompt("Reply") || "";
                        if (!text) return;
                        const next = annotations.map((item) => item.id === pin.id ? { ...item, replies: [...(item.replies ?? []), { id: crypto.randomUUID(), author, text, createdAt: new Date().toISOString() }] } : item);
                        setAnnotations(next);
                        viewer()?.setAnnotations(next);
                      }}>Reply</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        <div
          className="viewport-wrap"
          onDragOver={(e) => { e.preventDefault(); if (!readOnly) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) void ingestFiles(e.dataTransfer.files); }}
        >
          <canvas ref={canvasRef} style={{ display: viewMode === "local" || viewMode === "compare" ? "block" : "none" }} />
          <Suspense fallback={<div className="measure-card">{t(lang, "loading")}</div>}>
            {viewMode === "globe" && <CesiumView epsgLon={crs.lon} epsgLat={crs.lat} />}
            {viewMode === "scientific" && <VtkView gradeField={gradeField} />}
            {viewMode === "pointcloud" && <PointCloudView colorMode={pcColor} budget={budget} onStats={(raw, compressed) => viewer()?.setStreamStats(raw, compressed)} />}
          </Suspense>
          {viewMode === "compare" && (
            <div className="compare-bar">
              <select value={compareLeft} onChange={(e) => setCompareLeft(e.target.value)}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
              <select value={compareRight} onChange={(e) => setCompareRight(e.target.value)}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
              <button className="btn" onClick={async () => {
                const diff = await fetch(`/api/v1/compare?left=${encodeURIComponent(compareLeft)}&right=${encodeURIComponent(compareRight)}`).then((r) => r.json());
                setCompare(diff);
                viewer()?.setTimelineStage(compareRight);
              }}>{t(lang, "compare")}</button>
              {compare && <span className="mono">Δ {fmt(convertMass(Number(compare.deltaTonnage || 0), units), 0)} {massLabel}</span>}
            </div>
          )}
          {shareId && <div className="viewer-badge">{t(lang, "viewerMode")} · {shareRoleActive}</div>}
          {(viewMode === "local" || viewMode === "compare") && <div className="toolbar">
            <button className="tool-btn" onClick={() => viewer()?.cameraPreset("plan")}>{t(lang, "plan")}</button>
            <button className="tool-btn" onClick={() => viewer()?.cameraPreset("north")}>{t(lang, "north")}</button>
            <button className="tool-btn" onClick={() => viewer()?.cameraPreset("east")}>{t(lang, "east")}</button>
            <button className="tool-btn" onClick={() => viewer()?.cameraPreset("iso")}>{t(lang, "isometric")}</button>
            <button className="tool-btn" onClick={() => viewer()?.cameraPreset("reset")}>{t(lang, "reset")}</button>
            {(["solid", "wireframe", "xray", "elevation", "grade"] as DisplayMode[]).map((mode) => (
              <button key={mode} className={`tool-btn ${displayMode === mode ? "active" : ""}`} onClick={() => { setDisplayMode(mode); viewer()?.setDisplayMode(mode); }}>
                {mode === "solid" ? t(lang, "solid") : mode === "wireframe" ? t(lang, "wireframe") : mode === "xray" ? t(lang, "xray") : mode === "elevation" ? t(lang, "colorElevation") : t(lang, "colorGrade")}
              </button>
            ))}
            {!readOnly && (
              <>
                <button className={`tool-btn ${tool === "orbit" ? "active" : ""}`} onClick={() => { setTool("orbit"); viewer()?.setTool("orbit"); }}>{t(lang, "orbit")}</button>
                <button className={`tool-btn ${tool === "measure" ? "active" : ""}`} onClick={() => { setTool("measure"); viewer()?.setTool("measure"); }}>{t(lang, "measurement")}</button>
                <button className={`tool-btn ${tool === "annotate" ? "active" : ""}`} onClick={() => { setTool("annotate"); viewer()?.setTool("annotate"); }}>{t(lang, "annotations")}</button>
              </>
            )}
          </div>}
          <div className="gizmo"><svg viewBox="0 0 72 72" width="72" height="72"><circle cx="36" cy="36" r="28" fill="none" stroke="#334155" /><polygon points="36,10 42,36 36,32 30,36" fill="#f87171" /><text x="36" y="18" textAnchor="middle" fill="#fecaca" fontSize="10">N</text></svg></div>
          <div className="readout mono">
            {hover ? (
              <>
                <div>{t(lang, "easting")}: {fmt(convertLength(hover.easting, units))} {lengthLabel}</div>
                <div>{t(lang, "northing")}: {fmt(convertLength(hover.northing, units))} {lengthLabel}</div>
                <div>{t(lang, "elevation")}: {fmt(convertLength(hover.elevation, units))} {lengthLabel}</div>
              </>
            ) : <div className="muted">{t(lang, "hoverEmpty")}</div>}
          </div>
          {perf && (
            <div className="perf-hud mono">
              FPS {perf.fps.toFixed(0)} · LOD {perf.lod} · vis {perf.visibleNodes} · cull {perf.culledNodes} · inst {perf.instances}
              <br />Arrow {perf.compressedBytes} / {perf.rawBytes} B
            </div>
          )}
          {dragOver && <div className="drop-overlay"><div className="drop-card"><h2>{t(lang, "dropFiles")}</h2></div></div>}
          {!ready && !error && !needPasscode && <div className="measure-card">{t(lang, "loading")}</div>}
        </div>

        <aside className={`side right ${rightOpen ? "" : "collapsed"}`}>
          <div className="side-head">
            <button className="icon-btn" onClick={() => setRightOpen((v) => !v)}>{rightOpen ? "⟩" : "⟨"}</button>
            <span className="side-title">{t(lang, "inspector")}</span>
          </div>
          <div className="tabs">
            {["inspect", "grade", "section", "measure", "report"].map((tab) => (
              <button key={tab} className={rightTab === tab ? "active" : ""} onClick={() => setRightTab(tab)}>
                {tab === "inspect" ? t(lang, "inspector") : tab === "grade" ? t(lang, "cutoff") : tab === "section" ? t(lang, "clipping") : tab === "measure" ? t(lang, "measurement") : t(lang, "report")}
              </button>
            ))}
          </div>
          <div className="side-body">
            {status && <div className="status-line">{status}</div>}
            {error && <div className="error">{error}</div>}
            {rightTab === "inspect" && (
              <div className="section">
                {selection ? (
                  <div className="stat">
                    <strong>{selection.title}</strong>
                    {selection.details.map((d) => <div className="row mono" key={d.label}><span className="muted">{d.label}</span><span>{d.value}</span></div>)}
                  </div>
                ) : <div className="muted">{t(lang, "noSelection")}</div>}
                {selectedHole && (
                  <div className="stat">
                    <strong>{String(selectedHole.id)}</strong>
                    <div className="mono">depth {fmt(Number(selectedHole.depth), 1)} · az {String(selectedHole.azimuth)} · dip {String(selectedHole.dip)}</div>
                    <div className="muted">avg Cu {fmt(Number(selectedHole.avgCu), 3)}</div>
                  </div>
                )}
              </div>
            )}
            {rightTab === "grade" && (
              <div className="section">
                <div className="row">
                  {(["cu", "au", "fe", "lithology"] as GradeField[]).map((field) => (
                    <button key={field} className={`btn ${gradeField === field ? "primary" : ""}`} onClick={() => { setGradeField(field); viewer()?.setGradeField(field); void refreshReport(cutoff, field); }}>{field.toUpperCase()}</button>
                  ))}
                </div>
                <label className="field">{t(lang, "cutoff")}: {cutoff.toFixed(2)}</label>
                <input type="range" min={gradeField === "fe" ? 5 : 0.05} max={gradeField === "fe" ? 35 : gradeField === "au" ? 2.4 : 1.4} step={0.01} value={cutoff} disabled={readOnly} onChange={(e) => {
                  const v = Number(e.target.value);
                  setCutoff(v);
                  viewer()?.setCutoff(v);
                  void refreshReport(v, gradeField);
                }} />
                <label className="field">{t(lang, "lithology")}</label>
                <select className="full" value={lithology} onChange={(e) => { setLithology(e.target.value); viewer()?.setLithology(e.target.value); void refreshReport(); }}>
                  <option value="all">all</option>
                  <option value="ORE">ORE</option>
                  <option value="WST">WST</option>
                </select>
                {serverReport && (
                  <div className="stat mono">
                    <div>blocks {String(serverReport.blockCount)}</div>
                    <div>{fmt(convertMass(Number(serverReport.tonnage || 0), units), 0)} {massLabel}</div>
                    <div>Cu {fmt(Number(serverReport.averageCu || 0), 3)}% · Au {fmt(goldGrade(Number(serverReport.averageAu || 0), units).value, 3)} {goldGrade(0, units).unit} · Fe {fmt(Number(serverReport.averageFe || 0), 2)}%</div>
                  </div>
                )}
                {resources && <div className="muted">viewport {resources.visibleBlocks}/{resources.blockCount}</div>}
              </div>
            )}
            {rightTab === "section" && (
              <div className="section">
                {(["x", "y", "z"] as const).map((axis) => (
                  <div key={axis}>
                    <label className="field"><input type="checkbox" checked={clipping[`${axis}Enabled`]} disabled={readOnly} onChange={(e) => { const next = { ...clipping, [`${axis}Enabled`]: e.target.checked }; setClipping(next); viewer()?.setClipping(next); }} /> {axis.toUpperCase()}</label>
                    <input type="range" min={clipRange[axis][0]} max={clipRange[axis][1]} value={clipping[axis]} disabled={!clipping[`${axis}Enabled`]} onChange={(e) => { const next = { ...clipping, [axis]: Number(e.target.value) }; setClipping(next); viewer()?.setClipping(next); }} />
                  </div>
                ))}
                <label className="field">Azimuth {azimuth}°</label>
                <input type="range" min={0} max={360} value={azimuth} onChange={(e) => setAzimuth(Number(e.target.value))} />
                <label className="field">Dip {dip}°</label>
                <input type="range" min={-90} max={90} value={dip} onChange={(e) => setDip(Number(e.target.value))} />
                <label className="field"><input type="checkbox" checked={sectionOn} onChange={(e) => { setSectionOn(e.target.checked); viewer()?.setArbitrarySection(azimuth, dip, clipping.x, e.target.checked); }} /> arbitrary section</label>
                <div className="section-preview mono">2D slice · az {azimuth}° · dip {dip}°</div>
              </div>
            )}
            {rightTab === "measure" && (
              <div className="section">
                <div className="row">
                  {(["distance", "area", "volume"] as MeasureMode[]).map((mode) => (
                    <button key={mode} className={`btn ${measureMode === mode ? "primary" : ""}`} onClick={() => { setMeasureMode(mode); viewer()?.setMeasureMode(mode); setTool("measure"); viewer()?.setTool("measure"); }}>{t(lang, mode)}</button>
                  ))}
                </div>
                {measure && (
                  <div className="stat mono">
                    {measure.distance3d != null && <div>{fmt(convertLength(measure.distance3d, units))} {lengthLabel}</div>}
                    {measure.areaM2 != null && <div>{fmt(convertArea(measure.areaM2, units))} {units === "imperial" ? "ft²" : "m²"}</div>}
                    {measure.volumeM3 != null && <div>{fmt(convertVolume(measure.volumeM3, units))} {units === "imperial" ? "ft³" : "m³"}</div>}
                    {measure.tonnage != null && <div>{fmt(convertMass(measure.tonnage, units), 0)} {massLabel}</div>}
                  </div>
                )}
              </div>
            )}
            {rightTab === "report" && serverReport && (
              <div className="section">
                <div className="stat mono">
                  <div>volume {fmt(convertVolume(Number(serverReport.volume || 0), units), 0)}</div>
                  <div>tonnage {fmt(convertMass(Number(serverReport.tonnage || 0), units), 0)} {massLabel}</div>
                  <div>contained Cu {fmt(Number(serverReport.containedCuT || 0), 1)} t</div>
                </div>
                <button className="btn" onClick={() => void exportReport("csv")}>{t(lang, "exportCsv")}</button>
                <button className="btn" onClick={() => void exportReport("json")}>{t(lang, "exportJson")}</button>
                <div className="curve">
                  {Array.isArray(serverReport.gradeTonnage) && (serverReport.gradeTonnage as Array<{ cutoff: number; tonnage: number }>).map((row) => (
                    <div key={row.cutoff} className="curve-row"><span>{row.cutoff.toFixed(2)}</span><span style={{ width: `${Math.min(100, row.tonnage / 2000)}%` }} /></div>
                  ))}
                </div>
              </div>
            )}
            {viewMode === "pointcloud" && (
              <div className="section">
                <h3>{t(lang, "drone")}</h3>
                <select value={pcColor} onChange={(e) => setPcColor(e.target.value as typeof pcColor)}>
                  <option value="elevation">elevation</option>
                  <option value="rgb">RGB</option>
                  <option value="intensity">intensity</option>
                </select>
                <input type="range" min={1000} max={12000} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
              </div>
            )}
          </div>
        </aside>
      </div>

      <input ref={fileRef} className="hidden-input" type="file" multiple accept=".glb,.gltf,.obj,.stl,.ply,.dxf,.csv,.dat,.str,.dtm,.json,.geojson,.omf" onChange={(e) => { if (e.target.files) void ingestFiles(e.target.files); e.target.value = ""; }} />

      {needPasscode && (
        <div className="modal-backdrop"><div className="modal">
          <h2>{t(lang, "passcode")}</h2>
          <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
          <button className="btn primary" onClick={() => setNeedPasscode(false)}>{t(lang, "save")}</button>
        </div></div>
      )}

      {pendingPin && (
        <div className="modal-backdrop"><div className="modal">
          <h2>{t(lang, "annotations")}</h2>
          <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} />
          <input type="text" value={pinTitle} onChange={(e) => setPinTitle(e.target.value)} />
          <textarea rows={3} value={pinComment} onChange={(e) => setPinComment(e.target.value)} />
          <div className="modal-actions">
            <button className="btn" onClick={() => setPendingPin(null)}>{t(lang, "cancel")}</button>
            <button className="btn primary" onClick={() => {
              const pin: Annotation = { id: crypto.randomUUID(), title: pinTitle || "Pin", comment: pinComment, position: pendingPin, author, status: "open", createdAt: new Date().toISOString(), replies: [] };
              const next = [...annotations, pin];
              setAnnotations(next);
              viewer()?.setAnnotations(next);
              setPendingPin(null);
            }}>{t(lang, "save")}</button>
          </div>
        </div></div>
      )}

      {importOpen && (
        <div className="modal-backdrop"><div className="modal wide">
          <h2>{t(lang, "sourceSoftware")}</h2>
          <div className="software-grid">
            {SOFTWARE.map((item) => (
              <div key={item.id} className="software-card">
                <strong>{item.name}</strong>
                <div className="muted">{item.formats}</div>
                <div className="sample-list">{item.samples.map((name) => <button key={name} onClick={() => { void loadSample(name); setImportOpen(false); }}>{name}</button>)}</div>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <button className="btn" onClick={() => fileRef.current?.click()}>{t(lang, "upload")}</button>
            <button className="btn" onClick={() => setImportOpen(false)}>{t(lang, "close")}</button>
          </div>
        </div></div>
      )}

      {shareOpen && (
        <div className="modal-backdrop"><div className="modal">
          <h2>{t(lang, "share")}</h2>
          <label className="field">{t(lang, "expiry")}</label>
          <select value={expires} onChange={(e) => setExpires(e.target.value)}>
            <option value="24h">24h</option><option value="7d">7d</option><option value="30d">30d</option><option value="never">{t(lang, "never")}</option>
          </select>
          <label className="field">{t(lang, "role")}</label>
          <select value={shareRole} onChange={(e) => setShareRole(e.target.value as ShareRole)}>
            <option value="viewer">Viewer</option><option value="commenter">Commenter</option><option value="editor">Editor</option>
          </select>
          <label className="field">{t(lang, "passcode")}</label>
          <input type="text" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
          {!shareId && <button className="btn primary" onClick={() => void createShare()}>{t(lang, "createShare")}</button>}
          {shareUrl && (
            <>
              <input type="text" readOnly value={shareUrl} />
              <textarea readOnly rows={2} value={embed} />
              <button className="btn" onClick={() => void navigator.clipboard.writeText(shareUrl)}>{t(lang, "copyLink")}</button>
              <button className="btn" onClick={() => void navigator.clipboard.writeText(embed)}>{t(lang, "embed")}</button>
            </>
          )}
          <div className="modal-actions">
            <button className="btn" onClick={() => { const url = viewer()?.snapshot(); if (!url) return; const a = document.createElement("a"); a.href = url; a.download = "mineview.png"; a.click(); }}>{t(lang, "snapshot")}</button>
            <button className="btn" onClick={() => setShareOpen(false)}>{t(lang, "close")}</button>
          </div>
        </div></div>
      )}

      {apiOpen && (
        <div className="modal-backdrop"><div className="modal wide">
          <h2>{t(lang, "enterprise")}</h2>
          <button className="btn primary" onClick={async () => {
            const data = await fetch("/api/v1/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "ui" }) }).then((r) => r.json());
            setApiKey(data.key);
            const log = await fetch("/api/v1/audit", { headers: { Authorization: `Bearer ${data.key}` } }).then((r) => r.json());
            setAudit(log.items ?? []);
          }}>{t(lang, "generateKey")}</button>
          {apiKey && <input readOnly value={apiKey} />}
          <pre className="code">{`curl -H "Authorization: Bearer ${apiKey || "mv_..."}" http://127.0.0.1:8000/api/v1/projects`}</pre>
          <pre className="code">{`import requests\nrequests.get("http://127.0.0.1:8000/api/v1/health")`}</pre>
          <h3>{t(lang, "audit")}</h3>
          <div className="audit-list">{audit.slice(0, 8).map((item) => <div key={String(item.id)} className="muted">{String(item.createdAt)} · {String(item.action)}</div>)}</div>
          <button className="btn" onClick={() => setApiOpen(false)}>{t(lang, "close")}</button>
        </div></div>
      )}

      {aiOpen && (
        <div className="drawer">
          <h2>{t(lang, "ai")}</h2>
          <textarea rows={3} value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder={t(lang, "askAi")} />
          <button className="btn primary" onClick={() => void askAi()}>{t(lang, "send")}</button>
          {aiLog.map((line, i) => <p key={i}>{line}</p>)}
          <button className="btn" onClick={() => setAiOpen(false)}>{t(lang, "close")}</button>
        </div>
      )}

      {helpOpen && (
        <div className="modal-backdrop"><div className="modal">
          <h2>{t(lang, "shortcuts")}</h2>
          <p>R — reset · M — measure · C — section · A — annotate · ? — help</p>
          <button className="btn" onClick={() => setHelpOpen(false)}>{t(lang, "close")}</button>
        </div></div>
      )}
    </div>
  );
}
