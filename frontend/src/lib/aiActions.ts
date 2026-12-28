export interface AiAction {
  type: string;
  field?: string;
  cutoff?: number;
  holeId?: string;
  bench?: number | string;
  layerId?: string;
  visible?: boolean;
  x?: number;
  y?: number;
  z?: number;
}

export interface SceneAdapter {
  setCutoff: (cutoff: number) => void;
  setGradeField?: (field: "cu" | "au" | "fe") => void;
  flyToHole?: (holeId: string) => void;
  highlightHole?: (holeId: string) => void;
  focusBench?: (bench: number) => void;
  setLayerVisible?: (id: string, visible: boolean) => void;
  flyTo?: (x: number, y: number, z: number) => void;
}

export function applyAiAction(action: AiAction, scene: SceneAdapter): string {
  if (action.type === "set_cutoff" || action.type === "setCutoff") {
    if (action.cutoff != null) scene.setCutoff(action.cutoff);
    if (action.field && scene.setGradeField && (action.field === "cu" || action.field === "au" || action.field === "fe")) {
      scene.setGradeField(action.field);
    }
    return "cutoff";
  }
  if (action.type === "highlight_drillhole" || action.type === "selectHole") {
    if (action.holeId) scene.highlightHole?.(action.holeId);
    return "hole";
  }
  if (action.type === "fly_to") {
    if (action.holeId) scene.flyToHole?.(action.holeId);
    else if (action.x != null && action.y != null && action.z != null) scene.flyTo?.(action.x, action.y, action.z);
    return "fly";
  }
  if (action.type === "focus_bench" && action.bench != null) {
    scene.focusBench?.(Number(action.bench));
    return "bench";
  }
  if (action.type === "toggle_layer" && action.layerId) {
    scene.setLayerVisible?.(action.layerId, action.visible ?? true);
    return "layer";
  }
  return "noop";
}
