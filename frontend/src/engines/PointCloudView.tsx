import { useEffect, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { tableFromIPC } from "apache-arrow";
import { rampColor } from "../viewer/colors";

export default function PointCloudView({
  colorMode,
  budget,
  onStats,
}: {
  colorMode: "elevation" | "rgb" | "intensity";
  budget: number;
  onStats?: (raw: number, compressed: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const renderer = new WebGLRenderer({ canvas, antialias: true });
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.5, 200000);
    camera.up.set(0, 0, 1);
    camera.position.set(452400, 5311600, 1500);
    const controls = new OrbitControls(camera, canvas);
    controls.target.set(452000, 5312000, 1200);
    let points: Points | null = null;
    let disposed = false;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth ?? 800;
      const h = parent?.clientHeight ?? 600;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();

    (async () => {
      try {
      const indexRes = await fetch("/api/v1/datasets/openpit-points/octree");
      if (!indexRes.ok) throw new Error("Point cloud index unavailable");
      const index = await indexRes.json();
      const nodes = (index.nodes as Array<{ id: string; level: number }>).filter((n) => n.level >= 1).slice(0, 12);
      const positions: number[] = [];
      const colors: number[] = [];
      const color = new Color();
      for (const node of nodes) {
        if (positions.length / 3 >= budget) break;
        const lod = node.level < 2 ? "coarse" : "medium";
        const res = await fetch(`/api/v1/datasets/openpit-points/octree/${node.id}?lod=${lod}`, {
          headers: { "Accept-Encoding": "gzip" },
        });
        const raw = Number(res.headers.get("X-Raw-Bytes") || 0);
        const compressed = Number(res.headers.get("X-Compressed-Bytes") || 0);
        onStats?.(raw, compressed);
        const buffer = await res.arrayBuffer();
        const table = tableFromIPC(new Uint8Array(buffer));
        const xs = table.getChild("x");
        const ys = table.getChild("y");
        const zs = table.getChild("z");
        const intensity = table.getChild("intensity");
        if (!xs || !ys || !zs) continue;
        for (let i = 0; i < table.numRows && positions.length / 3 < budget; i++) {
          const x = Number(xs.get(i));
          const y = Number(ys.get(i));
          const z = Number(zs.get(i));
          positions.push(x, y, z);
          const t = colorMode === "intensity" ? Number(intensity?.get(i) ?? 0.5) : (z - 1140) / 90;
          if (colorMode === "rgb") color.setRGB(0.7, 0.55, 0.35);
          else rampColor(t, color);
          colors.push(color.r, color.g, color.b);
        }
      }
      if (disposed) return;
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
      geo.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
      points = new Points(geo, new PointsMaterial({ size: 4.5, vertexColors: true, sizeAttenuation: true }));
      scene.add(points);
      geo.computeBoundingSphere();
      const sphere = geo.boundingSphere;
      if (sphere) {
        controls.target.copy(sphere.center);
        camera.position.set(sphere.center.x + sphere.radius * 1.4, sphere.center.y - sphere.radius * 1.6, sphere.center.z + sphere.radius * 1.1);
        camera.near = Math.max(0.5, sphere.radius / 200);
        camera.far = sphere.radius * 40;
        camera.updateProjectionMatrix();
      }
      } catch {
        // Keep the viewport alive if a stream fails; the studio status line reports load issues.
      }
    })();

    let anim = 0;
    const loop = () => {
      if (disposed) return;
      anim = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();
    window.addEventListener("resize", resize);
    const onLost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(anim);
    };
    const onRestored = () => {
      if (!disposed) loop();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    return () => {
      disposed = true;
      cancelAnimationFrame(anim);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (points) {
        points.geometry.dispose();
        const material = points.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
      controls.dispose();
      renderer.dispose();
    };
  }, [colorMode, budget]);

  return <canvas ref={ref} className="engine-view" />;
}
