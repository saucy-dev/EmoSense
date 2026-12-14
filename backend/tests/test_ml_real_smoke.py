import importlib.util
import math
import time
from pathlib import Path

import pytest

from app.ml.contracts import CANONICAL_LABELS
from app.ml.hinemo_adapter import HinEmoPredictorAdapter

HAS_ML_RUNTIME = (
    importlib.util.find_spec("torch") is not None
    and importlib.util.find_spec("transformers") is not None
    and importlib.util.find_spec("sklearn") is not None
)


@pytest.mark.skipif(
    not HAS_ML_RUNTIME,
    reason="Heavy ML runtime (torch/transformers/sklearn) not installed in this venv.",
)
def test_real_hinemo_model_loading_single_and_batch_inference() -> None:
    repo_root = Path(__file__).resolve().parents[2]

    t0 = time.perf_counter()
    adapter = HinEmoPredictorAdapter(
        model_dir=repo_root,
        model_version="hinemo-fusion-v1",
        alpha_lexical=0.53,
        max_length=128,
    )
    load_seconds = time.perf_counter() - t0

    assert adapter.is_ready is True

    # Single-message inference with Hinglish + emoji preserved
    sample = "Aaj ka din bahut accha tha 😊"
    t1 = time.perf_counter()
    single = adapter.predict_one(sample)
    single_seconds = time.perf_counter() - t1

    assert single.predicted_emotion in CANONICAL_LABELS
    assert single.lexical_branch is not None
    assert single.xlmr_branch is not None
    assert math.isclose(sum(single.probabilities.values()), 1.0, abs_tol=1e-2)
    for label in CANONICAL_LABELS:
        expected = (
            0.53 * single.lexical_branch.probabilities[label]
            + 0.47 * single.xlmr_branch.probabilities[label]
        )
        assert math.isclose(single.probabilities[label], expected, abs_tol=1e-5)

    # Batch inference
    batch_texts = [
        "Aaj ka din bahut accha tha 😊",
        "Har update ke baad app crash ho raha hai, dimag kharab kar diya 😡",
        "Purane doston ki bahut yaad aa rahi hai aaj 😔",
    ]
    t2 = time.perf_counter()
    batch_out = adapter.predict_batch(batch_texts, batch_size=2)
    batch_seconds = time.perf_counter() - t2

    assert len(batch_out) == 3
    for out in batch_out:
        assert out.predicted_emotion in CANONICAL_LABELS
        assert math.isclose(sum(out.probabilities.values()), 1.0, abs_tol=1e-2)

    print(
        f"\n[REAL ML SMOKE] device={adapter.device_name} "
        f"load={load_seconds:.2f}s single={single_seconds:.3f}s batch3={batch_seconds:.3f}s"
    )
    print(f"[REAL ML SINGLE] text={sample!r} -> {single.predicted_emotion}")
    print(f"  p_lex={single.lexical_branch.probabilities}")
    print(f"  p_xlmr={single.xlmr_branch.probabilities}")
    print(f"  p_fused={single.probabilities}")
