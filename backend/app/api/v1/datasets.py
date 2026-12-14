from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.datasets import (
    ColumnMappingRequest,
    DatasetConfirmRequest,
    DatasetConfirmResponse,
    DatasetDetailResponse,
    DatasetPreviewResponse,
    DatasetRead,
    DatasetStageResponse,
)
from app.services.datasets import (
    confirm_staged_dataset,
    delete_dataset,
    get_dataset_detail,
    list_datasets,
    preview_staged_dataset,
    stage_csv_upload,
)

router = APIRouter(prefix="/datasets", tags=["datasets"])


@router.post(
    "",
    response_model=DatasetStageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_dataset(
    file: UploadFile = File(...),
    name: str | None = Form(default=None),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DatasetStageResponse:
    """Upload and stage a CSV file, returning detected columns and sample rows."""
    return await stage_csv_upload(db, settings, file, name)


@router.post("/{dataset_id}/preview", response_model=DatasetPreviewResponse)
def preview_dataset_endpoint(
    dataset_id: UUID,
    mapping: ColumnMappingRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DatasetPreviewResponse:
    """Validate column mappings on a staged CSV without persisting messages."""
    return preview_staged_dataset(db, settings, dataset_id, mapping)


@router.post("/{dataset_id}/confirm", response_model=DatasetConfirmResponse)
def confirm_dataset_endpoint(
    dataset_id: UUID,
    payload: DatasetConfirmRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DatasetConfirmResponse:
    """Persist validated messages to PostgreSQL and mark dataset as imported."""
    return confirm_staged_dataset(db, settings, dataset_id, payload)


@router.get("", response_model=list[DatasetRead])
def list_datasets_endpoint(db: Session = Depends(get_db)) -> list[DatasetRead]:
    """List all non-deleted datasets."""
    return list_datasets(db)


@router.get("/{dataset_id}", response_model=DatasetDetailResponse)
def get_dataset_endpoint(
    dataset_id: UUID,
    db: Session = Depends(get_db),
) -> DatasetDetailResponse:
    """Get dataset metadata and sample preserved messages."""
    return get_dataset_detail(db, dataset_id)


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset_endpoint(
    dataset_id: UUID,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Delete dataset and all associated records."""
    delete_dataset(db, settings, dataset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
