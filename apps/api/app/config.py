from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/lendina"
    jwt_secret: str = "change-me-in-production"
    jwt_expire_hours: int = 12
    # Comma-separated origins allowed to call the API directly (the Next.js site calls it server-side).
    cors_origins: str = "http://localhost:3000"
    environment: str = "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
