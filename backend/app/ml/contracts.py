from dataclasses import dataclass
from datetime import datetime
import math
from typing import Protocol, Sequence

CANONICAL_LABELS: tuple[str, str, str, str] = ("anger", "disgust", "joy", "sadness")


class MlInferenceError(Exception):
    """Base error for ML adapter failures."""


class ArtifactLoadError(MlInferenceError):
    """Raised when required model artifacts are missing or incompatible."""


class ProbabilityValidationError(MlInferenceError):
    """Raised when a probability vector fails finiteness, range, or sum checks."""


class EmptyInputError(MlInferenceError):
    """Raised when input text is empty or whitespace-only."""


@dataclass(frozen=True)
class BranchResult:
    predicted_emotion: str
    probabilities: dict[str, float]


@dataclass(frozen=True)
class PredictionOutput:
    predicted_emotion: str
    probabilities: dict[str, float]
    lexical_branch: BranchResult | None
    xlmr_branch: BranchResult | None
    top_probability: float
    top_two_margin: float
    branch_disagreement: bool
    review_reason: str | None
    model_version: str
    inference_timestamp: datetime


class EmotionPredictor(Protocol):
    @property
    def model_version(self) -> str: ...

    @property
    def is_ready(self) -> bool: ...

    @property
    def device_name(self) -> str: ...

    def predict_one(self, text: str) -> PredictionOutput: ...

    def predict_batch(
        self, texts: Sequence[str], batch_size: int = 16
    ) -> list[PredictionOutput]: ...


def validate_probability_vector(
    probs: Sequence[float],
    expected_labels: Sequence[str] = CANONICAL_LABELS,
    sum_tolerance: float = 1e-2,
) -> dict[str, float]:
    """Validate finiteness, [0, 1] bounds, length, and sum ~ 1.0 without silent repair."""
    if len(probs) != len(expected_labels):
        raise ProbabilityValidationError(
            f"Expected {len(expected_labels)} probabilities, got {len(probs)}."
        )

    cleaned: list[float] = []
    for idx, val in enumerate(probs):
        fval = float(val)
        if not math.isfinite(fval):
            raise ProbabilityValidationError(
                f"Non-finite probability at index {idx} ({expected_labels[idx]})."
            )
        if fval < -1e-6 or fval > 1.0 + 1e-6:
            raise ProbabilityValidationError(
                f"Out-of-range probability {fval} at index {idx} ({expected_labels[idx]})."
            )
        cleaned.append(min(1.0, max(0.0, fval)))

    total = sum(cleaned)
    if abs(total - 1.0) > sum_tolerance:
        raise ProbabilityValidationError(
            f"Probability vector sum {total:.6f} deviates from 1.0 beyond tolerance {sum_tolerance}."
        )

    return {label: cleaned[i] for i, label in enumerate(expected_labels)}


def compute_review_signals(
    fused_probs: dict[str, float],
    lex_label: str | None,
    xlmr_label: str | None,
    low_prob_threshold: float = 0.55,
    margin_threshold: float = 0.15,
) -> tuple[str, float, float, bool, str | None]:
    sorted_items = sorted(fused_probs.items(), key=lambda kv: kv[1], reverse=True)
    top_label, top_prob = sorted_items[0]
    second_prob = sorted_items[1][1] if len(sorted_items) > 1 else 0.0
    margin = top_prob - second_prob
    disagreement = (
        lex_label is not None and xlmr_label is not None and lex_label != xlmr_label
    )

    reasons: list[str] = []
    if top_prob < low_prob_threshold:
        reasons.append("low_probability")
    if margin < margin_threshold:
        reasons.append("small_margin")
    if disagreement:
        reasons.append("branch_disagreement")

    review_reason = ",".join(reasons) if reasons else None
    return top_label, top_prob, margin, disagreement, review_reason
