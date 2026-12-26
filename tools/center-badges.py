# Run: python3 tools/center-badges.py SRC_DIR OUT_DIR   (needs numpy, scipy, pillow; one-off, already applied to img/badges)
# The badge paintings came with a painted gold rim, a shadow and a cream background, none of them centered in the file, so
# the app's own ring never lined up. This finds the edge between picture and rim and keeps only the picture, exactly
# centered. The app draws the ring (.medal in index.html).
import sys, os, numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
th = np.linspace(0, 2 * np.pi, 360, endpoint=False)
def edge(im):
    a = np.asarray(im.convert('RGB').resize((512, 512), Image.LANCZOS), float)
    ch = [gaussian_filter(a[..., i], 1.2) for i in range(3)]
    def ring(cx, cy, r): return np.stack([map_coordinates(c, [cy + r * np.sin(th), cx + r * np.cos(th)], order=1) for c in ch])
    best = None
    def score(cx, cy, r): return np.minimum(np.abs(ring(cx, cy, r + 2.5) - ring(cx, cy, r - 2.5)).sum(0), 90).mean()
    grid = [(cx, cy, r) for cx in range(236, 277, 4) for cy in range(222, 263, 4) for r in range(168, 197, 3)]
    best = max(grid, key=lambda g: score(*g))
    for st in (2, 1, .5):
        best = max([(best[0] + i * st, best[1] + j * st, best[2] + k * st) for i in range(-2, 3) for j in range(-2, 3) for k in range(-2, 3)], key=lambda g: score(*g))
    return [v / 512 for v in best]
if __name__ == '__main__':
    src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
    for f in sorted(os.listdir(src)):
        im = Image.open(os.path.join(src, f)); W = im.width; cx, cy, r = edge(im); print(f, *(round(v * W, 1) for v in (cx, cy, r)))
        k = r * W - (5 if r * W > 88 else 3)                # just inside the edge, so none of the painted rim is left (the chat picture is the tightest)
        im.convert('RGB').resize((256, 256), Image.LANCZOS, box=(cx * W - k, cy * W - k, cx * W + k, cy * W + k)).save(os.path.join(out, f), quality=88, method=6)
