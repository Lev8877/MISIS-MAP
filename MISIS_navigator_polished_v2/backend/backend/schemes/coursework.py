from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class NoteInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    room_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(max_length=4000)
    priority: int = Field(ge=1, le=5)


class PriorityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    priority: int = Field(ge=1, le=5)


class RouteName(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(min_length=1, max_length=120)


class SavedRouteInput(RouteName):
    from_id: str = Field(min_length=1, max_length=50)
    to_id: str = Field(min_length=1, max_length=50)
    mode: Literal["stairs", "elevator"]
