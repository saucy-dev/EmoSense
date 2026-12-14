from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence

from app.ml.contracts import (
    CANONICAL_LABELS,
    ArtifactLoadError,
    BranchResult,
    EmptyInputError,
    PredictionOutput,
    compute_review_signals,
    validate_probability_vector,
)


class HinEmoPredictorAdapter:
    """Loads the exported lexical TF-IDF + LogisticRegression and XLM-R artifacts once per process."""

    def __init__(
        self,
        model_dir: str | Path,
        model_version: str = "hinemo-fusion-v1",
        alpha_lexical: float = 0.53,
        max_length: int = 128,
        device: str | None = None,
    ) -> None:
        self._model_dir = Path(model_dir)
        self._model_version = model_version
        self._alpha = float(alpha_lexical)
        self._max_length = int(max_length)

        lexical_path = self._model_dir / "lexical_branch.joblib"
        xlmr_dir = self._model_dir / "xlmr"
        required_xlmr = [
            xlmr_dir / "config.json",
            xlmr_dir / "model.safetensors",
            xlmr_dir / "tokenizer.json",
        ]
        if not lexical_path.is_file() or not all(p.is_file() for p in required_xlmr):
            raise ArtifactLoadError(
                "Required HinEmo model artifacts were not found in configured MODEL_DIR."
            )

        try:
            import joblib
            import torch
            from transformers import AutoTokenizer, XLMRobertaForSequenceClassification
        except ImportError as exc:
            raise ArtifactLoadError(
                "ML runtime dependencies (torch, transformers, scikit-learn, joblib) are not installed."
            ) from exc

        self._torch = torch
        self._device = torch.device(
            device or ("cuda" if torch.cuda.is_available() else "cpu")
        )

        lexical = joblib.load(lexical_path)
        class_names = list(lexical["class_names"])
        if tuple(class_names) != CANONICAL_LABELS:
            raise ArtifactLoadError(
                f"Lexical branch class order {class_names} does not match {list(CANONICAL_LABELS)}."
            )

        self._word_vectorizer = lexical["word_vectorizer"]
        self._char_vectorizer = lexical["char_vectorizer"]
        self._lexical_model = lexical["logistic_regression"]
        self._char_weight = float(lexical["char_weight"])

        self._tokenizer = AutoTokenizer.from_pretrained(xlmr_dir)
        self._xlmr = XLMRobertaForSequenceClassification.from_pretrained(xlmr_dir)
        id2label = getattr(self._xlmr.config, "id2label", {})
        xlmr_labels = [id2label[i] for i in range(len(CANONICAL_LABELS))]
        if tuple(xlmr_labels) != CANONICAL_LABELS:
            raise ArtifactLoadError(
                f"XLM-R id2label {xlmr_labels} does not match {list(CANONICAL_LABELS)}."
            )

        self._xlmr.to(self._device).eval()

    @property
    def model_version(self) -> str:
        return self._model_version

    @property
    def is_ready(self) -> bool:
        return True

    @property
    def device_name(self) -> str:
        return str(self._device)

    def predict_one(self, text: str) -> PredictionOutput:
        if not isinstance(text, str) or text.strip() == "":
            raise EmptyInputError("Message text cannot be empty or whitespace-only.")
        return self.predict_batch([text], batch_size=1)[0]

    def predict_batch(
        self, texts: Sequence[str], batch_size: int = 16
    ) -> list[PredictionOutput]:
        if not texts:
            return []

        for idx, text in enumerate(texts):
            if not isinstance(text, str) or text.strip() == "":
                raise EmptyInputError(
                    f"Message at batch index {idx} is empty or whitespace-only."
                )

        import numpy as np
        from scipy.sparse import hstack

        # Pass original text verbatim to preserve Hinglish, casing, punctuation, and emojis
        raw_texts = list(texts)

        xw = self._word_vectorizer.transform(raw_texts)
        xc = self._char_vectorizer.transform(raw_texts)
        x_combined = hstack([xw, self._char_weight * xc], format="csr", dtype=np.float32)
        p_lex_all = self._lexical_model.predict_proba(x_combined)

        p_xlmr_chunks: list[np.ndarray] = []
        with self._torch.inference_mode():
            for start in range(0, len(raw_texts), batch_size):
                chunk = raw_texts[start : start + batch_size]
                encoded = self._tokenizer(
                    chunk,
                    truncation=True,
                    padding=True,
                    max_length=self._max_length,
                    return_tensors="pt",
                )
                encoded = {k: v.to(self._device) for k, v in encoded.items()}
                logits = self._xlmr(**encoded).logits
                probs = self._torch.softmax(logits.float(), dim=-1).cpu().numpy()
                p_xlmr_chunks.append(probs)

        p_xlmr_all = np.vstack(p_xlmr_chunks)
        now = datetime.now(timezone.utc)
        results: list[PredictionOutput] = []

        for i in range(len(raw_texts)):
            lex_dict = validate_probability_vector(p_lex_all[i], CANONICAL_LABELS)
            xlmr_dict = validate_probability_vector(p_xlmr_all[i], CANONICAL_LABELS)

            fused_vec = [
                self._alpha * lex_dict[label]
                + (1.0 - self._alpha) * xlmr_dict[label]
                for label in CANONICAL_LABELS
            ]
            fused_dict = validate_probability_vector(fused_vec, CANONICAL_LABELS)

            lex_label = max(lex_dict, key=lambda k: lex_dict[k])
            xlmr_label = max(xlmr_dict, key=lambda k: xlmr_dict[k])
            (
                predicted_emotion,
                top_prob,
                margin,
                disagreement,
                review_reason,
            ) = compute_review_signals(fused_dict, lex_label, xlmr_label)

            results.append(
                PredictionOutput(
                    predicted_emotion=predicted_emotion,
                    probabilities=fused_dict,
                    lexical_branch=BranchResult(
                        predicted_emotion=lex_label, probabilities=lex_dict
                    ),
                    xlmr_branch=BranchResult(
                        predicted_emotion=xlmr_label, probabilities=xlmr_dict
                    ),
                    top_probability=top_prob,
                    top_two_margin=margin,
                    branch_disagreement=disagreement,
                    review_reason=review_reason,
                    model_version=self._model_version,
                    inference_timestamp=now,
                )
            )

        return results
