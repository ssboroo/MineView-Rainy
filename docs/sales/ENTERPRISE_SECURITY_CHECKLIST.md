# MineView Cloud enterprise security checklist

Use this sheet for IT and InfoSec procurement reviews.

## Deployment

- Production can run as a single Docker service behind TLS, or as app + PostGIS.
- On-premise Docker is supported. AWS private cloud uses S3 and CloudFront.
- The API serves the built frontend and SPA routes `/`, `/app`, and `/share/<id>`.

## Identity and access

- Enterprise API routes that mutate or list protected data require an API key.
- Share links support viewer, commenter, and editor roles, expiry, and passcodes.
- Commercial license keys are HMAC-SHA256 signed and can be revoked by expiry.

## Data protection

- Browser traffic should terminate TLS at the load balancer or reverse proxy.
- S3 deployments rely on bucket encryption at rest and HTTPS in transit.
- Local deployments store datasets under the configured data directory.
- Uploads are size-limited and filenames are sanitized.

## Audit and operations

- API key creation, share creation, imports, AI queries, license activation, and lead capture are written to the audit log.
- `/api/v1/health` is liveness. `/api/v1/ready` checks DuckDB and the storage adapter.
- Security headers include `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy`.
- Public and API routes are rate-limited.

## Open-source posture

- Direct dependencies are attributed in `THIRD_PARTY_LICENSES.md`.
- The license compliance check fails CI if a direct dependency declares GPL or AGPL.
- `psycopg` is LGPL-3.0 and is used only as the PostgreSQL driver.

## Customer responsibilities

- Set `MINEVIEW_LICENSE_SECRET` and `CORS_ORIGINS` in production.
- Terminate TLS, restrict network access, and rotate API keys.
- Keep PostGIS and object storage credentials outside the image.
