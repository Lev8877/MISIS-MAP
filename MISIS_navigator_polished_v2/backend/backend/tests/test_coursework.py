import pytest
from fakeredis.aioredis import FakeRedis
from fastapi.testclient import TestClient
from sqlalchemy import text


@pytest.fixture
def db_client(application):
    application.state.redis = FakeRedis(decode_responses=True)
    with TestClient(application, raise_server_exceptions=False) as instance:
        yield instance


def note_body(client):
    room = client.get("/api/db/rooms").json()[0]
    return {"room_id": room["id"], "title": "Проверить кабинет", "text": "Уточнить расписание", "priority": 2}


def test_note_crud_and_trigger(db_client):
    body = note_body(db_client)
    created = db_client.post("/api/db/notes", json=body)
    assert created.status_code == 201
    note_id = created.json()["id"]
    url = f"/api/db/notes/{note_id}"
    assert db_client.get(url).json() == {"id": note_id, **body}
    body.update(title="Новое название", priority=5)
    assert db_client.put(url, json=body).json()["priority"] == 5
    assert len(db_client.get("/api/db/notes", params={"room_id": body["room_id"]}).json()) == 1
    assert db_client.delete(url).status_code == 204
    assert db_client.get(url).status_code == 404
    log = db_client.get("/api/db/audit").json()[::-1]
    assert [row["action"] for row in log] == ["INSERT", "UPDATE", "DELETE"]
    assert log[1]["old_title"] == "Проверить кабинет"
    assert log[1]["new_title"] == "Новое название"
    assert log[1]["new_priority"] == 5
    assert log[2]["old_text"] == "Уточнить расписание"
    next_note = db_client.post("/api/db/notes", json=body).json()
    assert next_note["id"] != note_id


def test_note_errors_and_sqlite_procedure(db_client):
    body = note_body(db_client)
    assert db_client.post("/api/db/notes", json={**body, "priority": 0}).status_code == 400
    assert db_client.post("/api/db/notes", json={**body, "title": "   "}).status_code == 400
    assert db_client.post("/api/db/notes", json={**body, "room_id": 999999}).status_code == 404
    note_id = db_client.post("/api/db/notes", json=body).json()["id"]
    assert db_client.post(f"/api/db/notes/{note_id}/priority", json={"priority": 4}).status_code == 501


def test_trigger_works_for_direct_sql_and_rolls_back(db_client):
    room_id = note_body(db_client)["room_id"]

    async def insert_and_rollback():
        async with db_client.app.state.session_factory() as session:
            await session.execute(text("INSERT INTO room_notes (room_id,title,text,priority) VALUES (:room,'direct','text',3)"), {"room": room_id})
            assert (await session.execute(text("SELECT COUNT(*) FROM note_audit"))).scalar_one() == 1
            await session.rollback()

    db_client.portal.call(insert_and_rollback)
    assert db_client.get("/api/db/notes").json() == []
    assert db_client.get("/api/db/audit").json() == []


def test_reports(db_client):
    reports = {name: db_client.get("/api/db/reports/" + name, params={"floor": 3}).json()
               for name in ["where", "join", "subquery", "aggregation"]}
    assert len(reports["where"]["rows"]) > 20
    assert all(row["floor"] == 3 for row in reports["join"]["rows"])
    assert all(row["floor"] == 3 and row["type"] == "Аудитория" for row in reports["where"]["rows"])
    assert {row["id"] for row in reports["subquery"]["rows"]} == {row["id"] for row in reports["join"]["rows"]}
    assert sum(row["objects"] for row in reports["aggregation"]["rows"]) == 346
    assert len(reports["aggregation"]["rows"]) == 11
    response = db_client.get("/api/db/reports/where", params={"floor": 3, "category": "room' OR 1=1--"})
    assert response.json()["rows"] == []
    assert db_client.get("/api/db/reports/unknown").status_code == 404


def saved_body(name="Маршрут", mode="stairs"):
    return {"name": name, "from_id": "cloakroom-1", "to_id": "b836", "mode": mode}


def test_redis_crud_order_and_counters(db_client):
    first = db_client.post("/api/db/saved-routes", json=saved_body("Первый"))
    assert first.status_code == 201
    first = first.json()
    second = db_client.post("/api/db/saved-routes", json=saved_body("Второй", "elevator")).json()
    assert first["points"][0]["z"] == -1 and first["points"][-1]["z"] == 8
    assert [row["id"] for row in db_client.get("/api/db/saved-routes").json()] == [second["id"], first["id"]]
    assert [row["id"] for row in db_client.get("/api/db/saved-routes?order=oldest").json()] == [first["id"], second["id"]]
    url = "/api/db/saved-routes/" + first["id"]
    assert db_client.get(url).json() == first
    assert db_client.patch(url, json={"name": "Новое имя"}).json()["name"] == "Новое имя"
    stats = db_client.get("/api/db/saved-routes/stats").json()
    assert stats == {"total": 2, "by_mode": {"stairs": 1, "elevator": 1}}
    assert db_client.delete(url).status_code == 204
    assert db_client.delete(url).status_code == 404
    assert db_client.patch(url, json={"name": "Снова"}).status_code == 404
    assert db_client.get(url).status_code == 404
    assert db_client.get("/api/db/saved-routes/stats").json() == {"total": 1, "by_mode": {"stairs": 0, "elevator": 1}}


def test_invalid_route_does_not_change_redis(db_client):
    body = {**saved_body(), "to_id": "missing"}
    assert db_client.post("/api/db/saved-routes", json=body).status_code == 404
    assert db_client.post("/api/db/saved-routes", json={**saved_body(), "mode": "auto"}).status_code == 400
    assert db_client.get("/api/db/saved-routes").json() == []
    assert db_client.get("/api/db/saved-routes/stats").json()["total"] == 0


def test_redis_unavailable_keeps_map_and_sql_available(application):
    from redis.asyncio import Redis
    application.state.redis = Redis.from_url("redis://127.0.0.1:1", decode_responses=True, socket_connect_timeout=.1)
    with TestClient(application, raise_server_exceptions=False) as client:
        assert client.get("/api/db/status").json()["redis"] is False
        assert client.get("/api/db/saved-routes").status_code == 503
        assert len(client.get("/api/locations").json()) == 346
        assert client.get("/api/db/notes").status_code == 200


def test_database_page(db_client):
    assert db_client.get("/database").status_code == 200
    assert db_client.get("/assets/database.js").status_code == 200
    assert 'href="/database"' in db_client.get("/").text
    assert db_client.get("/api/db/status").json() == {"sql": "sqlite", "redis": True, "procedure": False}
