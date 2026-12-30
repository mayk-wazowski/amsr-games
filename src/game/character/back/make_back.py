# Sculpts the back for Pore Perfect: a body from soft shapes, its skin colour, and the spa towels.
# Everything here is made by this script. Run: python3 make_back.py out.glb
import sys, json, struct, io
import numpy as np
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator
from skimage import measure
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else 'back.glb'
H = float(sys.argv[2]) if len(sys.argv) > 2 else 0.4   # grid step, cm
TEX = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
SCALE = 0.0050                                          # metres in the game for 1 cm
rng = np.random.default_rng(7)

g2 = lambda a, b=0: np.exp(-(a * a + b * b))
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def curve(at, xs, ys):  # a smooth line through the points, flat past the ends
    return PchipInterpolator(xs, ys)(np.clip(at, xs[0], xs[-1]))
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def ell(p, c, r):
    q = [(p[i] - c[i]) / r[i] for i in range(3)]; k0 = np.sqrt(sum(v * v for v in q)); k1 = np.sqrt(sum((v / r[i]) ** 2 for i, v in enumerate(q))) + 1e-9
    return k0 * (k0 - 1) / k1
def cap(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); d = b - a; t = np.clip(sum((p[i] - a[i]) * d[i] for i in range(3)) / (d @ d), 0, 1)
    return np.sqrt(sum((p[i] - a[i] - t * d[i]) ** 2 for i in range(3))) - (ra + (rb - ra) * t)

def body(x, y, z, arms=True):
    ax = np.abs(x); p = (ax, y, z)
    # rib cage, waist and hips as one soft column that changes its width with the height
    w = curve(y, [-46, -36, -27, -16, -4, 6, 13, 20], [18.2, 17.6, 13.2, 14.2, 16.2, 15.8, 11.5, 6]); w = w
    d = curve(y, [-46, -38, -27, -16, -4, 6, 13, 20], [11, 10.5, 8.6, 9.6, 11, 10.4, 7.6, 5])
    zc = curve(y, [-46, -38, -27, -16, -4, 6, 13, 20], [-3, -3.5, -5, -4.6, -4, -4, -3.6, -3.2])
    e = 2.35; q = (ax / w) ** e + (np.abs(z - zc) / d) ** e
    s = (q ** (1 / e) - 1) * np.minimum(w, d) * 0.9
    s = np.maximum(s, y - 18)
    s = smin(s, cap(p, (0, 10, -3.2), (0, 34, -5.2), 6.1, 5.5), 4.5)                 # neck
    s = smin(s, cap(p, (0, 19, -2.6), (15.5, 11.2, -3.2), 3.6, 3.3), 5.0)              # upper trapezius
    s = smin(s, ell(p, (17.6, 8.2, -3.4), (5.0, 6.4, 5.6)), 4.0)                        # shoulder
    if not arms: return s
    s = smin(s, cap(p, (18.8, 5.5, -3.6), (21.6, -17, -5), 4.3, 3.6), 1.6)              # upper arm
    s = smin(s, cap(p, (21.6, -17, -5), (22.4, -40, -1), 3.7, 2.7), 1.5)
    return s

