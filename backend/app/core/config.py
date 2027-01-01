"""Application configuration loaded from environment variables."""
from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    app_name: str = "Usmania Islamic Center Financial Management System"
    currency: str = "Rand"

    # Database
    database_url: str = "sqlite:///./uic_dev.db"

    # Auth / JWT
    jwt_secret_key: str = "CHANGE_ME_IN_PRODUCTION_USE_64_CHAR_SECRET"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480

    # Cookie
    cookie_name: str = "uic_access_token"
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    cookie_domain: str | None = None

    # CORS
    cors_origins: str = "http://localhost:3000"

    # ImageKit
    imagekit_public_key: str = ""
    imagekit_private_key: str = ""
    imagekit_url_endpoint: str = ""
    imagekit_upload_folder: str = "/uic-receipts"
    max_receipt_size_mb: int = 5

    # Rate Limiting
    login_rate_limit_max_attempts: int = 10
    login_rate_limit_window_seconds: int = 300
    api_rate_limit_max_requests: int = 180
    api_rate_limit_window_seconds: int = 60

    # Optional seed admin vars
    seed_admin_username: str = "superadmin"
    seed_admin_email: str = "admin@usmaniaislamiccenter.org"
    seed_admin_password: str = ""
    seed_admin_full_name: str = "Super Administrator"

    @field_validator("*", mode="before")
    @classmethod
    def strip_env_strings(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip()
        return v

    @field_validator("cookie_domain", mode="before")
    @classmethod
    def empty_str_to_none(cls, v: object) -> object:
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        return url

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def is_imagekit_configured(self) -> bool:
        return bool(
            self.imagekit_public_key
            and self.imagekit_private_key
            and self.imagekit_url_endpoint
        )

    @property
    def max_receipt_size_bytes(self) -> int:
        return self.max_receipt_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
