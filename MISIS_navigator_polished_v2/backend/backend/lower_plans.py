import math
from xml.sax.saxutils import escape

from build_map import wall_path


TYPE_NAMES = {"room":"Аудитория","stairs":"Лестница","elevator":"Лифт",
              "library":"Библиотека","cloakroom":"Гардероб","entrance":"Вход"}


def create_plan(floor, width, height, outline):
    return {"floor":floor,"width":width,"height":height,"outline":outline,
            "objects":[],"nodes":{},"links":[],"obstacles":[],"annotations":[]}


def point(plan,x,y):
    key = "g{}-{}-{}".format(plan["floor"],x,y)
    plan["nodes"][key] = [x,y]
    return key


def corridor(plan,*coordinates):
    keys = [point(plan,*xy) for xy in coordinates]
    for first,second in zip(keys,keys[1:]):
        plan["links"].append([first,second])


def obj(plan,identifier,name,kind,rect,door,side,approach):
    plan["objects"].append({"id":identifier,"name":name,"type":kind,"rect":rect,"door":door,"side":side})
    plan["nodes"][identifier] = door
    keys = [identifier]+[point(plan,*xy) for xy in approach]
    for first,second in zip(keys,keys[1:]):
        plan["links"].append([first,second])


def basement():
    p = create_plan(-1,900,1200,"M 478 220 H 522 V 458 H 680 V 164 H 838 V 222 H 722 V 552 H 680 V 716 H 586 V 995 H 327 V 924 H 299 V 808 H 478 V 716 H 80 V 463 H 478 Z")

    corridor(p,(500,250),(500,317),(500,367),(500,480),(500,590),(500,700),(500,850),(500,910),(500,960))
    corridor(p,(700,250),(700,317),(700,367),(700,480))
    corridor(p,(500,480),(586,480),(655,480),(700,480))
    corridor(p,(655,480),(655,700),(500,700))
    obj(p,"stairs-1-west","Лестница A","stairs",[536,500,100,174],[586,500],"top",[(586,480)])
    obj(p,"cloakroom-1","Гардероб","cloakroom",[80,463,398,253],[478,590],"right",[(500,590)])
    obj(p,"stairs-1-extra","Вспомогательная лестница","stairs",[327,895,153,29],[480,910],"right",[(500,910)])
    for suffix,label,y,rect_y in [("west-1","L1",317,277),("west-2","L2",367,341)]:
        obj(p,"elevator-1-"+suffix,"Лифт "+label,"elevator",[463,rect_y,15,64],[478,y],"right",[(500,y)])
    for suffix,label,y,rect_y in [("east-1","L3",317,277),("east-2","L4",367,341)]:
        obj(p,"elevator-1-"+suffix,"Лифт "+label,"elevator",[722,rect_y,15,64],[722,y],"left",[(700,y)])
    obj(p,"canteen-passage-1","Проход в столовую","entrance",[299,808,179,87],[299,850],"left",[(500,850)])
    obj(p,"building-a-passage-1","Переход в корпус А","entrance",[722,164,116,58],[838,193],"right",[(700,193),(700,250)])
    p["annotations"] = [[420,1040,"Библиотека находится этажом выше — на 1 этаже"],[410,1100,"−1 этаж · схематичный план по вашему рисунку"]]
    return p


