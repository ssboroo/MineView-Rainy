import os
from pathlib import Path

TEST_DB = Path("/tmp/mineview-test.duckdb")
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["MINEVIEW_DUCKDB"] = str(TEST_DB)
