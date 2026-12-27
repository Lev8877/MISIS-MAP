import copy
import json
from pathlib import Path

from build_map import build_data, build_svg
from lower_plans import lower_plans, to_data, to_svg


ROOT = Path(__file__).parent


def typical_plan(template, floor):
    plan = copy.deepcopy(template)
    plan["source_floor"] = floor
    for room in plan["rooms"]:
        if room["number"] is not None:
            room["number"] = str(floor) + room["number"][1:]
    for place in plan["places"]:
        if place["kind"] == "stairs":
            place["label"] = "Лестница " + ("A" if place["key"] == "stairs-west" else "B")
        else:
            order = {"lift-west-1": 1, "lift-west-2": 2, "lift-east-1": 3, "lift-east-2": 4}
            place["label"] = "Лифт L{}".format(order[place["key"]])
    return plan


def build_typical_floors(template):
    data = {"room_types": [], "floors": [], "rooms": [], "nodes": [], "edges": []}
    plans = {}
    for floor in range(3, 11):
        plan = typical_plan(template, floor)
        plans[floor] = plan
        current = build_data(plan)
        if not data["room_types"]:
            data["room_types"] = current["room_types"]
        for key in ["floors", "rooms", "nodes", "edges"]:
            data[key].extend(current[key])
    for floor in range(3, 10):
        for suffix in ["west", "east"]:
            data["edges"].append({"from": "stairs{}-{}".format(floor,suffix),
                                  "to": "stairs{}-{}".format(floor+1,suffix), "length": 12, "type": "stairs"})
        for suffix in ["west-1", "west-2", "east-1", "east-2"]:
            data["edges"].append({"from": "elevator{}-{}".format(floor,suffix),
                                  "to": "elevator{}-{}".format(floor+1,suffix), "length": 5, "type": "elevator"})
    return data,plans


def main():
    template = json.loads((ROOT / "map_data/floor3-layout.json").read_text(encoding="utf-8"))
    data,plans = build_typical_floors(template)
    catalog = {}
    for plan in lower_plans():
        current = to_data(plan)
        names = {item["name"] for item in data["room_types"]}
        data["room_types"].extend(item for item in current["room_types"] if item["name"] not in names)
        for key in ["floors","rooms","nodes","edges"]:
            data[key].extend(current[key])
        floor = plan["floor"]
        (ROOT / "maps" / ("floor{}.svg".format(floor))).write_text(to_svg(plan),encoding="utf-8")
        catalog[str(floor)] = {"imageUrl":"/maps/floor{}.svg".format(floor),"width":plan["width"],"height":plan["height"]}
    for floor,plan in plans.items():
        image = "/maps/floor{}.svg".format(floor)
        (ROOT / "maps" / ("floor{}.svg".format(floor))).write_text(build_svg(plan), encoding="utf-8")
        catalog[str(floor)] = {"imageUrl": image, "width": 1200, "height": 480}

    for first,second in [(-1,1),(1,2),(2,3)]:
        data["edges"].append({"from":"stairs{}-west".format(first),"to":"stairs{}-west".format(second),"length":12,"type":"stairs"})
        for suffix in ["west-1","west-2","east-1","east-2"]:
            data["edges"].append({"from":"elevator{}-{}".format(first,suffix),"to":"elevator{}-{}".format(second,suffix),"length":5,"type":"elevator"})
    (ROOT / "maps/catalog.json").write_text(json.dumps(catalog,ensure_ascii=False,indent=2),encoding="utf-8")
    (ROOT / "data.json").write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf-8")
    print("Built: {} floors, {} locations, {} graph nodes, {} edges".format(
        len(data["floors"]),len(data["rooms"]),len(data["nodes"]),len(data["edges"])))


if __name__ == "__main__":
    main()
