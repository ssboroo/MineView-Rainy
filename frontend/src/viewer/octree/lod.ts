export interface OctreeNodeInfo {
  id: string;
  level: number;
  lod: number;
  geometricError: number;
  count: number;
  children: string[];
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
    min_x: number;
    min_y: number;
    min_z: number;
    max_x: number;
    max_y: number;
    max_z: number;
  };
}

export interface CameraLike {
  position: { x: number; y: number; z: number };
  fov: number;
  aspect: number;
}

export function nodeCenter(node: OctreeNodeInfo): [number, number, number] {
  return [
    (node.bounds.min[0] + node.bounds.max[0]) / 2,
    (node.bounds.min[1] + node.bounds.max[1]) / 2,
    (node.bounds.min[2] + node.bounds.max[2]) / 2,
  ];
}

export function screenSpaceError(node: OctreeNodeInfo, camera: CameraLike, viewportHeight: number): number {
  const [cx, cy, cz] = nodeCenter(node);
  const dx = camera.position.x - cx;
  const dy = camera.position.y - cy;
  const dz = camera.position.z - cz;
  const dist = Math.max(1, Math.hypot(dx, dy, dz));
  const fov = (camera.fov * Math.PI) / 180;
  return (node.geometricError * viewportHeight) / (2 * dist * Math.tan(fov / 2));
}

export function selectLod(node: OctreeNodeInfo, camera: CameraLike, viewportHeight: number): number {
  const sse = screenSpaceError(node, camera, viewportHeight);
  if (sse < 2) return 0;
  if (sse < 6) return 1;
  if (sse < 14) return 2;
  return 3;
}

export function aabbIntersects(
  min: [number, number, number],
  max: [number, number, number],
  planes: Array<{ nx: number; ny: number; nz: number; d: number }>,
): boolean {
  for (const plane of planes) {
    const px = plane.nx >= 0 ? max[0] : min[0];
    const py = plane.ny >= 0 ? max[1] : min[1];
    const pz = plane.nz >= 0 ? max[2] : min[2];
    if (plane.nx * px + plane.ny * py + plane.nz * pz + plane.d < 0) return false;
  }
  return true;
}

export class LruCache<T> {
  private readonly map = new Map<string, T>();
  constructor(private readonly limit: number) {}
  get(key: string): T | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }
  set(key: string, value: T): T | undefined {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.limit) {
      const first = this.map.keys().next().value as string;
      const evicted = this.map.get(first);
      this.map.delete(first);
      return evicted;
    }
    return undefined;
  }
  get size(): number {
    return this.map.size;
  }
  keys(): string[] {
    return [...this.map.keys()];
  }
}
