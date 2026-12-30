"""Makes the light copies that phones load, and the neck pieces without their unused shapes.

- environments/clinic_room_lite.glb: the same room with small pictures. During a round it is only a blurred background.
- environments/clinic_studio_lite.hdr: the same soft light in fewer dots.
- characters/outfits/newyear_boa_lite.glb, christmas_scarf_lite.glb: only the materials. Outfit.jsx (WRAPS) shapes
  these two around each neck itself and never uses the model's own shape. Everybody gets these.

Run:  python3 src/game/scene/make_light_files.py     (needs Pillow and numpy)
"""
import io
import json
import os
import struct

import numpy as np
from PIL import Image

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/assets')


def read_glb(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[20 + n + 8:]


def write_glb(path, doc, views):
    """views: the bytes of each buffer view, in order."""
    blob = b''
    for view, data in zip(doc['bufferViews'], views):
        blob += b'\0' * (-len(blob) % 4)
        view['byteOffset'] = len(blob)
        view['byteLength'] = len(data)
        view['buffer'] = 0
        blob += data
    blob += b'\0' * (-len(blob) % 4)
    doc['buffers'] = [{'byteLength': len(blob)}]
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(blob), 0x004E4942) + blob)


def views_of(doc, blob):
    return [blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in doc['bufferViews']]


def smaller(doc, views, most, quality):
    for im in doc.get('images', []):
        i = im['bufferView']
        pic = Image.open(io.BytesIO(views[i]))
        k = min(1, most / max(pic.size))
        pic = pic.resize([max(1, round(s * k)) for s in pic.size], Image.LANCZOS)
        out = io.BytesIO()
        pic.save(out, 'WEBP', quality=quality, method=6)
        if len(out.getvalue()) < len(views[i]):
            views[i] = out.getvalue()


def kb(path):
    return f'{os.path.getsize(path) // 1024} KB'


def lite_room():
    src, out = (os.path.join(ASSETS, 'environments', f'clinic_room{x}.glb') for x in ('', '_lite'))
    doc, blob = read_glb(src)
    views = views_of(doc, blob)
    smaller(doc, views, 256, 70)
    write_glb(out, doc, views)
    print('room', kb(src), '->', kb(out))


def materials_only(name):
    src, out = (os.path.join(ASSETS, 'characters/outfits', f'{name}{x}.glb') for x in ('', '_lite'))
    doc, blob = read_glb(src)
    views = views_of(doc, blob)
    # one small triangle carries each material
    tri = struct.pack('<9f', 0, 0, 0, 0.01, 0, 0, 0, 0.01, 0)
    used = sorted({p['material'] for m in doc['meshes'] for p in m['primitives']})
    keep = [im['bufferView'] for im in doc.get('images', [])]
    new_views = [{} for _ in keep] + [{'target': 34962}]
    data = [views[i] for i in keep] + [tri]
    for k, im in enumerate(doc.get('images', [])):
        im['bufferView'] = k
    doc['accessors'] = [{'bufferView': len(keep), 'componentType': 5126, 'count': 3, 'type': 'VEC3', 'min': [0, 0, 0], 'max': [0.01, 0.01, 0]}]
    doc['meshes'] = [{'name': f'Piece{i}', 'primitives': [{'attributes': {'POSITION': 0}, 'material': m}]} for i, m in enumerate(used)]
    doc['nodes'] = [{'name': f'Piece{i}', 'mesh': i} for i in range(len(used))]
    doc['scenes'] = [{'nodes': list(range(len(used)))}]
    doc['scene'] = 0
    doc['bufferViews'] = new_views
    for k in ('animations', 'skins', 'cameras'):
        doc.pop(k, None)
    write_glb(out, doc, data)
    print(name, kb(src), '->', kb(out))


def lite_light():
    src, out = (os.path.join(ASSETS, 'environments', f'clinic_studio{x}.hdr') for x in ('', '_lite'))
    b = open(src, 'rb').read()
    at = b.index(b'\n\n') + 2
    end = b.index(b'\n', at)
    _, h, _, w = b[at:end].split()
    h, w = int(h), int(w)
    px = np.frombuffer(b[end + 1:], np.uint8)
    assert len(px) == w * h * 4, 'the picture is packed in another way'
    px = px.reshape(h, w, 4).astype(np.float64)
    rgb = px[..., :3] * np.where(px[..., 3:] > 0, 2.0 ** (px[..., 3:] - 136), 0)
    rgb = rgb.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))
    top = rgb.max(-1)
    exp = np.ceil(np.log2(np.maximum(top, 1e-32))).astype(int)
    exp = np.where(top / 2.0 ** exp > 255 / 256, exp + 1, exp)
    out_px = np.zeros(rgb.shape[:2] + (4,), np.uint8)
    out_px[..., :3] = np.clip(np.round(rgb / 2.0 ** exp[..., None] * 256), 0, 255)
    out_px[..., 3] = np.where(top > 1e-32, exp + 128, 0)
    with open(out, 'wb') as f:
        f.write(b[:at] + f'-Y {h // 2} +X {w // 2}\n'.encode() + out_px.tobytes())
    back = out_px[..., :3] * 2.0 ** (out_px[..., 3:].astype(float) - 136)
    print('light', kb(src), '->', kb(out), 'mean', rgb.mean().round(4), back.mean().round(4))


lite_room()
lite_light()
materials_only('newyear_boa')
materials_only('christmas_scarf')
