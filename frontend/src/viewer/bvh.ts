import { BufferGeometry, Mesh, Object3D, Points } from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";

let installed = false;

export function installBvh(): void {
  if (installed) return;
  BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
  BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
  Mesh.prototype.raycast = acceleratedRaycast;
  Points.prototype.raycast = acceleratedRaycast;
  installed = true;
}

export function accelerateObject(root: Object3D): number {
  installBvh();
  let count = 0;
  root.traverse((obj) => {
    const mesh = obj as Mesh;
    const points = obj as Points;
    const geometry = (mesh.isMesh || points.isPoints) ? (mesh.geometry || points.geometry) : null;
    if (!geometry || geometry.boundsTree) return;
    try {
      geometry.computeBoundsTree();
      count += 1;
    } catch {
      // Some line-only or empty geometries cannot build a BVH.
    }
  });
  return count;
}
