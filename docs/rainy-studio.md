# MineView Rainy

![Dark wordmark](../frontend/public/brand/mineview-graphite.svg)
![Light wordmark](../frontend/public/brand/mineview-white.svg)

Rainy Studio · [business@rainy.studio](mailto:business@rainy.studio)

Use the layered bench mark from [favicon.svg](../frontend/public/favicon.svg) for compact icons. The central diamond represents the mineral lens. Keep one quarter of the icon width clear around the mark. Use graphite #15161A and white #FFFFFF for workspaces, copper #F76816 for accents, and deep orange #CE4904 for primary controls. Use IBM Plex Sans or Segoe UI for labels and tabular figures for measured values.

## Working with the studio

- Select the language at the right edge of the header. The URL and local preference follow the selection. Supported codes are mn, en, zh, fr, ru, es, de and pt. Data labels, AI responses and external map content may retain the source language.
- Use Split view to orbit in the upper left. The upper right follows that camera with translucent surfaces. Plan and section are orthographic. The azimuth rotates a vertical clipping plane through the scene center. A–A′ indicates direction. This is a clipped view, not a geological interpolation.
- Present opens a static illustration for the built-in pit. Use 3D or move the timeline to return to the actual scene. Use the expand icon for browser fullscreen and Escape to leave. The demo phases apply progressively lower elevation ceilings. Metrics use visible demo blocks after grade, lithology and phase filters, independent of clipping.
- The CesiumJS map starts with an ellipsoid. Set VITE_TERRAIN_URL to a compatible Cesium terrain service before building for actual relief. Satellite tiles require connectivity. Demo GIS and boreholes are illustrative. The section button switches to the local model, without transforming the map into section geometry.
- The built-in synthetic scene and backend analytics are distinct fixtures. Copilot is the existing server demo parser. Do not use its answers or the sample exports as project estimates.

## Browser captures

![Presentation cover](rainy-cover.jpg)
![Split view](rainy-split.jpg)
