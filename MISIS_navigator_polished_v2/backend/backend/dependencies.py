import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Request
from sqlalchemy import event
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker


ROOT = Path(__file__).parent
load_dotenv(ROOT / ".env")
DATABASE_URL = os.getenv("DATABASE_URL") or "sqlite+aiosqlite:///" + (ROOT / "misis_map_full.sqlite3").as_posix()


def make_engine(url):
    engine = create_async_engine(url)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine.sync_engine, "connect")
        def enable_foreign_keys(connection, _):
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine



engine = make_engine(DATABASE_URL)
SessionLocal = async_sessionmaker(bind=engine, expire_on_commit=False)


async def get_session(request: Request):
    async with request.app.state.session_factory() as session:
        yield session
