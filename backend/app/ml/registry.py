import logging
import threading

from app.core.config import Settings
from app.ml.contracts import ArtifactLoadError, EmotionPredictor
from app.ml.hinemo_adapter import HinEmoPredictorAdapter

logger = logging.getLogger(__name__)


class PredictorRegistry:
    """Manages a single process-wide predictor instance."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._predictor: EmotionPredictor | None = None
        self._load_error: str | None = None

    @property
    def is_ready(self) -> bool:
        return self._predictor is not None and self._predictor.is_ready

    @property
    def status(self) -> str:
        if self.is_ready:
            return "ready"
        if self._load_error:
            return "error"
        return "not_loaded"

    @property
    def detail(self) -> str:
        if self.is_ready and self._predictor is not None:
            return f"Loaded {self._predictor.model_version} on {self._predictor.device_name}."
        if self._load_error:
            return self._load_error
        return "ML model not loaded (set ML_ENABLED=true to load artifacts at startup)."

    def get_predictor(self) -> EmotionPredictor | None:
        return self._predictor

    def load_from_settings(self, settings: Settings) -> EmotionPredictor | None:
        if not settings.ml_enabled:
            return None
        with self._lock:
            if self._predictor is not None:
                return self._predictor
            try:
                self._predictor = HinEmoPredictorAdapter(
                    model_dir=settings.model_dir,
                    model_version=settings.model_version,
                    alpha_lexical=settings.fusion_alpha_lexical,
                )
                self._load_error = None
                logger.info(
                    "Loaded HinEmo model artifacts",
                    extra={
                        "extra_data": {
                            "model_version": self._predictor.model_version,
                            "device": self._predictor.device_name,
                        }
                    },
                )
            except ArtifactLoadError as exc:
                self._predictor = None
                self._load_error = str(exc)
                logger.error(
                    "Failed to load HinEmo model artifacts",
                    extra={"extra_data": {"error": str(exc)}},
                )
            return self._predictor

    def set_predictor_for_testing(self, predictor: EmotionPredictor | None) -> None:
        with self._lock:
            self._predictor = predictor
            self._load_error = None


predictor_registry = PredictorRegistry()
