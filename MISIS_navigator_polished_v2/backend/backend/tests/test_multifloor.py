import json
from pathlib import Path


def test_typical_floors_and_identical_coordinates(client):
    floors = client.get("/api/floors").json()
    assert {floor["id"] for floor in floors} == {-1,1,2,*range(3,11)}
    locations = {item["id"]:item for item in client.get("/api/locations").json()}
    assert len(locations) == 346
    for floor in range(3,11):
        assert locations["b{}01".format(floor)]["position"] == {"x":1133,"y":344,"z":floor}
        assert locations["b{}35a".format(floor)]["position"] == {"x":78,"y":344,"z":floor}
        image = next(item["imageUrl"] for item in floors if item["id"] == floor)
        assert client.get(image).status_code == 200


def test_route_changes_floor_only_at_matching_connector(client):
    response = client.post("/api/route",json={"from":"b301","to":"b1036"})
    assert response.status_code == 200
    points = response.json()["points"]
    locations = {item["id"]:item for item in client.get("/api/locations").json()}
    assert points[0] == locations["b301"]["position"]
    assert points[-1] == locations["b1036"]["position"]
    connectors = {tuple(item["position"].values()) for item in locations.values() if item["type"] in ["stairs","elevator"]}
    transitions = 0
    for a,b in zip(points,points[1:]):
        if a["z"] != b["z"]:
            transitions += 1
            assert tuple(a.values()) in connectors and tuple(b.values()) in connectors
            assert abs(a["z"]-b["z"]) == 1
    assert transitions == 7


def test_graph_ids_are_unique_and_every_edge_references_a_node():
    data = json.loads((Path(__file__).parent.parent / "data.json").read_text(encoding="utf-8"))
    ids = {node["code"] for node in data["nodes"]}
    assert len(ids) == len(data["nodes"])
    assert len({room["number"] for room in data["rooms"]}) == len(data["rooms"])
    for edge in data["edges"]:
        assert edge["from"] in ids and edge["to"] in ids
        assert edge["length"] >= 0
