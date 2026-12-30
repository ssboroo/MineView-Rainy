import {sectionPlanes} from "./geometry";
import {blockSource, type BlockSource} from "./importedBlocks";
import { OrthographicCamera, PCFShadowMap, SRGBColorSpace } from "three";
import {
  AmbientLight,
  AxesHelper,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  DoubleSide,
  Frustum,
  GridHelper,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Plane,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  MOUSE,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  Annotation,
  Bounds3,
  CameraState,
  ClippingState,
  ColorBy,
  DisplayMode,
  GradeField,
  HoverReadout,
  LayerState,
  MeasurementResult,
  ProjectId,
  ResourceSummary,
  SelectionInfo,
  ToolMode,
  Vec3,
} from "../types";
import { rampColor } from "./colors";
import { boundsCenter, boundsSize, dist3, distXY, emptyBounds, expandBounds, slopeDeg } from "./math";
import { applyBlockCutoff, createOpenPitScene, recolorBlocks, type BlockRecord } from "./projects/openPit";
import { createUndergroundScene } from "./projects/underground";
import { createExplorationScene } from "./projects/exploration";
import { loadBatch } from "./loaders/files";
import { accelerateObject, installBvh } from "./bvh";
import { OctreeTileLoader, type OctreeTelemetry } from "./octree/loader";

export interface ViewerEvents {
  onHover?: (info: HoverReadout | null) => void;
  onSelect?: (info: SelectionInfo | null) => void;
  onMeasure?: (info: MeasurementResult | null) => void;
  onAnnotateRequest?: (position: Vec3) => void;
  onLayers?: (layers: LayerState[]) => void;
  onImports?: (sources:BlockSource[])=>void;
  onResources?: (summary: ResourceSummary | null) => void;
  onBounds?: (bounds: Bounds3) => void;
  onPerf?: (stats: PerfStats) => void;
}

export interface PerfStats {
  fps: number;
  visibleNodes: number;
  culledNodes: number;
  lod: string;
  streamedBytes: number;
  rawBytes: number;
  compressedBytes: number;
  instances: number;
  bvhMeshes: number;
  raycastMs: number;
  bvhEnabled: boolean;
  drawCalls: number;
  triangles: number;
  octreeTiles: number;
  octreeMemoryMb: number;
}

interface LayerRecord extends LayerState {
  objects: Object3D[];
}

function makeLabelSprite(text: string, color = "#f8fafc"): Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(8,13,24,0.82)";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = "#d4a054";
  ctx.strokeRect(1, 1, 254, 62);
  ctx.fillStyle = color;
  ctx.font = "28px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.slice(0, 18), 128, 34);
  const tex = new CanvasTexture(canvas);
  const sprite = new Sprite(new SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(28, 7, 1);
  sprite.userData.skipPick = true;
  return sprite;
}

export class MineViewer {
  split = false;
  bearing = 35;
  private ceiling = Infinity;
  private readonly sun = new DirectionalLight(0xfff4e0, 1.85);
  private readonly observer = new ResizeObserver(() => this.resize());
  private readonly ortho = new OrthographicCamera();
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly root = new Group();
  private readonly overlay = new Group();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly canvas: HTMLCanvasElement;
  private events: ViewerEvents;
  private imports: BlockSource[] = [];
  private layers: LayerRecord[] = [];
  private projectId: ProjectId = "openpit";
  private displayMode: DisplayMode = "solid";
  private tool: ToolMode = "orbit";
  private clipping: ClippingState = {
    xEnabled: false,
    yEnabled: false,
    zEnabled: false,
    x: 0,
    y: 0,
    z: 0,
  };
  private clipPlanes = [
    new Plane(new Vector3(-1, 0, 0), 0),
    new Plane(new Vector3(0, -1, 0), 0),
    new Plane(new Vector3(0, 0, -1), 0),
    new Plane(new Vector3(1, 0, 0), 0),
    new Plane(new Vector3(0, 1, 0), 0),
    new Plane(new Vector3(0, 0, 1), 0),
  ];
  private octree: OctreeTileLoader | null = null;
  private octreeTelemetry: OctreeTelemetry | null = null;
  private octreeTick = 0;
  private bounds: Bounds3 = emptyBounds();
  private blocks: BlockRecord[] = [];
  private blockMesh: InstancedMesh | null = null;
  private cutoff = 0.3;
  private gradeField: GradeField = "cu";
  private lithology = "all";
  private measureMode: "distance" | "area" | "volume" = "distance";
  private gisGroup = new Group();
  private compareGroup = new Group();
  private frames = 0;
  private lastFps = performance.now();
  private fps = 0;
  private streamedBytes = 0;
  private rawBytes = 0;
  private compressedBytes = 0;
  private visibleNodes = 0;
  private culledNodes = 0;
  private currentLod = "full";
  private bvhMeshes = 0;
  private raycastMs = 0;
  private measurePts: Vector3[] = [];
  private annotations: Annotation[] = [];
  private anim = 0;
  private disposed = false;
  private fly: { fromPos: Vector3; toPos: Vector3; fromTgt: Vector3; toTgt: Vector3; t: number } | null = null;
  private defaultCamera: CameraState | null = null;
  private readOnly = false;