def sculpt(x, y):
    """How far the skin stands out towards the viewer, cm."""
    ax = np.abs(x); o = 0
    # spine: a furrow between two long muscles, deeper towards the waist
    deep = curve(y, [-34, -24, -12, 0, 8, 13, 17], [0.9, 1.35, 1.2, 0.85, 0.55, 0.15, 0])
    o = o - deep * np.exp(-(ax / curve(y, [-30, 0, 12], [1.35, 1.2, 1.5])) ** 2 * 1.0)
    o = o + curve(y, [-34, -22, -8, 4, 12], [0.75, 0.85, 0.5, 0.3, 0.0]) * g2((ax - curve(y, [-30, -10, 10], [3.6, 3.4, 3.2])) / 2.1)
    # the bones of the spine show a little, the one at the neck the most
    o = o + 0.5 * g2(x / 1.25, (y - 14.6) / 1.0) + 0.24 * g2(x / 1.1, (y - 11.6) / 0.85)
    for k in range(9): o = o + 0.13 * g2(x / 0.8, (y - 8.6 + 2.9 * k) / 0.8)
    # shoulder blades: soft triangles with a ridge on top and a lower corner
    def tri(px, py, P):
        d = np.full(np.broadcast(px, py).shape, 1e9); sg = -np.ones_like(d) * -1; inside = np.ones(d.shape, bool)
        for (x0, y0), (x1, y1) in zip(P, P[1:] + P[:1]):
            ex, ey = x1 - x0, y1 - y0; t = np.clip(((px - x0) * ex + (py - y0) * ey) / (ex * ex + ey * ey), 0, 1); d = np.minimum(d, np.hypot(px - x0 - t * ex, py - y0 - t * ey)); inside &= (ex * (py - y0) - ey * (px - x0)) > 0
        return np.where(inside, -d, d)
    t = tri(ax, y, [(8.8, -5.0), (15.6, 6.4), (6.6, 7.4)])
    o = o + 0.95 * (1 - ss(-1.9, 2.3, t))
    ridge = y - (5.9 + 0.36 * (ax - 7)); o = o + 0.42 * np.exp(-(ridge / 1.35) ** 2) * ss(5.5, 9.5, ax) * (1 - ss(13.5, 17.5, ax))
    o = o - 0.20 * np.exp(-((ridge + 3.0) / 1.7) ** 2) * ss(7.5, 10.5, ax) * (1 - ss(12.5, 16, ax))
    o = o + 0.30 * g2((ax - 8.9) / 1.9, (y + 4.0) / 2.2)
    o = o - 0.30 * g2((ax - 5.2 - 0.12 * (4 - y)) / 1.7, (y - 1.5) / 6.5)              # the valley beside it
    # wide muscle from the armpit down to the waist
    o = o + 0.70 * g2((ax - 12.6 + 0.16 * (-9 - y)) / 3.4, (y + 9.5) / 8.0)
    o = o + 0.40 * g2((ax - 4.0) / 3.6, (y - 10.0) / 4.0)                                # trapezius
    o = o + 0.05 * np.sin((y + 9 + 0.35 * ax) * 1.9) * g2((ax - 11.0) / 2.6, (y + 14.5) / 4)
    # nobody is the same on both sides
    return o + 0.07 * np.sin(x * 0.31 + y * 0.17 + 1) + 0.05 * np.sin(x * 0.52 - y * 0.41)

xs = np.arange(-27, 27 + H, H); ys = np.arange(-58, 54 + H, H); zs = np.arange(-14, 12 + H, H)
X, Y, Z = np.meshgrid(xs, ys, zs, indexing='ij')
B = body(X, Y, Z); front = ss(-5, 1.5, Z)
XY = nd.gaussian_filter(sculpt(X[:, :, 0], Y[:, :, 0]), 0.55 / H)[:, :, None]
S = B - XY * front
S = nd.gaussian_filter(S, 0.45 / H)

def surface(F, keep):
    v, f, _, _ = measure.marching_cubes(F, 0, spacing=(H, H, H)); v += [xs[0], ys[0], zs[0]]
    c = v[f].mean(1); f = f[keep(c)]
    use = np.unique(f); re = -np.ones(len(v), int); re[use] = np.arange(len(use)); v = v[use]; f = re[f]
    G = np.stack([np.gradient(F, H, axis=i) for i in range(3)]); idx = ((v - [xs[0], ys[0], zs[0]]) / H).T
    n = np.stack([nd.map_coordinates(G[i], idx, order=1) for i in range(3)], 1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    e = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); flip = np.einsum('ij,ij->i', e, n[f[:, 0]]) < 0; f[flip] = f[flip][:, ::-1]
    return v, n, f

