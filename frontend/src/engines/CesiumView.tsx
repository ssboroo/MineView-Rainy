import { useEffect, useRef } from "react";

declare global {
  interface Window {
    CESIUM_BASE_URL?: string;
  }
}

export default function CesiumView({ epsgLon, epsgLat }: { epsgLon: number; epsgLat: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let viewer: { destroy: () => void } | null = null;
    let cancelled = false;
    (async () => {
      window.CESIUM_BASE_URL = "/cesium";
      const Cesium = await import("cesium");
      await import("cesium/Build/Cesium/Widgets/widgets.css");
      if (!ref.current || cancelled) return;
      const instance = new Cesium.Viewer(ref.current, {
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      });
      viewer = instance;
      instance.scene.globe.baseColor = Cesium.Color.fromCssColorString("#1b3a4b");
      instance.scene.backgroundColor = Cesium.Color.fromCssColorString("#08101c");
      instance.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(epsgLon, epsgLat, 2800),
        orientation: {
          heading: Cesium.Math.toRadians(20),
          pitch: Cesium.Math.toRadians(-35),
          roll: 0,
        },
      });
      instance.entities.add({
        name: "Open pit",
        position: Cesium.Cartesian3.fromDegrees(epsgLon, epsgLat, 1200),
        ellipse: {
          semiMajorAxis: 280,
          semiMinorAxis: 240,
          material: Cesium.Color.fromCssColorString("#c9843a").withAlpha(0.45),
          height: 1180,
          extrudedHeight: 1280,
        },
      });
      for (let i = 0; i < 8; i++) {
        const lon = epsgLon + (i - 4) * 0.0012;
        instance.entities.add({
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArrayHeights([lon, epsgLat, 1280, lon, epsgLat + 0.0004, 1140]),
            width: 3,
            material: Cesium.Color.CYAN,
          },
        });
      }
      const gis = await fetch("/api/v1/gis").then((r) => r.json());
      for (const feature of gis.features ?? []) {
        if (feature.geometry.type === "LineString") {
          const flat = feature.geometry.coordinates.flatMap((c: number[]) => [c[0], c[1], 1290]);
          instance.entities.add({
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights(flat),
              width: 2,
              material: Cesium.Color.ORANGE,
            },
          });
        }
        if (feature.geometry.type === "Polygon") {
          const flat = feature.geometry.coordinates[0].flatMap((c: number[]) => [c[0], c[1]]);
          instance.entities.add({
            polygon: {
              hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
              material: Cesium.Color.LIME.withAlpha(0.2),
              outline: true,
              outlineColor: Cesium.Color.LIME,
            },
          });
        }
      }
    })();
    return () => {
      cancelled = true;
      viewer?.destroy();
    };
  }, [epsgLon, epsgLat]);

  return <div ref={ref} className="engine-view" />;
}
