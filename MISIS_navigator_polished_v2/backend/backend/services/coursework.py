from pathlib import Path

from sqlalchemy import select, text

from api_errors import ApiError
from models.notes import NoteAudit, RoomNote
from models.rooms import Room


async def find_note(session, note_id):
    note = await session.get(RoomNote, note_id)
    if note is None:
        raise ApiError(404, "NOTE_NOT_FOUND", "Заметка не найдена")
    return note


def note_data(note):
    return {"id": note.id, "room_id": note.room_id, "title": note.title,
            "text": note.text, "priority": note.priority}


async def list_notes(session, room_id):
    query = select(RoomNote).order_by(RoomNote.id.desc())
    if room_id is not None:
        query = query.where(RoomNote.room_id == room_id)
    notes = (await session.execute(query)).scalars()
    return [note_data(note) for note in notes]


async def save_note(session, data, note_id=None):
    if await session.get(Room, data.room_id) is None:
        raise ApiError(404, "ROOM_NOT_FOUND", "Аудитория не найдена")
    note = RoomNote() if note_id is None else await find_note(session, note_id)
    for field, value in data.model_dump().items():
        setattr(note, field, value)
    session.add(note)
    await session.commit()
    return note_data(note)


async def delete_note(session, note_id):
    note = await find_note(session, note_id)
    await session.delete(note)
    await session.commit()


async def set_priority(session, note_id, priority):
    if session.bind.dialect.name != "postgresql":
        raise ApiError(501, "POSTGRES_REQUIRED", "Для хранимой процедуры запустите проект с PostgreSQL")
    await find_note(session, note_id)
    await session.execute(text("CALL set_note_priority(:note_id, :priority)"),
                          {"note_id": note_id, "priority": priority})
    await session.commit()
    session.expire_all()
    return note_data(await find_note(session, note_id))


async def audit_log(session):
    rows = (await session.execute(select(NoteAudit).order_by(NoteAudit.id.desc()).limit(100))).scalars()
    return [{column.name: getattr(row, column.name) for column in NoteAudit.__table__.columns} for row in rows]


async def run_report(session, name, floor, category):
    if name not in {"where", "subquery", "join", "aggregation"}:
        raise ApiError(404, "REPORT_NOT_FOUND", "Такого запроса нет")
    path = Path(__file__).parent.parent / "sql/queries" / (name + ".sql")
    sql = path.read_text(encoding="utf-8")
    rows = await session.execute(text(sql), {"building": "Б", "floor": floor, "category": category})
    return {"sql": sql, "rows": [dict(row) for row in rows.mappings()]}
