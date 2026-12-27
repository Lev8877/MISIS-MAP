import json
from pathlib import Path

from sqlalchemy import select

from models.room_types import RoomType
from models.floors import Floor
from models.rooms import Room
from models.graph_nodes import GraphNode
from models.graph_edges import GraphEdge


async def seed_data(session, data):
    types = {item.name: item for item in (await session.execute(select(RoomType))).scalars()}
    for item in data["room_types"]:
        if item["name"] not in types:
            row = RoomType(**item)
            session.add(row)
            types[row.name] = row
    floors = {(item.building,item.number): item for item in (await session.execute(select(Floor))).scalars()}
    for item in data["floors"]:
        key = (item["building"],item["number"])
        if key not in floors:
            row = Floor(**item)
            session.add(row)
            floors[key] = row
    await session.flush()

    rooms = {item.number: item for item in (await session.execute(select(Room))).scalars()}
    for item in data["rooms"]:
        if item["number"] not in rooms:
            row = Room(number=item["number"], name=item["name"], area=item["area"], capacity=item["capacity"],
                       floor_id=floors[(item["building"],item["floor"])].id, room_type_id=types[item["type"]].id)
            session.add(row)
            rooms[row.number] = row
    await session.flush()

    nodes = {item.code: item for item in (await session.execute(select(GraphNode))).scalars()}
    for item in data["nodes"]:
        if item["code"] not in nodes:
            row = GraphNode(code=item["code"], floor_id=floors[(item["building"],item["floor"])].id,
                            room_id=rooms[item["room"]].id if item["room"] is not None else None,
                            x=item["x"], y=item["y"], description=item["description"])
            session.add(row)
            nodes[row.code] = row
    await session.flush()

    edges = {tuple(sorted((item.node_from_id,item.node_to_id))) for item in (await session.execute(select(GraphEdge))).scalars()}
    for item in data["edges"]:
        first,second = nodes[item["from"]].id,nodes[item["to"]].id
        pair = tuple(sorted((first,second)))
        if pair not in edges:
            session.add(GraphEdge(node_from_id=first,node_to_id=second,
                                  length_meters=item["length"],edge_type=item["type"]))
            edges.add(pair)


async def seed_map(session):
    path = Path(__file__).parent / "data.json"
    await seed_data(session, json.loads(path.read_text(encoding="utf-8")))



seed_floor3 = seed_map
