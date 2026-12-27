import json
from pathlib import Path
import xml.etree.ElementTree as ET

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, update, func

from build_map import build_data, build_svg
from graph import Graph
from models.floors import Floor
from models.graph_nodes import GraphNode
from models.graph_edges import GraphEdge
from models.rooms import Room
from seed_data import seed_floor3


ROOT = Path(__file__).parent.parent


def test_floors_and_image_match_contract(client):
    response = client.get("/api/floors")
    assert response.status_code == 200
    assert len(response.json()) == 11
    third = next(floor for floor in response.json() if floor["id"]==3)
    assert third == {"id": 3, "name": "3 этаж", "imageUrl": "http://testserver/maps/floor3.svg", "width": 1200, "height": 480}
    image = client.get(third["imageUrl"])
    assert image.status_code == 200
    assert image.headers["content-type"].startswith("image/svg+xml")
    svg = ET.fromstring(image.content)
    assert svg.attrib["viewBox"] == "0 0 1200 480"
    assert svg.attrib["width"] == "1200" and svg.attrib["height"] == "480"


def test_locations_are_stable_unique_and_supported(client):
    response = client.get("/api/locations", headers={"Origin":"http://localhost:5173"})
    assert response.status_code == 200
    locations = response.json()
    assert len(locations) == 346
    assert len({item["id"] for item in locations}) == 346
    assert all(item["id"].isascii() for item in locations)
    assert set(locations[0]) == {"id", "type", "name", "position"}
    assert sum(item["type"] == "room" for item in locations) == 275
    assert sum(item["type"] == "stairs" for item in locations) == 22
    assert sum(item["type"] == "elevator" for item in locations) == 44
    assert {item["type"] for item in locations} == {"room", "stairs", "elevator", "entrance", "library", "cloakroom"}
    assert response.json() == client.get("/api/locations").json()
    for item in locations:
        assert set(item["position"]) == {"x", "y", "z"}
        assert type(item["position"]["z"]) is int and item["position"]["z"] in {-1,1,2,*range(3,11)}
        assert 0 <= item["position"]["x"] <= 1200
        assert 0 <= item["position"]["y"] <= 1280
    assert any(item["id"] == "b335a" for item in locations)
    assert sum(item["name"].startswith("Без номера") for item in locations) == 24


def test_route_first_last_and_floor_id(client):
    locations = {item["id"]: item for item in client.get("/api/locations").json()}
    response = client.post("/api/route", json={"from": "b301", "to": "b336"})
    assert response.status_code == 200
    assert set(response.json()) == {"points"}
    points = response.json()["points"]
    assert points[0] == locations["b301"]["position"]
    assert points[-1] == locations["b336"]["position"]
    assert len(points) > 3
    assert all(set(point) == {"x", "y", "z"} and point["z"] == 3 for point in points)

    async def internal_floor_id():
        async with client.app.state.session_factory() as session:
            return (await session.execute(select(Floor.id).where(Floor.number==3))).scalar_one()
    assert client.portal.call(internal_floor_id) == 1


def test_same_location(client):
    response = client.post("/api/route", json={"from": "b335a", "to": "b335a"})
    assert response.status_code == 200
    assert response.json() == {"points": [{"x": 78.0, "y": 344.0, "z": 3}]}


@pytest.mark.parametrize("body", [{}, {"from": "b301"}, {"from": None, "to": "b336"},
    {"from": 301, "to": "b336"}, {"from": "", "to": "b336"}, {"from": " ", "to": "b336"},
    {"from": "b301", "to": "b336", "x": 999}, [], {"from": "a"*51, "to": "b336"}])
def test_invalid_body_is_400(client, body):
    response = client.post("/api/route", json=body)
    assert response.status_code == 400
    assert set(response.json()) == {"code", "message"}
    assert response.json()["code"] == "INVALID_REQUEST"


def test_malformed_json_is_400(client):
    response = client.post("/api/route", content="{oops", headers={"Content-Type": "application/json"})
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_REQUEST"


@pytest.mark.parametrize("identifier", ["b999", "b1101", "g3-corridor-174", "../b301"])
def test_unknown_or_technical_id_is_404(client, identifier):
    response = client.post("/api/route", json={"from": identifier, "to": "b301"})
    assert response.status_code == 404
    assert response.json()["code"] == "LOCATION_NOT_FOUND"


def test_disconnected_graph_is_422(client):
    async def disconnect():
        async with client.app.state.session_factory() as session:
            await session.execute(delete(GraphEdge))
            await session.commit()
    client.portal.call(disconnect)
    response = client.post("/api/route", json={"from": "b301", "to": "b336"})
    assert response.status_code == 422
    assert response.json()["code"] == "ROUTE_NOT_FOUND"


