# Imported block reports

In the studio at /app, import CSV or tab-separated DAT and open Grade or Report. The first successful file batch replaces the example scene. Additional batches add layers. Select the source by filename and ordinal. Each file retains separate metal, inclusive cutoff, and lithology selections. The report follows these filters, independent of camera, visual clipping and layer visibility.

Coordinates and positive cell dimensions are required in metres. X/Y/Z and XC/YC/ZC are recognized. DX/DY/DZ may also be XINC/YINC/ZINC. The parser detects commas, semicolons or tabs from the header. Decimal commas work with semicolons or tabs. Each record must occupy one line. Repeated coordinates are not deduplicated.

The file should supply density in t/m³ (density, SG or rho), Cu and Fe as percentages, Au as g/t, and optionally lithology or rock. Grade filtering is offered only for columns with complete nonnegative values. Missing, negative or zero density suppresses tonnage and weighted average for any selection containing that row. Block volume is DX × DY × DZ. Mass is volume × density. The grade average weights by mass. No recovery, dilution, resource classification or geological certification is implied.

CSV contains the selected normalized rows and 1-based source data row numbers. JSON contains a metric summary and filter state. Both are created locally. Parquet sends the selected rows to the same site's conversion API and is limited to 100,000 rows and 32 MiB per request. The server returns a typed file without registering a dataset. In private mode this POST requires engineer or admin access. Sharing embeds the original files and filters, so only share with people authorized to receive all rows. The separate geology and Copilot panels still use demonstration data.

With the frontend built and the API serving it locally, run CHROME_PATH=/path/to/chrome node scripts/verify-blocks.mjs against a disposable test database. This creates a synthetic share. Run npm --prefix frontend test for the 100,000-row synthetic grid regression. It checks parser, instance matrices and aggregation, not browser frame rate.

## Disk-backed models

Use Import and select one Parquet block table or one large CSV, DAT or TSV at a time. All Parquet files and detected block tables at least 8 MiB go to the server as a streamed request. The byte limit is 16 GiB, independent of the smaller limits for legacy import, export and sharing. Use Parquet for very large models. Uploading requires engineer access in production. In development unauthenticated users share a guest identity, so never expose that profile to customers.

Required columns are X, Y, Z block centres and positive DX, DY, DZ in metres. Use standard dot decimals. Optional fields include Density in t/m³, Cu and Fe in percent, Au in g/t, Lithology and Stage. A metal must be defined and nonnegative throughout the source. Missing or nonpositive density suppresses mass and average grade for affected selections. Stage accepts one consistent sequence of integers, YYYY Q1, YYYY-MM or YYYY-MM-DD. Up to 4,096 stages and 4,096 rock codes per file are supported. Use one projected metre CRS.

- The report, JSON summary and 4D counts use all matching rows on disk. The viewport and Cesium display up to 8,192 actual block centres per model. The sample is deterministic within a stored model. It is not a guarantee of coverage for thin veins or rare phases.
- Zoom and pan in local 3D, then choose Filter XY around target in Report. This limits both the totals and the sample to a square centred on the orbit target, with side length half the camera distance. All depths are included. The displayed bounds are xmin, xmax, ymin, ymax. Use All under the XY bounds to clear the spatial filter. When at most 8,192 blocks match, all are sent. Visual clipping alone does not change totals.
- Change grade or lithology to run a new scan. Time changes reuse up to 128 partition-level grouped results per worker. Unfiltered phase totals are also saved atomically per metal in each immutable model directory, so reopening across restarts avoids another scan. Never edit the underlying Parquet files in place. A query on a rare subset can also require a full scan to obtain enough display points.
- Use Import to reopen a stored model by name after a reload or restart. Only the uploading identity can access it in production. Delete from this list after closing the model. Reopening restores data, not camera or filter state. Sharing, raw CSV export and selected Parquet export are disabled for disk-backed models. Keep your original source file.

