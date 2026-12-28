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

Open `http://127.0.0.1:5173`.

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

## Enterprise API

- `GET /api/v1/health`
- `GET/POST /api/v1/projects` (API key)
- `POST /api/v1/projects/:id/datasets`
- `POST /api/v1/shares` / `GET /api/v1/shares/:id`
- `GET /api/v1/openapi.json`
- `GET /api/v1/audit`

Generate a test key from the Enterprise API modal.
