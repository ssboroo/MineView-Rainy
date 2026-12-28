# Imported block reports

In the studio at /app, import CSV or tab-separated DAT and open Grade or Report. The first successful file batch replaces the example scene. Additional batches add layers. Select the source by filename and ordinal. Each file retains separate metal, inclusive cutoff, and lithology selections. The report follows these filters, independent of camera, visual clipping and layer visibility.

Coordinates and positive cell dimensions are required in metres. X/Y/Z and XC/YC/ZC are recognized. DX/DY/DZ may also be XINC/YINC/ZINC. The parser detects commas, semicolons or tabs from the header. Decimal commas work with semicolons or tabs. Each record must occupy one line. Repeated coordinates are not deduplicated.

The file should supply density in t/m³ (density, SG or rho), Cu and Fe as percentages, Au as g/t, and optionally lithology or rock. Grade filtering is offered only for columns with complete nonnegative values. Missing, negative or zero density suppresses tonnage and weighted average for any selection containing that row. Block volume is DX × DY × DZ. Mass is volume × density. The grade average weights by mass. No recovery, dilution, resource classification or geological certification is implied.

CSV contains the selected normalized rows and 1-based source data row numbers. JSON contains a metric summary and filter state. Both are created locally. Parquet sends the selected rows to the same site's conversion API and is limited to 100,000 rows and 32 MiB per request. The server returns a typed file without registering a dataset. In private mode this POST requires engineer or admin access. Sharing embeds the original files and filters, so only share with people authorized to receive all rows. The separate geology and Copilot panels still use demonstration data.

With the frontend built and the API serving it locally, run CHROME_PATH=/path/to/chrome node scripts/verify-blocks.mjs against a disposable test database. This creates a synthetic share. Run npm --prefix frontend test for the 100,000-row synthetic grid regression. It checks parser, instance matrices and aggregation, not browser frame rate.
