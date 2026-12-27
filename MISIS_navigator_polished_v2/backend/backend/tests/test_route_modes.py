import pytest
from sqlalchemy import delete, select

from models.graph_edges import GraphEdge


@pytest.mark.parametrize("mode,expected",[("stairs","stairs"),("elevator","elevator")])
def test_selected_mode_controls_every_floor_change(client,mode,expected):
    locations=client.get("/api/locations").json()
    by_id={item["id"]:item for item in locations}
    positions={(item["position"]["x"],item["position"]["y"],item["position"]["z"]):item["type"]
               for item in locations if item["type"] in ["stairs","elevator"]}
    response=client.post("/api/route",json={"from":"cloakroom-1","to":"b836","mode":mode})
    assert response.status_code==200
    points=response.json()["points"]
    assert points[0]==by_id["cloakroom-1"]["position"]
    assert points[-1]==by_id["b836"]["position"]
    transitions=0
    for a,b in zip(points,points[1:]):
        if a["z"]!=b["z"]:
            transitions+=1
            assert positions[(a["x"],a["y"],a["z"])]==expected
            assert positions[(b["x"],b["y"],b["z"])]==expected
    assert transitions==8


def test_missing_selected_mode_never_falls_back_to_other_transport(client):
    async def remove_elevators():
        async with client.app.state.session_factory() as session:
            await session.execute(delete(GraphEdge).where(GraphEdge.edge_type=="elevator"))
            await session.commit()
    client.portal.call(remove_elevators)
    assert client.post("/api/route",json={"from":"cloakroom-1","to":"b836","mode":"elevator"}).status_code==422
    assert client.post("/api/route",json={"from":"cloakroom-1","to":"b836","mode":"stairs"}).status_code==200


@pytest.mark.parametrize("mode",["stairs","elevator"])
def test_mode_does_not_prevent_walking_to_a_same_floor_connector(client,mode):
    response=client.post("/api/route",json={"from":"stairs3-west","to":"elevator3-west-1","mode":mode})
    assert response.status_code==200
    assert {point["z"] for point in response.json()["points"]}=={3}


def test_mode_validation_and_legacy_request(client):
    assert client.post("/api/route",json={"from":"b301","to":"b336","mode":"flying"}).status_code==400
    assert client.post("/api/route",json={"from":"b301","to":"b336"}).status_code==200