  constructor(canvas: HTMLCanvasElement, events: ViewerEvents = {}) {
    installBvh();
    this.canvas = canvas;
    this.events = events;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.scene.background = this.makeBackdrop("dark");
    this.camera = new PerspectiveCamera(50, 1, 0.5, 200000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.scene.add(new HemisphereLight(0xdbeafe, 0x1e293b, 0.72));
    this.scene.add(new AmbientLight(0xffffff, 0.22));
    const sun = this.sun;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = PCFShadowMap;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.8;
    this.scene.add(sun.target);
    if (canvas.parentElement) this.observer.observe(canvas.parentElement);
    sun.position.set(0.55, -0.85, 1.15);
    this.scene.add(sun);
    const fill = new DirectionalLight(0x9ecbff, 0.42);
    fill.position.set(-0.7, 0.45, 0.35);
    this.scene.add(fill);
    const rim = new DirectionalLight(0xfde68a, 0.28);
    rim.position.set(-0.2, 0.9, 0.55);
    this.scene.add(rim);
    this.scene.add(this.root, this.overlay, this.gisGroup, this.compareGroup);
    this.octree = new OctreeTileLoader("openpit-blocks");this.octree.group.visible=false;
    this.scene.add(this.octree.group);
    this.bind();
    this.resize();
    this.loop();
  }

  setEvents(events: ViewerEvents): void {
    this.events = events;
  }

  setReadOnly(value: boolean): void {
    this.readOnly = value;
  }

  setTheme(theme: "dark" | "light"): void {
    const previous = this.scene.background;
    this.scene.background = this.makeBackdrop(theme);
    if (previous instanceof CanvasTexture) previous.dispose();
  }

  private makeBackdrop(theme: "dark" | "light"): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const gradient = ctx.createRadialGradient(256, 170, 30, 256, 256, 380);
      if (theme === "light") {
        gradient.addColorStop(0, "#ffffff");
        gradient.addColorStop(1, "#f6f5f3");
      } else {
        gradient.addColorStop(0, "#27282c");
        gradient.addColorStop(1, "#101115");
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 512);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.anim);
    this.disposeObject(this.root);
    this.disposeObject(this.overlay);
    this.disposeObject(this.gisGroup);
    this.disposeObject(this.compareGroup);
    if (this.scene.background instanceof CanvasTexture) this.scene.background.dispose();
    this.controls.dispose();
    this.observer.disconnect();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    window.removeEventListener("resize", this.resize);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
  }

  private disposeObject(root: Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as Mesh;
      const geometry = mesh.geometry;
      if (geometry) {
        geometry.disposeBoundsTree?.();
        geometry.dispose();
      }
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    });
    root.clear();
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    cancelAnimationFrame(this.anim);
  };

  private onContextRestored = (): void => {
    if (!this.disposed) this.loop();
  };

  resize = (): void => {
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth ?? this.canvas.clientWidth;
    const h = parent?.clientHeight ?? this.canvas.clientHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  async loadProject(id: ProjectId): Promise<void> {
    this.clearScene();
    this.projectId = id;
    if(this.octree) this.octree.group.visible = id==="openpit";
    this.ceiling = Infinity;
    this.sun.castShadow = id === "openpit";
    if (id === "openpit") {
      const pit = createOpenPitScene();
      this.root.add(pit.group);
      this.blocks = pit.blocks;
      this.blockMesh = pit.blockMesh;
      this.registerLayer("surface", "Ил уурхайн гадаргуу", "Pit surface", "surface", [pit.surface], false, false);
      this.registerLayer("blocks", "Блок загвар", "Block model", "blocks", [pit.blockMesh], true, false);
      this.registerLayer("drillholes", "Өрөмдлөг", "Drillholes", "drillholes", [pit.group.getObjectByName("drillholes")!], true, true);
      this.cutoff = 0.3;
      this.applyCutoff();
    } else if (id === "underground") {
      const ug = createUndergroundScene();
      this.root.add(ug);
      const collect = (layerId: string) => {
        const objs: Object3D[] = [];
        ug.traverse((o) => {
          if (o.userData.layerId === layerId) objs.push(o);
        });
        return objs;
      };
      this.registerLayer("decline", "Налуу ам", "Decline ramp", "mesh", collect("decline"), false, false);
      this.registerLayer("drifts", "Хэвтээ малталт", "Level drifts", "mesh", collect("drifts"), false, false);
      this.registerLayer("stopes", "Камер", "Stopes", "mesh", collect("stopes"), false, false);
      this.registerLayer("vent", "Агааржуулалтын босоо ам", "Ventilation shafts", "mesh", collect("vent"), false, false);
      this.registerLayer("orebody", "Хүдрийн биет", "Orebody wireframe", "mesh", collect("orebody"), false, false);
    } else if (id === "exploration") {
      const expl = createExplorationScene();
      this.root.add(expl.group);
      const collect = (layerId: string) => {
        const objs: Object3D[] = [];
        expl.group.traverse((o) => {
          if (o.userData.layerId === layerId) objs.push(o);
        });
        return objs;
      };
      this.registerLayer("collars", "Өрмийн ам", "Collars", "drillholes", collect("collars"), false, false);
      this.registerLayer("traces", "Өрмийн мөр", "Traces", "lines", collect("traces"), false, false);
      this.registerLayer("assays", "Шинжилгээ / литологи", "Assays / lithology", "drillholes", collect("assays"), true, true);
      this.registerLayer("orebody", "Хүдрийн биет", "Orebody shell", "mesh", collect("orebody"), false, false);
    }
    this.addHelpers();
    this.computeBounds();
    this.fitCamera("iso");
    this.applyDisplayMode();
    this.applyClipping();
    this.bvhMeshes = accelerateObject(this.root);
    this.emitLayers();
    this.events.onBounds?.(this.bounds);
  }

  importedSources(): readonly BlockSource[] {return this.imports;}

  async addFiles(files: File[],savedId?:string,shared=false,epsg=32648): Promise<void> {
    // Parse the entire batch before removing the previous demo scene.
    const batch=await loadBatch(files,savedId,shared,epsg);
    if (this.projectId !== "custom") {
      this.clearScene();
      this.projectId="custom";
      this.sun.castShadow=false;
      if (this.octree) this.octree.group.visible=false;
      this.gisGroup.clear();
      this.compareGroup.clear();
      this.fly=null;
      this.clipping.xEnabled=this.clipping.yEnabled=this.clipping.zEnabled=false;
    }
    for (const {file,loaded} of batch) {
      if (loaded.group.userData.geojson) {
        this.addGisOverlays(loaded.group.userData.geojson);
        continue;
      }
      this.root.add(loaded.group);
      const objs: Object3D[] = [];
      loaded.group.traverse((o) => {
        if ((o as Mesh).isMesh || (o as Points).isPoints || (o as Line).isLine || o.type === "LineSegments") objs.push(o);
      });
      const id = `upload-${this.layers.length}-${file.name}`;
      loaded.group.traverse((o) => {
        o.userData.layerId = id;
      });
      const mesh = objs.find(o=>o instanceof InstancedMesh && o.userData.records);
      if (mesh instanceof InstancedMesh) {
        const source=blockSource(id,file.name,mesh);
        this.imports.push(source);
      }
      this.registerLayer(id,file.name,file.name,loaded.group.userData.drill?"drillholes":mesh?"blocks":"mesh",objs.length?objs:[loaded.group],true,!!mesh);
    }
    this.computeBounds();
    this.fitCamera("iso");
    this.applyDisplayMode();
    this.applyClipping();
    this.bvhMeshes = accelerateObject(this.root);
    this.emitLayers();
    this.events.onImports?.([...this.imports]);
    this.events.onBounds?.(this.bounds);
  }

  setLayerVisible(id: string, visible: boolean): void {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    this.renderer.shadowMap.needsUpdate = true;
    layer.visible = visible;
    layer.objects.forEach((o) => {
      o.visible = visible;
    });
    this.emitLayers();
  }

  setLayerOpacity(id: string, opacity: number): void {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    layer.opacity = opacity;
    this.forEachMaterial(layer, (mat) => {
      mat.transparent = opacity < 0.999 || this.displayMode === "xray";
      mat.opacity = this.displayMode === "xray" ? Math.min(opacity, 0.28) : opacity;
      mat.depthWrite = opacity > 0.95 && this.displayMode !== "xray";
      mat.needsUpdate = true;
    });
    this.emitLayers();
  }

  setLayerColorBy(id: string, colorBy: ColorBy): void {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    layer.colorBy = colorBy;
    this.applyLayerColor(layer);
    this.emitLayers();
  }

  setLayerPointSize(id: string, size: number): void {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    layer.pointSize = size;
    layer.objects.forEach((o) => {
      const pts = o as Points;
      if (pts.isPoints) {
        (pts.material as PointsMaterial).size = size;
      }
    });
    this.emitLayers();
  }

  zoomToLayer(id: string): void {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    const box = new Box3();
    layer.objects.forEach((o) => box.expandByObject(o));
    if (box.isEmpty()) return;
    const center = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3()).length();
    this.flyTo(center.clone().add(new Vector3(size * 0.6, -size * 0.7, size * 0.45)), center);
  }

  setDisplayMode(mode: DisplayMode): void {
    this.displayMode = mode;
    this.applyDisplayMode();
  }

  setTool(tool: ToolMode): void {
    this.tool = tool;
    this.controls.enabled = tool === "orbit" || this.readOnly;
    if (tool !== "measure") this.clearMeasurement(false);
  }

  setCutoff(cutoff: number): void {
    this.cutoff = cutoff;
    this.applyCutoff();
  }

  setGradeField(field: GradeField): void {
    this.gradeField = field;
    if (this.blockMesh) recolorBlocks(this.blockMesh, this.blocks, field);
    this.applyCutoff();
  }

  setLithology(value: string): void {
    this.lithology = value;
    this.applyCutoff();
  }

  setMeasureMode(mode: "distance" | "area" | "volume"): void {
    this.measureMode = mode;
    this.clearMeasurement();
  }

  private oblique:Plane[]=[];
  private sectionDip=0;
  private sectionOffset=0;
  setArbitrarySection(az:number,dip:number,offset:number,enabled:boolean){
    const c=boundsCenter(this.bounds);
    this.sectionDip=dip;
    this.sectionOffset=enabled?offset:0;
    this.oblique=enabled?sectionPlanes(new Vector3(c.x,c.y,c.z),az,dip,offset,boundsSize(this.bounds)*0.08):[];
    this.applyClipping();
  }

  volumeMeshes(){
    return this.layers.filter(l=>l.kind==="mesh"||l.kind==="surface").flatMap(layer=>
      layer.objects.flatMap((mesh,i)=>mesh instanceof Mesh && (!(mesh instanceof InstancedMesh)||mesh.userData.gridVolume!=null)
        ? [{mesh,name:layer.nameEn+" · "+(mesh.name||i+1)}] : []));
  }

  setTimelineStage(stage: string): void {
    if (!this.blockMesh) return;
    const order = ["2024 Q1", "2024 Q3", "2025 Q1", "2025 Q4", "2026 Q2"];
    const idx = Math.max(0, order.indexOf(stage));
    this.ceiling = idx === 0 ? Infinity : 1230 - idx * 40;
    this.applyCutoff();
  }

  setCompareStages(enabled: boolean): void {
    this.compareGroup.clear();
    if (!enabled || !this.blocks.length) return;
    const geo = this.blockMesh?.geometry;
    if (!geo) return;
  }

  addGisOverlays(geojson: { features: Array<{ properties: { id: string; kind: string }; geometry: { type: string; coordinates: unknown } }> }): void {
    this.gisGroup.clear();
    const toLocal = (lon: number, lat: number, z = 1288) => {
      const x = 452000 + (lon - 106.8522) * 111320 * Math.cos((43.0078 * Math.PI) / 180);
      const y = 5312000 + (lat - 43.0078) * 110540;
      return new Vector3(x, y, z);
    };
    for (const feature of geojson.features) {
      const kind = feature.properties.kind;
      if (feature.geometry.type === "LineString") {
        const pts = (feature.geometry.coordinates as number[][]).map((c) => toLocal(c[0], c[1], 1292));
        const line = new Line(new BufferGeometry().setFromPoints(pts), new LineBasicMaterial({ color: kind === "line" ? "#f97316" : "#38bdf8" }));
        line.userData.layerId = `gis-${feature.properties.id}`;
        this.gisGroup.add(line);
      } else if (feature.geometry.type === "Polygon") {
        const ring = (feature.geometry.coordinates as number[][][])[0].map((c) => toLocal(c[0], c[1], 1286));
        const line = new Line(new BufferGeometry().setFromPoints(ring), new LineBasicMaterial({ color: "#22c55e" }));
        line.userData.layerId = `gis-${feature.properties.id}`;
        this.gisGroup.add(line);
      }
    }
  }

  showMapLayers(show:boolean):void { this.gisGroup.visible = show; }

  setStreamStats(raw: number, compressed: number): void {
    this.rawBytes += raw;
    this.compressedBytes += compressed;
    this.streamedBytes += compressed;
  }

  setClipping(next: ClippingState): void {
    this.clipping = { ...next };
    this.applyClipping();
  }

  getClipping(): ClippingState {
    return { ...this.clipping };
  }

  getBounds(): Bounds3 {
    return this.bounds;
  }

  mapObjects(id:string): readonly Object3D[] {
    return this.layers.find(l=>l.id===id)?.objects ?? [];
  }

  getLayers(): LayerState[] {
    return this.layers.map(({ objects: _o, ...rest }) => rest);
  }

  getCameraState(): CameraState {
    return {
      position: this.camera.position.toArray() as [number, number, number],
      target: this.controls.target.toArray() as [number, number, number],
    };
  }

  applyCamera(state: CameraState): void {
    this.camera.position.fromArray(state.position);
    this.controls.target.fromArray(state.target);
    this.controls.update();
  }

  flyToPoint(x: number, y: number, z: number): void {
    const target = new Vector3(x, y, z);
    this.flyTo(target.clone().add(new Vector3(80, -90, 55)), target);
  }

  highlightHole(holeId: string): void {
    this.root.traverse((obj) => {
      if (obj.userData.holeId === holeId) {
        const mesh = obj as Mesh;
        const mat = mesh.material as MeshStandardMaterial | undefined;
        if (mat && "emissive" in mat) mat.emissive = new Color("#f59e0b");
      }
    });
  }

  focusBench(bench: number): void {
    if (!this.blockMesh) return;
    const matrix = new Matrix4();
    this.blocks.forEach((block, i) => {
      this.blockMesh!.getMatrixAt(i, matrix);
      const visible = Math.abs(block.z - bench) <= 12;
      if (!visible) {
        matrix.makeTranslation(block.x, block.y, block.z);
        matrix.scale(new Vector3());
        this.blockMesh!.setMatrixAt(i, matrix);
      }
    });
    this.blockMesh.instanceMatrix.needsUpdate = true;
    this.flyToPoint(this.blocks[0]?.x ?? 452000, this.blocks[0]?.y ?? 5312000, bench);
  }

  async refreshOctree(): Promise<OctreeTelemetry | null> {
    if (!this.octree?.group.visible) return null;
    const height = this.canvas.clientHeight || 800;
    this.octreeTelemetry = await this.octree.update(this.camera, height);
    this.visibleNodes = this.octreeTelemetry.visibleNodes;
    this.culledNodes = this.octreeTelemetry.culledNodes;
    this.currentLod = String(this.octreeTelemetry.lod);
    return this.octreeTelemetry;
  }

  setAnnotations(annotations: Annotation[]): void {
    this.annotations = annotations.map((a) => ({ ...a, position: { ...a.position } }));
    this.rebuildAnnotationSprites();
  }

  getAnnotations(): Annotation[] {
    return this.annotations.map((a) => ({ ...a, position: { ...a.position } }));
  }

  addAnnotation(annotation: Annotation): void {
    this.annotations.push(annotation);
    this.rebuildAnnotationSprites();
  }

  flyToAnnotation(id: string): void {
    const pin = this.annotations.find((a) => a.id === id);
    if (!pin) return;
    const target = new Vector3(pin.position.x, pin.position.y, pin.position.z);
    const offset = new Vector3(80, -90, 55);
    this.flyTo(target.clone().add(offset), target);
  }

  cameraPreset(kind: "plan" | "north" | "east" | "iso" | "reset"): void {
    if (kind === "reset" && this.defaultCamera) {
      this.applyCamera(this.defaultCamera);
      return;
    }
    this.fitCamera(kind === "reset" ? "iso" : kind);
  }

  snapshot(): string {
    this.drawStudio();
    return this.canvas.toDataURL("image/png");
  }

  clearMeasurement(emit = true): void {
    this.measurePts = [];
    this.overlay.children.filter((c) => c.userData.measure).forEach((c) => this.overlay.remove(c));
    if (emit) this.events.onMeasure?.(null);
  }

  private bind(): void {
    window.addEventListener("resize", this.resize);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.canvas.addEventListener("webglcontextrestored", this.onContextRestored);
  }

  private drawStudio(): void {
    const r = this.renderer;
    if (!this.split) return r.render(this.scene, this.camera);
    const w = this.canvas.clientWidth / 2, h = this.canvas.clientHeight / 2;
    if (!w || !h) return;
    const c = boundsCenter(this.bounds);
    const center = new Vector3(c.x,c.y,c.z);
    const size = boundsSize(this.bounds);
    const span = size * 0.58;
    const aspect = w/h;
    const camera = this.ortho;
    Object.assign(camera,{left:-span*Math.max(1,aspect), right:span*Math.max(1,aspect),
      top:span*Math.max(1,1/aspect), bottom:-span*Math.max(1,1/aspect), near:0.01, far:size*6});
    camera.updateProjectionMatrix();
    const pane = (x:number,y:number,cam:PerspectiveCamera|OrthographicCamera) => {
      r.setViewport(x,y,w,h);
      r.setScissor(x,y,w,h);
      r.render(this.scene,cam);
    };
    const original = r.clippingPlanes;
    const restore: Array<() => void> = [];
    r.setScissorTest(true);
    try {
      pane(0,h,this.camera);
      for (const layer of this.layers) {
        if (layer.kind !== "surface" && layer.kind !== "mesh") continue;
        this.forEachMaterial(layer,m => {
          const saved = {opacity:m.opacity,transparent:m.transparent,wireframe:m.wireframe,depthWrite:m.depthWrite};
          restore.push(()=>Object.assign(m,saved));
          Object.assign(m,{opacity:0.18,transparent:true,wireframe:false,depthWrite:false});
        });
      }
      // Reveal the interior grades instead of the low-grade outer shell.
      if (this.blockMesh) {
        const material = this.blockMesh.material as MeshStandardMaterial;
        const saved = material.clippingPlanes;
        const inward = center.clone().sub(this.camera.position).setZ(0).normalize();
        material.clippingPlanes = [...(saved ?? []),new Plane().setFromNormalAndCoplanarPoint(inward,center)];
        restore.push(()=>{material.clippingPlanes=saved});
      }
      pane(w,h,this.camera);
      while (restore.length) restore.pop()!();
      camera.up.set(0,1,0);
      camera.position.copy(center).add(new Vector3(0,0,size*2));
      camera.lookAt(center);
      pane(0,0,camera);
      const a = this.bearing*Math.PI/180;
      const normal=sectionPlanes(center,this.bearing,this.sectionDip,0,0)[1].normal;
      center.addScaledVector(normal,this.sectionOffset);
      camera.up.crossVectors(normal,new Vector3(Math.sin(a),Math.cos(a),0)).normalize();
      camera.position.copy(center).addScaledVector(normal,size*2);
      camera.lookAt(center);
      r.clippingPlanes = [new Plane().setFromNormalAndCoplanarPoint(normal.negate(),center)];
      pane(w,0,camera);
    } finally {
      restore.reverse().forEach(fn=>fn());
      r.clippingPlanes = original;
      r.setScissorTest(false);
      r.setViewport(0,0,w*2,h*2);
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.anim = requestAnimationFrame(this.loop);
    if (this.fly) {
      this.fly.t = Math.min(1, this.fly.t + 0.045);
      const k = 1 - (1 - this.fly.t) ** 3;
      this.camera.position.lerpVectors(this.fly.fromPos, this.fly.toPos, k);
      this.controls.target.lerpVectors(this.fly.fromTgt, this.fly.toTgt, k);
      if (this.fly.t >= 1) this.fly = null;
    }
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.controls.update();
    this.applyFrustumCulling();
    this.octreeTick += 1;
    if (this.octree && this.octreeTick % 8 === 0) void this.refreshOctree().catch(() => undefined);
    this.drawStudio();
    this.frames += 1;
    const now = performance.now();
    if (now - this.lastFps > 500) {
      this.fps = (this.frames * 1000) / (now - this.lastFps);
      this.frames = 0;
      this.lastFps = now;
      this.events.onPerf?.({
        fps: this.fps,
        visibleNodes: this.visibleNodes,
        culledNodes: this.culledNodes,
        lod: this.currentLod,
        streamedBytes: this.streamedBytes,
        rawBytes: this.rawBytes,
        compressedBytes: this.compressedBytes,
        instances: this.blocks.length,
        bvhMeshes: this.bvhMeshes,
        raycastMs: this.raycastMs,
        bvhEnabled: true,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        octreeTiles: this.octreeTelemetry?.loadedTiles ?? 0,
        octreeMemoryMb: this.octreeTelemetry?.memoryMb ?? 0,
      });
    }
  };

  private applyFrustumCulling(): void {
    const frustum = new Frustum();
    const matrix = new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    let visible = 0;
    let culled = 0;
    this.root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || o.userData.skipPick) return;
      const box = new Box3().setFromObject(o);
      if (box.isEmpty()) return;
      if (frustum.intersectsBox(box)) visible += 1;
      else culled += 1;
    });
    this.visibleNodes = visible;
    this.culledNodes = culled;
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.currentLod = dist > 1800 ? "coarse" : dist > 900 ? "medium" : "full";
  }

  private onPointerMove = (ev: PointerEvent): void => {
    const hit = this.pick(ev);
    if (!hit) {
      this.events.onHover?.(null);
      return;
    }
    this.events.onHover?.(this.toHover(hit));
  };

  private onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    const hit = this.pick(ev);
    if (!hit) return;
    if (this.tool === "measure" && this.measureMode==="volume") return;
    if (this.tool === "measure" && !this.readOnly) {
      this.measurePts.push(hit.point.clone());
      this.drawMeasure();
      return;
    }
    if (this.tool === "annotate" && !this.readOnly) {
      this.events.onAnnotateRequest?.({ x: hit.point.x, y: hit.point.y, z: hit.point.z });
      return;
    }
    this.events.onSelect?.(this.toSelection(hit));
  };

  private pick(ev: PointerEvent): { point: Vector3; object: Object3D; instanceId?: number } | null {
    const started = performance.now();
    const rect = this.canvas.getBoundingClientRect();
    const factor = this.split ? 2 : 1;
    if (this.split && (ev.clientX-rect.left>rect.width/2 || ev.clientY-rect.top>rect.height/2)) return null;
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 * factor - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 * factor + 1;
    this.raycaster.firstHitOnly = true;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets: Object3D[] = [];
    this.root.traverse((o) => {
      if (!o.visible || o.userData.skipPick) return;
      const mesh = o as Mesh;
      if (mesh.isMesh || (o as Points).isPoints || (o as Line).isLine) targets.push(o);
    });
    if (this.octree?.group.visible) this.octree.group.traverseVisible((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) targets.push(o);
    });
    const hits = this.raycaster.intersectObjects(targets, false);
    const hit = hits.find((h) => h.object.visible);
    this.raycastMs = performance.now() - started;
    if (!hit) return null;
    return { point: hit.point.clone(), object: hit.object, instanceId: hit.instanceId };
  }

  private toHover(hit: { point: Vector3; object: Object3D; instanceId?: number }): HoverReadout {
    const layerId = hit.object.userData.layerId as string | undefined;
    const layer = this.layers.find((l) => l.id === layerId);
    const info: HoverReadout = {
      easting: hit.point.x,
      northing: hit.point.y,
      elevation: hit.point.z,
      layerId,
      layerName: layer?.nameEn,
    };
    if (hit.object.userData.rows && hit.instanceId != null) {
      const row = (hit.object.userData.rows as Array<Record<string, number | string>>)[hit.instanceId];
      if (row) {
        const imported = this.imports.find(source=>source.mesh===hit.object);
        const field = hit.object.userData.importMetal;
        if (imported) {
          if (field) {
            info.grade=Number(row[field]);
            info.gradeLabel=field==="au"?"Au g/t":field==="fe"?"Fe %":"Cu %";
          }
        } else {
          info.grade = Number(this.gradeField === "fe" ? row.fe : this.gradeField === "au" ? row.au : row.cu);
          info.gradeLabel = this.gradeField === "fe" ? "Fe %" : this.gradeField === "au" ? "Au g/t" : "Cu %";
        }
        info.lithology = String(row.lithology ?? "");
        info.easting = Number(row.x);
        info.northing = Number(row.y);
        info.elevation = Number(row.z);
        info.blockId = String(row.rid ?? hit.instanceId);
      }
    }
    if (this.blockMesh && hit.object === this.blockMesh && hit.instanceId != null) {
      const b = this.blocks[hit.instanceId];
      if (b) {
        info.grade = this.gradeField === "fe" ? b.fe : this.gradeField === "au" ? b.au : b.cu;
        info.gradeLabel = this.gradeField === "fe" ? "Fe %" : this.gradeField === "au" ? "Au g/t" : "Cu %";
        info.lithology = b.lithology;
        info.easting = b.x;
        info.northing = b.y;
        info.elevation = b.z;
      }
    }
    if (hit.object.userData.holeId) {
      info.holeId=hit.object.userData.holeId;
      info.depth=hit.object.userData.to;
      info.lithology=hit.object.userData.lithology;
    }
    if (hit.object.userData.kind==="interval" && hit.object.userData.holeId) {
      const row=hit.object.userData;
      const key=[this.gradeField,"cu","au","fe"].find(k=>k!=="lithology" && row[k]!=null);
      if(key){info.grade=row[key];info.gradeLabel=key==="au"?"Au g/t":key==="fe"?"Fe %":"Cu %";}
    } else if (hit.object.userData.cu != null) {
      info.grade = this.gradeField === "au" ? hit.object.userData.au : hit.object.userData.cu;
      info.gradeLabel = this.gradeField === "au" ? "Au g/t" : "Cu %";
      info.lithology = hit.object.userData.lithology;
      info.holeId = hit.object.userData.holeId;
      info.depth = hit.object.userData.to;
    }
    if (hit.object.userData.holeId) info.holeId = hit.object.userData.holeId;
    return info;
  }

  private toSelection(hit: { point: Vector3; object: Object3D; instanceId?: number }): SelectionInfo {
    const hover = this.toHover(hit);
    const details = [
      { label: "Easting X", value: hover.easting.toFixed(2) },
      { label: "Northing Y", value: hover.northing.toFixed(2) },
      { label: "Elevation Z", value: hover.elevation.toFixed(2) },
    ];
    if (hover.grade != null) details.push({ label: hover.gradeLabel ?? "Grade", value: hover.grade.toFixed(3) });
    if (hover.lithology) details.push({ label: "Lithology", value: hover.lithology });
    if (hover.holeId) details.push({ label: "Hole", value: hover.holeId });
    if (hover.depth != null) details.push({ label: "Depth", value: hover.depth.toFixed(1) });
    return {
      ...hover,
      title: hover.holeId ?? hover.layerName ?? "Selection",
      details,
    };
  }

  private drawMeasure(): void {
    this.overlay.children.filter((c) => c.userData.measure).forEach((c) => this.overlay.remove(c));
    for (const p of this.measurePts) {
      const marker = new Mesh(new SphereGeometry(2.2, 10, 8), new MeshStandardMaterial({ color: "#f97316" }));
      marker.position.copy(p);
      marker.userData.measure = true;
      marker.userData.skipPick = true;
      this.overlay.add(marker);
    }
    if (this.measureMode === "area" && this.measurePts.length >= 3) {
      const pts = this.measurePts.map((p) => ({ x: p.x, y: p.y, z: p.z }));
      let area = 0;
      for (let i = 1; i < pts.length - 1; i++) {
        const ab = new Vector3(pts[i].x - pts[0].x, pts[i].y - pts[0].y, pts[i].z - pts[0].z);
        const ac = new Vector3(pts[i + 1].x - pts[0].x, pts[i + 1].y - pts[0].y, pts[i + 1].z - pts[0].z);
        area += ab.cross(ac).length() / 2;
      }
      this.events.onMeasure?.({mode:"area",points:pts,areaM2:area});
      this.measurePts = [];
      return;
    }
    if (this.measureMode === "distance" && this.measurePts.length >= 2) {
      const a = this.measurePts[0];
      const b = this.measurePts[1];
      const line = new Line(
        new BufferGeometry().setFromPoints([a, b]),
        new LineBasicMaterial({ color: "#fb923c" }),
      );
      line.userData.measure = true;
      this.overlay.add(line);
      const va = { x: a.x, y: a.y, z: a.z };
      const vb = { x: b.x, y: b.y, z: b.z };
      const result: MeasurementResult = {
        mode: "distance",
        a: va,
        b: vb,
        distance3d: dist3(va, vb),
        horizontal: distXY(va, vb),
        deltaZ: vb.z - va.z,
        slopeDeg: slopeDeg(va, vb),
      };
      const label = makeLabelSprite(`${(result.distance3d ?? 0).toFixed(1)} m`);
      label.position.copy(a.clone().add(b).multiplyScalar(0.5));
      label.userData.measure = true;
      this.overlay.add(label);
      this.events.onMeasure?.(result);
      this.measurePts = [];
    }
  }

  private rebuildAnnotationSprites(): void {
    this.overlay.children.filter((c) => c.userData.annotation).forEach((c) => this.overlay.remove(c));
    for (const pin of this.annotations) {
      const marker = new Mesh(new SphereGeometry(2.6, 12, 10), new MeshStandardMaterial({ color: "#38bdf8" }));
      marker.position.set(pin.position.x, pin.position.y, pin.position.z);
      marker.userData.annotation = pin.id;
      marker.userData.skipPick = true;
      const label = makeLabelSprite(pin.title, "#e0f2fe");
      label.position.set(pin.position.x, pin.position.y, pin.position.z + 8);
      label.userData.annotation = pin.id;
      this.overlay.add(marker, label);
    }
  }

  private registerLayer(
    id: string,
    nameMn: string,
    nameEn: string,
    kind: LayerState["kind"],
    objects: Object3D[],
    hasGrade: boolean,
    hasLithology: boolean,
  ): void {
    this.layers.push({
      id,
      nameMn,
      nameEn,
      visible: true,
      opacity: 1,
      colorBy: hasGrade ? "grade" : "default",
      pointSize: 4,
      kind,
      hasGrade,
      hasLithology,
      objects: objects.filter(Boolean),
    });
  }

  private emitLayers(): void {
    this.events.onLayers?.(this.getLayers());
  }

  private clearScene(): void {
    this.oblique=[];
    this.imports=[];
    this.events.onImports?.([]);
    this.layers = [];
    this.blocks = [];
    this.blockMesh = null;
    this.measurePts = [];
    this.annotations = [];
    this.disposeObject(this.root);
    this.disposeObject(this.overlay);
    this.events.onResources?.(null);
    this.events.onSelect?.(null);
    this.events.onMeasure?.(null);
  }

  private addHelpers(): void {
    this.computeBounds();
    const c = boundsCenter(this.bounds);
    const size = boundsSize(this.bounds);
    const grid = new GridHelper(size * 1.4, 20, 0x334155, 0x1e293b);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(c.x, c.y, this.bounds.min.z - 2);
    grid.material.transparent = true;
    grid.material.opacity = 0.25;
    grid.userData.skipPick = true;
    this.root.add(grid);
    const axes = new AxesHelper(Math.max(30, size * 0.08));
    axes.position.set(this.bounds.min.x, this.bounds.min.y, this.bounds.min.z);
    axes.userData.skipPick = true;
    this.root.add(axes);
  }

  private computeBounds(): void {
    const b = emptyBounds();
    this.root.updateWorldMatrix(true, true);
    this.root.traverse((o) => {
      const mesh = o as Mesh;
      if (o.userData.skipPick || o.type === "GridHelper" || o.type === "AxesHelper") return;
      if (!mesh.isMesh && !(o as Points).isPoints && !(o as Line).isLine && o.type !== "LineSegments") return;
      const box = new Box3().setFromObject(o);
      if (!Number.isFinite(box.min.x)) return;
      expandBounds(b, { x: box.min.x, y: box.min.y, z: box.min.z });
      expandBounds(b, { x: box.max.x, y: box.max.y, z: box.max.z });
    });
    if (!Number.isFinite(b.min.x)) {
      b.min = { x: 0, y: 0, z: 0 };
      b.max = { x: 100, y: 100, z: 100 };
    }
    this.bounds = b;
    const mid = boundsCenter(b);
    this.clipping.x = mid.x;
    this.clipping.y = mid.y;
    this.clipping.z = mid.z;
  }

  private fitCamera(kind: "plan" | "north" | "east" | "iso"): void {
    const c = boundsCenter(this.bounds);
    const size = boundsSize(this.bounds);
    const target = new Vector3(c.x, c.y, c.z);
    const pos = new Vector3();
    if (kind === "plan") pos.set(c.x, c.y, c.z + size * 1.35);
    else if (kind === "north") pos.set(c.x, c.y - size * 1.4, c.z + size * 0.25);
    else if (kind === "east") pos.set(c.x + size * 1.4, c.y, c.z + size * 0.25);
    else if (this.projectId === "openpit") pos.set(c.x + size * 0.42,c.y-size*1.44,c.z+size*0.64);
    else pos.set(c.x + size * 0.85, c.y - size * 0.95, c.z + size * 0.7);
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(new Vector3(0.55,-0.85,1.15),size);
    Object.assign(this.sun.shadow.camera,{left:-size,right:size,top:size,bottom:-size,far:4*size});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.camera.near = Math.max(0.2, size / 500);
    this.camera.far = size * 40;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(pos);
    this.controls.target.copy(target);
    this.controls.update();
    this.defaultCamera = this.getCameraState();
  }

  private flyTo(position: Vector3, target: Vector3): void {
    this.fly = {
      fromPos: this.camera.position.clone(),
      toPos: position,
      fromTgt: this.controls.target.clone(),
      toTgt: target,
      t: 0,
    };
  }

  private applyCutoff(): void {
    if (!this.blockMesh) {
      this.events.onResources?.(null);
      return;
    }
    const field = this.gradeField === "lithology" ? "cu" : this.gradeField;
    const stats = applyBlockCutoff(this.blockMesh, this.blocks, this.gradeField === "lithology" ? 0 : this.cutoff, field, this.lithology, this.ceiling);
    this.events.onResources?.({
      blockCount: this.blocks.length,
      visibleBlocks: stats.visible,
      tonnage: stats.tonnage,
      averageGrade: stats.avg,
      gradeUnit: this.gradeField === "au" ? "g/t" : "%",
      gradeLabel: this.gradeField === "fe" ? "Fe" : this.gradeField === "au" ? "Au" : "Cu",
      cutoff: this.cutoff,
    });
  }

  private applyDisplayMode(): void {
    this.root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const m = mat as MeshStandardMaterial;
        if (!m) continue;
        m.wireframe = this.displayMode === "wireframe";
        m.transparent = this.displayMode === "xray" || m.opacity < 0.999;
        m.opacity = this.displayMode === "xray" ? 0.28 : m.opacity || 1;
        m.depthWrite = this.displayMode !== "xray";
        m.side = DoubleSide;
        m.clippingPlanes = this.activePlanes();
        m.needsUpdate = true;
      }
    });
    this.layers.forEach((layer) => this.applyLayerColor(layer));
    this.layers.forEach((layer) => this.setLayerOpacity(layer.id, layer.opacity));
  }

  private applyLayerColor(layer: LayerRecord): void {
    if (this.imports.some(item=>item.id===layer.id)) return;
    if (layer.id === "blocks" && this.blockMesh) {
      recolorBlocks(this.blockMesh, this.blocks, this.gradeField);
      return;
    }
    layer.objects.forEach((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as MeshStandardMaterial;
      if (!mat) return;
      if (this.displayMode === "elevation" || layer.colorBy === "elevation") {
        const geo = mesh.geometry;
        const pos = geo.getAttribute("position");
        if (!pos) return;
        const colors = new Float32Array(pos.count * 3);
        const color = new Color();
        const z0 = this.bounds.min.z;
        const z1 = this.bounds.max.z;
        for (let i = 0; i < pos.count; i++) {
          rampColor((pos.getZ(i) - z0) / Math.max(1e-6, z1 - z0), color);
          colors[i * 3] = color.r;
          colors[i * 3 + 1] = color.g;
          colors[i * 3 + 2] = color.b;
        }
        geo.setAttribute("color", new BufferAttribute(colors, 3));
        mat.vertexColors = true;
        mat.needsUpdate = true;
      } else if (this.displayMode === "grade" || layer.colorBy === "grade") {
        if (mesh.userData.cu != null) {
          mat.color.copy(rampColor((Number(mesh.userData.cu) - 0.15) / 1.4));
          mat.vertexColors = false;
        }
      } else {
        mat.vertexColors = Boolean(mesh.geometry.getAttribute("color")) && layer.id === "surface";
      }
    });
  }

  private applyClipping(): void {
    const spanX = Math.max(8, (this.bounds.max.x - this.bounds.min.x) * 0.08);
    const spanY = Math.max(8, (this.bounds.max.y - this.bounds.min.y) * 0.08);
    const spanZ = Math.max(8, (this.bounds.max.z - this.bounds.min.z) * 0.08);
    this.clipPlanes[0].constant = this.clipping.xEnabled ? this.clipping.x + spanX : 1e12;
    this.clipPlanes[1].constant = this.clipping.yEnabled ? this.clipping.y + spanY : 1e12;
    this.clipPlanes[2].constant = this.clipping.zEnabled ? this.clipping.z + spanZ : 1e12;
    this.clipPlanes[3].constant = this.clipping.xEnabled ? -(this.clipping.x - spanX) : 1e12;
    this.clipPlanes[4].constant = this.clipping.yEnabled ? -(this.clipping.y - spanY) : 1e12;
    this.clipPlanes[5].constant = this.clipping.zEnabled ? -(this.clipping.z - spanZ) : 1e12;
    const planes = this.activePlanes();
    const apply = (root: Object3D) => {
      root.traverse((o) => {
        const mesh = o as Mesh;
        const mat = mesh.material as Material | Material[] | undefined;
        if (!mat) return;
        const list = Array.isArray(mat) ? mat : [mat];
        list.forEach((m) => {
          m.clippingPlanes = planes;
          m.clipShadows = true;
          m.needsUpdate = true;
        });
      });
    };
    apply(this.root);
    apply(this.overlay);
    if(this.octree)apply(this.octree.group);
  }

  private activePlanes(): Plane[] {
    const planes: Plane[] = [...this.oblique];
    if (this.clipping.xEnabled) planes.push(this.clipPlanes[0], this.clipPlanes[3]);
    if (this.clipping.yEnabled) planes.push(this.clipPlanes[1], this.clipPlanes[4]);
    if (this.clipping.zEnabled) planes.push(this.clipPlanes[2], this.clipPlanes[5]);
    return planes;
  }

  private forEachMaterial(layer: LayerRecord, fn: (mat: MeshStandardMaterial) => void): void {
    layer.objects.forEach((o) => {
      const mesh = o as Mesh;
      const mat = mesh.material as MeshStandardMaterial | MeshStandardMaterial[] | undefined;
      if (!mat) return;
      (Array.isArray(mat) ? mat : [mat]).forEach(fn);
    });
  }
}
