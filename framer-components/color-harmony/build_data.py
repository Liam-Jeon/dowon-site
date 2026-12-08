import json, re, sys, math

d = json.load(open(sys.argv[1]))
fmap = json.load(open(sys.argv[2]))
out = sys.argv[3]

MODEL_TITLE = {"aliant": "Aliant", "natural": "Natural", "color-trend": "Color Trend", "metropolis": "Metropolis", "infinity": "Infinity",
               "karma": "Karma", "beverly": "Beverly", "bolgheri": "Bolgheri", "dolcevita": "Dolce Vita", "palio": "Palio",
               "kaya": "Kaya", "lumia": "Lumia", "young": "Young", "sveva": "Sveva"}

def lab2hex(L, a, b):
    fy = (L + 16) / 116; fx = fy + a / 500; fz = fy - b / 200
    def finv(t): return t ** 3 if t ** 3 > 0.008856 else (t - 16 / 116) / 7.787
    X, Y, Z = 0.95047 * finv(fx), finv(fy), 1.08883 * finv(fz)
    r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z
    g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z
    bl = 0.0557 * X - 0.2040 * Y + 1.0570 * Z
    def gam(c):
        c = max(0, min(1, c))
        return 1.055 * c ** (1 / 2.4) - 0.055 if c > 0.0031308 else 12.92 * c
    return "#%02X%02X%02X" % tuple(round(gam(c) * 255) for c in (r, g, bl))

TOP_RE = re.compile(r"(_HPL|SILK|Silk|calacatta|shilin|wulong|new.york|calatorio|metropolitan|abu.dhabi|just.white|pietra|samas|lavagna|ossido|nero.street|golden.moon|barro|basalt|cemento|malta)", re.I)
WOOD_RE = re.compile(r"(rovere|noce|frassino|larice|olmo|teak|termocotto|boiserie)", re.I)
SKIP_RE = re.compile(r"(boiserie|anta |copia|traccia|maniglia)", re.I)

import unicodedata
def norm(n):
    n = unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower().replace("erde ", "verde ").replace("vverde", "verde")
    n = re.sub(r"\b(opaco|opace|lucido|assoluto|beverly|finiture|front|riga|finitura|reverso|lo\d+|test|liscio|impiallacciato|square|groove|\d+)\b", " ", n)
    return re.sub(r"\s+", " ", n).strip()

def pretty(n):
    n = re.sub(r"\b(Beverly finiture|Beverly|FRONT|copia|Lo\d+|Opaco|Opace|Lucido|Assoluto|Groove|Liscio|Square|Impiallacciato)\b", "", n, flags=re.I)
    n = re.sub(r"\s+\d+$", "", n.strip())
    words = [w if w.isupper() and len(w) <= 3 else w.capitalize() for w in n.split()]
    s = " ".join(words)
    s = s.replace("Erde", "Verde").replace("Opace", "Opaco").replace(" Finitura Reverso", "").replace("Palio Rovere", "Rovere").replace("Gr. ", "Grigio ").replace("Shilin SH", "Shilin").replace("Wulong WL", "Wulong").replace("Metropolitan MT", "Metropolitan")
    return s

seen = {}
for s in d["swatches"]:
    if SKIP_RE.search(s["name"]) or s["texture"] > 8:
        continue
    k = norm(s["name"])
    if not k or k in ("cuve e",):
        continue
    if k in seen:
        if MODEL_TITLE[s["model"]] not in seen[k]["models"]:
            seen[k]["models"].append(MODEL_TITLE[s["model"]])
        continue
    L, a, b = s["lab"]
    typ = 2 if (TOP_RE.search(s["file"]) or s["slab"]) and s["model"] == "aliant" else (1 if WOOD_RE.search(s["name"]) else 0)
    if s["model"] in ("infinity", "metropolis") and re.search(r"cemento|malta|calce", s["name"], re.I):
        typ = 2
    seen[k] = {"name": pretty(s["name"]), "hex": lab2hex(L, a, b), "models": [MODEL_TITLE[s["model"]]], "type": typ}

official = [[v["name"], v["hex"], ",".join(v["models"][:3]), v["type"]] for v in seen.values()]

scenes = []
for s in d["scenes"]:
    title = MODEL_TITLE[s["model"]]
    img = fmap.get(title + "|" + s["file"], "")
    pal = ";".join("%d,%d,%d,%d" % (round(c[0]), round(c[1]), round(c[2]), round(c[3] * 100)) for c in s["palette"])
    scenes.append([title, img, pal])

json.dump({"official": official, "scenes": scenes}, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(official), "official colours;", len(scenes), "scenes;", sum(1 for s in scenes if s[1]), "with framer images")
print(sum(1 for o in official if o[3] == 1), "wood", sum(1 for o in official if o[3] == 2), "ceramic/top")
