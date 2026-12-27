"""Generate dark SVG assets from the unmodified light SVG plans.
Run from any directory: python recolor_maps.py
Only paint attributes change. Routing coordinates and viewBox stay intact.
"""
from pathlib import Path
import re
from copy import deepcopy
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)
# The exterior is transparent, so the active map inherits the website background.
PALETTE = {
    # map background, walkable area, and rooms
    '#f5f8fc': 'none',
    '#ffffff': '#13263a',
    '#e8f0fa': '#1c344b',
    '#edf3fc': '#1c344b',
    '#f6eddc': '#3b3540',
    '#e6edf4': '#1d3043',
    '#e9eff4': '#1d3043',
    '#f3f9fa': '#172c40',
    # stairs, lifts, toilets
    '#dbefe7': '#21443f',
    '#e8faf1': '#25483f',
    '#a3d4d3': '#82c9bf',
    '#769c8d': '#497e72',
    # room lines, walls, structure
    '#395770': '#6e91ad',
    '#334f67': '#6e91ad',
    '#34455b': '#6e91ad',
    '#6c8598': '#587d96',
    '#728095': '#587d96',
    '#71879a': '#587d96',
    '#a0afbd': '#46617a',
    '#d1dde7': '#344b60',
    '#647d91': '#65839a',
    # room labels
    '#24445c': '#dce8f4',
    '#2f4351': '#dce8f4',
    '#485e6e': '#dce8f4',
    '#6e8395': '#a5b8cb',
    # assembly hall
    '#e9e9fc': '#2d3450',
    '#cfcff5': '#404a70',
    '#a9addc': '#6f7eaf',
    '#6668af': '#c5c6ef',
    # legacy mock maps, kept separate from production data
    '#e8ecf1': 'none',
    '#dbe2ea': '#1c344b',
    '#64748b': '#587d96',
    '#475569': '#dce8f4',
    'white': '#13263a',
}
COLOR_PROPERTY = re.compile(r'(?P<prefix>(?:^|;)\s*(?:fill|stroke|color|stop-color)\s*:\s*)(?P<value>#[0-9a-fA-F]{3,8}|white)(?=\s*(?:;|$))',re.I)
def recolor(source:Path, target:Path):
    tree=ET.parse(source)
    root=tree.getroot()
    # Make the interior subtly lighter than the surrounding page. The old
    # outline paths are sometimes painted ABOVE the rooms, so duplicate the
    # existing outline as a fill-only shape behind them, not on top.
    bg=next((e for e in root if e.get('id')=='background'),None)
    outline=next((e for e in root.iter() if e.get('id')=='building-outline'),None)
    if bg is not None and outline is not None:
        floor=deepcopy(outline)
        floor.set('id','walkable-area-background')
        floor.set('fill','#13263a')
        floor.set('stroke','none')
        floor.set('style','fill:#13263a;stroke:none')
        bg.append(floor)
    for el in root.iter():
        # Floor 2 has a dedicated base shape below rooms already.
        if el.get('id')=='path1' and el.get('fill')=='#ffffff' and el.get('style')=='fill:none':
            el.set('style','fill:#13263a')
        for prop in ('fill','stroke','stop-color','color'):
            value=el.get(prop)
            if value and value.lower() in PALETTE:
                el.set(prop,PALETTE[value.lower()])
        if 'style' in el.attrib:
            style=COLOR_PROPERTY.sub(lambda m:m['prefix']+PALETTE.get(m['value'].lower(),m['value']),el.get('style'))
            if el.tag.rsplit('}',1)[-1] in ('text','tspan'):
                def readable(m):
                    opacity=float(m.group(1))
                    new=0.93 if opacity>=0.7 else 0.8 if opacity>=0.5 else 0.68
                    return 'fill-opacity:'+str(max(opacity,new))
                style=re.sub(r'fill-opacity:([0-9.]+)',readable,style)
            el.set('style',style)
    target.parent.mkdir(parents=True,exist_ok=True)
    tree.write(target,encoding='utf-8',xml_declaration=True)

if __name__=='__main__':
    source=ROOT/'map_sources'/'light'
    for path in sorted(source.glob('floor*.svg')):
        recolor(path,ROOT/'backend'/'maps'/path.name)
        print(path.name)
