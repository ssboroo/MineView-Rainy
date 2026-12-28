# syntax=docker/dockerfile:1

FROM node:22-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm --prefix frontend ci
COPY frontend ./frontend
COPY scripts ./scripts
RUN npm --prefix frontend run build && node scripts/copy-cesium.mjs && cp -R frontend/public/cesium frontend/dist/cesium

FROM python:3.12-slim AS runtime
RUN useradd --create-home --uid 10001 mineview
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend ./backend
COPY --from=frontend /src/frontend/dist ./frontend/dist
RUN mkdir -p /app/backend/data && chown -R mineview:mineview /app
USER mineview
ENV PYTHONPATH=/app/backend
ENV SERVE_FRONTEND=true
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
