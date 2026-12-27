from pathlib import Path


async def setup_coursework(connection):
    folder = Path(__file__).parent / "sql" / connection.dialect.name
    for path in sorted(folder.glob("*.sql")):
        await connection.exec_driver_sql(path.read_text(encoding="utf-8"))
