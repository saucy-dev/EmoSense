import logging
import tempfile
import time
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.models import Dataset, Message
from app.schemas.datasets import (
    ColumnMappingRequest,
    DatasetConfirmRequest,
    DatasetConfirmResponse,
    DatasetDetailResponse,
    DatasetPreviewResponse,
    DatasetRead,
    DatasetStageResponse,
    MessageSampleRead,
)
from app.services.csv_import import (
    build_raw_preview_dicts,
    decode_csv_bytes,
    detect_delimiter,
    parse_csv_table,
    suggest_column_mapping,
    validate_and_extract_rows,
)

logger = logging.getLogger(__name__)


def _get_staging_dir(settings: Settings) -> Path:
    base = (
        Path(settings.upload_temp_dir)
        if settings.upload_temp_dir
        else Path(tempfile.gettempdir()) / "hinemo_staged_uploads"
    )
    base.mkdir(parents=True, exist_ok=True)
    return base


def _staged_file_path(settings: Settings, dataset_id: UUID) -> Path:
    return _get_staging_dir(settings) / f"{dataset_id}.csv"


def _cleanup_staged_file(settings: Settings, dataset_id: UUID) -> None:
    path = _staged_file_path(settings, dataset_id)
    if path.is_file():
        path.unlink(missing_ok=True)


def cleanup_expired_staged_uploads(settings: Settings) -> int:
    """Remove abandoned staged CSV files older than staged_upload_ttl_seconds."""
    staging_dir = _get_staging_dir(settings)
    cutoff = time.time() - max(60, settings.staged_upload_ttl_seconds)
    removed = 0
    for item in staging_dir.glob("*.csv"):
        try:
            if item.is_file() and item.stat().st_mtime < cutoff:
                item.unlink(missing_ok=True)
                removed += 1
        except OSError:
            continue
    return removed


async def stage_csv_upload(
    db: Session,
    settings: Settings,
    file: UploadFile,
    dataset_name: str | None = None,
) -> DatasetStageResponse:
    cleanup_expired_staged_uploads(settings)
    original_filename = Path(file.filename or "upload.csv").name
    if not original_filename.lower().endswith(".csv"):
        raise AppError("INVALID_FILE_TYPE", "Only .csv files are supported.", 400)

    raw_bytes = await file.read()
    if len(raw_bytes) > settings.max_upload_size_bytes:
        raise AppError(
            "FILE_TOO_LARGE",
            f"Uploaded file exceeds the maximum size limit ({settings.max_upload_size_bytes} bytes).",
            413,
            {"max_upload_size_bytes": settings.max_upload_size_bytes},
        )

    decoded_text, detected_encoding = decode_csv_bytes(raw_bytes)
    detected_delimiter = detect_delimiter(decoded_text)
    headers, raw_rows = parse_csv_table(
        decoded_text, detected_delimiter, settings.max_csv_rows
    )

    dataset_id = uuid4()
    staged_path = _staged_file_path(settings, dataset_id)
    staged_path.write_bytes(raw_bytes)

    clean_name = (dataset_name or "").strip() or Path(original_filename).stem
    suggested = suggest_column_mapping(headers)

    dataset = Dataset(
        id=dataset_id,
        name=clean_name[:255],
        original_filename=original_filename[:512],
        row_count=len(raw_rows),
        status="staged",
        metadata_schema={
            "detected_encoding": detected_encoding,
            "detected_delimiter": detected_delimiter,
            "detected_columns": headers,
        },
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)

    logger.info(
        "Staged CSV dataset",
        extra={"extra_data": {"dataset_id": str(dataset.id), "row_count": len(raw_rows)}},
    )

    return DatasetStageResponse(
        dataset=DatasetRead.model_validate(dataset),
        detected_encoding=detected_encoding,
        detected_delimiter=detected_delimiter,
        detected_columns=headers,
        total_rows=len(raw_rows),
        suggested_mapping=suggested,
        raw_preview_rows=build_raw_preview_dicts(headers, raw_rows, limit=5),
    )


def _load_staged_dataset(
    db: Session, settings: Settings, dataset_id: UUID
) -> tuple[Dataset, list[str], list[tuple[int, list[str]]], str, str]:
    dataset = db.get(Dataset, dataset_id)
    if dataset is None or dataset.deleted_at is not None:
        raise AppError("DATASET_NOT_FOUND", "Dataset not found.", 404)
    if dataset.status != "staged":
        raise AppError(
            "DATASET_ALREADY_IMPORTED",
            "This dataset has already been confirmed and imported.",
            409,
        )

    staged_path = _staged_file_path(settings, dataset_id)
    if not staged_path.is_file():
        raise AppError(
            "STAGED_FILE_EXPIRED",
            "The staged CSV file is no longer available. Please upload the file again.",
            410,
        )

    raw_bytes = staged_path.read_bytes()
    decoded_text, detected_encoding = decode_csv_bytes(raw_bytes)
    detected_delimiter = detect_delimiter(decoded_text)
    headers, raw_rows = parse_csv_table(
        decoded_text, detected_delimiter, settings.max_csv_rows
    )
    return dataset, headers, raw_rows, detected_encoding, detected_delimiter