def coarse(F, keep):  # cloth needs fewer points than skin
    global H, xs, ys, zs
    was = H, xs, ys, zs; H, xs, ys, zs = H * 2, xs[::2], ys[::2], zs[::2]
    try: return surface(F[::2, ::2, ::2], keep)
    finally: H, xs, ys, zs = was
skin = surface(S, lambda c: (c[:, 2] > -8.5) & (c[:, 1] < 31) & ((c[:, 1] > -26) | (np.abs(c[:, 0]) > 17)))
# the towel over the hips: a little outside the body, with a rolled edge and folds
hang = ss(-22, -34, Y)
fold = 0.2 * np.sin(X * 0.4 + 0.3 * Y) + hang * (0.75 * np.sin(X * 0.62 + 0.10 * Y + 0.5 * np.sin(Y * 0.12)) + 0.3 * np.sin(X * 1.35 - 0.12 * Y + 1))
T0 = nd.gaussian_filter(body(X, Y, Z, False) - np.minimum(XY, 0.5) * front * 0.5, 1.3 / H)
top = -21.5 - 0.00 * X + 0.012 * X * X * 0 + 0.35 * np.sin(X * 0.22 + 1)
T = np.maximum(T0 - 1.25 - 0.55 * fold, Y - top)
roll = np.sqrt((T0 - 1.0) ** 2 + (Y - top + 1.1) ** 2) - 1.35 - 0.12 * np.sin(X * 0.9 + 2 * np.arctan2(Y - top + 1.1, T0 - 1))
T = smin(T, roll, 0.5)
towel = coarse(nd.gaussian_filter(T, 0.5 / H), lambda c: (c[:, 2] > -8.5) & (c[:, 1] > -57))
# the hair is up in a towel
ang = np.arctan2(X, Z + 5); W = ell((X, Y, Z), (0, 38, -5), (9.4, 14.5, 10.5)) - 0.45 * np.sin(3.0 * ang + 0.55 * Y) - 0.18 * np.sin(7 * ang + 1.2 * Y)
rim = np.sqrt((ell((X, Y, Z), (0, 38, -5), (9.4, 14.5, 10.5)) - 0.3) ** 2 + (Y - 27.2 - 0.10 * Z) ** 2) - 1.5
W = smin(np.maximum(W, 27.2 + 0.10 * Z - Y), rim, 0.6)
wrap = coarse(nd.gaussian_filter(W, 0.5 / H), lambda c: c[:, 2] > -8)

# skin colour: warm, a little darker and redder where blood and sun show, with moles and freckles. Pores come from the game.
n = TEX; u = (np.arange(n) + 0.5) / n; gx, gy = np.meshgrid(-27 + 54 * u, 34 - 67 * u)
def noise(s, seed):
    r = np.random.default_rng(seed).standard_normal((n, n)); f = nd.gaussian_filter(r, s * n / 54, mode='wrap'); return f / f.std()
base = np.array([213, 163, 138.0]); C = np.ones((n, n, 3)) * base
blot = noise(1.6, 1) * 0.5 + noise(0.55, 2) * 0.35 + noise(4.5, 3) * 0.6
C *= 1 + 0.022 * blot[..., None] * np.array([0.6, 1.25, 1.45])
agx = np.abs(gx); red = 0.55 * g2((agx - 9) / 6, (gy - 4) / 9) + 0.5 * g2(gx / 4, (gy - 14) / 6) + 0.45 * g2((agx - 18) / 5, (gy - 8) / 7)
C *= 1 - red[..., None] * np.array([0.0, 0.085, 0.10])
C *= 1 - (0.10 * np.exp(-(agx / 1.3) ** 2) * ss(14, 6, gy))[..., None] * np.array([0.5, 1, 1.05])
C *= 1 + (0.013 * noise(0.09, 5) + 0.012 * noise(0.045, 6) + 0.012 * noise(0.28, 8))[..., None] * np.array([0.7, 1.05, 1.15])
def dots(count, r0, r1, col, a0, a1, spread=lambda r: (r.normal(0, 9), r.normal(3, 9))):
    for _ in range(count):
        px, py = spread(rng); r = rng.uniform(r0, r1); a = rng.uniform(a0, a1); i, j = (34 - py) / 67 * n, (px + 27) / 54 * n; k = int(r * n / 54 * 2) + 2; i0, j0 = int(i), int(j)
        if i0 < k or j0 < k or i0 >= n - k or j0 >= n - k: continue
        yy, xx = np.mgrid[i0 - k:i0 + k, j0 - k:j0 + k]; q = np.hypot((yy - i) * 67 / n, (xx - j) * 54 / n * rng.uniform(0.85, 1.15)) / r; q = q * (1 + 0.05 * np.sin(2 * np.arctan2(yy - i, xx - j) + rng.uniform(0, 6)))
        m = (a * (1 - ss(0.35, 1.35, q)))[..., None]; C[i0 - k:i0 + k, j0 - k:j0 + k] = C[i0 - k:i0 + k, j0 - k:j0 + k] * (1 - m) + np.array(col) * m
