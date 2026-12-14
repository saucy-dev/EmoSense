from collections.abc import Generator
from fastapi import Depends
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings


def create_db_engine(database_url: str) -> Engine:
    connect_args = (
        {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    )
    return create_engine(
        database_url,
        pool_pre_ping=not database_url.startswith("sqlite"),
        connect_args=connect_args,
    )


def get_session_factory(database_url: str | None = None) -> sessionmaker[Session]:
    url = database_url if database_url is not None else get_settings().database_url
    if not url:
        raise RuntimeError(
            "DATABASE_URL is not configured. Set it in backend/.env or environment variables."
        )
    engine = create_db_engine(url)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db(settings: Settings = Depends(get_settings)) -> Generator[Session, None, None]:
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is not configured.")
    factory = get_session_factory(settings.database_url)
    db = factory()
    try:
        yield db
    finally:
        db.close()


def check_database_connectivity(database_url: str) -> tuple[bool, str]:
    if not database_url:
        return False, "DATABASE_URL not configured"
    try:
        engine = create_db_engine(database_url)
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        engine.dispose()
        return True, "connected"
    except Exception:
        return False, "unreachable"
