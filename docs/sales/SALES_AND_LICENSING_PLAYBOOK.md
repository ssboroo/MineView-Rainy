# Sales and licensing playbook

This is the founder path from inbound lead to a working customer studio.

## 1. Qualify the lead

Inbound demo requests land in `POST /api/v1/leads`. List them with an API key:

```bash
curl -H "Authorization: Bearer $MINEVIEW_API_KEY" http://127.0.0.1:8000/api/v1/leads
```

The same list appears in the Enterprise modal after generating a test key.

## 2. Quote the plan

- Trial: 30-day evaluation, sample projects, browser upload, share links.
- Pro: $490 / month per site, or 20% off when billed annually. Up to 15 seats.
- Enterprise: custom quote for private cloud or on-prem Docker, PostGIS, S3/CloudFront, API, RBAC, audit, SLA, and unlimited seats.

## 3. Issue a signed key

Set a production secret first:

```bash
export MINEVIEW_LICENSE_SECRET="replace-with-a-long-random-secret"
python backend/scripts/generate_license.py --org "Erdenet Mining" --tier enterprise --seats 50 --days 365
```

Send the `MV1...` key with the commercial agreement. Do not send the secret.

## 4. Onboard in under 15 minutes

1. Deploy with `docker compose -f docker-compose.prod.yml up --build`.
2. Set `MINEVIEW_LICENSE_KEY` to the issued key, or have the customer paste it into Enterprise → License → Activate.
3. Confirm `GET /api/v1/license` shows the customer organization and tier.
4. Open `/app`, import one customer file, and create a `/share/<id>` link for the executive reviewer.
5. Record the API key, license expiry, and share recipient in the customer file.

## 5. Renew or upgrade

Issue a new key with a later expiry or a higher seat count, then activate it.
Expired or tampered keys are rejected by `POST /api/v1/license/activate`.
