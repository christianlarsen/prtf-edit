# Keeps in each screenshot the part of the window given by its scene's "crop": [left, top, right,
# bottom] as fractions of the window (0 to 1), and copies it to manual/public/screenshots (or to
# OUT=some/folder, to compare first). Needs Pillow (pip3 install pillow).
import json
import os

from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
out = os.environ.get('OUT') or os.path.join(here, '..', '..', 'manual', 'public', 'screenshots')
os.makedirs(out, exist_ok=True)

only = os.environ.get('SCENES', '').split(',') if os.environ.get('SCENES') else None
for scene in json.load(open(os.path.join(here, 'scenes.json'))):
    name = scene['name']
    if only and name not in only:
        continue
    src = os.path.join(here, '..', 'readme-screenshots', '.work', 'manual-png', name + '.png')
    if not os.path.exists(src):
        print('missing', name)
        continue
    image = Image.open(src).convert('RGB')
    left, top, right, bottom = scene.get('crop', [0, 0, 1, 1])
    image = image.crop((round(left * image.width), round(top * image.height),
                        round(right * image.width), round(bottom * image.height)))
    image.save(os.path.join(out, name + '.png'), optimize=True)
    print(name, image.size)
