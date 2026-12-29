FROM python:3.12-slim AS runtime
RUN useradd --create-home --uid 10001 mineview
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend ./backend

RUN mkdir -p /app/backend/data && chown -R mineview:mineview /app
USER mineview
ENV PYTHONPATH=/app/backend
ENV SERVE_FRONTEND=false
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/ready')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