### Operations and reproducibility

Persist LOCAL_DATA_DIR/large-blocks and back up its metadata alongside the normalized tables. Each runtime worker allows one ingest and one scan at a time, each using a two-thread DuckDB connection with a 768 MB buffer budget. Other allocations and concurrent workers need additional RAM. Reserve space for the upload, normalized Parquet, sample pool and spill files. Configure outer proxies for streaming request bodies and long response times. Keep an eye on disk space and remove incomplete directories without meta.json only while import workers are stopped. A terminated upload has no resume protocol.

From the repo root with backend dependencies installed, run these commands against the local app at port 8000. Do not use an existing customer database for these fixtures.

```sh
python scripts/generate-100m.py
CHROME_PATH=/path/to/chrome node scripts/verify-large.mjs
REOPEN=1 CHROME_PATH=/path/to/chrome node scripts/verify-large.mjs
WIDE=1 python scripts/generate-100m.py
MODEL_PATH=Basin100M-wide.parquet CHROME_PATH=/path/to/chrome node scripts/verify-large.mjs
```

The regular fixture has 1000 × 1000 × 100 cells, ten alternating stages, density 2.5 and 125 m³ per cell. Expect 31.25 billion tonnes overall, 6.25 billion through stage 2 and 25 billion remaining. WIDE varies the copper grades and disables compression. Test production hardware separately with your actual models, schema, network and concurrency. These are synthetic performance checks, not mineral resource estimates.

## Partitioned datasets

Use one application worker per local data directory. Import 2–128 disjoint rectangular partitions under the same account, one at a time. Each upload has its own 16 GiB limit and can be retried independently. In Import, select the stored parts, enter a model name, click Combine and open the new entry. The manifest references existing files without copying the blocks. A source cannot be deleted while referenced. Deleting the combined entry preserves its parts.

Use the same projected coordinate system, units, height datum, grade conventions and schedule format in every part. These physical conventions must be checked by the operator. The server rejects nested collections, repeated IDs, intersecting 3D bounding boxes, mixed scheduled and unscheduled files and incompatible date formats. Adjacent faces may touch. Irregular but disjoint shapes whose bounding boxes overlap need to be repartitioned. Only metals complete across all parts are selectable.

The server skips irrelevant bounds, phases, lithologies and grade maxima, scans remaining partitions sequentially on cache misses and combines weighted mass and grade numerators. Samples are allocated proportionally to matching row counts. Tiny populations can receive no sample points. Totals include them. Row IDs receive a cumulative partition offset. The 8,192 point limit applies once to the entire combination. This is local disk partitioning, not distributed execution.

### Billion-row verification

Run in a disposable Linux checkout with backend requirements installed. Use a fresh test directory and one local server, without customer data. From the repository root:

```sh
export LOCAL_DATA_DIR="$(mktemp -d)"
python scripts/generate-billion.py "$LOCAL_DATA_DIR"
python scripts/check-partitions.py "$LOCAL_DATA_DIR"
# After building the frontend, start the test server:
(cd backend && uvicorn app.main:app --host 127.0.0.1 --port 8000)
# From a second terminal in the repository:
BILLION=1 CHROME_PATH=/path/to/chrome node scripts/verify-large.mjs
```

The fixture writes ten separate normalized Parquet partitions with distinct eastings and grades. Each holds 100 million regular 5 m blocks. Delta encoding and repeated columns make this fixture extremely compressible. It bypasses raw upload and normalization; the separate WIDE test exercises that path at 100 million rows. No aggregate answers are supplied. Validate 1 billion rows, 312.5 billion synthetic tonnes, 0.55% Cu, five cumulative stages, a 400-row XY selection, and a second scan after clearing memory cache. Browser verification combines the parts again and runs the 3D, Cesium and 4D flow. Performance on heterogeneous data, multiple simultaneous users and prolonged loads requires a separate site trial.
