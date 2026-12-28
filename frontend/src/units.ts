import type { UnitSystem } from "./types";

export function lengthUnit(system: UnitSystem): string {
  return system === "imperial" ? "ft" : "m";
}

export function massUnit(system: UnitSystem): string {
  return system === "imperial" ? "st" : "t";
}

export function convertLength(meters: number, system: UnitSystem): number {
  return system === "imperial" ? meters * 3.280839895 : meters;
}

export function convertMass(tonnes: number, system: UnitSystem): number {
  return system === "imperial" ? tonnes * 1.10231131 : tonnes;
}

export function convertArea(m2: number, system: UnitSystem): number {
  return system === "imperial" ? m2 * 10.7639104 : m2;
}

export function convertVolume(m3: number, system: UnitSystem): number {
  return system === "imperial" ? m3 * 35.3146667 : m3;
}

export function goldGrade(gpt: number, system: UnitSystem): { value: number; unit: string } {
  if (system === "imperial") return { value: gpt * 0.0291667, unit: "oz/st" };
  return { value: gpt, unit: "g/t" };
}
