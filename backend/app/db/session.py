"""Database engine and session management (Neon PostgreSQL compatible)."""
from __future__ import annotations

import os
from typing import Generator

from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlalchemy.pool import NullPool
from sqlmodel import Session, SQLModel, create_engine

from app.core.config import get_settings


def _build_engine(database_url: str | None = None) -> Engine:
    settings = get_settings()
    url = database_url or settings.normalized_database_url
    connect_args: dict = {}
    engine_kwargs: dict = {"pool_pre_ping": True}

    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        # Neon PostgreSQL serverless-friendly configuration
        if os.environ.get("VERCEL") == "1":
            engine_kwargs["poolclass"] = NullPool
        else:
            engine_kwargs["pool_size"] = 5
            engine_kwargs["max_overflow"] = 10
            engine_kwargs["pool_recycle"] = 300

    eng = create_engine(url, connect_args=connect_args, **engine_kwargs)

    if url.startswith("sqlite"):
        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

    return eng


engine: Engine = _build_engine()


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session


def create_all_tables(target_engine: Engine | None = None) -> None:
    # Ensure models are imported before creating metadata
    import app.models.entities  # noqa: F401

    SQLModel.metadata.create_all(target_engine or engine)
