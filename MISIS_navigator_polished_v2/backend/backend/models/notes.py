from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class RoomNote(Base):
    __tablename__ = "room_notes"
    __table_args__ = (CheckConstraint("priority BETWEEN 1 AND 5"), {"sqlite_autoincrement": True})

    id: Mapped[int] = mapped_column(primary_key=True)
    room_id: Mapped[int] = mapped_column(ForeignKey("rooms.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    text: Mapped[str] = mapped_column(Text)
    priority: Mapped[int] = mapped_column(default=1)


class NoteAudit(Base):
    __tablename__ = "note_audit"
    __table_args__ = (CheckConstraint("action IN ('INSERT', 'UPDATE', 'DELETE')"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    note_id: Mapped[int] = mapped_column(index=True)
    action: Mapped[str] = mapped_column(String(10))
    old_title: Mapped[str | None] = mapped_column(String(120))
    new_title: Mapped[str | None] = mapped_column(String(120))
    old_text: Mapped[str | None] = mapped_column(Text)
    new_text: Mapped[str | None] = mapped_column(Text)
    old_priority: Mapped[int | None]
    new_priority: Mapped[int | None]
    changed_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.current_timestamp())
