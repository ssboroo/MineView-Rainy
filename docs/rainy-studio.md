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

## Production profile

Use one organization per deployment with a new PostGIS database. Do not reuse a demo database. The root route is the public landing page. The private workspace is at /app. Production share links require a signed-in account. Viewer accounts can read, engineers can submit analyses and modify project data, and administrator accounts manage users, API keys and license activation. Project-level tenant isolation is not provided.

1. Supply POSTGRES_PASSWORD and DATABASE_URL for the same PostGIS instance. Use the postgresql+psycopg scheme. Supply separate, randomly generated MINEVIEW_JWT_SECRET, LOCAL_SIGNING_SECRET and MINEVIEW_LICENSE_SECRET values of at least 32 characters via the deployment secret store. Preserve the license issuer secret where applicable. Set PUBLIC_BASE_URL to the HTTPS origin with no trailing slash.
2. Run docker compose -f docker-compose.prod.yml config --quiet, then docker compose -f docker-compose.prod.yml up -d --build. The app binds to loopback. Terminate TLS and forward the original host and scheme at the trusted proxy. Do not expose the development compose service.
3. Run docker compose -f docker-compose.prod.yml exec app python backend/scripts/create_admin.py from the host console for the first administrator. Provision staff via the authenticated registration API. Set VITE_TERRAIN_URL at frontend build time if a terrain service is available.
4. Check /api/v1/ready, sign-in and sign-out, a non-admin account, import, and storage persistence after restarting. Exercise backup restoration on isolated infrastructure before accepting real customer data. Validate site coordinates, reporting accuracy and workload size on representative models before permitting commercial use.

The production profile does not deploy infrastructure, start billing, or certify geological results.
