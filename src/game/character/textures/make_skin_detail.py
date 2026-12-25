"""Makes public/assets/textures/skin_detail.webp: a seamless 20 mm square of bare skin, used on every face.

R, G = slope of the surface (128 = flat), B = how deep in a pore or crease a point lies (0 = open skin).
Run:  python3 src/game/character/textures/make_skin_detail.py     (needs numpy, scipy and Pillow)
"""
import os

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N = 1024
MM = 20.0
PX = N / MM  # pixels in a millimetre
rng = np.random.default_rng(20261226)


def blur(a, mm):
    return gaussian_filter(a, mm * PX, mode='wrap')


def noise(mm):
    a = blur(rng.standard_normal((N, N)), mm)
    return (a - a.mean()) / a.std()


def scatter(gap, tries):
    """Points at least `gap` mm apart, on a square that repeats."""
    cell = gap / np.sqrt(2)
    n = int(MM / cell)
    grid = {}
    pts = []
    for p in rng.random((tries, 2)) * MM:
        c = (int(p[0] / MM * n), int(p[1] / MM * n))
        ok = True
        for i in range(-2, 3):
            for j in range(-2, 3):
                q = grid.get(((c[0] + i) % n, (c[1] + j) % n))
                if q is None:
                    continue
                d = np.abs(q - p)
                d = np.minimum(d, MM - d)
                if d @ d < gap * gap:
                    ok = False
                    break
            if not ok:
                break
        if ok:
            grid[c] = p
            pts.append(p)
    return np.array(pts)


yy, xx = np.meshgrid(np.arange(N) / PX, np.arange(N) / PX, indexing='ij')
where = np.stack([xx.ravel(), yy.ravel()], 1)
# a slightly bent grid, so nothing is a perfect circle or a straight line
bend = np.stack([noise(0.35).ravel(), noise(0.35).ravel()], 1) * 0.045
where = (where + bend) % MM

# pores: soft funnels of different sizes
pores = scatter(0.78, 30000)
size = 0.10 + 0.13 * rng.random(len(pores)) ** 1.7
deep = 0.45 + 0.55 * rng.random(len(pores))
dist, idx = cKDTree(pores, boxsize=MM).query(where, k=3)
funnel = np.zeros(len(where))
lip = np.zeros(len(where))
for k in range(3):
    d = dist[:, k] / size[idx[:, k]]
    funnel = np.maximum(funnel, deep[idx[:, k]] * np.exp(-d ** 2.4 * 0.9))
    lip = np.maximum(lip, deep[idx[:, k]] * np.exp(-((d - 1.9) / 0.75) ** 2))
funnel = funnel.reshape(N, N)
lip = lip.reshape(N, N)

# the net of fine lines between the pores: the borders between small irregular cells
cells = scatter(0.42, 60000)
d2, _ = cKDTree(cells, boxsize=MM).query(where, k=2)
line = np.exp(-(((d2[:, 1] - d2[:, 0]) / 0.075) ** 2)).reshape(N, N)
line *= 0.45 + 0.55 * (0.5 + 0.5 * np.tanh(noise(0.9)))

# height in millimetres
peel = noise(0.24) * 0.011 + noise(0.75) * 0.02  # the "orange peel" of real skin
grain = noise(0.035) * 0.0016
h = peel + grain + 0.012 * lip - 0.075 * funnel - 0.011 * line
h = gaussian_filter(h, 0.9, mode='wrap')

gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * PX
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * PX
SLOPE = 0.8  # the slope that fills the range
print('slope 99.5%:', np.percentile(np.hypot(gx, gy), 99.5), 'pores:', len(pores))
cav = np.clip(funnel + 0.22 * line, 0, 1)
out = np.stack([np.clip(gx / SLOPE, -1, 1) * 0.5 + 0.5, np.clip(gy / SLOPE, -1, 1) * 0.5 + 0.5, cav], 2)
img = Image.fromarray((out * 255 + 0.5).astype(np.uint8))
path = os.path.join(os.path.dirname(__file__), '../../../../public/assets/textures/skin_detail.webp')
img.save(path, quality=88, method=6)
back = np.asarray(Image.open(path)).astype(float)
print(os.path.getsize(path) // 1024, 'KB, error', np.abs(back - np.asarray(img)).mean((0, 1)))
