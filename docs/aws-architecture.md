# MineView Cloud AWS architecture

MineView Cloud stores 3D mining exports, share metadata, and project records behind a pluggable `StorageAdapter`.

## Providers

- `STORAGE_PROVIDER=local` — filesystem objects + SQLite/PostGIS fallback. Default for development.
- `STORAGE_PROVIDER=s3` — S3 objects, optional CloudFront URLs, presigned PUT/GET for large Leapfrog / Micromine / Deswik / Vulcan / Datamine / GEOVIA exports.

## Multi-region deployment

Parameterize `AWS_REGION` for:

| Region | Typical market |
| --- | --- |
| `ap-southeast-1` | Southeast Asia / Mongolia connectivity |
| `ap-southeast-2` | Australia |
| `us-west-2` | North America |
| `sa-east-1` | Chile, Peru, Latin America |
| `eu-central-1` | Europe / CIS edge |

CloudFront sits in front of the regional bucket. The API issues presigned URLs so browsers upload directly to S3.

## Suggested topology

1. S3 bucket with CORS for `PUT`/`GET` from the MineView origin.
2. CloudFront distribution with the bucket as origin.
3. FastAPI compute (ECS/Fargate or a VM) with `STORAGE_PROVIDER=s3`.
4. PostGIS for project CRS (`EPSG` SRID) and share metadata; DuckDB remains the analytical engine for block models.

See `infra/aws-cloudformation.yaml` and `infra/terraform/main.tf`.
