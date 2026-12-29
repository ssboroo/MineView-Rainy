# MineView deployment

Deploy stack.json only in an approved region after checking account eligibility for EC2, IAM instance profiles, SSM, S3 and CloudFormation. Pass a public subnet with a route to an internet gateway and its VPC, acknowledge IAM creation, and set Release to the tested main commit containing this directory. Use ap-southeast-2 and the existing private Sydney model bucket. The directory name is retained for compatibility. Keep the instance and the bucket in the same region. The stack creates chargeable resources on a paid plan. It does not upgrade the plan.

Point mv-origin.rainy.studio via a DNS-only A record to Address. Caddy needs inbound 80 and 443. Update the record after stop/start if the public address changes. Keep 5432 and 8000 private. Check cloud-init status and docker compose logs over Session Manager. Verify /api/v1/ready before directing traffic. Stack creation alone does not verify application readiness.

Create the first administrator from an interactive Session Manager shell. Do not log the token or put passwords in command arguments.

```sh
cd /opt/mineview/current/infra/tokyo
docker compose --env-file /opt/mineview/runtime.env exec api python -c 'from app.auth import register_user; import getpass; register_user(input("Email "),getpass.getpass(),"admin"); print("Created")'
```

Pages builds from main at repository root. Use npm --prefix frontend ci && node scripts/copy-cesium.mjs && npm --prefix frontend run build with frontend/dist as output. Bind mineview.rainy.studio and app, api, docs, admin under it as individual Pages domains. Use a CNAME to mineview-rainy.pages.dev for each and verify certificates. Pages Functions proxy /api/* to the origin. Sign in separately on each protected hostname.

For the manual Sydney release workflow use the protected sydney environment with MINEVIEW_INSTANCE, CLOUDFLARE_ACCOUNT_ID, scoped AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY for SSM on the single instance, and a Pages-scoped CLOUDFLARE_API_TOKEN. Prefer Git integration alone for front-end updates.

Back up PostGIS, local Parquet volumes and runtime.env before replacing the instance. Stopping compute does not remove storage costs. Stack deletion retains the model bucket and root disk. Restore and verify before retiring these manually.
