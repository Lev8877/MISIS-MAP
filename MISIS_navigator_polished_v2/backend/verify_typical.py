"""Offline smoke checks for the updated map data, using the backend's Graph."""
import json
from pathlib import Path
from collections import Counter
import math
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT / 'backend'))
from graph import Graph

d=json.loads((ROOT/'backend/data.json').read_text(encoding='utf-8'))
nodes={n['code']:n for n in d['nodes']}
rooms={r['number']:r for r in d['rooms']}
catalog=json.loads((ROOT/'backend/maps/catalog.json').read_text(encoding='utf-8'))
assert len(nodes)==len(d['nodes'])==784
assert len(rooms)==len(d['rooms'])==375
assert len(d['edges'])==len({frozenset((e['from'],e['to'])) for e in d['edges']})==851
assert set(catalog)=={str(f) for f in [-1,*range(1,12)]}
for f,c in catalog.items():
    svg=ET.parse(ROOT/'backend'/c['imageUrl'].lstrip('/')).getroot()
    assert list(map(float,svg.get('viewBox').split()))==[0,0,c['width'],c['height']]
    if int(f)==2:
        assert (c['width'],c['height'])==(800,1280)
        floor_rooms=[r for r in rooms.values() if r['floor']==2 and r['type']=='Аудитория']
        assert len(floor_rooms)==23
        assert {e.text.strip() for e in svg.iter('{http://www.w3.org/2000/svg}tspan') if e.text and e.text.strip().startswith('Б-')}=={'Б-'+r['number'][1:] for r in floor_rooms}
    if int(f)>=3:
        floor_rooms=[r for r in rooms.values() if r['floor']==int(f)]
        assert Counter(r['type'] for r in floor_rooms)=={'Аудитория':29,'Туалет':2,'Лестница':1,'Лифт':4}
        assert {e.text for e in svg.iter('{http://www.w3.org/2000/svg}tspan') if e.text and e.text.startswith('Б-')}=={r['number'] for r in floor_rooms if r['type']=='Аудитория'}
        if int(f)>=10:
            labels=[e for e in svg.iter('{http://www.w3.org/2000/svg}text') if ''.join(e.itertext()).strip().startswith('Б-')]
            assert len(labels)==29 and all(e.get('font-size')=='11px' for e in labels)
            assert all(t.get('font-size')=='11px' for e in labels for t in e.iter('{http://www.w3.org/2000/svg}tspan'))
        assert 'stairs'+f+'-east' not in nodes
        assert 'toilet'+f+'-women' in nodes and 'toilet'+f+'-men' in nodes
for n in nodes.values():
    c=catalog[str(n['floor'])]
    assert 0<=n['x']<=c['width'] and 0<=n['y']<=c['height']
    if n['room'] is not None:assert rooms[n['room']]['floor']==n['floor']
for e in d['edges']:
    assert e['from'] in nodes and e['to'] in nodes and math.isfinite(e['length']) and e['length']>0
def graph(mode):
    g=Graph()
    for c in nodes:g.add_node(c)
    for e in d['edges']:
        a,b=e['from'],e['to']
        if nodes[a]['floor']!=nodes[b]['floor'] and mode!='auto' and e['type']!=mode:continue
        g.add_edge(a,b,e['length'])
    return g
for mode in ('auto','stairs','elevator'):
    g=graph(mode)
    assert all(g.shortest_path('entrance-b',c) is not None for c in nodes)
    print(f'All {len(nodes)} nodes reachable in {mode} mode.')
for a,b,mode in [('b235','b236','auto'),('b236','b237','auto'),('b237','b238','auto'),('b204','b235','auto'),('b320','toilet3-women','auto'),('b320','b1120','stairs'),('b335a','b1135a','elevator'),('cloakroom-1','b1120','elevator'),('entrance-b','b1120','stairs'),('cloakroom-1','b1120','stairs')]:
    p=graph(mode).shortest_path(a,b)
    assert p is not None,(a,b,mode)
    print(a,b,mode, 'OK')
assert 'b235-south' not in nodes and 'stairs2-extra-west' not in nodes
assert nodes['b235']['y']<nodes['b236']['y']<nodes['b237']['y']<nodes['b238']['y']<nodes['b239']['y']<nodes['b240']['y']
assert nodes['elevator2-west-1']['y']<nodes['elevator2-west-2']['y']
assert nodes['elevator2-east-1']['y']<nodes['elevator2-east-2']['y']
assert {frozenset((e['from'],e['to'])) for e in d['edges'] if e['type']=='stairs'} >= {frozenset(('stairs1-main','stairs2-main')),frozenset(('stairs2-main','stairs3-west'))}
print('OK: 12 maps, 375 locations, 784 nodes, 851 edges; 10/11 font size 11px.')
