# MineView Cloud commercial licensing

MineView Cloud is commercially licensed software. Use of the product in
production, customer deployments, or paid services requires a valid license
agreement and, where applicable, a signed license key.

## Tiers

### Trial / Evaluation
- Default when `MINEVIEW_LICENSE_KEY` is unset.
- Intended for evaluation, local development, and acceptance testing.
- Includes the 3D studio, Cesium globe, AI assistant, and share links.
- Seat limit: 3.

### Pro
- SaaS or single-site production use.
- Adds the Enterprise API.
- Seat limit: 15 unless the issued key states otherwise.

### Enterprise
- Production SaaS, on-premise, or multi-site deployments.
- Adds AWS S3 storage entitlement and custom branding.
- Seat limit: 50 unless the issued key states otherwise.

### OEM
- Available only under a separate OEM agreement.
- Permits embedding MineView Cloud inside a licensee product under the
  branding, seat, and redistribution terms in that agreement.

## License keys

Keys use the format `MV1.<payload>.<signature>` and are signed with
HMAC-SHA256. Issue a key with:

```bash
python backend/scripts/generate_license.py --org "Erdenet Mining" --tier enterprise --seats 50 --days 365
```

Set `MINEVIEW_LICENSE_SECRET` in production. Activate a key with
`POST /api/v1/license/activate` or from the Enterprise modal.

## Contact

Commercial terms, invoicing, and OEM agreements are issued by MineView Cloud.
This document describes the product tiers; the signed agreement controls if
the two differ.
