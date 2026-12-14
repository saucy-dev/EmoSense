from collections.abc import Generator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.main import create_app


@pytest.fixture()
def isolated_db_url(tmp_path: Path) -> str:
    db_file = tmp_path / "test_hinemo.db"
    return f"sqlite:///{db_file.as_posix()}"


@pytest.fixture()
def migrated_db_url(isolated_db_url: str) -> str:
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", isolated_db_url)
    command.upgrade(alembic_cfg, "head")
    return isolated_db_url


@pytest.fixture()
def db_session(migrated_db_url: str) -> Generator[Session, None, None]:
    engine = create_engine(migrated_db_url, connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(migrated_db_url: str) -> Generator[TestClient, None, None]:
    app = create_app()
    test_settings = Settings(
        database_url=migrated_db_url,
        model_dir=str(Path(__file__).resolve().parents[2]),
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    with TestClient(app) as test_client:
        yield test_client
