import json
from pathlib import Path
from sqlalchemy import select

from api_errors import ApiError
from graph import Graph
from models.floors import Floor
from models.rooms import Room
from models.room_types import RoomType
from models.graph_nodes import GraphNode
from models.graph_edges import GraphEdge



BUILDING = "Б"
FLOOR_MAPS = {int(number): settings for number,settings in json.loads(
    (Path(__file__).parent.parent / "maps/catalog.json").read_text(encoding="utf-8")).items()}
SUPPORTED_TYPES = {"room", "entrance", "cloakroom", "library", "stairs", "elevator", "toilet", "canteen"}
TYPE_NAMES = {"Аудитория": "room", "Помещение": "room", "Помещение без номера": "room",
              "Лаборатория": "room", "Кабинет": "room", "Вход": "entrance",
              "Гардероб": "cloakroom", "Библиотека": "library", "Лестница": "stairs",
              "Лифт": "elevator", "Туалет": "toilet", "Столовая": "canteen", "Буфет": "canteen"}


async def get_floors(session):
    result = await session.execute(select(Floor).where(
        Floor.building == BUILDING, Floor.number.in_(FLOOR_MAPS)).order_by(Floor.number.desc()))
    return [{"id": floor.number, "name": floor.name, **FLOOR_MAPS[floor.number]}
            for floor in result.scalars()]


async def load_locations(session):

    statement = (select(GraphNode, Room, RoomType, Floor)
                 .join(Room, GraphNode.room_id == Room.id)
                 .join(RoomType, Room.room_type_id == RoomType.id)
                 .join(Floor, GraphNode.floor_id == Floor.id)
                 .where(Floor.building == BUILDING, Floor.number.in_(FLOOR_MAPS))
                 .order_by(GraphNode.code))
    return (await session.execute(statement)).all()


async def get_locations(session):
    locations = []
    for node, room, room_type, floor in await load_locations(session):
        api_type = room_type.category if room_type.category in SUPPORTED_TYPES else TYPE_NAMES.get(room_type.name, "room")
        locations.append({"id": node.code, "type": api_type, "name": room.name,
                          "position": {"x": node.x, "y": node.y, "z": floor.number}})
    return locations


async def get_route(session, from_id, to_id, mode="auto"):

    locations = {row[0].code: row[0] for row in await load_locations(session)}
    if from_id not in locations or to_id not in locations:
        raise ApiError(404, "LOCATION_NOT_FOUND", "Начальный или конечный объект не найден")

    rows = (await session.execute(select(GraphNode, Floor.number).join(Floor).where(
        Floor.building == BUILDING, Floor.number.in_(FLOOR_MAPS)))).all()
    nodes = {node.id: (node, floor_number) for node, floor_number in rows}
    graph = Graph()
    for node_id in nodes:
        graph.add_node(node_id)

    edges = (await session.execute(select(GraphEdge).where(
        GraphEdge.node_from_id.in_(nodes), GraphEdge.node_to_id.in_(nodes)))).scalars()
    for edge in edges:


        changes_floor = nodes[edge.node_from_id][1] != nodes[edge.node_to_id][1]
        if changes_floor and mode != "auto" and edge.edge_type != mode:
            continue
        graph.add_edge(edge.node_from_id, edge.node_to_id, edge.length_meters)

    result = graph.shortest_path(locations[from_id].id, locations[to_id].id)
    if result is None:
        raise ApiError(422, "ROUTE_NOT_FOUND", "Не удалось построить маршрут между объектами")
    path, _ = result
    return {"points": [{"x": nodes[node_id][0].x, "y": nodes[node_id][0].y, "z": nodes[node_id][1]}
                       for node_id in path]}
