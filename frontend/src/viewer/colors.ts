import { Color } from "three";

const RAMP = [
  new Color("#313695"),
  new Color("#4575b4"),
  new Color("#74add1"),
  new Color("#abd9e9"),
  new Color("#fee090"),
  new Color("#f46d43"),
  new Color("#d73027"),
  new Color("#a50026"),
];

export function rampColor(t: number, target = new Color()): Color {
  const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const f = x - i;
  return target.copy(RAMP[i]).lerp(RAMP[i + 1], f);
}

export const LITHOLOGY_COLORS: Record<string, string> = {
  OVBN: "#8b7355",
  WST: "#6b7280",
  SAP: "#c4a574",
  GRD: "#9aa4b2",
  SCH: "#6d8b74",
  QV: "#d9c27a",
  ORE: "#c9843a",
  MIN: "#e07a3d",
  default: "#94a3b8",
};

export function lithologyColor(code: string): Color {
  return new Color(LITHOLOGY_COLORS[code] ?? LITHOLOGY_COLORS.default);
}
