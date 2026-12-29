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

## Scheduled block models and Cesium

Import a block table with X,Y,Z,DX,DY,DZ and an optional Stage, Phase, Period, MiningPeriod or MiningDate column. Use one consistent format per source. Supported values include nonnegative integers, 2026 Q3, 2026-07 or 2026-07-01. Each block is assigned to exactly one extraction period. Missing dates and mixed formats are rejected. Use density in t/m³ for tonnes.

Choose the active file in Report. Its bottom 4D bar controls only this source. Period selects one phase, Cumulative includes that phase and earlier phases, Remaining selects strictly later phases. All clears the time filter. Grade and rock filters still apply. Playback steps through distinct periods at 0.5–4× and stops at the end. It does not interpolate progress or model rehandling. Shares persist the filters and CRS. Use CSV to retain the phase column.

Select the matching EPSG in the header before entering CesiumJS 3D. UTM 48N, 19S, MGA94 zone 50, NAD83 zone 12 and WGS84 longitude/latitude are supported. For geographic input only X/Y are degrees. Dimensions are metres. Z is interpreted as ellipsoid height in metres. No geoid, epoch or survey grid correction is applied. Confirm alignment with site control points. Geographic mode displays the active filtered block centres, up to 50,000 uniformly sampled by input order. The counter shows drawn / selected. Quantities always use all selected rows. Recenter with ◎ after changing selection. X-Ray ignores depth occlusion. Satellite failure leaves bundled Natural Earth imagery. Terrain needs VITE_TERRAIN_URL at build time.

Run CHROME_PATH=/path/to/chrome node scripts/verify-schedule.mjs with a built local app at port 8000. This uses a synthetic model, with external satellite tiles blocked.

## Deployment acceptance and recovery

Use one app worker and a persistent data volume per organization. Release only after a successful production drill and site acceptance. Keep the service on loopback behind the organization's HTTPS proxy. Ensure the proxy forwards the host, scheme and validated source address. Suppress access-log query strings for authenticated links. The application uses request IDs and route templates for telemetry. The production app requires a separate PostgreSQL/PostGIS instance. Local storage is the default in the example. If using S3, also protect the persistent local model and share data.

Keep at least MIN_FREE_BYTES available on the application volume (default 1 GiB). A failing disk check returns 503 on /api/v1/ready. An upload that would cross the reserve returns 507. Indexing and temporary files can require more space than the source file. Monitor volume use separately. Only one large model import runs at a time. Up to 32 selection requests may be active or waiting per worker. The server processes scans sequentially. Overload returns 429 and a queue wait exceeding 15 seconds returns 503. Respect Retry-After for read-only queries. Do not automatically repeat writes.

For an offline backup, stop new writes and the application, dump PostgreSQL with pg_dump in custom format, archive the entire persistent data directory and separately preserve object storage and deployment secrets. Restart only after both snapshots have completed. Restore into a fresh database and empty volume, using the matching application revision. Run migrations, readiness, login, revoked-link checks and independent model totals before directing traffic. Do not replace the only live copy. Retain the prior application image and matching data snapshot for rollback.

Run the repeatable drill from the repo root with the backend dependencies and compatible PostgreSQL client tools installed. Use an isolated local PostGIS test server with database creation privileges, PGUSER, PGPASSWORD and PGPORT. Run `bash scripts/postgis-drill.sh`. It creates and removes two randomly named test databases, opens a single-view link concurrently, and restores both database and model files. It never targets the configured live DATABASE_URL. A test fixture is not a customer backup.

For local pressure testing, open the wide fixture described in imported-blocks.md in a disposable development server at 127.0.0.1:8000. Run `python scripts/load-drill.py` with the backend environment. Check response counts, health latency and recovery. Test sustained traffic, proxy request limits, GPU rendering, failure recovery, and actual site data separately on deployment hardware.
