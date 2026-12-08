import os, re, sys, json
import numpy as np
from PIL import Image

IMG = sys.argv[1]
OUT = sys.argv[2]

def srgb2lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], -1)

SCENE_RE = re.compile(r"(gallery|slider|piazza|principale|modello|content|img-|destra|sinistra|ambient|scaled|^\w+-\d+(-\d+)?\.)", re.I)
DETAIL_RE = re.compile(r"^\d+\.-|maniglia|telaio|logo|icon|cassetto|gola|zoccol", re.I)

def kmeans(X, k, it=25, seed=0):
    rng = np.random.default_rng(seed)
    # k-means++ init
    C = [X[rng.integers(len(X))]]
    for _ in range(1, k):
        d = np.min(((X[:, None, :] - np.array(C)[None]) ** 2).sum(-1), 1)
        C.append(X[rng.choice(len(X), p=d / d.sum())])
    C = np.array(C)
    for _ in range(it):
        lab = np.argmin(((X[:, None, :] - C[None]) ** 2).sum(-1), 1)
        for j in range(k):
            m = X[lab == j]
            if len(m):
                C[j] = m.mean(0)
    lab = np.argmin(((X[:, None, :] - C[None]) ** 2).sum(-1), 1)
    w = np.bincount(lab, minlength=k) / len(X)
    return C, w

def clean_name(f):
    n = f.split("__", 1)[1].rsplit(".", 1)[0]
    n = re.sub(r"(-scaled|-Test|_FEN|_HPL|-\d+$|_O$)", "", n)
    n = re.sub(r"^Trace_", "", n)
    n = n.replace("_", " ").replace("-", " ").strip()
    return re.sub(r"\s+", " ", n)

swatches, scenes = [], []
for f in sorted(os.listdir(IMG)):
    try:
        im = Image.open(os.path.join(IMG, f)).convert("RGB")
    except Exception:
        continue
    model, fn = f.split("__", 1)
    W, H = im.size
    square = abs(W - H) < 4
    if DETAIL_RE.search(fn):
        continue
    slab = H > W * 1.6 and re.match(r"^[A-Z\-]+-[A-Z]{2}-\d+", fn)
    if (square and not re.search(r"gallery|slider|piazza|principale|modello|content", fn, re.I)) or slab:
        # swatch / slab: median colour of the central crop
        cw, ch = W // 2, H // 2
        cr = im.crop((W // 4, H // 4, W // 4 + cw, H // 4 + ch)).resize((48, 48))
        lab = srgb2lab(np.asarray(cr, dtype=float)).reshape(-1, 3)
        med = np.median(lab, 0)
        spread = float(np.std(lab[:, 0]))
        swatches.append({"model": model, "file": fn, "name": clean_name(f), "lab": [round(float(v), 1) for v in med],
                         "texture": round(spread, 1), "slab": bool(slab)})
        continue
    # scene: kitchen photo
    sm = im.resize((160, int(160 * H / W)))
    lab = srgb2lab(np.asarray(sm, dtype=float)).reshape(-1, 3)
    # drop extreme highlights / deep shadows (windows, gaps) which are not surfaces
    keep = (lab[:, 0] > 6) & (lab[:, 0] < 97)
    X = lab[keep]
    if len(X) < 500:
        continue
    C, w = kmeans(X[:: max(1, len(X) // 6000)], 7)
    order = np.argsort(-w)
    pal = [[round(float(C[i][0]), 1), round(float(C[i][1]), 1), round(float(C[i][2]), 1), round(float(w[i]), 3)] for i in order if w[i] >= 0.035]
    scenes.append({"model": model, "file": fn, "palette": pal})

json.dump({"swatches": swatches, "scenes": scenes}, open(OUT, "w"), ensure_ascii=False)
print(len(swatches), "swatches", len(scenes), "scenes")