def preview_staged_dataset(
    db: Session,
    settings: Settings,
    dataset_id: UUID,
    mapping: ColumnMappingRequest,
) -> DatasetPreviewResponse:
    _, headers, raw_rows, detected_encoding, detected_delimiter = _load_staged_dataset(
        db, settings, dataset_id
    )
    _, report, preview_rows = validate_and_extract_rows(
        headers, raw_rows, mapping, detected_encoding, detected_delimiter
    )
    return DatasetPreviewResponse(
        dataset_id=dataset_id,
        validation_report=report,
        preview_rows=preview_rows,
    )


def confirm_staged_dataset(
    db: Session,
    settings: Settings,
    dataset_id: UUID,
    payload: DatasetConfirmRequest,
) -> DatasetConfirmResponse:
    dataset, headers, raw_rows, detected_encoding, detected_delimiter = (
        _load_staged_dataset(db, settings, dataset_id)
    )
    valid_rows, report, _ = validate_and_extract_rows(
        headers, raw_rows, payload, detected_encoding, detected_delimiter
    )

    if not valid_rows:
        raise AppError(
            "NO_VALID_ROWS",
            "No valid non-empty messages were found after applying column mapping.",
            400,
            {"validation_report": report.model_dump()},
        )

    messages = [
        Message(
            dataset_id=dataset.id,
            source_row_number=row.source_row_number,
            external_message_id=row.external_message_id,
            text_original=row.text_original,
            timestamp_utc=row.timestamp_utc,
            source=row.source,
            topic=row.topic,
            author_pseudonym=row.author_pseudonym,
        )
        for row in valid_rows
    ]
    db.add_all(messages)

    if payload.name:
        dataset.name = payload.name.strip()[:255]
    dataset.row_count = len(valid_rows)
    dataset.status = "imported"
    dataset.metadata_schema = {
        "detected_encoding": detected_encoding,
        "detected_delimiter": detected_delimiter,
        "detected_columns": headers,
        "selected_mapping": payload.model_dump(exclude={"name"}),
        "validation_summary": {
            "total_rows": report.total_rows,
            "valid_rows": report.valid_rows,
            "invalid_rows": report.invalid_rows,
            "skipped_rows": report.skipped_rows,
            "duplicate_text_count": report.duplicate_text_count,
            "invalid_timestamp_count": report.invalid_timestamp_count,
        },
    }

    db.commit()
    db.refresh(dataset)
    _cleanup_staged_file(settings, dataset.id)

    logger.info(
        "Confirmed dataset import",
        extra={
            "extra_data": {
                "dataset_id": str(dataset.id),
                "valid_rows": report.valid_rows,
                "skipped_rows": report.skipped_rows,
            }
        },
    )

    return DatasetConfirmResponse(
        dataset=DatasetRead.model_validate(dataset),
        validation_report=report,
    )


def list_datasets(db: Session) -> list[DatasetRead]:
    stmt = (
        select(Dataset)
        .where(Dataset.deleted_at.is_(None))
        .order_by(Dataset.created_at.desc())
    )
    items = db.scalars(stmt).all()
    return [DatasetRead.model_validate(item) for item in items]


def get_dataset_detail(db: Session, dataset_id: UUID) -> DatasetDetailResponse:
    dataset = db.get(Dataset, dataset_id)
    if dataset is None or dataset.deleted_at is not None:
        raise AppError("DATASET_NOT_FOUND", "Dataset not found.", 404)

    message_count = db.scalar(
        select(func.count(Message.id)).where(Message.dataset_id == dataset_id)
    ) or 0

    has_timestamps = (
        db.scalar(
            select(Message.id)
            .where(Message.dataset_id == dataset_id, Message.timestamp_utc.is_not(None))
            .limit(1)
        )
        is not None
    )
    has_topics = (
        db.scalar(
            select(Message.id)
            .where(Message.dataset_id == dataset_id, Message.topic.is_not(None))
            .limit(1)
        )
        is not None
    )
    has_sources = (
        db.scalar(
            select(Message.id)
            .where(Message.dataset_id == dataset_id, Message.source.is_not(None))
            .limit(1)
        )
        is not None
    )

    sample_stmt = (
        select(Message)
        .where(Message.dataset_id == dataset_id)
        .order_by(Message.source_row_number.asc())
        .limit(25)
    )
    samples = db.scalars(sample_stmt).all()

    return DatasetDetailResponse(
        dataset=DatasetRead.model_validate(dataset),
        message_count=int(message_count),
        has_timestamps=has_timestamps,
        has_topics=has_topics,
        has_sources=has_sources,
        sample_messages=[MessageSampleRead.model_validate(m) for m in samples],
    )


def delete_dataset(db: Session, settings: Settings, dataset_id: UUID) -> None:
    dataset = db.get(Dataset, dataset_id)
    if dataset is None or dataset.deleted_at is not None:
        raise AppError("DATASET_NOT_FOUND", "Dataset not found.", 404)

    db.delete(dataset)
    db.commit()
    _cleanup_staged_file(settings, dataset_id)

    logger.info(
        "Deleted dataset",
        extra={"extra_data": {"dataset_id": str(dataset_id)}},
    )
