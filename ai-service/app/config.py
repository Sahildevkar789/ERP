from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "RetailFlow ERP AI Service"
    app_version: str = "0.1.0"
    ai_service_secret: str = "dev_internal_ai_service_secret_replace_in_production"
    model_path: str = "./app/models/saved"
    chroma_path: str = "./chroma_data"
    embedding_model: str = "all-MiniLM-L6-v2"
    llm_provider: str = "grounded_local"
    llm_api_key: str = ""
    llm_model: str = ""
    llm_base_url: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
