import * as React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/*
 * STOSA Color Harmony
 * -------------------
 * Pick one colour; the engine proposes the rest of the kitchen and explains why.
 *
 * Score per pair = blend of
 *   (1) DATA  — co-occurrence statistics learned from the official STOSA kitchen photography
 *               (scene palettes extracted with k-means in CIELAB). We measure how often colours
 *               close to A and B appear together as distinct surfaces in the same real kitchen,
 *               relative to chance (lift), weighted by how much evidence exists.
 *   (2) THEORY — colour-harmony rules in LCh: lightness contrast, hue relation
 *               (analogous / complementary / neutral support), chroma balance, undertone.
 */

const FONT = `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif`

/* ---------- data (generated) ---------- */
// official: [name, hex, models, type(0 lacquer, 1 wood, 2 ceramic/HPL)]
// scenes:   [model, framer image id, "L,a,b,weight%;..."]
const DATA: { official: [string, string, string, number][]; scenes: [string, string, string][] } = /*DATA*/ null as any /*END*/
// configurator catalog (for "apply to studio"): doors [mat, sw, hex], stones [g, i, hex, name]
const KC: { doors: [number, number, string][]; stones: [number, number, string, string][] } = /*KC*/ null as any /*END*/

const MODEL_SLUG: Record<string, string> = {
    Aliant: "aliant", Natural: "natural", "Color Trend": "color-trend", Metropolis: "metropolis", Infinity: "infinity",
    Karma: "karma", Beverly: "beverly", Bolgheri: "bolgheri", "Dolce Vita": "dolce-vita", Palio: "palio",
}

/* ---------- colour math ---------- */
type Lab = [number, number, number]
const hexToRgb = (h: string) => {
    const s = h.replace("#", "")
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]
}
const lin = (c: number) => { c /= 255; return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92 }
const hexToLab = (h: string): Lab => {
    const [r, g, b] = hexToRgb(h).map(lin)
    const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}
const dE = (p: Lab, q: Lab) => Math.sqrt(0.7 * (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)
const chroma = (l: Lab) => Math.hypot(l[1], l[2])
const hue = (l: Lab) => { const h = (Math.atan2(l[2], l[1]) * 180) / Math.PI; return h < 0 ? h + 360 : h }
const hueDiff = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d }
const shade = (hex: string, k: number) => {
    const [r, g, b] = hexToRgb(hex)
    const m = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)))
    return `rgb(${m(r)},${m(g)},${m(b)})`
}
const textOn = (hex: string) => (hexToLab(hex)[0] > 62 ? "#111" : "#fff")

/* ---------- colour vocabulary ---------- */
function family(l: Lab, wood = false): string {
    const [L] = l, C = chroma(l), h = hue(l)
    if (wood) return L > 70 ? "밝은 우드" : L > 45 ? "미디엄 우드" : "다크 우드"
    if (C < 5.5) return L > 90 ? "화이트" : L > 72 ? "라이트 그레이" : L > 45 ? "그레이" : L > 25 ? "차콜" : "블랙"
    if (h >= 110 && h < 200) return C > 14 ? "그린" : L > 60 ? "세이지" : "올리브 그린"
    if (h >= 200 && h < 300) return L < 35 ? "네이비" : C > 12 ? "블루" : "블루 그레이"
    if (h >= 300 || h < 35) return C > 22 ? (L < 35 ? "버건디" : "레드") : L > 60 ? "로즈 베이지" : "브라운"
    if (h < 70) return C > 30 ? "테라코타" : L > 84 ? "아이보리" : L > 60 ? "베이지" : "브라운"
    return C > 30 ? "머스터드" : L > 84 ? "아이보리" : L > 58 ? "그레이지" : C > 12 ? "올리브" : "토프"
}

/* ---------- catalog ---------- */
type Item = { id: string; name: string; sub: string; hex: string; lab: Lab; wood: boolean; kind: "door" | "top" | "wall" | "custom" }
const mk = (id: string, name: string, sub: string, hex: string, kind: Item["kind"], wood = false): Item => ({ id, name, sub, hex, lab: hexToLab(hex), wood, kind })

const OFFICIAL: Item[] = (DATA?.official || []).map((o, i) => mk("o" + i, o[0], o[2], o[1], o[3] === 2 ? "top" : "door", o[3] === 1))
const DOORS = OFFICIAL.filter((o) => o.kind === "door")
const TOPS = [
    ...OFFICIAL.filter((o) => o.kind === "top"),
    ...(KC?.stones || []).map((s) => mk(`s${s[0]}.${s[1]}`, s[3], "STOSA KOREA 상판", s[2], "top")),
]
const WALLS = [
    ["퓨어 화이트 페인트", "#F1F0EC"], ["웜 화이트 페인트", "#EEE8DC"], ["라임 플라스터", "#E3DDD2"], ["그레이지 페인트", "#CFC8BE"],
    ["스톤 그레이", "#B8B5AE"], ["마이크로시멘트", "#A7A39C"], ["세이지 페인트", "#BFC4B2"], ["더스티 블루", "#B4BFC6"],
    ["클레이 플라스터", "#C9AE97"], ["테라코타 타일", "#B97A5A"], ["딥 그린", "#3E4A40"], ["차콜 페인트", "#4B4B4A"],
].map(([n, h], i) => mk("w" + i, n, "벽 · 백스플래시", h, "wall"))

