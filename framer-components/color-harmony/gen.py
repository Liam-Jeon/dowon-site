import re, json, sys
root = "/home/user/dowon-site/framer-components/"
kc = open(root + "KitchenConfigurator.tsx").read()
mat_src = kc[kc.index("const MATERIALS"):kc.index("const STONE_GROUPS")]
doors = []
for blk in re.split(r"\n    \{\n\s+id: ", mat_src)[1:]:
    mid = int(blk.split(",")[0])
    for i, h in enumerate(re.findall(r'\{ name: "[^"]+", hex: "(#[0-9A-Fa-f]{6})"', blk)):
        doors.append([mid, i, h])
st_src = kc[kc.index("const STONE_GROUPS"):kc.index("// sw / i = -1")]
stones = []
for g, blk in enumerate(st_src.split("items: [")[1:]):
    for i, (n, b) in enumerate(re.findall(r'\{ name: "([^"]+)", type: \d, base: "(#[0-9A-Fa-f]{6})"', blk)):
        stones.append([g, i, b, n])
gl = kc[kc.index("/* ---------------- WebGL ---------------- */"):kc.index("type Sel =")]
gl = re.search(r"const IMG_W = \d+\nconst IMG_H = \d+\n", kc).group(0) + kc[kc.index("type Stone ="):kc.index("\n", kc.index("type Stone ="))] + "\n" + kc[kc.index("// stone types"):kc.index("// sw / i = -1")] + gl
data = open(sys.argv[1]).read()
src = open(root + "ColorHarmony.src.tsx").read()
src = src.replace("/*KCGL*/", gl)
src = src.replace("/*DATA*/ null as any /*END*/", data).replace("/*KC*/ null as any /*END*/", json.dumps({"doors": doors, "stones": stones}, ensure_ascii=False, separators=(",", ":")))
open(root + "ColorHarmony.tsx", "w").write(src)
print(len(doors), "doors", len(stones), "stones", len(src), "bytes")
