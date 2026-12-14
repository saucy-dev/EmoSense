import json
import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.errors import AppError, register_exception_handlers
from app.core.logging import StructuredJsonFormatter
from app.main import create_app


def test_health_endpoint_connected(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["api"] == "available"
    assert data["database"] == {"connected": True, "status": "connected"}
    assert data["ml"]["ready"] is False
    assert data["ml"]["status"] == "not_loaded"
    assert "timestamp_utc" in data


def test_health_endpoint_degraded_when_db_unconfigured() -> None:
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(database_url="")
    with TestClient(app) as test_client:
        response = test_client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "degraded"
    assert data["database"]["connected"] is False
    assert data["ml"]["ready"] is False


def test_model_info_endpoint(client: TestClient) -> None:
    response = client.get("/api/v1/model/info")
    assert response.status_code == 200
    data = response.json()
    assert data["ml_ready"] is False
    assert data["class_order"] == ["anger", "disgust", "joy", "sadness"]
    assert data["fusion_weights"] == {"tfidf": 0.53, "xlmr": 0.47}
    assert data["max_length"] == 128
    assert len(data["limitations"]) >= 3
    # Ensure no local filesystem paths leak
    serialized = json.dumps(data)
    assert str(Path.cwd()) not in serialized


def test_consistent_error_responses() -> None:
    app = FastAPI()
    register_exception_handlers(app)

    class Payload(BaseModel):
        count: int

    @app.get("/boom-app")
    def boom_app() -> None:
        raise AppError("INVALID_CSV_MAPPING", "Map one column to message text.", 400)

    @app.post("/validate")
    def validate(payload: Payload) -> dict[str, int]:
        return {"count": payload.count}

    @app.get("/boom-unhandled")
    def boom_unhandled() -> None:
        raise RuntimeError("secret internal path C:\\Users\\secret")

    with TestClient(app, raise_server_exceptions=False) as tc:
        r_app = tc.get("/boom-app")
        assert r_app.status_code == 400
        assert r_app.json() == {
            "error": {
                "code": "INVALID_CSV_MAPPING",
                "message": "Map one column to message text.",
                "details": {},
            }
        }

        r_val = tc.post("/validate", json={"count": "not-an-int"})
        assert r_val.status_code == 422
        assert r_val.json()["error"]["code"] == "VALIDATION_ERROR"

        r_404 = tc.get("/missing-route")
        assert r_404.status_code == 404
        assert r_404.json()["error"]["code"] == "HTTP_404"

        r_500 = tc.get("/boom-unhandled")
        assert r_500.status_code == 500
        body = r_500.json()
        assert body["error"]["code"] == "INTERNAL_SERVER_ERROR"
        assert "secret internal path" not in json.dumps(body)


def test_structured_logging_redacts_message_content() -> None:
    formatter = StructuredJsonFormatter()
    record = logging.LogRecord(
        name="hinemo.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Processed message",
        args=(),
        exc_info=None,
    )
    record.extra_data = {
        "dataset_id": "ds-1",
        "raw_text": "Sensitive user Hinglish message",
        "database_url": "postgresql+psycopg://user:pass@host/db",
    }
    output = formatter.format(record)
    assert "Sensitive user Hinglish message" not in output
    assert "user:pass" not in output
    assert "[REDACTED]" in output
