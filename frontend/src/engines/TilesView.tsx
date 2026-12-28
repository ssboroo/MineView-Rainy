import { useEffect, useRef } from "react";
import {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TilesRenderer } from "3d-tiles-renderer";

export default function TilesView({ url, lru }: { url: string; lru: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !url) return;
    const renderer = new WebGLRenderer({ canvas, antialias: true });
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 1, 0.5, 200000);
    camera.up.set(0, 0, 1);
    camera.position.set(452350, 5311650, 1480);
    const controls = new OrbitControls(camera, canvas);
    controls.target.set(452000, 5312000, 1220);
    scene.add(new AmbientLight(0xffffff, 0.7));
    const sun = new DirectionalLight(0xffffff, 0.8);
    sun.position.set(1, -1, 2);
    scene.add(sun);

    const tiles = new TilesRenderer(url);
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    tiles.lruCache.maxSize = lru;
    scene.add(tiles.group);

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth ?? 800;
      const h = parent?.clientHeight ?? 600;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      tiles.setResolutionFromRenderer(camera, renderer);
    };
    resize();

    let anim = 0;
    let disposed = false;
    const loop = () => {
      if (disposed) return;
      anim = requestAnimationFrame(loop);
      controls.update();
      camera.updateMatrixWorld();
      tiles.update();
      renderer.render(scene, camera);
    };
    loop();
    window.addEventListener("resize", resize);
    return () => {
      disposed = true;
      cancelAnimationFrame(anim);
      window.removeEventListener("resize", resize);
      tiles.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, [url, lru]);

  return <canvas ref={ref} className="engine-view" />;
}