def first_floor():
    p = create_plan(1,900,1280,"M 113 167 H 265 V 79 H 505 V 167 H 694 V 253 H 794 V 407 H 694 V 695 H 592 V 745 H 605 V 848 H 592 V 1005 H 720 V 1061 H 508 V 1085 H 485 V 1223 H 439 V 1085 H 421 V 1061 H 217 V 1005 H 329 V 695 H 113 Z")
    corridor(p,(355,100),(355,190),(355,300),(355,440),(355,550),(355,660),(355,775),(355,825),(355,880),(355,1030))
    corridor(p,(355,300),(560,300),(565,300),(700,300),(700,326),(758,326))
    corridor(p,(355,440),(473,440),(565,440))
    corridor(p,(565,300),(565,382),(565,440),(565,660),(565,775),(565,825),(565,880),(565,1030))
    corridor(p,(355,660),(565,660))
    corridor(p,(355,1030),(462,1030),(565,1030))
    corridor(p,(462,1030),(462,1188))
    corridor(p,(565,382),(662,382))
    corridor(p,(355,100),(380,100))
    obj(p,"entrance-b","Главный вход Б","entrance",[722,279,72,128],[794,326],"right",[(758,326)])
    obj(p,"library1","Библиотека","library",[265,30,240,49],[380,79],"bottom",[(380,100)])
    obj(p,"stairs1-west","Лестница A","stairs",[428,469,90,152],[473,469],"top",[(473,440)])
    obj(p,"stairs1-extra","Лестница у верхнего холла","stairs",[516,179,89,66],[560,245],"bottom",[(560,300)])
    obj(p,"b1-hall1","Б-1","room",[113,407,216,288],[329,550],"right",[(355,550)])
    obj(p,"b1-hall2","Б-2","room",[592,407,102,288],[662,407],"top",[(662,382)])
    obj(p,"b1-hall4","Б-4","room",[240,1085,199,138],[439,1188],"right",[(462,1188)])
    obj(p,"b1-hall3","Б-3","room",[485,1085,199,138],[485,1188],"left",[(462,1188)])
    for side,x,door_x,axis,base,names in [("right",315,329,355,"west",["L1","L2"]),("left",592,592,565,"east",["L3","L4"])]:
        for i,y in enumerate([775,825]):
            obj(p,"elevator1-{}-{}".format(base,i+1),"Лифт "+names[i],"elevator",[x,745+i*51,14,51],[door_x,y],side,[(axis,y)])
    p["obstacles"] = [[371,858,179,132,"Ступени / места для сидения"]]
    p["annotations"] = [[220,255,"Лаундж-зона"],[210,1250,"1 этаж · схематичный план по вашему рисунку"]]
    return p


def second_floor():
    p = create_plan(2,1200,620,"M 50 45 H 440 V 175 H 620 V 45 H 1170 V 575 H 620 V 550 H 50 Z")
    corridor(p,(330,75),(330,128),(330,175),(330,260),(330,280),(330,310),(330,365),(330,378),(330,445),(330,455),(330,490),(330,500))
    corridor(p,(330,175),(620,175),(620,75),(1090,75),(1090,117))
    corridor(p,(330,310),(516,310))
    corridor(p,(330,445),(620,445),(620,505),(687,505),(762,505),(837,505),(912,505),(987,505),(1090,505))
    corridor(p,(330,490),(295,490),(220,490))
    obj(p,"stairs2-west","Лестница A","stairs",[516,226,114,152],[516,310],"left",[(330,310)])
    obj(p,"b217","Б217","room",[340,45,100,55],[340,75],"left",[(330,75)])
    obj(p,"b218","Б218","room",[340,100,100,55],[340,128],"left",[(330,128)])
    for number,y,h,dy in [(210,235,95,280),(209,330,95,378),(208,425,60,455)]:
        obj(p,"b"+str(number),"Б"+str(number),"room",[245,y,65,h],[310,dy],"right",[(330,dy)])
    obj(p,"b204","Б204","room",[50,500,195,50],[220,500],"top",[(220,490)])
    obj(p,"b219","Б219","room",[445,455,65,90],[445,500],"left",[(330,500)])
    obj(p,"stairs2-extra-west","Лестница у западного крыла","stairs",[265,500,60,45],[295,500],"top",[(295,490)])
    last = (1090,117)
    for index,number in enumerate(range(225,236)):
        y = 100+index*35
        dy = y+17
        if index:
            corridor(p,last,(1090,dy))
        last = (1090,dy)
        name = "Б235 · справа" if number == 235 else "Б"+str(number)
        obj(p,"b"+str(number),name,"room",[1105,y,65,35],[1105,dy],"left",[(1090,dy)])
    corridor(p,last,(1090,505))
    for index,number in enumerate([240,239,237,236,235]):
        x = 650+index*75
        name = "Б235 · нижний ряд" if number == 235 else "Б"+str(number)
        identifier = "b235-south" if number == 235 else "b"+str(number)
        obj(p,identifier,name,"room",[x,520,75,55],[x+37,520],"top",[(x+37,505)])
    for i,x in enumerate([362,402]):
        obj(p,"elevator2-west-{}".format(i+1),"Лифт L{}".format(i+1),"elevator",[x,200,40,36],[x+20,236],"bottom",[(x+20,260),(330,260)])
        obj(p,"elevator2-east-{}".format(i+1),"Лифт L{}".format(i+3),"elevator",[x,390,40,36],[x+20,390],"top",[(x+20,365),(330,365)])
    p["obstacles"] = [[50,45,185,185,"Б-4 · аудитория на 1 этаже"],[50,240,185,245,"Б-3 · аудитория на 1 этаже"],
                      [650,110,415,360,"Центральная часть зала"]]
    p["annotations"] = [[75,600,"2 этаж · расположение по пожарной схеме; дублирующийся 235 требует уточнения"]]
    return p


def lower_plans():
    return [basement(),first_floor(),second_floor()]


