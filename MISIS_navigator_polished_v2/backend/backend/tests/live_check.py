import json
import sys
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener


base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8020"
opener = build_opener(ProxyHandler({}))


def api(path, method="GET", data=None, expected=200):
    payload = None if data is None else json.dumps(data).encode()
    request = Request(base + path, data=payload, method=method, headers={"Content-Type": "application/json"})
    try:
        response = opener.open(request, timeout=15)
    except HTTPError as error:
        response = error
    body = response.read().decode()
    assert response.status == expected, (method, path, response.status, body)
    return json.loads(body) if body else None


def main():
    status = api("/api/db/status")
    assert status == {"sql": "postgresql", "redis": True, "procedure": True}, status
    rooms = api("/api/db/rooms")
    assert len(rooms) == 346
    note_id = None
    route_ids = []
    try:
        note = {"room_id": rooms[0]["id"], "title": "Проверка", "text": "SQL и Redis", "priority": 2}
        created = api("/api/db/notes", "POST", note, 201)
        note_id = created["id"]
        path = f"/api/db/notes/{note_id}"
        assert api(path)["title"] == note["title"]
        note["title"] = "Изменено"
        assert api(path, "PUT", note)["title"] == "Изменено"
        assert api(path + "/priority", "POST", {"priority": 5})["priority"] == 5
        api(path + "/priority", "POST", {"priority": 6}, 400)
        logs = [row for row in api("/api/db/audit") if row["note_id"] == note_id]
        assert [row["action"] for row in logs] == ["UPDATE", "UPDATE", "INSERT"]
        for name in ["where", "subquery", "join", "aggregation"]:
            assert api("/api/db/reports/" + name)["rows"]
        stats_before = api("/api/db/saved-routes/stats")
        for mode in ["stairs", "elevator"]:
            body = {"name": "Тест " + mode, "from_id": "cloakroom-1", "to_id": "b836", "mode": mode}
            route = api("/api/db/saved-routes", "POST", body, 201)
            route_ids.append(route["id"])
            assert route["points"][0]["z"] == -1 and route["points"][-1]["z"] == 8
        stats = api("/api/db/saved-routes/stats")
        assert stats["total"] == stats_before["total"] + 2
        assert all(stats["by_mode"][mode] == stats_before["by_mode"][mode] + 1 for mode in ["stairs", "elevator"])
        newest = [row["id"] for row in api("/api/db/saved-routes") if row["id"] in route_ids]
        oldest = [row["id"] for row in api("/api/db/saved-routes?order=oldest") if row["id"] in route_ids]
        assert newest == route_ids[::-1] and oldest == route_ids
        saved_path = "/api/db/saved-routes/" + route_ids[0]
        assert api(saved_path, "PATCH", {"name": "Новое имя"})["name"] == "Новое имя"
        assert api(saved_path)["name"] == "Новое имя"
        print("PostgreSQL CRUD, procedure, trigger, reports: OK")
        print("Redis hashes, CRUD, sorting, counters: OK")
    finally:
        if note_id is not None:
            api(f"/api/db/notes/{note_id}", "DELETE", expected=204)
            api(f"/api/db/notes/{note_id}", expected=404)
            logs = [row for row in api("/api/db/audit") if row["note_id"] == note_id]
            assert logs[0]["action"] == "DELETE"
        for route_id in route_ids:
            api("/api/db/saved-routes/" + route_id, "DELETE", expected=204)
        if route_ids:
            assert api("/api/db/saved-routes/stats") == stats_before


if __name__ == "__main__":
    main()
