# Run: python tools/gold-medallions.py img/art img/gold 288   (needs numpy, scipy, pillow)
# Presses a lesson's picture into a gold medallion: the picture becomes a relief, with a band of waves and a smooth raised rim, lit from the top left.
import sys, os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, median_filter
def sm(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def coin(src, out, px=256, focus=(.5, .42), zoom=.94, small=False):
    N = px * 3; im = Image.open(src).convert('RGBA'); w, h = im.size; mask = im.getchannel('A'); bg = Image.new('RGBA', im.size, (120, 120, 120, 255)); im = Image.alpha_composite(bg, im).convert('RGB'); s = min(w, h) * zoom
    x0 = np.clip(w * focus[0] - s / 2, 0, w - s); y0 = np.clip(h * focus[1] - s / 2, 0, h - s)
    F = .80 if small else .765                                                             # the picture fills this much of the radius
    art = im.crop((int(x0), int(y0), int(x0 + s), int(y0 + s))).resize((int(N * F),) * 2, Image.LANCZOS)
    L = np.asarray(art.convert('L'), float) / 255; L = median_filter(L, 5)
    k = N / 768
    lo = G(L, 60 * k); sd = np.sqrt(G((L - lo) ** 2, 60 * k)) + .06; flat = (L - lo) / sd             # even out light and dark areas
    rel = (.75 * G(flat, 11 * k) + .35 * G(flat, 5 * k)) if small else (.68 * G(flat, 8 * k) + .40 * G(flat, 3.6 * k)); rel = np.tanh(rel * .9)
    H = np.zeros((N, N)); o = (N - rel.shape[0]) // 2; H[o:o + rel.shape[0], o:o + rel.shape[0]] = rel
    y, x = np.mgrid[0:N, 0:N]; c = (N - 1) / 2; X, Y = (x - c) / c, (y - c) / c; r = np.hypot(X, Y); th = np.arctan2(Y, X)
    inside = 1 - sm(r, F - .035, F - .005)
    h = H * inside * (9.5 if small else 8.4) * k + inside * 2 * k
    if not small:                                                         # a band of rolling waves, the app's own motif
        h += 6 * k * np.exp(-((r - .782) / .011) ** 2)
        wave = .846 + .017 * np.sin(th * 26); h += 9 * k * np.exp(-((r - wave) / .0095) ** 2)
        h += 5 * k * np.exp(-((r - .846 - .020 * np.sin(th * 26 + np.pi)) / .006) ** 2) * (np.cos(th * 26) ** 2 < .25)
    a0, a1 = (.84, .90) if small else (.892, .935)
    h += 15 * k * sm(r, a0, a1) * (1 - sm(r, .962, 1.0))                  # smooth raised rim
    h = G(h, 1.05 * k)
    gy, gx = np.gradient(h); nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1); nx, ny = -gx * nz, -gy * nz
    # a very slight dome, so the light rolls across the coin
    nx, ny = nx + X * .10, ny + Y * .10
    l = np.array([-.52, -.66, .54]); l /= np.linalg.norm(l); dif = nx * l[0] + ny * l[1] + nz * l[2]
    v = np.array([0, 0, 1.]); hv = l + v; hv /= np.linalg.norm(hv); sp = np.clip(nx * hv[0] + ny * hv[1] + nz * hv[2], 0, 1)
    ao = np.clip((h - G(h, 10 * k)) / (7 * k), -1, 1)
    t = np.clip(.50 + .98 * (dif - l[2]) + .24 * ao, 0, 1)
    sheen = .5 + .5 * np.cos(2.1 * (X * .75 + Y) + .9); t = np.clip(t + .10 * (sheen - .5), 0, 1)
    stops = [0, .16, .34, .52, .70, .86, 1]; cols = np.array([[62, 32, 4], [120, 70, 10], [178, 114, 20], [222, 160, 38], [246, 198, 74], [255, 228, 134], [255, 248, 210]], float)
    rgb = np.stack([np.interp(t, stops, cols[:, i]) for i in range(3)], -1)
    rgb += (np.array([255, 250, 220]) - rgb) * (np.clip(sp ** 34 * .62, 0, 1))[..., None]
    a = 1 - sm(r, .985, .998)
    img = np.dstack([np.clip(rgb, 0, 255), a * 255]).astype('uint8')
    Image.fromarray(img, 'RGBA').resize((px, px), Image.LANCZOS).save(out, quality=82, method=6, alpha_quality=90)
if __name__ == '__main__':
    src, out = sys.argv[1:3]; px = int(sys.argv[3]) if len(sys.argv) > 3 else 256
    for n in (sys.argv[4].split(',') if len(sys.argv) > 4 and sys.argv[4] else sorted(f[:-5] for f in os.listdir(src))): coin(f'{src}/{n}.webp', f'{out}/{n}.webp', px, focus=(.5, .5), zoom=1.0, small='small' in sys.argv)
