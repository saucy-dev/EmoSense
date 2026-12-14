from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.common import HealthResponse, ModelInfoResponse
from app.services.system import build_health_status, build_model_info

router = APIRouter(tags=["system"])


@router.get("/health", response_model=HealthResponse)
def get_health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return API availability, database connectivity, and ML readiness."""
    return build_health_status(settings)


@router.get("/model/info", response_model=ModelInfoResponse)
def get_model_info(settings: Settings = Depends(get_settings)) -> ModelInfoResponse:
    """Return model metadata and fusion configuration (no weights loaded)."""
    return build_model_info(settings)
