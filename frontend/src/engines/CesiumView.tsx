import { useEffect, useRef } from "react";

declare global {
  interface Window {
    CESIUM_BASE_URL?: string;
  }
}

export default function CesiumView({ epsgLon, epsgLat, siteLabel }: { epsgLon: number; epsgLat: number; siteLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let viewer: { destroy: () => void } | null = null;
    let cancelled = false;
    (async () => {
      window.CESIUM_BASE_URL = "/cesium";
      const Cesium = await import("cesium");
      await import("cesium/Build/Cesium/Widgets/widgets.css");
      if (!ref.current || cancelled) return;

      const imagery = await Cesium.TileMapServiceImageryProvider.fromUrl(
        Cesium.buildModuleUrl("Assets/Textures/NaturalEarthII"),
      );
      const satellite = new Cesium.UrlTemplateImageryProvider({
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        maximumLevel: 18,
        credit: "Esri World Imagery",
      });
      const instance = new Cesium.Viewer(ref.current, {
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        baseLayer: new Cesium.ImageryLayer(imagery),
        terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      });
      viewer = instance;
      instance.imageryLayers.addImageryProvider(satellite);
      instance.scene.globe.enableLighting = true;
      instance.scene.globe.showGroundAtmosphere = true;
      instance.scene.globe.baseColor = Cesium.Color.fromCssColorString("#1d4e89");
      instance.scene.backgroundColor = Cesium.Color.fromCssColorString("#071018");
      if (instance.scene.skyAtmosphere) instance.scene.skyAtmosphere.show = true;
      if (instance.scene.sun) instance.scene.sun.show = true;
      instance.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(epsgLon - 18, epsgLat - 12, 7_500_000),
        orientation: {
          heading: 0,
          pitch: Cesium.Math.toRadians(-78),
          roll: 0,
        },
      });
      window.setTimeout(() => {
        if (cancelled) return;
        instance.camera.flyToBoundingSphere(
          new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(epsgLon, epsgLat, 0), 1800),
          {
            duration: 1.8,
            offset: new Cesium.HeadingPitchRange(
              Cesium.Math.toRadians(22),
              Cesium.Math.toRadians(-38),
              4200,
            ),
          },
        );
      }, 700);
      instance.entities.add({
        position: Cesium.Cartesian3.fromDegrees(epsgLon, epsgLat, 1200),
        point: {
          pixelSize: 14,
          color: Cesium.Color.fromCssColorString("#f59e0b"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: siteLabel,
          font: "13px sans-serif",
          fillColor: Cesium.Color.WHITE,
          pixelOffset: new Cesium.Cartesian2(0, -18),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("#0f1623").withAlpha(0.75),
        },
      });

      instance.entities.add({
        name: "Open pit",
        position: Cesium.Cartesian3.fromDegrees(epsgLon, epsgLat, 0),
        ellipse: {
          semiMajorAxis: 420,
          semiMinorAxis: 340,
          material: Cesium.Color.fromCssColorString("#f59e0b").withAlpha(0.55),
          outline: true,
          outlineColor: Cesium.Color.fromCssColorString("#fde68a"),
          height: 0,
        },
      });
      for (let i = 0; i < 10; i++) {
        const lon = epsgLon + ((i % 5) - 2) * 0.0011;
        const lat = epsgLat + (Math.floor(i / 5) - 0.5) * 0.0014;
        instance.entities.add({
          position: Cesium.Cartesian3.fromDegrees(lon, lat, 40),
          point: {
            pixelSize: 10,
            color: Cesium.Color.CYAN,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 1,
          },
          label: {
            text: `DH-${i + 1}`,
            font: "11px sans-serif",
            fillColor: Cesium.Color.WHITE,
            pixelOffset: new Cesium.Cartesian2(0, -14),
            showBackground: true,
            backgroundColor: Cesium.Color.fromCssColorString("#0f1623").withAlpha(0.7),
          },
        });
      }
      const gis = await fetch("/api/v1/gis").then((r) => r.json());
      for (const feature of gis.features ?? []) {
        if (feature.geometry.type === "LineString") {
          const flat = feature.geometry.coordinates.flatMap((c: number[]) => [c[0], c[1]]);
          instance.entities.add({
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArray(flat),
              width: 3,
              material: Cesium.Color.fromCssColorString("#f59e0b"),
              clampToGround: true,
            },
          });
        }
        if (feature.geometry.type === "Polygon") {
          const flat = feature.geometry.coordinates[0].flatMap((c: number[]) => [c[0], c[1]]);
          instance.entities.add({
            polygon: {
              hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
              material: Cesium.Color.fromCssColorString("#34d399").withAlpha(0.28),
              outline: true,
              outlineColor: Cesium.Color.fromCssColorString("#6ee7b7"),
            },
          });
        }
      }
    })();
    return () => {
      cancelled = true;
      viewer?.destroy();
    };
  }, [epsgLon, epsgLat, siteLabel]);

  return <div ref={ref} className="engine-view" />;
}
