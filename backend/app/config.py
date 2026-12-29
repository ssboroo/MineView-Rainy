from functools import lru_cache
from pydantic import Field
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    app_name: str = "MineView Rainy"
    mineview_production: bool = False
    storage_provider: str = "local"
    database_url: str = ""
    sqlite_path: str = str(ROOT / "data" / "mineview.sqlite")
    local_data_dir: str = str(ROOT / "data")
    aws_region: str = "us-east-1"
    demo_topic_arn: str = ""
    aws_s3_bucket: str = ""
    aws_cloudfront_domain: str = ""
    local_signing_secret: str = "mineview-local-dev"
    public_base_url: str = "http://127.0.0.1:8000"
    cors_origins: str = "*"
    bootstrap_api_key: str = ""
    rate_limit_per_minute: int = 600
    min_free_bytes: int = Field(default=1024**3,ge=0)
    max_upload_bytes: int = 64 * 1024 * 1024
    mineview_license_key: str = ""
    mineview_license_secret: str = "mineview-license-dev"
    serve_frontend: bool = True
    mineview_jwt_secret: str = ""
    mineview_require_auth: bool = False
    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"


@lru_cache
def get_settings() -> Settings:
    return Settings()