def to_data(plan):
    floor = plan["floor"]
    types = {kind:TYPE_NAMES[kind] for kind in {item["type"] for item in plan["objects"]}}
    data = {"room_types":[{"name":name,"category":kind} for kind,name in types.items()],
            "floors":[{"building":"Б","number":floor,"name":"−1 этаж" if floor==-1 else "{} этаж".format(floor),"plan_url":"/maps/floor{}.svg".format(floor)}],
            "rooms":[],"nodes":[],"edges":[]}
    objects = {item["id"]:item for item in plan["objects"]}
    for item in plan["objects"]:
        data["rooms"].append({"number":item["id"],"name":item["name"],"type":types[item["type"]],"building":"Б","floor":floor,"area":None,"capacity":None})
    for key,(x,y) in plan["nodes"].items():
        data["nodes"].append({"code":key,"building":"Б","floor":floor,"room":key if key in objects else None,
                              "x":x,"y":y,"description":objects[key]["name"] if key in objects else "Коридор"})
    seen = set()
    for a,b in plan["links"]:
        pair = tuple(sorted([a,b]))
        if pair in seen or a==b:
            continue
        seen.add(pair)
        first,second = plan["nodes"][a],plan["nodes"][b]
        data["edges"].append({"from":a,"to":b,"length":math.hypot(first[0]-second[0],first[1]-second[1])*0.06,
                              "type":"door" if a in objects or b in objects else "corridor"})
    return data


def to_svg(plan):
    width,height = plan["width"],plan["height"]
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="{}" height="{}" viewBox="0 0 {} {}">'.format(width,height,width,height),
             '<rect width="100%" height="100%" fill="#f5f8fc"/>',
             '<path d="{}" fill="#fff" stroke="#395770" stroke-width="3"/>'.format(plan["outline"])]
    for x,y,w,h,label in plan["obstacles"]:
        parts.append('<rect x="{}" y="{}" width="{}" height="{}" fill="#e6edf4" stroke="#a0afbd" stroke-width="2"/>'.format(x,y,w,h))
        parts.append('<text x="{}" y="{}" fill="#687f91" font-size="14" text-anchor="middle" font-family="Arial">{}</text>'.format(x+w/2,y+h/2,escape(label)))
    for item in plan["objects"]:
        x,y,w,h = item["rect"]
        fill = "#e8f0fa" if item["type"]=="room" else "#dbefe7"
        parts.append('<rect x="{}" y="{}" width="{}" height="{}" fill="{}"/>'.format(x,y,w,h,fill))
        if item["type"] != "entrance":
            parts.append('<path d="{}" fill="none" stroke="#6c8598" stroke-width="2"/>'.format(wall_path(item)))
        dx,dy = item["door"]
        if item["side"] in ["left","right"]:
            line = (dx,dy-8,dx,dy+8)
        else:
            line = (dx-8,dy,dx+8,dy)
        parts.append('<line x1="{}" y1="{}" x2="{}" y2="{}" stroke="white" stroke-width="6"/>'.format(*line))
        if item["type"]=="elevator":
            parts.append('<text x="{}" y="{}" font-size="12" text-anchor="middle" font-family="Arial" fill="#29745f">{}</text>'.format(x+w/2,y-7,escape(item["name"].split()[-1])))
            parts.append('<path d="M {} {} L {} {} M {} {} L {} {}" stroke="#689581"/>'.format(x+2,y+2,x+w-2,y+h-2,x+w-2,y+2,x+2,y+h-2))
        else:
            label = item["name"].replace("Б235 · нижний ряд","235?").replace("Б235 · справа","235").replace("Библиотека","Библиотека").replace("Вспомогательная лестница","Лестница").replace("Лестница у западного крыла","Лестница").replace("Лестница у верхнего холла","Лестница").replace("Переход в корпус А","В корпус А").replace("Проход в столовую","В столовую")
            size = 17 if len(label)<14 else 13
            parts.append('<text x="{}" y="{}" font-size="{}" text-anchor="middle" font-family="Arial" fill="#24445c">{}</text>'.format(x+w/2,y+h/2+6,size,escape(label)))
            if item["type"]=="stairs":
                for offset in range(10,min(h-10,100),10):
                    parts.append('<path d="M {} {} h {}" stroke="#769c8d" stroke-opacity=".35"/>'.format(x+8,y+offset,w-16))
    for x,y,label in plan["annotations"]:
        parts.append('<text x="{}" y="{}" font-size="14" font-family="Arial" fill="#6e8395">{}</text>'.format(x,y,escape(label)))
    parts.append('</svg>')
    return '\n'.join(parts)
