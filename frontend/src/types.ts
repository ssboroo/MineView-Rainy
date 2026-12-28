export type Lang = "mn" | "en" | "ru" | "zh" | "es" | "fr" | "de" | "pt";
export type UnitSystem = "metric" | "imperial";
export type ViewMode = "local" | "globe" | "pointcloud" | "scientific" | "compare";
export type MeasureMode = "distance" | "area" | "volume";
export type ShareRole = "viewer" | "commenter" | "editor" | "view_only" | "measure_and_slice" | "comment" | "download_report";
export type ProjectId = "openpit" | "underground" | "exploration" | "custom";
export type DisplayMode = "solid" | "wireframe" | "xray" | "elevation" | "grade";
export type ColorBy = "default" | "elevation" | "grade" | "lithology";
export type ToolMode = "orbit" | "measure" | "annotate";
export type GradeField = "cu" | "au" | "fe" | "lithology";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LayerState {
  id: string;
  nameMn: string;
  nameEn: string;
  visible: boolean;
  opacity: number;
  colorBy: ColorBy;
  pointSize: number;
  kind: "mesh" | "points" | "lines" | "blocks" | "drillholes" | "surface";
  hasGrade: boolean;
  hasLithology: boolean;
}

export interface ClippingState {
  xEnabled: boolean;
  yEnabled: boolean;
  zEnabled: boolean;
  x: number;
  y: number;
  z: number;
}

export interface AnnotationReply {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface Annotation {
  id: string;
  title: string;
  comment: string;
  position: Vec3;
  author?: string;
  status?: "open" | "resolved";
  createdAt?: string;
  replies?: AnnotationReply[];
}

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
}

export interface HoverReadout {
  easting: number;
  northing: number;
  elevation: number;
  layerId?: string;
  layerName?: string;
  grade?: number;
  gradeLabel?: string;
  lithology?: string;
  depth?: number;
  holeId?: string;
  blockId?: string;
}

export interface SelectionInfo extends HoverReadout {
  title: string;
  details: Array<{ label: string; value: string }>;
}

export interface MeasurementResult {
  mode: MeasureMode;
  a?: Vec3;
  b?: Vec3;
  points?: Vec3[];
  distance3d?: number;
  horizontal?: number;
  deltaZ?: number;
  slopeDeg?: number;
  areaM2?: number;
  volumeM3?: number;
  tonnage?: number;
}

export interface ResourceSummary {
  blockCount: number;
  visibleBlocks: number;
  tonnage: number;
  averageGrade: number;
  gradeUnit: string;
  gradeLabel: string;
  cutoff: number;
}

export interface SharePayload {
  projectId: ProjectId;
  camera: CameraState;
  layers: Array<Pick<LayerState, "id" | "visible" | "opacity" | "colorBy" | "pointSize">>;
  clipping: ClippingState;
  cutoff: number;
  gradeField: GradeField;
  displayMode: DisplayMode;
  annotations: Annotation[];
  uploadedFiles?: Array<{ name: string; mime: string; data: string }>;
}

export interface Bounds3 {
  min: Vec3;
  max: Vec3;
}
