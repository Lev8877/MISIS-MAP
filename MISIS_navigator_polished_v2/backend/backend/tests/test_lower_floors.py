import json
from pathlib import Path
from collections import deque

from lower_plans import lower_plans


def test_lower_floor_geometry_has_no_edges_through_rooms():
    for plan in lower_plans():
        rectangles = [item["rect"] for item in plan["objects"] if item["type"] != "entrance"]
        rectangles.extend(item[:4] for item in plan["obstacles"])
        for first,second in plan["links"]:
            a,b = plan["nodes"][first],plan["nodes"][second]
            assert a[0]==b[0] or a[1]==b[1],(plan["floor"],first,second)
            for x,y,w,h in rectangles:
                if a[1]==b[1]:
                    crosses=y<a[1]<y+h and max(min(a[0],b[0]),x)<min(max(a[0],b[0]),x+w)
                else:
                    crosses=x<a[0]<x+w and max(min(a[1],b[1]),y)<min(max(a[1],b[1]),y+h)
                assert not crosses,(plan["floor"],a,b,(x,y,w,h))


def test_all_nodes_are_connected_and_have_published_floors():
    data=json.loads((Path(__file__).parent.parent / "data.json").read_text(encoding="utf-8"))
    nodes={item["code"]:item for item in data["nodes"]}
    graph={key:[] for key in nodes}
    for edge in data["edges"]:
        graph[edge["from"]].append(edge["to"])
        graph[edge["to"]].append(edge["from"])
    visited=set()
    queue=deque(["entrance-b"])
    while queue:
        key=queue.popleft()
        if key in visited:continue
        visited.add(key)
        queue.extend(graph[key])
    assert visited==set(nodes)


def test_main_entry_library_cloakroom_and_tenth_floor_routes(client):
    locations={item["id"]:item for item in client.get("/api/locations").json()}
    assert locations["library1"]["position"]["z"]==1
    assert sum(item["type"]=="library" for item in locations.values())==1
    assert locations["b1-hall3"]["position"]["z"]==1
    assert locations["b1-hall4"]["position"]["z"]==1
    assert locations["b235"]["id"]!=locations["b235-south"]["id"]
    for start,end in [("entrance-b","cloakroom-1"),("cloakroom-1","library1"),("library1","b1036"),("b204","b301")]:
        response=client.post("/api/route",json={"from":start,"to":end})
        assert response.status_code==200
        points=response.json()["points"]
        assert points[0]==locations[start]["position"]
        assert points[-1]==locations[end]["position"]


def test_website_and_sources_are_served(client):
    assert client.get("/").status_code==200
    assert client.get("/assets/navigator.js").status_code==200
    assert "javascript" in client.get("/assets/navigator.js").headers["content-type"]
    for file in ["basement.png","floor1.png","floor2.png","floor3.png"]:
        assert client.get("/source-plans/"+file).status_code==200
