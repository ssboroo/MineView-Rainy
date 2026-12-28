# Third-party licenses

MineView Cloud itself is commercially licensed. The following direct
dependencies remain under their own licenses.

## Frontend

| Package | License |
| --- | --- |
| react, react-dom, react-router-dom | MIT |
| three, three-mesh-bvh, 3d-tiles-renderer | MIT |
| cesium | Apache-2.0 |
| @kitware/vtk.js | BSD-3-Clause |
| apache-arrow | Apache-2.0 |
| @loaders.gl/core, @loaders.gl/las | MIT |
| dxf-parser | MIT |
| lucide-react | ISC |
| cmdk | MIT |
| @radix-ui/* | MIT |
| tailwindcss, @tailwindcss/vite | MIT |
| clsx, tailwind-merge, class-variance-authority | MIT |
| vite, @vitejs/plugin-react, typescript | MIT / Apache-2.0 |

## Backend

| Package | License |
| --- | --- |
| fastapi, pydantic, pydantic-settings, starlette | MIT |
| uvicorn | BSD-3-Clause |
| sqlalchemy, geoalchemy2 | MIT |
| duckdb | MIT |
| pyarrow | Apache-2.0 |
| pandas, numpy | BSD-3-Clause |
| boto3 | Apache-2.0 |
| shapely | BSD-3-Clause |
| laspy | BSD-2-Clause |
| ezdxf | MIT |
| omf | MIT |
| psycopg | LGPL-3.0 |
| pytest, httpx | MIT / BSD |

`psycopg` is used only as the PostgreSQL driver and is licensed under
LGPL-3.0. It is not a GPL or AGPL dependency. No direct dependency in this
repository is licensed under GPL or AGPL.

CesiumJS also ships its own third-party notices in the Cesium distribution.
