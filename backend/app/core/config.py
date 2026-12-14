from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Community Emotion Intelligence API"
    app_version: str = "0.1.0"
    environment: str = "development"
    log_level: str = "INFO"

    # Must be provided via DATABASE_URL environment variable in non-test environments
    database_url: str = Field(default="")

    cors_origins: str = "http://localhost:3000"

    # CSV upload limits
    max_upload_size_bytes: int = 10 * 1024 * 1024  # 10 MB
    max_csv_rows: int = 50000
    upload_temp_dir: str = ""
    staged_upload_ttl_seconds: int = 3600

    # Model metadata configuration (actual artifact loading is deferred to Milestone 4)
    model_dir: str = ".."
    model_version: str = "hinemo-fusion-v1"
    fusion_alpha_lexical: float = 0.53
    fusion_weight_xlmr: float = 0.47
    ml_enabled: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
