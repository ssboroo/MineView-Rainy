# Field acceptance guide

Select all related CSV, DAT or TSV tables in one import. Use matching HoleID strings (including leading zeroes), one projected metre CRS and an upward elevation axis. Example columns

- Collar — HoleID,Easting,Northing,RL,EOH
- Survey — HoleID,MD,Azimuth,Dip
- Assay — HoleID,From,To,Cu,Au,Fe,Lithology

Azimuth is clockwise from grid north. Dip is negative down from horizontal. Convert positive-down data before import. Stations use minimum curvature. Where MD zero is absent, the collar direction or first station is extended to zero. The last tangent continues to EOH. Compare surveyed toes and assay boundaries against an independently desurveyed export. No magnetic or grid correction is inferred.

Measure → Volume uses complete source geometry, independent of visual clipping. A alone requires one consistently wound, edge-closed shell without self-intersections. Self-intersections are not tested. A and B must be single-valued triangulated elevations. Only common XY is integrated. Cut is positive A minus B, fill is positive B minus A. Total is their sum. At most 300,000 triangles combined. Check the units and source mesh precision first. OMF v1 tensor grids use the full rectangular cell envelope, including inactive cells. No grade or active mask is inferred. Verify origin, three axes, first and last cell centres and widths before field use.

## Private sharing

In production an administrator provisions a separate account with role `external`. Enter that account's email when creating the link. An empty recipient field leaves the link available to ordinary workspace accounts. External accounts require a matching recipient and have no general project access. Deliver any passcode separately. Browser rendering transfers original files, so view-only controls cannot prevent copying.

New shares support 64 files up to 512 MiB combined via multipart. The OMF converter retains the separate 64 MiB default. Keep the data volume persistent and shared across workers. Budget for temporary uploads and final copies. Enforce ingress limits at the reverse proxy. Download tickets last 15 minutes and allow byte ranges within a single view. Expiry and revocation deny new requests but do not erase stored files. Apply a storage retention policy to share-files alongside database backups. Legacy inline shares still open.

Before rollout, test with an authorized external recipient using a separate browser on the deployment domain. Verify login, denial for a different account, upload limits, network interruption, checksum, memory while opening the largest model, layer alignment, passcode, expiry and revocation. Run these checks on de-identified site exports with independently known coordinates and volumes.
