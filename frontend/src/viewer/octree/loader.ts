import {
  Box3,
  BoxGeometry,
  Color,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  Vector3,
} from "three";
import { tableFromIPC } from "apache-arrow";
import { rampColor } from "../colors";
import { LruCache, selectLod, type OctreeNodeInfo } from "./lod";

export interface OctreeTelemetry {
  loadedTiles: number;
  cachedTiles: number;
  visibleNodes: number;
  culledNodes: number;
  lod: number;
  bytes: number;
  memoryMb: number;
}

interface TileRecord {
  mesh: InstancedMesh;
  rows: Array<Record<string, number | string>>;
}

async function decodeArrow(buffer: ArrayBuffer): Promise<Array<Record<string, number | string>>> {
  const decode = (buf: ArrayBuffer) => {
    const table = tableFromIPC(new Uint8Array(buf));
    return table.toArray().map((row) => row.toJSON() as Record<string, number | string>);
  };
  if (typeof Worker === "undefined") return decode(buffer);
  try {
    const worker = new Worker(new URL("./decode.worker.ts", import.meta.url), { type: "module" });
    const copy = buffer.slice(0);
    const rows = await new Promise<Array<Record<string, number | string>>>((resolve, reject) => {
      const id = Math.random().toString(36).slice(2);
      worker.onmessage = (event: MessageEvent<{ id: string; rows?: Array<Record<string, number | string>>; error?: string }>) => {
        if (event.data.id !== id) return;
        worker.terminate();
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data.rows ?? []);
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error("worker failed"));
      };
      worker.postMessage({ id, buffer: copy }, [copy]);
    });
    return rows;
  } catch {
    return decode(buffer);
  }
}

export class OctreeTileLoader {
  readonly group = new Group();
  private nodes = new Map<string, OctreeNodeInfo>();
  private cache = new LruCache<TileRecord>(48);
  private inflight = new Set<string>();
  telemetry: OctreeTelemetry = { loadedTiles: 0, cachedTiles: 0, visibleNodes: 0, culledNodes: 0, lod: 0, bytes: 0, memoryMb: 0 };

  constructor(private readonly datasetId = "openpit-blocks") {
    this.group.name = "octree-tiles";
  }

  async loadManifest(): Promise<void> {
    const res = await fetch(`/api/v1/datasets/${this.datasetId}/octree/manifest`);
    if (!res.ok) throw new Error("octree manifest failed");
    const body = (await res.json()) as { nodes: OctreeNodeInfo[] };
    this.nodes = new Map(body.nodes.map((node) => [node.id, node]));
  }

  async update(camera: PerspectiveCamera, viewportHeight: number): Promise<OctreeTelemetry> {
    if (!this.nodes.size) await this.loadManifest();
    camera.updateMatrixWorld();
    const frustum = new Frustum();
    const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    let visible = 0;
    let culled = 0;
    let lod = 0;
    const wanted: Array<{ node: OctreeNodeInfo; lod: number }> = [];
    for (const node of this.nodes.values()) {
      const boxMin = new Vector3(node.bounds.min[0], node.bounds.min[1], node.bounds.min[2]);
      const boxMax = new Vector3(node.bounds.max[0], node.bounds.max[1], node.bounds.max[2]);
      const intersects = frustum.intersectsBox(new Box3(boxMin, boxMax));
      if (!intersects) {
        culled += 1;
        continue;
      }
      visible += 1;
      const nodeLod = selectLod(node, camera, viewportHeight);
      lod = Math.max(lod, nodeLod);
      if (node.children.length && nodeLod < 3) continue;
      wanted.push({ node, lod: nodeLod });
    }
    for (const item of wanted.slice(0, 24)) {
      await this.ensureTile(item.node.id, item.lod);
    }
    this.telemetry = {
      loadedTiles: this.group.children.length,
      cachedTiles: this.cache.size,
      visibleNodes: visible,
      culledNodes: culled,
      lod,
      bytes: this.telemetry.bytes,
      memoryMb: this.telemetry.bytes / (1024 * 1024),
    };
    return this.telemetry;
  }

  private async ensureTile(nodeId: string, lod: number): Promise<void> {
    const key = `${nodeId}:${lod}`;
    const cached = this.cache.get(key);
    if (cached) {
      if (!cached.mesh.parent) this.group.add(cached.mesh);
      return;
    }
    if (this.inflight.has(key)) return;
    this.inflight.add(key);
    try {
      const res = await fetch(`/api/v1/datasets/${this.datasetId}/octree/tile/${encodeURIComponent(nodeId)}?format=arrow&lod=${lod}&max_points=1200`);
      if (!res.ok) return;
      const buffer = await res.arrayBuffer();
      this.telemetry.bytes += buffer.byteLength;
      const rows = await decodeArrow(buffer.slice(0));
      const mesh = this.meshFromRows(rows);
      mesh.userData.layerId = "octree-blocks";
      mesh.userData.rows = rows;
      const evicted = this.cache.set(key, { mesh, rows });
      if (evicted) {
        this.group.remove(evicted.mesh);
        evicted.mesh.geometry.dispose();
      }
      this.group.add(mesh);
    } finally {
      this.inflight.delete(key);
    }
  }

  private meshFromRows(rows: Array<Record<string, number | string>>): InstancedMesh {
    const mesh = new InstancedMesh(new BoxGeometry(8, 8, 6), new MeshStandardMaterial({ roughness: 0.55 }), Math.max(rows.length, 1));
    const matrix = new Matrix4();
    const color = new Color();
    rows.forEach((row, i) => {
      matrix.makeTranslation(Number(row.x), Number(row.y), Number(row.z));
      mesh.setMatrixAt(i, matrix);
      rampColor(Math.min(1, Number(row.cu ?? 0) / 1.4), color);
      mesh.setColorAt(i, color);
    });
    mesh.count = rows.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }
}