dots(520, 0.05, 0.14, (172, 110, 82), 0.12, 0.42, lambda r: (np.sign(r.uniform(-1, 1)) * abs(r.normal(10, 6)), r.normal(8, 5)))
dots(150, 0.10, 0.20, (182, 104, 88), 0.12, 0.34)
dots(9, 0.13, 0.22, (104, 62, 44), 0.6, 0.85)
img = Image.fromarray(np.clip(C, 0, 255).astype('uint8'))

# skin close up: the fine creases between tiny plates, and pores, as a small repeating picture of slopes
from scipy.spatial import cKDTree
def slopes(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; nn = np.stack([-dx, dy, np.ones_like(h)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    return Image.fromarray(((nn * 0.5 + 0.5) * 255).astype('uint8'))
q = 512; r = np.random.default_rng(11); gy2, gx2 = np.mgrid[0:q, 0:q]
def tiled(P): return np.concatenate([P + [i * q, j * q] for i in (-1, 0, 1) for j in (-1, 0, 1)])
def plates(count, seed):
    P = np.random.default_rng(seed).uniform(0, q, (count, 2)); w = 5 * np.sin(gy2 / q * 2 * np.pi * 3) + 4 * np.sin(gx2 / q * 2 * np.pi * 4); d = cKDTree(tiled(P)).query(np.stack([gy2 + w, gx2 - w], -1).reshape(-1, 2), 2)[0].reshape(q, q, 2); return d[..., 1] - d[..., 0]
grain = 1.0 * (1 - np.exp(-plates(900, 1) / 3.2)) + 0.8 * (1 - np.exp(-plates(230, 2) / 4.0))
P = r.uniform(0, q, (95, 2)); d = cKDTree(tiled(P)).query(np.stack([gy2, gx2], -1).reshape(-1, 2))[0].reshape(q, q); grain -= 1.9 * np.exp(-(d / 4.2) ** 2)
grain = nd.gaussian_filter(grain, 1.0, mode='wrap'); fine = slopes(grain, 0.8)
GRAIN = 3.6  # cm that it covers

# towel cloth: loops of terry, as a small repeating picture of slopes
m = 256; r = np.random.default_rng(3).standard_normal((m, m)); h = nd.gaussian_filter(r, 1.5, mode='wrap'); h /= h.std(); h += 0.5 * nd.gaussian_filter(np.random.default_rng(4).standard_normal((m, m)), 5, mode='wrap') * 9
terry = slopes(h, 0.42)

# ---- write the model
buf = bytearray(); views = []; acc = []
def add(b, target=None):
    while len(buf) % 4: buf.append(0)
    views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b), **({'target': target} if target else {})}); buf.extend(b); return len(views) - 1
def arr(a, typ, comp, target, mm=False):
    acc.append({'bufferView': add(a.tobytes(), target), 'componentType': comp, 'count': len(a) if typ != 'SCALAR' else a.size, 'type': typ, **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if mm else {})}); return len(acc) - 1
