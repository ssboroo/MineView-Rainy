import type { Bounds3, Vec3 } from "../types";

export function v3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function dist3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.hypot(dx, dy, dz);
}

export function distXY(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function slopeDeg(a: Vec3, b: Vec3): number {
  const h = distXY(a, b);
  if (h < 1e-6) return 90;
  return (Math.atan2(Math.abs(b.z - a.z), h) * 180) / Math.PI;
}

export function emptyBounds(): Bounds3 {
  return {
    min: { x: Infinity, y: Infinity, z: Infinity },
    max: { x: -Infinity, y: -Infinity, z: -Infinity },
  };
}

export function expandBounds(b: Bounds3, p: Vec3): void {
  b.min.x = Math.min(b.min.x, p.x);
  b.min.y = Math.min(b.min.y, p.y);
  b.min.z = Math.min(b.min.z, p.z);
  b.max.x = Math.max(b.max.x, p.x);
  b.max.y = Math.max(b.max.y, p.y);
  b.max.z = Math.max(b.max.z, p.z);
}

export function boundsCenter(b: Bounds3): Vec3 {
  return {
    x: (b.min.x + b.max.x) / 2,
    y: (b.min.y + b.max.y) / 2,
    z: (b.min.z + b.max.z) / 2,
  };
}

export function boundsSize(b: Bounds3): number {
  return Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z, 1);
}

export function hashNoise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function smoothNoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hashNoise(x0, y0);
  const n10 = hashNoise(x0 + 1, y0);
  const n01 = hashNoise(x0, y0 + 1);
  const n11 = hashNoise(x0 + 1, y0 + 1);
  return n00 * (1 - sx) * (1 - sy) + n10 * sx * (1 - sy) + n01 * (1 - sx) * sy + n11 * sx * sy;
}
