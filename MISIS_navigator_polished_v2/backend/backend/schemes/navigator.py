from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


LocationType = Literal["room", "entrance", "cloakroom", "library", "stairs", "elevator", "toilet", "canteen"]


class Position(BaseModel):
    x: float
    y: float
    z: int


class FloorResponse(BaseModel):
    id: int
    name: str
    imageUrl: str
    width: int
    height: int


class LocationResponse(BaseModel):
    id: str
    type: LocationType
    name: str
    position: Position


class RouteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    from_id: str = Field(alias="from", min_length=1, max_length=50)
    to_id: str = Field(alias="to", min_length=1, max_length=50)

    mode: Literal["auto", "stairs", "elevator"] = "auto"

    @field_validator("from_id", "to_id")
    @classmethod
    def validate_identifier(cls, value):
        if not value.strip():
            raise ValueError("Идентификатор не может быть пустым")
        return value


class RouteResponse(BaseModel):
    points: list[Position]


class ErrorResponse(BaseModel):
    code: str
    message: str