def pic(im, fmt, **k):
    b = io.BytesIO(); im.save(b, fmt, **k); return add(b.getvalue())
CY = 4.0  # this height is the middle of the picture
def mesh(name, s, mat, uv, uv2=None):
    v, nr, f = s; p = ((v - [0, CY, 0]) * SCALE).astype('<f4'); return {'name': name, 'primitives': [{'attributes': {'POSITION': arr(p, 'VEC3', 5126, 34962, True), 'NORMAL': arr(nr.astype('<f4'), 'VEC3', 5126, 34962), 'TEXCOORD_0': arr(uv(v).astype('<f4'), 'VEC2', 5126, 34962), **({'TEXCOORD_1': arr(uv2(v).astype('<f4'), 'VEC2', 5126, 34962)} if uv2 else {})}, 'indices': arr(f.astype('<u2' if len(v) < 65536 else '<u4').ravel(), 'SCALAR', 5123 if len(v) < 65536 else 5125, 34963), 'material': mat}]}
planar = lambda v: np.stack([(v[:, 0] + 27) / 54, (34 - v[:, 1]) / 67], 1)
cloth = lambda v: np.stack([v[:, 0] / 5 + v[:, 2] / 7, v[:, 1] / 5 - v[:, 2] / 9], 1)
meshes = [mesh('Back_Skin', skin, 0, planar, lambda v: np.stack([(v[:, 0] + np.sign(v[:, 0]) * np.maximum(0, 2 - v[:, 2]) * 0.6) / GRAIN, -v[:, 1] / GRAIN], 1)), mesh('Towel_Hips', towel, 1, cloth), mesh('Towel_Wrap', wrap, 1, cloth)]
imgs = [{'bufferView': pic(img, 'WEBP', quality=88), 'mimeType': 'image/webp'}, {'bufferView': pic(terry, 'WEBP', quality=85), 'mimeType': 'image/webp'}, {'bufferView': pic(fine, 'WEBP', quality=88), 'mimeType': 'image/webp'}]
tex = [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(3)]
g = {'asset': {'version': '2.0', 'generator': 'make_back.py'}, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'], 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': 'Customer_Back', 'children': [1, 2, 3]}] + [{'name': m['name'], 'mesh': i} for i, m in enumerate(meshes)], 'meshes': meshes, 'materials': [{'name': 'Back_Skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 0.58}, 'normalTexture': {'index': 2, 'texCoord': 1, 'scale': 0.42}}, {'name': 'Towel', 'pbrMetallicRoughness': {'baseColorFactor': [0.66, 0.63, 0.585, 1], 'metallicFactor': 0, 'roughnessFactor': 0.95}, 'normalTexture': {'index': 1, 'scale': 0.9}}], 'textures': tex, 'images': imgs, 'samplers': [{'wrapS': 10497, 'wrapT': 10497, 'magFilter': 9729, 'minFilter': 9987}], 'bufferViews': views, 'accessors': acc}
while len(buf) % 4: buf.append(0)
g['buffers'] = [{'byteLength': len(buf)}]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(OUT, 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 12 + 8 + len(j) + 8 + len(buf), len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
v, nr, f = skin
def at(x, y, wide):
    k = np.argmin((v[:, 0] - x) ** 2 + (v[:, 1] - y) ** 2 - 100 * (v[:, 2] > 0)); return {'point': [round(float(t), 4) for t in (v[k] - [0, CY, 0]) * SCALE], 'normal': [round(float(t), 3) for t in nr[k]], 'spread': wide}
print(json.dumps({'forehead': at(0.4, 10.5, 0.034), 'nose': at(0, -1.5, 0.03), 'leftCheek': at(9.8, 2.5, 0.03), 'rightCheek': at(-9.8, 2.5, 0.03), 'chin': at(0, -13, 0.036)})); print(len(v), len(f), len(towel[0]), len(wrap[0]), len(buf))
