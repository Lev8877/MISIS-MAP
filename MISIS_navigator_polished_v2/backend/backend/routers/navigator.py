from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from dependencies import get_session
from schemes.navigator import ErrorResponse, FloorResponse, LocationResponse, RouteRequest, RouteResponse
from services.navigator import get_floors, get_locations, get_route


router = APIRouter(prefix="/api", tags=["University Navigator"], responses={500: {"model": ErrorResponse}})


@router.get("/floors", response_model=list[FloorResponse])
async def floors(request: Request, session: AsyncSession = Depends(get_session)):
    result = await get_floors(session)
    for floor in result:

        image_path = floor["imageUrl"].removeprefix("/maps/")
        floor["imageUrl"] = str(request.url_for("maps", path=image_path))
    return result


@router.get("/locations", response_model=list[LocationResponse])
async def locations(session: AsyncSession = Depends(get_session)):
    return await get_locations(session)


@router.post("/route", response_model=RouteResponse,
             responses={400: {"model": ErrorResponse}, 404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}})
async def route(body: RouteRequest, session: AsyncSession = Depends(get_session)):
    return await get_route(session, body.from_id, body.to_id, body.mode)
