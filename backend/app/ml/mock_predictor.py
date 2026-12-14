from datetime import datetime, timezone
from typing import Sequence

from app.ml.contracts import (
    CANONICAL_LABELS,
    BranchResult,
    EmptyInputError,
    PredictionOutput,
    compute_review_signals,
    validate_probability_vector,
)


class DeterministicMockPredictor:
    """
    Deterministic mock predictor for unit/integration tests ONLY.
    Never used as a silent fallback for real inference.
    """

    def __init__(
        self,
        model_version: str = "mock-hinemo-test-v1",
        alpha_lexical: float = 0.53,
    ) -> None:
        self._model_version = model_version
        self._alpha = float(alpha_lexical)

    @property
    def model_version(self) -> str:
        return self._model_version

    @property
    def is_ready(self) -> bool:
        return True

    @property
    def device_name(self) -> str:
        return "mock-cpu"

    def predict_one(self, text: str) -> PredictionOutput:
        if not isinstance(text, str) or text.strip() == "":
            raise EmptyInputError("Message text cannot be empty or whitespace-only.")
        return self.predict_batch([text], batch_size=1)[0]

    def predict_batch(
        self, texts: Sequence[str], batch_size: int = 16
    ) -> list[PredictionOutput]:
        if not texts:
            return []

        now = datetime.now(timezone.utc)
        outputs: list[PredictionOutput] = []

        for idx, text in enumerate(texts):
            if not isinstance(text, str) or text.strip() == "":
                raise EmptyInputError(
                    f"Message at batch index {idx} is empty or whitespace-only."
                )
            lowered = text.lower()
            if "anger" in lowered or "😡" in text or "bug" in lowered:
                lex_vec = [0.70, 0.15, 0.05, 0.10]
                xlmr_vec = [0.60, 0.20, 0.05, 0.15]
            elif "disagree" in lowered:
                lex_vec = [0.65, 0.20, 0.05, 0.10]
                xlmr_vec = [0.20, 0.65, 0.05, 0.10]
            elif "sad" in lowered or "😔" in text:
                lex_vec = [0.10, 0.05, 0.05, 0.80]
                xlmr_vec = [0.08, 0.04, 0.06, 0.82]
            else:
                lex_vec = [0.05, 0.03, 0.85, 0.07]
                xlmr_vec = [0.03, 0.02, 0.90, 0.05]

            lex_dict = validate_probability_vector(lex_vec, CANONICAL_LABELS)
            xlmr_dict = validate_probability_vector(xlmr_vec, CANONICAL_LABELS)
            fused_vec = [
                self._alpha * lex_dict[label]
                + (1.0 - self._alpha) * xlmr_dict[label]
                for label in CANONICAL_LABELS
            ]
            fused_dict = validate_probability_vector(fused_vec, CANONICAL_LABELS)
            lex_label = max(lex_dict, key=lambda k: lex_dict[k])
            xlmr_label = max(xlmr_dict, key=lambda k: xlmr_dict[k])
            pred, top_p, margin, disagreement, reason = compute_review_signals(
                fused_dict, lex_label, xlmr_label
            )

            outputs.append(
                PredictionOutput(
                    predicted_emotion=pred,
                    probabilities=fused_dict,
                    lexical_branch=BranchResult(lex_label, lex_dict),
                    xlmr_branch=BranchResult(xlmr_label, xlmr_dict),
                    top_probability=top_p,
                    top_two_margin=margin,
                    branch_disagreement=disagreement,
                    review_reason=reason,
                    model_version=self._model_version,
                    inference_timestamp=now,
                )
            )

        return outputs
