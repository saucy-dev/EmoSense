import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import Settings
from app.db.session import check_database_connectivity
from app.ml.registry import predictor_registry
from app.schemas.common import (
    CANONICAL_CLASS_ORDER,
    DatabaseHealth,
    HealthResponse,
    MlReadiness,
    ModelInfoResponse,
)

MODEL_LIMITATIONS = [
    "Predictions are probability estimates, not proof of a person's internal emotional state.",
    "Does not infer intent, diagnose mental health, or determine community policy violations.",
    "Research corpus labels were GPT-generated; human audit noted ambiguity, especially for Disgust.",
    "Reported offline metrics are not a live accuracy guarantee across unrelated communities.",
    "Top-class probability is an uncalibrated model score, not calibrated human-level confidence.",
    "No external validation has been established across unrelated platforms or communities.",
]

PAPER_REPORTED_METRICS = {
    "source": "Research paper aligned test evaluation (00_START_HERE.md)",
    "test": {
        "TF-IDF": {"macro_f1": 0.7242, "accuracy": 0.7541},
        "XLM-R": {"macro_f1": 0.7778, "accuracy": 0.7969},
        "Fusion": {"macro_f1": 0.7896, "accuracy": 0.8096},
    },
}


def build_health_status(settings: Settings) -> HealthResponse:
    db_ok, db_status = check_database_connectivity(settings.database_url)
    overall = "ok" if db_ok else "degraded"
    return HealthResponse(
        status=overall,
        api="available",
        version=settings.app_version,
        database=DatabaseHealth(connected=db_ok, status=db_status),
        ml=MlReadiness(
            ready=predictor_registry.is_ready,
            status=predictor_registry.status,
            detail=predictor_registry.detail,
        ),
        timestamp_utc=datetime.now(timezone.utc),
    )


def _read_json_safe(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def build_model_info(settings: Settings) -> ModelInfoResponse:
    """Return configured model metadata without loading weights or exposing local paths."""
    model_dir = Path(settings.model_dir)
    metadata = _read_json_safe(model_dir / "metadata.json") or {}
    metrics = _read_json_safe(model_dir / "metrics.json")

    return ModelInfoResponse(
        model_name=str(metadata.get("model_name", "HinEmo lexical-contextual fusion")),
        model_version=settings.model_version,
        base_transformer=str(
            metadata.get("base_transformer", "FacebookAI/xlm-roberta-base")
        ),
        ml_ready=predictor_registry.is_ready,
        class_order=list(metadata.get("labels", CANONICAL_CLASS_ORDER)),
        fusion_weights={
            "tfidf": float(
                metadata.get("fusion_alpha_lexical", settings.fusion_alpha_lexical)
            ),
            "xlmr": float(
                metadata.get("fusion_weight_xlmr", settings.fusion_weight_xlmr)
            ),
        },
        max_length=int(metadata.get("max_length", 128)),
        limitations=MODEL_LIMITATIONS,
        reported_metrics=metrics,
        paper_reported_metrics=PAPER_REPORTED_METRICS,
        provenance={
            "data_rows": metadata.get("data_rows"),
            "reproducibility_note": metadata.get("reproducibility_note"),
            "test_split_note": metadata.get("test_split_note"),
            "frozen_module": metadata.get("frozen_module"),
        },
    )
