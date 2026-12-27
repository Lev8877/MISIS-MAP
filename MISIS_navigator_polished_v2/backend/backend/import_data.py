import asyncio
import json
from pathlib import Path

from database import Base
from dependencies import engine, SessionLocal
from seed_data import seed_data


async def import_data(session, data):
    await seed_data(session, data)
    await session.commit()


async def main():
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    data = json.loads((Path(__file__).parent / "data.json").read_text(encoding="utf-8"))
    async with SessionLocal() as session:
        await import_data(session, data)
    await engine.dispose()
    print("Map data imported. Existing records preserved.")


if __name__ == "__main__":
    asyncio.run(main())
