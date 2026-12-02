import hmac
from fastapi import Header, HTTPException, status

from app.config import get_settings


def verify_ai_service_secret(
    x_ai_service_secret: str | None = Header(default=None),
) -> None:
    settings = get_settings()
    if not x_ai_service_secret or not hmac.compare_digest(
        x_ai_service_secret, settings.ai_service_secret
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing AI service credentials",
        )
