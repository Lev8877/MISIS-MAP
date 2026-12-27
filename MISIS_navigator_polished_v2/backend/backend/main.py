from contextlib import asynccontextmanager
from pathlib import Path
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import async_sessionmaker
from redis.asyncio import Redis

from api_errors import register_error_handlers
from database import Base
from dependencies import DATABASE_URL, make_engine
from seed_data import seed_map
from routers.navigator import router as navigator_router
from routers.floors import router as floors_router
from routers.rooms import router as rooms_router
from routers.routes import router as routes_router
from routers.coursework import router as coursework_router
from models.notes import RoomNote, NoteAudit
from coursework_setup import setup_coursework


ROOT = Path(__file__).parent


def create_app(database_url=None, redis_url=None, redis_prefix=None):
    engine = make_engine(database_url or DATABASE_URL)
    session_factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    @asynccontextmanager
    async def lifespan(app):

        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
            await setup_coursework(connection)
        async with session_factory() as session:
            async with session.begin():
                await seed_map(session)
        try:
            yield
        finally:
            await app.state.redis.aclose()
            await engine.dispose()

    app = FastAPI(title="MISIS University Navigator", version="1.0.0", lifespan=lifespan)
    app.state.session_factory = session_factory
    app.state.engine = engine
    app.state.redis = Redis.from_url(redis_url or os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0"),
                                    decode_responses=True, socket_connect_timeout=1, socket_timeout=2)
    app.state.redis_prefix = redis_prefix or os.getenv("REDIS_PREFIX", "misis:course:")
    origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "*").split(",") if origin.strip()]
    app.state.cors_origins = origins
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], allow_headers=["Content-Type", "Accept"])
    register_error_handlers(app)
    app.include_router(navigator_router)
    app.include_router(coursework_router)
    @app.get("/api/health",include_in_schema=False)
    async def health():
        return {"app":"misis-map","status":"ready","version":"3.0"}
    app.mount("/maps", StaticFiles(directory=str(ROOT / "maps")), name="maps")
    app.include_router(floors_router)
    app.include_router(rooms_router)
    app.include_router(routes_router)
    app.mount("/source-plans", StaticFiles(directory=str(ROOT / "source_plans")), name="source_plans")

    app.mount("/assets", StaticFiles(directory=str(ROOT / "web")), name="website_assets")
    @app.get("/", include_in_schema=False)
    async def website():
        return FileResponse(ROOT / "web/index.html")
    @app.get("/database", include_in_schema=False)
    async def database_page():
        return FileResponse(ROOT / "web/database.html")
    return app


app = create_app()
