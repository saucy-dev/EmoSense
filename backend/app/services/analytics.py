from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.ml.contracts import CANONICAL_LABELS
from app.models import AnalysisRun, Dataset, Message, ModelVersion, Prediction
from app.schemas.analytics import (
    EmotionCountStat,
    RunSummaryResponse,
    RunTrendsResponse,
    TopicBreakdownItem,
    TrendBucketItem,
)
from app.schemas.common import EmotionLabel


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _load_run_with_context(
    db: Session, run_id: UUID
) -> tuple[AnalysisRun, Dataset, ModelVersion]:
    run = db.get(AnalysisRun, run_id)
    if run is None:
        raise AppError("RUN_NOT_FOUND", "Analysis run not found.", 404)
    dataset = db.get(Dataset, run.dataset_id)
    if dataset is None or dataset.deleted_at is not None:
        raise AppError("DATASET_NOT_FOUND", "Dataset not found.", 404)
    mv = db.get(ModelVersion, run.model_version_id)
    if mv is None:
        raise AppError("MODEL_VERSION_NOT_FOUND", "Model version not found.", 404)
    return run, dataset, mv


def _fetch_filtered_rows(
    db: Session,
    run_id: UUID,
    emotion: EmotionLabel | None = None,
    source: str | None = None,
    topic: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> list[tuple[Prediction, Message]]:
    stmt = (
        select(Prediction, Message)
        .join(Message, Prediction.message_id == Message.id)
        .where(Prediction.run_id == run_id)
    )
    if emotion is not None:
        stmt = stmt.where(Prediction.predicted_emotion == emotion.value)
    if source:
        stmt = stmt.where(Message.source == source)
    if topic:
        stmt = stmt.where(Message.topic == topic)
    if date_from is not None:
        stmt = stmt.where(Message.timestamp_utc >= _ensure_utc(date_from))
    if date_to is not None:
        stmt = stmt.where(Message.timestamp_utc <= _ensure_utc(date_to))

    return list(db.execute(stmt.order_by(Message.source_row_number.asc())).all())


def compute_run_summary(
    db: Session,
    run_id: UUID,
    emotion: EmotionLabel | None = None,
    source: str | None = None,
    topic: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> RunSummaryResponse:
    run, dataset, mv = _load_run_with_context(db, run_id)
    rows = _fetch_filtered_rows(
        db,
        run_id=run_id,
        emotion=emotion,
        source=source,
        topic=topic,
        date_from=date_from,
        date_to=date_to,
    )

    total = len(rows)
    counts: dict[str, int] = {label: 0 for label in CANONICAL_LABELS}
    review_count = 0
    both_branches_count = 0
    disagreement_count = 0
    missing_ts_count = 0
    timestamps: list[datetime] = []
    sources_set: set[str] = set()
    topics_set: set[str] = set()
    topic_groups: dict[str, list[Prediction]] = defaultdict(list)

    for pred, msg in rows:
        if pred.predicted_emotion in counts:
            counts[pred.predicted_emotion] += 1
        if pred.review_reason:
            review_count += 1
        if pred.tfidf_label and pred.xlmr_label:
            both_branches_count += 1
            if pred.tfidf_label != pred.xlmr_label:
                disagreement_count += 1

        ts = _ensure_utc(msg.timestamp_utc)
        if ts is None:
            missing_ts_count += 1
        else:
            timestamps.append(ts)

        if msg.source and msg.source.strip():
            sources_set.add(msg.source.strip())
        if msg.topic and msg.topic.strip():
            clean_topic = msg.topic.strip()
            topics_set.add(clean_topic)
            topic_groups[clean_topic].append(pred)

    distribution = [
        EmotionCountStat(
            emotion=EmotionLabel(label),
            count=counts[label],
            percentage=(counts[label] / total) if total > 0 else 0.0,
        )
        for label in CANONICAL_LABELS
    ]

    topic_breakdown: list[TopicBreakdownItem] = []
    if topics_set:
        for t_name, preds in topic_groups.items():
            t_total = len(preds)
            t_counts = {label: 0 for label in CANONICAL_LABELS}
            t_review = 0
            for p in preds:
                if p.predicted_emotion in t_counts:
                    t_counts[p.predicted_emotion] += 1
                if p.review_reason:
                    t_review += 1
            t_pcts = {
                label: (t_counts[label] / t_total) if t_total > 0 else 0.0
                for label in CANONICAL_LABELS
            }
            topic_breakdown.append(
                TopicBreakdownItem(
                    topic=t_name,
                    total=t_total,
                    counts=t_counts,
                    percentages=t_pcts,
                    review_count=t_review,
                )
            )
        topic_breakdown.sort(key=lambda item: item.total, reverse=True)

    disagreement_rate = (
        (disagreement_count / both_branches_count)
        if both_branches_count > 0
        else None
    )

    return RunSummaryResponse(
        dataset_id=dataset.id,
        dataset_name=dataset.name,
        original_filename=dataset.original_filename,
        run_id=run.id,
        run_status=run.status,
        model_version=mv.name,
        started_at=run.started_at,
        completed_at=run.completed_at,
        total_messages_in_run=run.total_count,
        processed_count=run.processed_count,
        skipped_count=run.skipped_count,
        failed_count=run.failed_count,
        error_summary=run.error_summary,
        total_predictions=total,
        distribution=distribution,
        review_queue_count=review_count,
        branch_disagreement_count=disagreement_count,
        branch_disagreement_rate=disagreement_rate,
        has_timestamps=len(timestamps) > 0,
        missing_timestamp_count=missing_ts_count,
        date_range_start=min(timestamps) if timestamps else None,
        date_range_end=max(timestamps) if timestamps else None,
        has_topics=len(topics_set) > 0,
        has_sources=len(sources_set) > 0,
        available_sources=sorted(sources_set),
        available_topics=sorted(topics_set),
        topic_breakdown=topic_breakdown,
    )


def _bucket_start_and_label(
    dt: datetime, granularity: Literal["day", "week", "month"]
) -> tuple[datetime, str]:
    utc_dt = _ensure_utc(dt) or dt
    if granularity == "month":
        start = datetime(utc_dt.year, utc_dt.month, 1, tzinfo=timezone.utc)
        return start, start.strftime("%b %Y")
    if granularity == "week":
        monday = utc_dt - timedelta(days=utc_dt.weekday())
        start = datetime(monday.year, monday.month, monday.day, tzinfo=timezone.utc)
        return start, f"Wk {start.strftime('%b %d')}"
    start = datetime(utc_dt.year, utc_dt.month, utc_dt.day, tzinfo=timezone.utc)
    return start, start.strftime("%b %d")


def compute_run_trends(
    db: Session,
    run_id: UUID,
    granularity: Literal["day", "week", "month"] = "day",
    emotion: EmotionLabel | None = None,
    source: str | None = None,
    topic: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> RunTrendsResponse:
    _load_run_with_context(db, run_id)
    rows = _fetch_filtered_rows(
        db,
        run_id=run_id,
        emotion=emotion,
        source=source,
        topic=topic,
        date_from=date_from,
        date_to=date_to,
    )

    excluded_missing = 0
    grouped: dict[datetime, tuple[str, list[Prediction]]] = {}

    for pred, msg in rows:
        if msg.timestamp_utc is None:
            excluded_missing += 1
            continue
        start, label = _bucket_start_and_label(msg.timestamp_utc, granularity)
        if start not in grouped:
            grouped[start] = (label, [])
        grouped[start][1].append(pred)

    buckets: list[TrendBucketItem] = []
    total_included = 0
    for start in sorted(grouped.keys()):
        label, preds = grouped[start]
        bucket_total = len(preds)
        total_included += bucket_total
        counts = {lbl: 0 for lbl in CANONICAL_LABELS}
        for p in preds:
            if p.predicted_emotion in counts:
                counts[p.predicted_emotion] += 1
        percentages = {
            lbl: (counts[lbl] / bucket_total) if bucket_total > 0 else 0.0
            for lbl in CANONICAL_LABELS
        }
        buckets.append(
            TrendBucketItem(
                bucket_label=label,
                bucket_start=start,
                total=bucket_total,
                counts=counts,
                percentages=percentages,
            )
        )

    return RunTrendsResponse(
        run_id=run_id,
        granularity=granularity,
        excluded_missing_timestamps=excluded_missing,
        total_included=total_included,
        buckets=buckets,
    )