type Role = "base" | "upper" | "tall" | "top" | "wall"
const ROLES: { k: Role; t: string }[] = [
    { k: "base", t: "하부장" }, { k: "upper", t: "상부장" }, { k: "tall", t: "키큰장" }, { k: "top", t: "상판" }, { k: "wall", t: "벽" },
]
const ROLE_T: Record<Role, string> = { base: "하부장", upper: "상부장", tall: "키큰장", top: "상판", wall: "벽 · 백스플래시" }
const POOL: Record<Role, Item[]> = { base: DOORS, upper: DOORS, tall: DOORS, top: TOPS, wall: WALLS }
// how strongly two surfaces are seen together
const ADJ: [Role, Role, number][] = [
    ["base", "top", 1.0], ["upper", "base", 0.8], ["tall", "base", 0.75], ["upper", "wall", 0.8], ["top", "wall", 0.65],
    ["tall", "upper", 0.55], ["upper", "top", 0.5], ["tall", "wall", 0.45], ["tall", "top", 0.4], ["base", "wall", 0.4],
]

/* ---------- learned statistics ---------- */
type Scene = { model: string; img: string; c: Lab[]; w: number[] }
const SCENES: Scene[] = (DATA?.scenes || []).map(([model, img, p]) => {
    const cs = p.split(";").map((x) => x.split(",").map(Number))
    return { model, img, c: cs.map((v) => [v[0], v[1], v[2]] as Lab), w: cs.map((v) => v[3] / 100) }
})
const N = SCENES.length || 1
type Memb = { b1: Float32Array; i1: Int8Array; b2: Float32Array; P: number }
const membCache = new Map<string, Memb>()
function memb(hex: string, lab: Lab): Memb {
    const hit = membCache.get(hex)
    if (hit) return hit
    const b1 = new Float32Array(N), b2 = new Float32Array(N), i1 = new Int8Array(N)
    let P = 0
    SCENES.forEach((s, k) => {
        let v1 = 0, v2 = 0, j1 = -1
        s.c.forEach((c, j) => {
            const v = Math.exp(-((dE(lab, c) / 8) ** 2)) * Math.min(1, s.w[j] / 0.06)
            if (v > v1) { v2 = v1; v1 = v; j1 = j } else if (v > v2) v2 = v
        })
        b1[k] = v1; b2[k] = v2; i1[k] = j1; P += v1
    })
    const m = { b1, i1, b2, P }
    membCache.set(hex, m)
    return m
}
type PairStat = { co: number; lift: number; conf: number; n: number; data: number }
function pairStat(a: Item, b: Item): PairStat {
    const A = memb(a.hex, a.lab), B = memb(b.hex, b.lab)
    let co = 0, n = 0
    for (let k = 0; k < N; k++) {
        const v = A.i1[k] !== B.i1[k] ? A.b1[k] * B.b1[k] : Math.max(A.b1[k] * B.b2[k], A.b2[k] * B.b1[k])
        co += v
        if (v > 0.22) n++
    }
    const exp = (A.P * B.P) / N
    const lift = (co + 0.4) / (exp + 0.4)
    const conf = Math.min(1, Math.min(A.P, B.P) / 25)
    const raw = Math.max(5, Math.min(98, 52 + 34 * Math.log(lift)))
    const data = 50 + (raw - 50) * conf
    return { co, lift, conf, n, data }
}

/* ---------- harmony theory ---------- */
type Rel = "same" | "muddy" | "clash" | "complement" | "accent" | "wood" | "analog" | "contrast" | "undertone" | "soft"
function theory(a: Item, b: Item): { s: number; rel: Rel } {
    const p = a.lab, q = b.lab
    const d = dE(p, q), dL = Math.abs(p[0] - q[0])
    const c1 = chroma(p), c2 = chroma(q), h1 = hue(p), h2 = hue(q), dh = hueDiff(h1, h2)
    const n1 = c1 < 9 || a.wood, n2 = c2 < 9 || b.wood
    const mixed = (a.kind === "top") !== (b.kind === "top")
    let sL = d < 4 ? (mixed ? 72 : 84) : dL < 6 && d < 14 ? 56 : dL < 12 ? 70 : dL < 25 ? 82 : dL < 55 ? 93 : dL < 75 ? 87 : 80
    let sH: number
    if (c1 < 9 && c2 < 9) sH = Math.abs(p[2] - q[2]) < 6 ? 92 : 79
    else if (c1 < 9 || c2 < 9) {
        const ne = c1 < 9 ? p : q, ch = c1 < 9 ? h2 : h1
        const warmC = ch < 110 || ch > 330, warmN = ne[2] > 3
        sH = warmC === warmN ? 94 : 86
    } else sH = dh < 25 ? 92 : dh < 50 ? 82 : dh < 100 ? 63 : dh < 145 ? 71 : Math.min(c1, c2) < 20 ? 86 : 66
    const mx = Math.max(c1, c2), mn = Math.min(c1, c2)
    const sC = mx > 35 && mn > 25 ? 52 : mx > 22 && mn < 10 ? 93 : 82
    let s = 0.42 * sL + 0.4 * sH + 0.18 * sC
    if ((a.wood && c2 < 12) || (b.wood && c1 < 12)) s += 3
    let rel: Rel
    if (d < 4) rel = "same"
    else if (dL < 6 && d < 14) rel = "muddy"
    else if (!n1 && !n2 && c1 > 22 && c2 > 22 && dh > 50 && dh < 145) rel = "clash"
    else if (!n1 && !n2 && dh > 150) rel = "complement"
    else if ((c1 > 20 && c2 < 10) || (c2 > 20 && c1 < 10)) rel = "accent"
    else if (a.wood !== b.wood) rel = "wood"
    else if (!n1 && !n2 && dh < 40) rel = "analog"
    else if (dL > 42) rel = "contrast"
    else if (c1 < 9 && c2 < 9 && Math.abs(p[2] - q[2]) >= 6) rel = "undertone"
    else rel = "soft"
    return { s: Math.min(99, s), rel }
}

