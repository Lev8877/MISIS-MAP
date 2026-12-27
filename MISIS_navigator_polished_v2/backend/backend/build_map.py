import json
import math
from pathlib import Path
from xml.sax.saxutils import escape


ROOT = Path(__file__).parent


def build_data(plan):
    floor = plan["source_floor"]
    locations = []
    for item in plan["rooms"]:
        item = dict(item)
        item["kind"] = "room"
        if item["number"]:
            item["id"] = "b" + item["number"].replace("а", "a")
            item["label"] = "Б" + item["number"]
            item["storage_number"] = "Б-" + item["number"]
        else:
            item["id"] = "b{}-{}".format(floor, item["key"])
            item["label"] = "Без номера " + item["key"].split("-")[-1]
            item["storage_number"] = item["id"]
        locations.append(item)
    for item in plan["places"]:
        item = dict(item)
        prefix = "stairs" if item["kind"] == "stairs" else "elevator"
        item["id"] = "{}{}-{}".format(prefix, floor, item["key"].split("-", 1)[1])
        item["storage_number"] = item["id"]
        locations.append(item)

    data = {"room_types": [
                {"name": "Аудитория", "category": "room"},
                {"name": "Лестница", "category": "stairs"},
                {"name": "Лифт", "category": "elevator"}],
            "floors": [{"building": "Б", "number": floor, "name": "{} этаж".format(floor),
                        "plan_url": "/maps/floor{}.svg".format(floor)}],
            "rooms": [], "nodes": [], "edges": []}
    nodes = {}

    def node(code, x, y, room=None, description="Коридор"):
        if code not in nodes:
            nodes[code] = {"code": code, "building": "Б", "floor": floor, "room": room,
                           "x": x, "y": y, "description": description}
        return code

    def edge(first, second, kind="corridor"):
        a, b = nodes[first], nodes[second]
        scale = plan["meters_per_unit"]
        length = math.hypot((a["x"]-b["x"])*scale["x"], (a["y"]-b["y"])*scale["y"])
        data["edges"].append({"from": first, "to": second, "length": length, "type": kind})

    hall_x, hall_y, cy = plan["hall_x"], plan["hall_y"], plan["corridor_y"]
    xs = {hall_x} | {item["door"][0] for item in locations if not item.get("wing") and item["kind"] != "lift"}
    corridor = [node("g{}-corridor-{}".format(floor,x), x, cy) for x in sorted(xs)]
    for first, second in zip(corridor, corridor[1:]):
        edge(first, second)
    ys = {hall_y, cy} | {item["door"][1] for item in locations if item["kind"] == "lift"}
    hall = [node("g{}-corridor-{}".format(floor,hall_x) if y == cy else "g{}-hall-{}".format(floor,y), hall_x, y) for y in sorted(ys)]
    for first, second in zip(hall, hall[1:]):
        edge(first, second)

    for item in locations:
        x,y = item["door"]
        kind = {"room": "Аудитория", "stairs": "Лестница", "lift": "Лифт"}[item["kind"]]
        data["rooms"].append({"number": item["storage_number"], "name": item["label"], "type": kind,
                              "building": "Б", "floor": floor, "area": None, "capacity": None})
        code = node(item["id"], x, y, item["storage_number"], item["label"])
        if item.get("wing"):
            projection = node("g{}-wing-{}".format(floor,item["key"]), x, hall_y)
            edge(code, projection, "door")
            edge(projection, "g{}-hall-{}".format(floor,hall_y))
        elif item["kind"] == "lift":
            edge(code, "g{}-hall-{}".format(floor,y), "door")
        else:
            edge(code, "g{}-corridor-{}".format(floor,x), "door")
    data["nodes"] = list(nodes.values())
    return data


def wall_path(item):
    x,y,w,h = item["rect"]
    dx,dy = item["door"]
    side = item.get("side", "bottom")
    if side == "top":
        return "M {} {} H {} V {} H {} V {} H {}".format(dx+7,y,x+w,y+h,x,y,dx-7)
    if side == "left":
        return "M {} {} V {} H {} V {} H {} V {}".format(x,dy+7,y+h,x+w,y,x,dy-7)
    if side == "right":
        return "M {} {} V {} H {} V {} H {} V {}".format(x+w,dy-7,y,x,y+h,x+w,dy+7)
    return "M {} {} H {} V {} H {} V {} H {}".format(dx-7,y+h,x,y,x+w,y+h,dx+7)


def build_svg(plan):
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="480" viewBox="0 0 1200 480">',
             '<title>Корпус Б, {} этаж</title>'.format(plan["source_floor"]),
             '<rect width="1200" height="480" fill="#f5f8fc"/>',
             '<path d="{}" fill="white" stroke="#34455b" stroke-width="3"/>'.format(plan["outline"])]
    for item in plan["rooms"] + plan["places"]:
        x,y,w,h = item["rect"]
        fill = "#e7f2ef" if "kind" in item else ("#f6eddc" if item["number"] is None else "#edf3fc")
        parts.append('<rect x="{}" y="{}" width="{}" height="{}" fill="{}"/>'.format(x,y,w,h,fill))
        parts.append('<path d="{}" fill="none" stroke="#728095" stroke-width="1.6"/>'.format(wall_path(item)))
        if "number" in item:
            label = item["number"] or "?" + item["key"].split("-")[-1]
            parts.append('<text x="{}" y="{}" text-anchor="middle" font-family="Arial" font-size="16" fill="#17283d">{}</text>'.format(x+w/2,y+h/2+6,escape(label)))
        elif item["kind"] == "stairs":
            sx,sy,sw,sh = item["symbol_rect"]
            parts.append('<rect x="{}" y="{}" width="{}" height="{}" fill="none" stroke="#507669"/>'.format(sx,sy,sw,sh))
            for offset in range(7, int(sh), 7):
                parts.append('<path d="M {} {} h {}" stroke="#507669"/>'.format(sx,sy+offset,sw))
            parts.append('<text x="{}" y="{}" text-anchor="middle" font-family="Arial" font-size="11" fill="#507669">{}</text>'.format(x+w/2,y-9,escape(item["label"])))
        else:
            parts.append('<path d="M {} {} l {} {} M {} {} l {} {}" stroke="#507669" fill="none"/>'.format(x+5,y+5,w-10,h-10,x+w-5,y+5,-w+10,h-10))
    for item in plan["unconfirmed_zones"]:
        x,y,w,h = item["rect"]
        parts.append('<rect x="{}" y="{}" width="{}" height="{}" fill="#e6e9ed" stroke="#9ca8b4" stroke-dasharray="4 3"/>'.format(x,y,w,h))
        parts.append('<text x="{}" y="{}" text-anchor="middle" font-family="Arial" font-size="16">?</text>'.format(x+w/2,y+h/2+6))
    parts.append('</svg>')
    return "\n".join(parts)


def main():
    plan = json.loads((ROOT / "map_data" / "floor3-layout.json").read_text(encoding="utf-8"))
    data = build_data(plan)
    (ROOT / "data.json").write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    (ROOT / "maps" / "floor3.svg").write_text(build_svg(plan), encoding="utf-8")
    print("Built floor 3: {} locations, {} nodes, {} edges".format(len(data["rooms"]),len(data["nodes"]),len(data["edges"])))


if __name__ == "__main__":
    main()
