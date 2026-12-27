"""Ensure the recolored map geometry, labels and viewBox stay unchanged."""
from pathlib import Path
import xml.etree.ElementTree as ET
import re
root=Path(__file__).resolve().parent
paint={'style','fill','stroke','stop-color','color'}
# Paint-only differences in inline style are allowed, not font sizes/transforms.
paint_style={'fill','stroke','color','stop-color','fill-opacity'}
def style_without_paint(value):
    return [v.strip() for v in value.split(';') if v.strip() and v.split(':',1)[0].strip() not in paint_style]
for light in sorted((root/'map_sources/light').glob('floor*.svg')):
    a=ET.parse(light).getroot()
    b=ET.parse(root/'backend/maps'/light.name).getroot()
    bg=next((e for e in b if e.get('id')=='background'),None)
    assert bg is not None
    assert bg[0].get('fill')=='none'
    copy=next((e for e in bg if e.get('id')=='walkable-area-background'),None)
    if copy is not None:
        outline=next(e for e in a.iter() if e.get('id')=='building-outline')
        assert copy.get('d')==outline.get('d') and copy.get('transform')==outline.get('transform')
        bg.remove(copy)
    assert len(list(a.iter()))==len(list(b.iter()))
    for old,new in zip(a.iter(),b.iter()):
        assert old.tag==new.tag and old.text==new.text
        assert {k:v for k,v in old.attrib.items() if k not in paint}=={k:v for k,v in new.attrib.items() if k not in paint}
        assert style_without_paint(old.get('style',''))==style_without_paint(new.get('style',''))
    print(light.name, 'OK')
