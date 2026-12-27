from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from redis.exceptions import RedisError
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from dependencies import get_session
from models.floors import Floor
from models.rooms import Room
from schemes.coursework import NoteInput, PriorityInput, RouteName, SavedRouteInput
from services import coursework
from services.navigator import get_route
from services.saved_routes import SavedRoutes


router = APIRouter(prefix="/api/db", tags=["Базы данных"])


async def get_saved_routes(request: Request):
    return SavedRoutes(request.app.state.redis, request.app.state.redis_prefix)


@router.get("/status")
async def status(request: Request, session: AsyncSession = Depends(get_session)):
    await session.execute(text("SELECT 1"))
    try:
        redis_ready = bool(await request.app.state.redis.ping())
    except RedisError:
        redis_ready = False
    return {"sql": session.bind.dialect.name, "redis": redis_ready,
            "procedure": session.bind.dialect.name == "postgresql"}


@router.get("/rooms")
async def rooms(session: AsyncSession = Depends(get_session)):
    rows = await session.execute(select(Room.id, Room.name, Floor.number.label("floor"))
                                 .join(Floor, Room.floor_id == Floor.id).order_by(Floor.number, Room.number))
    return [dict(row) for row in rows.mappings()]


@router.get("/notes")
async def notes(room_id: int | None = None, session: AsyncSession = Depends(get_session)):
    return await coursework.list_notes(session, room_id)


@router.get("/notes/{note_id}")
async def note(note_id: int, session: AsyncSession = Depends(get_session)):
    return coursework.note_data(await coursework.find_note(session, note_id))


@router.post("/notes", status_code=201)
async def add_note(data: NoteInput, session: AsyncSession = Depends(get_session)):
    return await coursework.save_note(session, data)


@router.put("/notes/{note_id}")
async def update_note(note_id: int, data: NoteInput, session: AsyncSession = Depends(get_session)):
    return await coursework.save_note(session, data, note_id)


@router.delete("/notes/{note_id}", status_code=204)
async def remove_note(note_id: int, session: AsyncSession = Depends(get_session)):
    await coursework.delete_note(session, note_id)
    return Response(status_code=204)


@router.post("/notes/{note_id}/priority")
async def priority(note_id: int, data: PriorityInput, session: AsyncSession = Depends(get_session)):
    return await coursework.set_priority(session, note_id, data.priority)


@router.get("/audit")
async def audit(session: AsyncSession = Depends(get_session)):
    return await coursework.audit_log(session)


@router.get("/reports/{name}")
async def report(name: str, floor: int = 3, category: str = Query(default="room", max_length=100),
                 session: AsyncSession = Depends(get_session)):
    return await coursework.run_report(session, name, floor, category)


@router.get("/saved-routes/stats")
async def saved_stats(store: SavedRoutes = Depends(get_saved_routes)):
    return await store.stats()


@router.get("/saved-routes")
async def saved_list(order: Literal["newest", "oldest"] = "newest", store: SavedRoutes = Depends(get_saved_routes)):
    return await store.list(order == "newest")


@router.get("/saved-routes/{route_id}")
async def saved_get(route_id: str, store: SavedRoutes = Depends(get_saved_routes)):
    return await store.get(route_id)


@router.post("/saved-routes", status_code=201)
async def saved_create(data: SavedRouteInput, store: SavedRoutes = Depends(get_saved_routes),
                       session: AsyncSession = Depends(get_session)):
    result = await get_route(session, data.from_id, data.to_id, data.mode)
    return await store.create(data, result["points"])


@router.patch("/saved-routes/{route_id}")
async def saved_update(route_id: str, data: RouteName, store: SavedRoutes = Depends(get_saved_routes)):
    return await store.change(route_id, data.name)


@router.delete("/saved-routes/{route_id}", status_code=204)
async def saved_delete(route_id: str, store: SavedRoutes = Depends(get_saved_routes)):
    await store.change(route_id)
    return Response(status_code=204)