def test_coordinates_are_read_from_database(client):
    async def move_door():
        async with client.app.state.session_factory() as session:
            await session.execute(update(GraphNode).where(GraphNode.code == "b301").values(x=1134))
            await session.commit()
    client.portal.call(move_door)
    locations = {item["id"]: item for item in client.get("/api/locations").json()}
    assert locations["b301"]["position"]["x"] == 1134
    points = client.post("/api/route", json={"from": "b301", "to": "b336"}).json()["points"]
    assert points[0]["x"] == 1134


def test_all_destinations_do_not_cross_rooms_or_lifts(client):
    plan = json.loads((ROOT / "map_data/floor3-layout.json").read_text(encoding="utf-8"))
    rectangles = [item["rect"] for item in plan["rooms"] + plan["places"]]
    for item in client.get("/api/locations").json():
        if item["position"]["z"] != 3:
            continue
        response = client.post("/api/route", json={"from": "b301", "to": item["id"]})
        assert response.status_code == 200
        points = response.json()["points"]
        assert points[-1] == item["position"]
        for a,b in zip(points,points[1:]):
            assert a["x"] == b["x"] or a["y"] == b["y"]
            for x,y,w,h in rectangles:
                if a["y"] == b["y"]:
                    crosses = y < a["y"] < y+h and max(min(a["x"],b["x"]),x) < min(max(a["x"],b["x"]),x+w)
                else:
                    crosses = x < a["x"] < x+w and max(min(a["y"],b["y"]),y) < min(max(a["y"],b["y"]),y+h)
                assert not crosses, (item["id"],a,b,(x,y,w,h))


def test_cors_preflight_for_json_post(client):
    headers = {"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"}
    response = client.options("/api/route", headers=headers)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "*"
    assert "POST" in response.headers["access-control-allow-methods"]
    response = client.post("/api/route", json={"from":"missing","to":"b301"}, headers={"Origin":"http://localhost:5173"})
    assert response.status_code == 404
    assert response.headers["access-control-allow-origin"] == "*"


def test_internal_errors_have_no_traceback(client):
    from dependencies import get_session
    async def fail():
        raise RuntimeError("secret-database-details")
        yield
    client.app.dependency_overrides[get_session] = fail
    response = client.get("/api/locations")
    assert response.status_code == 500
    assert response.json() == {"code":"INTERNAL_SERVER_ERROR","message":"Внутренняя ошибка сервера"}
    assert "secret" not in response.text

    response = client.get("/api/locations", headers={"Origin":"http://localhost:5173"})
    assert response.headers["access-control-allow-origin"] == "*"


def test_missing_map_and_method_are_json_errors(client):
    assert client.get("/maps/floor11.svg").status_code == 404
    assert set(client.get("/maps/floor11.svg").json()) == {"code","message"}
    assert client.get("/api/route").status_code == 405


def test_seed_and_restart_keep_ids_and_do_not_duplicate(client):
    before = client.get("/api/locations").json()
    async def seed_and_count():
        async with client.app.state.session_factory() as session:
            async with session.begin():
                await seed_floor3(session)
                await seed_floor3(session)
            return [(await session.execute(select(func.count()).select_from(model))).scalar_one()
                    for model in [Floor,Room,GraphNode,GraphEdge]]
    assert client.portal.call(seed_and_count) == [11,346,727,778]
    assert client.get("/api/locations").json() == before


def test_generated_assets_are_reproducible():
    from build_maps import typical_plan
    template = json.loads((ROOT / "map_data/floor3-layout.json").read_text(encoding="utf-8"))
    for floor in range(3,11):
        assert build_svg(typical_plan(template,floor)) == (ROOT / "maps" / ("floor{}.svg".format(floor))).read_text(encoding="utf-8")


def test_existing_legacy_methods_still_work(client):
    floors = client.get("/floors")
    assert floors.status_code == 200 and len(floors.json()["floors"]) == 11
    search = client.get("/search", params={"query":"Б301"})
    assert search.status_code == 200 and len(search.json()["rooms"]) == 1
    room = search.json()["rooms"][0]
    assert client.get("/rooms/{}".format(room["id"])).status_code == 200
    response = client.get("/route", params={"from_room_id":room["id"],"to_room_id":room["id"]})
    assert response.status_code == 200 and response.json()["distance"] == 0


def test_graph_chooses_shorter_route_and_reports_unreachable():
    graph = Graph()
    for number in [1,2,3,4]:
        graph.add_node(number)
    graph.add_edge(1,3,10)
    graph.add_edge(1,2,3)
    graph.add_edge(2,3,4)
    assert graph.shortest_path(1,3) == ([1,2,3],7)
    assert graph.shortest_path(1,4) is None