type Pair = { score: number; rel: Rel; stat: PairStat; th: number }
const pairCache = new Map<string, Pair>()
function pair(a: Item, b: Item): Pair {
    const key = a.hex < b.hex ? a.hex + b.hex + (a.wood ? 1 : 0) + (b.wood ? 1 : 0) : b.hex + a.hex + (b.wood ? 1 : 0) + (a.wood ? 1 : 0)
    const hit = pairCache.get(key)
    if (hit) return hit
    const t = theory(a, b)
    const st = pairStat(a, b)
    const wD = t.rel === "same" ? 0.15 : 0.2 + 0.3 * st.conf
    const score = (1 - wD) * t.s + wD * st.data
    const r = { score, rel: t.rel, stat: st, th: t.s }
    pairCache.set(key, r)
    return r
}

/* ---------- recommendation ---------- */
type Scheme = "balance" | "tone" | "contrast"
const SCHEMES: { k: Scheme; t: string; d: string }[] = [
    { k: "balance", t: "조화형", d: "데이터와 색채 이론 점수가 가장 높은 균형 잡힌 조합" },
    { k: "tone", t: "톤온톤", d: "같은 계열의 명도 차이로 차분하게 쌓는 조합" },
    { k: "contrast", t: "대비형", d: "명도 대비로 또렷한 포인트를 주는 조합" },
]
type Combo = Record<Role, Item>
const pop = (c: Item) => Math.min(1, memb(c.hex, c.lab).P / 60)
function bias(sc: Scheme, role: Role, c: Item, base: Item): number {
    if (c === base) return sc === "contrast" ? -10 : sc === "tone" ? 6 : 1
    const d = dE(c.lab, base.lab), dL = Math.abs(c.lab[0] - base.lab[0])
    const door = role === "base" || role === "upper" || role === "tall"
    const C = chroma(c.lab)
    // large surfaces stay calm unless the scheme asks for contrast; evidence from STOSA photos is a prior
    const prior = 8 * pop(c) - 4 - (C > 16 ? (C - 16) * (sc === "contrast" ? 0.3 : 0.6) : 0)
    return prior + schemeBias(sc, role, c, base, d, dL, door)
}
function schemeBias(sc: Scheme, role: Role, c: Item, base: Item, d: number, dL: number, door: boolean): number {
    if (sc === "tone") {
        if (door) return d < 4 ? 6 : d < 24 && dL < 22 ? 10 : dL > 35 ? -12 : 0
        return dL < 28 ? 4 : -4
    }
    if (sc === "contrast") {
        if (role === "upper" || role === "tall") return d < 4 ? -10 : dL > 35 ? 12 : chroma(c.lab) > 18 && chroma(base.lab) < 10 ? 7 : -2
        return 0
    }
    return d < 4 && door ? 1 : 0
}
function total(combo: Combo) {
    let s = 0, w = 0
    for (const [a, b, k] of ADJ) { s += pair(combo[a], combo[b]).score * k; w += k }
    return s / w
}
function recommend(base: Item, baseRole: Role, sc: Scheme, fixed: Partial<Combo>): Combo {
    const combo = { ...fixed, [baseRole]: base } as Combo
    const free = ROLES.map((r) => r.k).filter((r) => r !== baseRole && !fixed[r])
    const pool = (r: Role) => {
        const p = POOL[r]
        return (r === "base" || r === "upper" || r === "tall") && base.kind !== "top" && base.kind !== "wall" && !p.includes(base) ? [base, ...p] : p
    }
    for (const r of free) {
        let best = pool(r)[0], bs = -1e9
        for (const c of pool(r)) { const v = pair(base, c).score + bias(sc, r, c, base); if (v > bs) { bs = v; best = c } }
        combo[r] = best
    }
    for (let it = 0; it < 3; it++) {
        for (const r of free) {
            let best = combo[r], bs = -1e9
            for (const c of pool(r)) {
                let v = bias(sc, r, c, base) * 1.6
                for (const [a, b, k] of ADJ) {
                    if (a === r) v += pair(c, combo[b]).score * k
                    else if (b === r) v += pair(combo[a], c).score * k
                }
                if (v > bs) { bs = v; best = c }
            }
            combo[r] = best
        }
    }
    return combo
}
function alternatives(combo: Combo, role: Role, base: Item): { it: Item; s: number }[] {
    const p = (role === "base" || role === "upper" || role === "tall") && base.kind !== "top" && base.kind !== "wall" ? [base, ...POOL[role].filter((x) => x !== base)] : POOL[role]
    return p
        .map((c) => ({ it: c, s: total({ ...combo, [role]: c }) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 10)
}

/* ---------- language ---------- */
const hasBatchim = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 }
const iga = (w: string) => w + (hasBatchim(w) ? "이" : "가")
const wagwa = (w: string) => w + (hasBatchim(w) ? "과" : "와")
function feel(rel: Rel, a: Item, b: Item): string {
    const fa = family(a.lab, a.wood), fb = family(b.lab, b.wood)
    const lighter = a.lab[0] > b.lab[0] ? fa : fb, darker = a.lab[0] > b.lab[0] ? fb : fa
    const loud = chroma(a.lab) > chroma(b.lab) ? fa : fb, calm = chroma(a.lab) > chroma(b.lab) ? fb : fa
    switch (rel) {
        case "same": return "같은 색으로 이어져 경계가 사라지고, 하나의 덩어리처럼 조용하고 미니멀하게 보입니다."
        case "muddy": return "명도와 색이 애매하게 비슷해서 의도하지 않은 차이처럼 보일 수 있어요. 완전히 맞추거나 차이를 더 벌리는 쪽이 깔끔합니다."
        case "clash": return "두 색 모두 채도가 높고 방향이 달라 시선이 분산될 수 있어요. 한쪽을 톤다운하면 훨씬 세련돼집니다."
        case "complement": return "보색에 가까운 관계라 서로를 더 선명하게 밀어 주어, 생동감 있고 개성 있는 인상을 만듭니다."
        case "accent": return `차분한 ${iga(calm)} 바탕을 잡아 주어 ${iga(loud)} 과하지 않은 포인트로 또렷하게 살아납니다.`
        case "wood": {
            const other = a.wood ? b : a
            return other.lab[2] > 4
                ? "나무의 온기와 따뜻한 바탕색이 겹쳐 아늑하고 내추럴한 분위기를 만듭니다."
                : "차가운 무채색을 나무결이 부드럽게 데워 주어, 모던하면서도 따뜻한 균형이 생깁니다."
        }
        case "analog": return "같은 색 계열이 명도만 달리해 겹치므로, 깊이 있는 그러데이션처럼 자연스럽게 이어집니다."
        case "contrast": return `밝은 ${wagwa(lighter)} 어두운 ${darker}의 명도 대비가 공간에 또렷한 리듬과 무게중심을 만듭니다.`
        case "undertone": return "같은 무채색이라도 따뜻한 쪽과 차가운 쪽이 섞여 있어, 조명에 따라 미묘한 온도 차이가 느껴집니다."
        default: return "명도 차이가 적당해 층은 분명히 나뉘면서도 편안하고 정돈된 인상을 줍니다."
    }
}
function mood(combo: Combo) {
    const parts: [Item, number][] = [[combo.base, 1], [combo.upper, 1], [combo.tall, 0.8], [combo.top, 0.9], [combo.wall, 0.6]]
    const W = parts.reduce((s, p) => s + p[1], 0)
    const L = parts.reduce((s, [it, w]) => s + it.lab[0] * w, 0) / W
    const C = parts.reduce((s, [it, w]) => s + chroma(it.lab) * w, 0) / W
    const warm = parts.reduce((s, [it, w]) => s + (it.lab[2] > 6 || it.wood ? 1 : it.lab[2] < 0 ? -1 : 0) * w, 0) / W
    const Ls = parts.map((p) => p[0].lab[0])
    const range = Math.max(...Ls) - Math.min(...Ls)
    const wood = parts.some((p) => p[0].wood)
    const accent = parts.some((p) => chroma(p[0].lab) > 20)
    const tags: string[] = []
    tags.push(L > 76 ? "밝고 정갈한" : L < 44 ? "깊고 묵직한" : "차분한 중간 톤")
    if (warm > 0.35) tags.push("따뜻한")
    else if (warm < -0.15) tags.push("쿨 모던")
    if (wood) tags.push("내추럴")
    if (range > 55) tags.push("선명한 대비")
    else if (range < 22) tags.push("톤온톤 미니멀")
    if (accent) tags.push("개성 있는 포인트")
    if (L < 48 && (wood || warm > 0.2)) tags.push("라운지 같은 고급스러움")
    if (C < 6 && range < 40) tags.push("갤러리처럼 절제된")
    const line =
        L > 76 ? (wood ? "빛이 많이 도는 밝은 바탕에 나무가 온기를 더해, 오래 머물고 싶은 스칸디나비안 무드입니다."
            : "밝은 면이 넓어 공간이 넓어 보이고, 정돈된 갤러리 같은 인상을 줍니다.")
            : L < 44 ? (accent ? "어두운 바탕 위에 색이 깊게 가라앉아, 호텔 라운지처럼 묵직하고 드라마틱합니다."
                : "짙은 색이 공간을 감싸 안정감이 크고, 조명 아래에서 고급스러운 깊이가 살아납니다.")
                : range > 50 ? "밝고 어두운 면이 분명하게 나뉘어 모던하고 그래픽적인 리듬이 느껴집니다."
                    : "명도가 고르게 이어져 차분하고 편안한, 매일 쓰기 좋은 주방입니다."
    return { tags: tags.slice(0, 4), line }
}
// display scale: spreads the useful 60–90 band of raw scores over the meter
const disp = (r: number) => Math.round(Math.max(0, Math.min(98, r < 60 ? r : 60 + (r - 60) * 1.45)))
const grade = (s: number) => (s >= 88 ? "탁월한 조합" : s >= 81 ? "아주 좋은 조합" : s >= 73 ? "좋은 조합" : s >= 64 ? "무난한 조합" : "실험적인 조합")

/* ---------- picker groups ---------- */
const GROUPS = ["우드 · 브라운", "화이트 · 아이보리", "베이지 · 그레이지", "그레이 · 블랙", "그린 · 블루", "레드 · 옐로"]
function groupOf(o: Item): number {
    const [L] = o.lab, C = chroma(o.lab), h = hue(o.lab)
    if (o.wood) return 0
    if (C >= 6 && h >= 110 && h < 300) return 4
    if (C >= 18) return 5
    if (L > 84) return 1
    if (L < 58 && o.lab[2] > 4) return 0
    if (o.lab[2] > 4 && C >= 4.5) return 2
    return 3
}
const PICK = [...OFFICIAL]
const PICK_GROUPS = GROUPS.map((_, g) => PICK.filter((o) => groupOf(o) === g).sort((a, b) => b.lab[0] - a.lab[0]))

/* ---------- apply to studio ---------- */
function nearestDoor(it: Item): string {
    let best = "", bd = 1e9
    for (const [m, s, hex] of KC?.doors || []) {
        if (it.wood !== (m === 4)) continue
        const d = dE(it.lab, hexToLab(hex))
        if (d < bd) { bd = d; best = `${m}.${s}` }
    }
    return best
}
function nearestStone(it: Item): string {
    if (it.id.startsWith("s")) return it.id.slice(1)
    let best = "", bd = 1e9
    for (const [g, i, hex] of KC?.stones || []) {
        const d = dE(it.lab, hexToLab(hex))
        if (d < bd) { bd = d; best = `${g}.${i}` }
    }
    return best
}

/* ---------- mockup ---------- */
function Mockup({ c, active, onPick }: { c: Combo; active: Role | null; onPick: (r: Role) => void }) {
    const ring = (r: Role) => (active === r ? { stroke: "#111", strokeWidth: 3 } : { stroke: "none" })
    const door = (x: number, y: number, w: number, h: number, hex: string, key: string, grooveTop = true) => (
        <g key={key}>
            <rect x={x} y={y} width={w} height={h} fill={hex} />
            <rect x={x} y={y} width={w} height={h} fill="url(#ch-sheen)" />
            {grooveTop && <rect x={x} y={y} width={w} height={3} fill={shade(hex, -0.22)} />}
            <rect x={x + w - 1} y={y} width={1.5} height={h} fill={shade(hex, -0.28)} />
        </g>
    )
    const W = 800
    return (
        <svg viewBox={`0 0 ${W} 470`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="추천 조합 주방 미리보기">
            <defs>
                <linearGradient id="ch-sheen" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.10" />
                    <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.08" />
                </linearGradient>
                <linearGradient id="ch-wall" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.08" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.06" />
                </linearGradient>
                <linearGradient id="ch-floor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#CFC6BA" />
                    <stop offset="1" stopColor="#B9AEA0" />
                </linearGradient>
                <radialGradient id="ch-light" cx="0.62" cy="0.1" r="0.8">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </radialGradient>
            </defs>
            {/* wall */}
            <g onClick={() => onPick("wall")} style={{ cursor: "pointer" }}>
                <rect x="0" y="0" width={W} height="420" fill={c.wall.hex} />
                <rect x="0" y="0" width={W} height="420" fill="url(#ch-wall)" />
                <rect x="1.5" y="1.5" width={W - 3} height="417" fill="none" {...ring("wall")} />
            </g>
            <rect x="0" y="420" width={W} height="50" fill="url(#ch-floor)" />
            {/* tall unit */}
            <g onClick={() => onPick("tall")} style={{ cursor: "pointer" }}>
                {door(48, 34, 84, 200, c.tall.hex, "t1")}
                {door(134, 34, 84, 200, c.tall.hex, "t2")}
                {door(48, 236, 84, 176, c.tall.hex, "t3")}
                {door(134, 236, 84, 176, c.tall.hex, "t4")}
                <rect x="48" y="412" width="170" height="8" fill={shade(c.tall.hex, -0.45)} />
                <rect x="46.5" y="32.5" width="173" height="389" fill="none" {...ring("tall")} />
            </g>
            {/* upper */}
            <g onClick={() => onPick("upper")} style={{ cursor: "pointer" }}>
                {[0, 1, 2, 3, 4].map((i) => door(250 + i * 102, 58, 100, 128, c.upper.hex, "u" + i, false))}
                <rect x="250" y="186" width="508" height="4" fill={shade(c.upper.hex, -0.35)} />
                <rect x="248.5" y="56.5" width="511" height="135" fill="none" {...ring("upper")} />
            </g>
            {/* countertop */}
            <g onClick={() => onPick("top")} style={{ cursor: "pointer" }}>
                <rect x="240" y="276" width="530" height="16" fill={c.top.hex} />
                <rect x="240" y="276" width="530" height="3" fill={shade(c.top.hex, 0.25)} />
                <rect x="240" y="289" width="530" height="3" fill={shade(c.top.hex, -0.2)} />
                <rect x="238.5" y="274.5" width="533" height="19" fill="none" {...ring("top")} />
            </g>
            {/* tap */}
            <path d="M560 276 v-34 q0 -12 12 -12 h14" fill="none" stroke="#8D8A86" strokeWidth="4" strokeLinecap="round" />
            {/* base */}
            <g onClick={() => onPick("base")} style={{ cursor: "pointer" }}>
                {[0, 1, 2, 3, 4].map((i) => (
                    <g key={"b" + i}>
                        {door(244 + i * 105, 294, 103, 38, c.base.hex, "bt" + i)}
                        {door(244 + i * 105, 334, 103, 78, c.base.hex, "bb" + i)}
                    </g>
                ))}
                <rect x="244" y="412" width="523" height="8" fill={shade(c.base.hex, -0.45)} />
                <rect x="242.5" y="292.5" width="526" height="129" fill="none" {...ring("base")} />
            </g>
            <rect x="0" y="0" width={W} height="470" fill="url(#ch-light)" pointerEvents="none" />
        </svg>
    )
}

/* ---------- UI ---------- */
function Ring({ v, size = 86 }: { v: number; size?: number }) {
    const r = size / 2 - 5, C = 2 * Math.PI * r
    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth="3" />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#111" strokeWidth="3" strokeLinecap="round"
                strokeDasharray={`${(C * v) / 100} ${C}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dasharray .8s cubic-bezier(.22,1,.36,1)" }} />
            <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.3} fontWeight={600} fill="#111" fontFamily={FONT}>{Math.round(v)}</text>
        </svg>
    )
}

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight auto
 */
export default function ColorHarmony(props) {
    const { title = "어울리는 색, 데이터로 고르다", eyebrow = "COLOR HARMONY", accent = "#111" } = props
    const wrap = useRef<HTMLDivElement>(null)
    const [w, setW] = useState(1200)
    const [group, setGroup] = useState(0)
    const [base, setBase] = useState<Item>(() => OFFICIAL.find((o) => o.name === "Caffe") || OFFICIAL[0])
    const [baseRole, setBaseRole] = useState<Role>("base")
    const [scheme, setScheme] = useState<Scheme>("balance")
    const [over, setOver] = useState<Partial<Combo>>({})
    const [active, setActive] = useState<Role | null>(null)
    const [custom, setCustom] = useState("#7A5C45")
    const [applied, setApplied] = useState(false)
    const narrow = w < 900
    const phone = w < 560

    useEffect(() => {
        const el = wrap.current
        if (!el) return
        const ro = new ResizeObserver(() => setW(el.clientWidth))
        ro.observe(el)
        setW(el.clientWidth)
        return () => ro.disconnect()
    }, [])

    const combo = useMemo(() => recommend(base, baseRole, scheme, over), [base, baseRole, scheme, over])
    const score = useMemo(() => disp(total(combo)), [combo])
    const md = useMemo(() => mood(combo), [combo])
    const alts = useMemo(() => (active ? alternatives(combo, active, base) : []), [active, combo, base])
    const pairs = useMemo(() => {
        const list: [Role, Role][] = [[baseRole, baseRole === "top" ? "base" : "top"], [baseRole === "upper" ? "base" : "upper", baseRole === "upper" ? "upper" : baseRole], ["tall", baseRole === "tall" ? "base" : baseRole], ["upper", "wall"]]
        const seen = new Set<string>()
        return list.filter(([a, b]) => {
            if (a === b) return false
            const k = [a, b].sort().join()
            if (seen.has(k)) return false
            seen.add(k)
            return true
        }).map(([a, b]) => ({ a, b, p: pair(combo[a], combo[b]) }))
    }, [combo, baseRole])
    const examples = useMemo(() => {
        const roles: [Role, number][] = [["base", 1], ["upper", 0.8], ["tall", 0.7], ["top", 0.9]]
        const ms = roles.map(([r, k]) => [memb(combo[r].hex, combo[r].lab), k] as [Memb, number])
        return SCENES.map((s, i) => ({ s, v: ms.reduce((acc, [m, k]) => acc + m.b1[i] * k, 0) }))
            .filter((x) => x.s.img)
            .sort((a, b) => b.v - a.v)
            .filter((x, i, arr) => arr.findIndex((y) => y.s.model === x.s.model) === i)
            .slice(0, 3)
    }, [combo])
    const support = useMemo(() => {
        const A = memb(combo.base.hex, combo.base.lab)
        const others = (["upper", "tall", "top"] as Role[]).map((r) => memb(combo[r].hex, combo[r].lab))
        let n = 0
        for (let k = 0; k < N; k++) if (A.b1[k] > 0.35 && others.some((o) => o.b1[k] > 0.35 && o.i1[k] !== A.i1[k])) n++
        return n
    }, [combo])

    const pickBase = (it: Item) => { setBase(it); setOver({}); setActive(null); setApplied(false); if (it.kind === "top") setBaseRole("top") ; else if (baseRole === "top") setBaseRole("base") }
    const pickRole = (r: Role) => { setBaseRole(r); setOver({}); setActive(null); setApplied(false) }
    const choose = (r: Role, it: Item) => { if (r === baseRole) { setBase(it); setOver({}) } else setOver((o) => ({ ...o, [r]: it })); setApplied(false) }

    const apply = () => {
        if (typeof window === "undefined") return
        const detail = {
            d: nearestDoor(combo.base), u: nearestDoor(combo.upper), t: nearestDoor(combo.tall), s: nearestStone(combo.top),
        }
        const q = new URLSearchParams(window.location.search)
        Object.entries(detail).forEach(([k, v]) => v && q.set(k, v))
        window.history.replaceState(null, "", window.location.pathname + "?" + q.toString() + window.location.hash)
        window.dispatchEvent(new CustomEvent("stosa:design", { detail }))
        setApplied(true)
        const el = document.querySelector(".stosa-kc") as HTMLElement | null
        const y = el ? el.getBoundingClientRect().top + window.scrollY - 80 : 0
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" })
    }

    const pad = phone ? 20 : narrow ? 32 : 40
    const lab11 = { fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase" as const, color: "#8A8A8A" }
    const pill = (on: boolean) => ({
        height: 34, padding: "0 14px", borderRadius: 999, cursor: "pointer", fontSize: 13, whiteSpace: "nowrap" as const, fontFamily: FONT,
        border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.12)", background: on ? accent : "transparent", color: on ? "#fff" : "#222",
        transition: "all .25s ease",
    })
    const dot = (hex: string, s = 18, wood = false) => (
        <span style={{ width: s, height: s, borderRadius: 999, background: wood ? `repeating-linear-gradient(100deg, ${hex} 0 3px, ${shade(hex, -0.12)} 3px 5px)` : hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)", flex: "0 0 auto", display: "inline-block" }} />
    )

    const picker = (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <div>
                <div style={{ ...lab11, marginBottom: 12 }}>01 · 기준 색 고르기</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                    {GROUPS.map((g, i) => (
                        <button key={g} onClick={() => setGroup(i)} style={pill(group === i)}>{g}</button>
                    ))}
                    <button onClick={() => setGroup(-1)} style={pill(group === -1)}>직접 선택</button>
                </div>
                {group >= 0 ? (
                    <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 40 : 44}px, 1fr))`, gap: 8 }}>
                        {PICK_GROUPS[group].map((o) => (
                            <button key={o.id} onClick={() => pickBase(o)} title={`${o.name} · ${o.sub}`} aria-label={o.name}
                                style={{ aspectRatio: "1", borderRadius: 999, cursor: "pointer", padding: 0, border: "none", position: "relative",
                                    background: o.wood ? `repeating-linear-gradient(100deg, ${o.hex} 0 4px, ${shade(o.hex, -0.06)} 4px 7px)` : o.hex,
                                    boxShadow: base.id === o.id ? `0 0 0 2px #fff, 0 0 0 3.5px ${accent}` : "inset 0 0 0 1px rgba(0,0,0,0.12)", transition: "box-shadow .2s" }} />
                        ))}
                    </div>
                ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <label style={{ width: 56, height: 56, borderRadius: 999, background: custom, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)", cursor: "pointer", position: "relative", overflow: "hidden" }}>
                            <input type="color" value={custom} onChange={(e) => { setCustom(e.target.value); pickBase(mk("custom", "선택한 색", e.target.value.toUpperCase(), e.target.value, "custom")) }}
                                style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer" }} />
                        </label>
                        <div style={{ fontSize: 13, color: "#555", lineHeight: 1.6 }}>원을 눌러 원하는 색을 고르세요.<br />가구·벽지·바닥재 색을 그대로 넣어 볼 수 있어요.</div>
                    </div>
                )}
                <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 12 }}>
                    {dot(base.hex, 34, base.wood)}
                    <div>
                        <div style={{ fontSize: 16, fontWeight: 600 }}>{base.name}</div>
                        <div style={{ fontSize: 12, color: "#8A8A8A" }}>{family(base.lab, base.wood)} · {base.kind === "custom" ? base.sub : `STOSA ${base.sub}`}</div>
                    </div>
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 12 }}>02 · 이 색을 어디에 쓸까요</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {ROLES.filter((r) => (base.kind === "top" ? r.k === "top" : r.k !== "top" && r.k !== "wall") || (base.kind === "custom" && r.k === "wall")).map((r) => (
                        <button key={r.k} onClick={() => pickRole(r.k)} style={pill(baseRole === r.k)}>{r.t}</button>
                    ))}
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 12 }}>03 · 조합 스타일</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {SCHEMES.map((s) => (
                        <button key={s.k} onClick={() => { setScheme(s.k); setOver({}); setActive(null) }} style={pill(scheme === s.k)}>{s.t}</button>
                    ))}
                </div>
                <div style={{ fontSize: 12.5, color: "#777", marginTop: 10 }}>{SCHEMES.find((s) => s.k === scheme)?.d}</div>
            </div>
        </div>
    )

    const stage = (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <div style={{ position: "relative", borderRadius: 4, overflow: "hidden", background: "#EEE" }}>
                <Mockup c={combo} active={active} onPick={(r) => setActive((a) => (a === r ? null : r))} />
                <div style={{ position: "absolute", left: phone ? 10 : 16, top: phone ? 10 : 14, display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderRadius: 999, padding: phone ? "4px 12px 4px 4px" : "6px 16px 6px 6px" }}>
                    <Ring v={score} size={phone ? 40 : 52} />
                    <div>
                        <div style={{ fontSize: phone ? 12 : 13, fontWeight: 600 }}>{grade(score)}</div>
                        <div style={{ fontSize: 11, color: "#777" }}>조합 점수 / 100</div>
                    </div>
                </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: phone ? "repeat(2, 1fr)" : "repeat(5, 1fr)", gap: 8 }}>
                {ROLES.map((r) => {
                    const it = combo[r.k]
                    const on = active === r.k
                    return (
                        <button key={r.k} onClick={() => setActive(on ? null : r.k)}
                            style={{ textAlign: "left", padding: 10, borderRadius: 4, cursor: "pointer", fontFamily: FONT, background: on ? "#F4F3F1" : "#fff", border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.1)", display: "flex", flexDirection: "column", gap: 8, transition: "all .2s" }}>
                            <span style={{ height: 34, borderRadius: 2, background: it.wood ? `repeating-linear-gradient(100deg, ${it.hex} 0 4px, ${shade(it.hex, -0.1)} 4px 7px)` : it.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)" }} />
                            <span style={{ fontSize: 11, color: "#8A8A8A" }}>{r.t}{r.k === baseRole ? " · 기준" : ""}</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "#111", lineHeight: 1.3, minHeight: 34 }}>{it.name}</span>
                            <span style={{ fontSize: 11, color: "#999", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.kind === "wall" ? "추천 벽 컬러" : it.kind === "custom" ? it.sub : it.sub}</span>
                        </button>
                    )
                })}
            </div>
            {active && (
                <div style={{ border: "1px solid rgba(0,0,0,0.1)", borderRadius: 4, padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, fontSize: 13 }}>
                        <span><b>{ROLE_T[active]}</b> 다른 후보 — 바꾸면 점수가 바로 바뀝니다</span>
                        <button onClick={() => setActive(null)} style={{ border: "none", background: "none", cursor: "pointer", color: "#777", fontSize: 13 }}>닫기</button>
                    </div>
                    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
                        {alts.map(({ it, s }) => {
                            const on = combo[active].id === it.id
                            return (
                                <button key={it.id} onClick={() => choose(active, it)}
                                    style={{ flex: "0 0 auto", width: 104, padding: 8, borderRadius: 4, cursor: "pointer", fontFamily: FONT, textAlign: "left", background: "#fff", border: on ? `1px solid ${accent}` : "1px solid rgba(0,0,0,0.08)" }}>
                                    <span style={{ display: "block", height: 40, borderRadius: 2, background: it.wood ? `repeating-linear-gradient(100deg, ${it.hex} 0 4px, ${shade(it.hex, -0.1)} 4px 7px)` : it.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)" }} />
                                    <span style={{ display: "block", fontSize: 12, fontWeight: 600, marginTop: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</span>
                                    <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                                        <span style={{ flex: 1, height: 3, background: "rgba(0,0,0,0.08)", borderRadius: 2 }}><span style={{ display: "block", height: 3, width: `${disp(s)}%`, background: "#111", borderRadius: 2 }} /></span>
                                        <span style={{ fontSize: 11, color: "#555" }}>{disp(s)}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
            {!active && <div style={{ fontSize: 12, color: "#999" }}>그림이나 카드를 누르면 그 자리의 다른 추천 색과 점수를 비교할 수 있어요.</div>}
        </div>
    )

    const why = (
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.1fr 1fr", gap: narrow ? 32 : 56, marginTop: narrow ? 40 : 56, paddingTop: narrow ? 32 : 44, borderTop: "1px solid rgba(0,0,0,0.1)" }}>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>왜 어울릴까요</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                    {md.tags.map((t) => <span key={t} style={{ fontSize: 12.5, padding: "6px 12px", borderRadius: 999, background: "#F2F1EF", color: "#333" }}>{t}</span>)}
                </div>
                <p style={{ fontSize: phone ? 16 : 18, lineHeight: 1.6, margin: "0 0 24px", color: "#111", letterSpacing: "-0.01em" }}>{md.line}</p>
                <div style={{ display: "flex", flexDirection: "column" }}>
                    {pairs.map(({ a, b, p }) => (
                        <div key={a + b} style={{ display: "flex", gap: 14, padding: "16px 0", borderTop: "1px solid rgba(0,0,0,0.07)" }}>
                            <span style={{ display: "flex", flex: "0 0 auto", marginTop: 2 }}>
                                {dot(combo[a].hex, 26, combo[a].wood)}
                                <span style={{ marginLeft: -8 }}>{dot(combo[b].hex, 26, combo[b].wood)}</span>
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>{ROLE_T[a]} × {ROLE_T[b]}</span>
                                    <span style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: "#111" }}>{disp(p.score)}점</span>
                                </div>
                                <div style={{ height: 3, background: "rgba(0,0,0,0.07)", borderRadius: 2, margin: "8px 0 10px" }}>
                                    <div style={{ height: 3, width: `${disp(p.score)}%`, background: "#111", borderRadius: 2, transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
                                </div>
                                <div style={{ fontSize: 13.5, lineHeight: 1.65, color: "#444" }}>{feel(p.rel, combo[a], combo[b])}</div>
                                <div style={{ fontSize: 11.5, color: "#999", marginTop: 6 }}>
                                    색채 이론 {disp(p.th)}점
                                    {p.stat.n >= 3
                                        ? ` · STOSA 공식 사진 ${p.stat.n}장에서 함께 등장${p.stat.lift > 1.15 ? ` · 우연보다 ${p.stat.lift.toFixed(1)}배 자주` : ""}`
                                        : " · 공식 사진 속 사례가 적어 이론 점수 위주로 계산"}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>실제 STOSA 주방에서</div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#555", margin: "0 0 16px" }}>
                    STOSA 공식 주방 사진 {N}장의 색 구성을 분석했습니다. 이 조합과 가까운 색이 함께 쓰인 사진은 {support}장입니다. 그중 가장 닮은 장면을 골랐어요.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: phone ? "1fr 1fr" : "1fr 1fr", gap: 8 }}>
                    {examples.map(({ s }, i) => (
                        <a key={s.img} href={MODEL_SLUG[s.model] ? `/collection/${MODEL_SLUG[s.model]}` : "/collection"}
                            style={{ gridColumn: i === 0 ? "1 / -1" : "auto", position: "relative", display: "block", aspectRatio: i === 0 ? "16 / 9" : "4 / 3", overflow: "hidden", borderRadius: 2, background: "#EEE", textDecoration: "none" }}>
                            <img src={`https://framerusercontent.com/images/${s.img}?scale-down-to=1024`} alt={`STOSA ${s.model} 주방`} loading="lazy"
                                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                            <span style={{ position: "absolute", left: 10, bottom: 10, fontSize: 12, color: "#fff", padding: "5px 10px", borderRadius: 999, background: "rgba(0,0,0,0.38)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}>{s.model} ↗</span>
                        </a>
                    ))}
                </div>
                <button onClick={apply} style={{ marginTop: 20, width: "100%", height: 50, borderRadius: 999, border: "none", background: accent, color: "#fff", fontSize: 14.5, cursor: "pointer", fontFamily: FONT }}>
                    {applied ? "디자인 스튜디오에 적용했어요 ↑" : "이 조합을 디자인 스튜디오에 적용하기 ↑"}
                </button>
                <div style={{ fontSize: 11.5, color: "#999", marginTop: 8, lineHeight: 1.6 }}>스튜디오에서는 가장 가까운 도어 마감과 상판으로 바뀝니다. 실제 색은 조명과 소재에 따라 달라 보일 수 있으니 쇼룸에서 샘플로 확인하세요.</div>
            </div>
        </div>
    )

    return (
        <div ref={wrap} style={{ width: "100%", boxSizing: "border-box", padding: `${phone ? 8 : 16}px ${pad}px 0`, fontFamily: FONT, color: "#111", background: "#fff" }}>
            <div style={{ display: "flex", flexDirection: narrow ? "column" : "row", justifyContent: "space-between", alignItems: narrow ? "flex-start" : "flex-end", gap: 16, marginBottom: narrow ? 28 : 44 }}>
                <div>
                    <div style={{ ...lab11, marginBottom: 14 }}>{eyebrow}</div>
                    <h2 style={{ fontSize: phone ? 26 : narrow ? 34 : 42, fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1.15, margin: 0 }}>{title}</h2>
                </div>
                <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "#555", margin: 0, maxWidth: 440 }}>
                    한 가지 색을 고르면 STOSA 공식 주방 사진 {N}장과 공식 마감 {OFFICIAL.length}종을 분석한 데이터, 그리고 색채 이론으로 나머지 자리의 색을 추천하고 이유를 설명합니다.
                </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(300px, 380px) 1fr", gap: narrow ? 32 : 48, alignItems: "start" }}>
                {picker}
                {stage}
            </div>
            {why}
        </div>
    )
}

addPropertyControls(ColorHarmony, {
    eyebrow: { type: ControlType.String, title: "Eyebrow", defaultValue: "COLOR HARMONY" },
    title: { type: ControlType.String, title: "Title", defaultValue: "어울리는 색, 데이터로 고르다" },
    accent: { type: ControlType.Color, title: "Accent", defaultValue: "#111111" },
})
