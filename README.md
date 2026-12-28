# MineView Cloud

Уул уурхайн 3D өгөгдлийг браузераар нээж, хуваалцана.

International browser-based 3D mining data viewer and sharing platform.

## Stack

- `frontend/` — React + TypeScript + Vite, Three.js, CesiumJS, Potree-style octree point clouds, VTK.js
- `backend/` — FastAPI, DuckDB analytics, Apache Arrow IPC streaming, PostGIS with SQLite fallback
- `docker-compose.yml` — PostGIS + API + frontend
- `infra/` — multi-region AWS S3 / CloudFront templates

## Local development

```bash
python3 -m pip install -r backend/requirements.txt
npm install
npm --prefix frontend install
npm run samples
npm run cesium
npm run dev
```

Open `http://127.0.0.1:5173` for the commercial landing page and `http://127.0.0.1:5173/app` for the 3D studio.

If PostGIS is not running, the API automatically falls back to SQLite. DuckDB still powers cutoff queries, grade-tonnage curves, timeline comparison, and the offline AI assistant.

## Docker

```bash
docker compose up --build
```

## Tests

```bash
npm test
npm run typecheck
npm run build
```

## Languages and units

UI languages: Монгол (default), English, Русский, 中文, Español, Français.  
Use the header selector, `localStorage`, or `?lang=en` (preserved on share links).  
Toggle metric (`m`, `t`, `g/t`) and imperial (`ft`, `st`, `oz/st`).

## Studio UI

The workspace uses a 48px top bar, collapsible 272px / 304px sidebars, and a bottom tool dock so the 3D view stays clear at 1280×800. Design rules live in `.cursor/skills/mineview-ui-design/SKILL.md`. Press `Cmd/Ctrl+K` for the command palette.

## Open-source integrations

| Library | Role |
| --- | --- |
| `three-mesh-bvh` | Accelerated raycasting for terrain and meshes |
| `3d-tiles-renderer` | OGC 3D Tiles playback |
| `@loaders.gl/las` + `laspy` | Browser and server `.las` / `.laz` import |
| `omf` | Open Mining Format surfaces, points, and lines |
| DuckDB spatial + GeoParquet | Polygon filters and Parquet export |
| `dxf-parser` + `ezdxf` | CAD DXF import in the browser and API |

## Enterprise API

- `GET /api/v1/health`
- `GET/POST /api/v1/projects` (API key)
- `POST /api/v1/projects/:id/datasets`
- `POST /api/v1/shares` / `GET /api/v1/shares/:id`
- `GET /api/v1/openapi.json`
- `GET /api/v1/audit`
- `POST /api/v1/leads` / `GET /api/v1/leads`
- `GET /api/v1/license` / `POST /api/v1/license/activate`

Generate a test key from the Enterprise API modal.

## License

MineView Cloud is proprietary commercial software. See [LICENSE](LICENSE) and [COMMERCIAL_LICENSE.md](COMMERCIAL_LICENSE.md).
Third-party components are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
Activate a signed key from the Enterprise modal or `POST /api/v1/license/activate`.
When no key is configured, the app runs as Trial / Evaluation.
