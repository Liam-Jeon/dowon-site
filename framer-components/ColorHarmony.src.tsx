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
    { k: "balance", t: "조화형", d: "실제 STOSA 주방에서 가장 많이 쓰이는, 실패 없는 조합" },
    { k: "tone", t: "톤온톤", d: "같은 계열 색을 밝기만 달리해 차분하게 쌓은 조합" },
    { k: "contrast", t: "대비형", d: "밝은 면과 어두운 면을 확실히 나눠 또렷한 조합" },
]
type Combo = Record<Role, Item>
const pop = (c: Item) => Math.min(1, memb(c.hex, c.lab).P / 60)
const isNeutral = (c: Item) => chroma(c.lab) < 9 && !c.wood
function sameFamily(a: Item, b: Item): boolean {
    if (a.wood || b.wood) return a.wood === b.wood || (Math.abs(a.lab[2] - b.lab[2]) < 10 && chroma(a.wood ? b.lab : a.lab) > 6 && hueDiff(hue(a.lab), hue(b.lab)) < 30)
    const ca = chroma(a.lab), cb = chroma(b.lab)
    if (ca < 7 && cb < 7) return Math.abs(a.lab[2] - b.lab[2]) < 7
    if (ca < 5 || cb < 5) return false
    return hueDiff(hue(a.lab), hue(b.lab)) < 32
}
function bias(sc: Scheme, role: Role, c: Item, base: Item): number {
    const d = dE(c.lab, base.lab), dL = Math.abs(c.lab[0] - base.lab[0])
    const door = role === "base" || role === "upper" || role === "tall"
    const C = chroma(c.lab)
    // large surfaces stay calm unless the scheme asks for contrast; evidence from STOSA photos is a prior
    const prior = 8 * pop(c) - 4 - (C > 16 ? (C - 16) * (sc === "contrast" ? 0.5 : 0.6) : 0)
    return prior + schemeBias(sc, role, c, base, d, dL, door)
}
// each style is a set of design rules, so the three styles give genuinely different kitchens
function schemeBias(sc: Scheme, role: Role, c: Item, base: Item, d: number, dL: number, door: boolean): number {
    const fam = sameFamily(c, base)
    const lighter = c.lab[0] - base.lab[0]
    if (sc === "tone") {
        // one colour family, stepped in lightness
        if (door) {
            if (!fam) return -40
            if (role === "upper") return d < 4 ? -22 : dL > 34 ? -24 : lighter > 4 ? 14 : 4
            return d < 4 ? 8 : dL > 28 ? -18 : 2
        }
        if (role === "top") return (fam || (isNeutral(c) && Math.abs(c.lab[2] - base.lab[2]) < 12) ? 6 : -26) + (dL < 6 ? -14 : dL > 40 ? -16 : 6)
        return (fam || isNeutral(c) ? 4 : -18) + (lighter > 0 ? 4 : lighter < -20 ? -18 : -6)
    }
    if (sc === "contrast") {
        // clear light/dark split between the runs and against the worktop
        if (role === "upper" || role === "tall") return d < 4 ? -40 : dL >= 38 ? 16 : dL >= 28 ? 2 : -34
        if (role === "base") return dL >= 30 ? 10 : -20
        if (role === "top") return dL >= 32 ? 14 : dL >= 22 ? -4 : -30
        return 0
    }
    // balance: proven, calm combinations; doors kept quiet, upper often matches or lightens
    if (door) return d < 4 ? 6 : C_quiet(c) + (lighter > 0 && lighter < 40 ? 3 : 0)
    if (role === "top") return dL >= 14 && dL <= 55 ? 4 : -6
    return c.lab[0] > 68 && chroma(c.lab) < 12 ? 6 : -6
}
const C_quiet = (c: Item) => (chroma(c.lab) > 14 ? -6 : 0)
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
const eul = (w: string) => w + (hasBatchim(w) ? "을" : "를")
const lightOf = (it: Item) => it.lab[0]
// one concrete, practical sentence per pair, written the way a kitchen designer would say it
function note(ra: Role, rb: Role, A: Item, B: Item, rel: Rel): string {
    const ta = ROLE_T[ra], tb = ROLE_T[rb]
    const dL = lightOf(A) - lightOf(B)
    const roles = [ra, rb].sort().join("|")
    if (rel === "same") {
        if (roles.includes("top")) return `${tb === "상판" ? ta : tb}과 상판을 같은 톤으로 맞춰 경계 없이 한 덩어리처럼 보입니다. 미니멀하지만 밋밋하지 않도록 손잡이나 조명으로 포인트를 주세요.`
        return `${wagwa(ta)} ${eul(tb)} 같은 색(${A.name})으로 맞췄습니다. 가구 라인이 하나로 이어져 공간이 정돈돼 보입니다.`
    }
    if (rel === "muddy") return `${wagwa(ta)} ${tb} 색이 비슷하지만 같지는 않아서, 시공 후 의도치 않은 차이처럼 보일 수 있어요. 같은 색으로 맞추거나 차이를 더 두는 걸 권합니다.`
    if (rel === "clash") return `${A.name}, ${B.name} 모두 색감이 강해 서로 부딪힙니다. 한쪽을 그레이나 우드로 바꾸면 훨씬 안정됩니다.`
    if (roles === "base|top" || roles === "top|upper" || roles === "tall|top") {
        const top = ra === "top" ? A : B, door = ra === "top" ? B : A
        const diff = lightOf(top) - lightOf(door)
        if (diff > 25) return `상판(${top.name})이 도어보다 밝아 작업대 라인이 또렷하게 드러나고 주방이 환해 보입니다. 밝은 상판은 커피·와인 얼룩만 바로 닦아 주면 됩니다.`
        if (diff < -25) return `상판(${top.name})이 도어보다 어두워 아래쪽에 무게가 잡힙니다. 생활 얼룩은 덜 보이지만, 물 자국은 비교적 잘 보이는 편이에요.`
        return `상판과 도어의 밝기가 비슷해 경계가 부드럽게 이어집니다. 차분하고 통일감 있는 연출이에요.`
    }
    if (roles === "base|upper") {
        const up = ra === "upper" ? A : B, lo = ra === "upper" ? B : A
        const d = lightOf(up) - lightOf(lo)
        if (d > 12) return `상부장을 하부장보다 밝게 두어 눈높이의 부피감이 줄고, 주방이 넓고 가벼워 보입니다. 가장 실패가 적은 배치예요.`
        if (d < -12) return `상부장이 하부장보다 어두워 시선이 위로 모입니다. 층고가 높거나 상부장이 짧은 주방에 잘 어울립니다.`
        return `상·하부장의 밝기가 비슷해 벽 전체가 하나의 면처럼 보입니다.`
    }
    if (roles === "tall|upper" || roles === "base|tall") {
        const other = ra === "tall" ? B : A
        return Math.abs(dL) > 15
            ? `키큰장을 ${ROLE_T[ra === "tall" ? rb : ra]}과 다른 색으로 두어 수납 벽이 하나의 큰 가구처럼 독립적으로 보입니다.`
            : `키큰장과 ${ROLE_T[ra === "tall" ? rb : ra]}의 톤이 비슷해 가전과 수납이 벽 속에 묻히듯 깔끔하게 정리됩니다.`
    }
    if (roles.includes("wall")) {
        const wall = ra === "wall" ? A : B, cab = ra === "wall" ? B : A
        const d = lightOf(wall) - lightOf(cab)
        if (d > 15) return `벽(${wall.name})이 상부장보다 밝아 수납장 윤곽이 또렷하게 살아납니다.`
        if (d < -15) return `벽이 상부장보다 어두워 밝은 가구가 앞으로 도드라져 보입니다. 간접 조명을 더하면 효과가 커집니다.`
        return `벽과 상부장 색이 비슷해 수납장이 벽에 묻혀 보입니다. 좁은 주방을 넓어 보이게 하는 방법이에요.`
    }
    if (rel === "wood") return `우드(${A.wood ? A.name : B.name})가 들어가 무채색 위주의 구성에 온기를 더합니다.`
    if (rel === "accent") return `${chroma(A.lab) > chroma(B.lab) ? A.name : B.name}처럼 색감 있는 마감은 한 곳에만 쓰고 나머지를 차분하게 받쳐 주는 게 오래 봐도 질리지 않습니다.`
    return Math.abs(dL) > 30 ? `${wagwa(ta)} ${tb}의 밝기 차이가 분명해 면이 또렷하게 나뉩니다.` : `${wagwa(ta)} ${tb}의 밝기 차이가 적당해 차분하게 어울립니다.`
}
// the overall idea of the kitchen, in one plain sentence
function summary(combo: Combo): { title: string; text: string } {
    const lo = lightOf(combo.base), up = lightOf(combo.upper), top = lightOf(combo.top)
    const doorsSame = dE(combo.base.lab, combo.upper.lab) < 4 && dE(combo.base.lab, combo.tall.lab) < 4
    const wood = [combo.base, combo.upper, combo.tall].some((x) => x.wood)
    const colour = [combo.base, combo.upper, combo.tall].find((x) => chroma(x.lab) > 16 && !x.wood)
    if (doorsSame) return { title: "도어 원 컬러", text: `모든 도어를 ${combo.base.name} 한 가지로 통일했습니다. 가구가 건축의 일부처럼 보이고, 변화는 상판(${combo.top.name})과 벽이 맡습니다.` }
    if (up - lo > 15) return { title: "위는 밝게, 아래는 어둡게", text: `하부장(${combo.base.name})으로 무게중심을 아래에 두고 상부장(${combo.upper.name})을 밝게 띄웠습니다. 천장이 높아 보이고 오래 봐도 편안한, 가장 기본이 되는 배치입니다.` }
    if (lo - up > 15) return { title: "밝은 하부, 어두운 상부", text: `상부장(${combo.upper.name})을 어둡게 잡아 시선을 위로 끌어올렸습니다. 개성이 분명한 구성이라 층고가 높은 공간에서 특히 좋습니다.` }
    if (colour) return { title: "컬러 포인트", text: `${colour.name} 한 가지를 포인트로 쓰고, 나머지는 차분한 색으로 받쳤습니다.` }
    if (wood) return { title: "우드와 무채색", text: `우드가 들어가 따뜻함을 더하고, 나머지는 무채색으로 정리했습니다.` }
    return { title: Math.abs(top - lo) > 25 ? "상판으로 대비" : "톤온톤", text: Math.abs(top - lo) > 25 ? `도어는 비슷한 톤으로 맞추고 상판(${combo.top.name})으로 대비를 줬습니다.` : `비슷한 밝기의 색을 겹쳐 차분하고 정돈된 인상을 만듭니다.` }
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

/* ---------- mockup: a small 3D kitchen seen from a raised three-quarter view ---------- */
type V3 = [number, number, number]
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l] }
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const MW = 1000, MH = 620
const CAM: V3 = [5.5, 2.05, 5.4]
const proj = (() => {
    const T: V3 = [2.25, 0.85, 0.7]
    const f = norm3(sub3(T, CAM)), r = norm3(cross3(f, [0, 1, 0])), u = cross3(r, f)
    const focal = MW * 0.98
    return (p: V3): [number, number] => {
        const d = sub3(p, CAM)
        const z = dot3(d, f)
        return [MW / 2 + (focal * dot3(d, r)) / z, MH / 2 - (focal * dot3(d, u)) / z + 10]
    }
})()
const poly = (pts: V3[]) => pts.map((p) => proj(p).map((v) => v.toFixed(1)).join(",")).join(" ")
// a point on a quad (a bottom-left, b bottom-right, c top-right, d top-left)
const onQuad = (q: V3[], s: number, t: number) => lerp3(lerp3(q[0], q[1], s), lerp3(q[3], q[2], s), t)
const seeded = (seed: string) => {
    let h = 2166136261
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
    return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
function boxFaces(b: Box) {
    const { x0, x1, y0, y1, z0, z1 } = b
    const out: { k: "front" | "top" | "right" | "left"; q: V3[] }[] = []
    if (CAM[2] > z1) out.push({ k: "front", q: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] })
    if (CAM[0] > x1) out.push({ k: "right", q: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] })
    if (CAM[0] < x0) out.push({ k: "left", q: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] })
    if (CAM[1] > y1) out.push({ k: "top", q: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] })
    return out
}
const LIGHT: Record<string, number> = { front: 0, top: 0.1, right: -0.2, left: -0.12 }
const VEINY = /calacatta|statuario|marm|carrara|onice|onyx|invisible|patagonia|arabescato|taj|bianco|golden|oro|venato|emperador|엠페라도르|대리석|마블|테라조/i

function Surface({ q, it, face, grain, id }: { q: V3[]; it: Item; face: string; grain: "h" | "v" | "stone" | "none"; id: string }) {
    const fill = shade(it.hex, LIGHT[face] ?? 0)
    const rnd = seeded(it.id + id)
    const lines: React.ReactNode[] = []
    if (it.wood && grain !== "stone") {
        const n = face === "top" ? 26 : 34
        for (let i = 0; i < n; i++) {
            const t0 = (i + rnd() * 0.8) / n, amp = 0.004 + rnd() * 0.01, ph = rnd() * 6
            const pts: V3[] = []
            for (let k = 0; k <= 12; k++) {
                const s = k / 12, w = t0 + amp * Math.sin(ph + s * 7)
                pts.push(grain === "v" ? onQuad(q, w, s) : onQuad(q, s, w))
            }
            lines.push(<polyline key={i} points={poly(pts)} fill="none" stroke={shade(it.hex, rnd() > 0.5 ? -0.16 : 0.1)} strokeWidth={0.5 + rnd() * 0.9} strokeOpacity={0.35 + rnd() * 0.3} />)
        }
    }
    if (grain === "stone") {
        const strong = VEINY.test(it.name)
        const dark = it.lab[0] < 55
        const n = strong ? 7 : 3
        for (let i = 0; i < n; i++) {
            let s = rnd(), t = rnd(), a = rnd() * Math.PI
            const pts: V3[] = []
            for (let k = 0; k < 14; k++) {
                pts.push(onQuad(q, Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, t))))
                a += (rnd() - 0.5) * 0.9
                s += Math.cos(a) * 0.07
                t += Math.sin(a) * 0.12
            }
            lines.push(<polyline key={"v" + i} points={poly(pts)} fill="none" stroke={dark ? shade(it.hex, 0.45) : shade(it.hex, -0.38)}
                strokeWidth={strong ? 0.8 + rnd() * 1.6 : 0.6} strokeOpacity={strong ? 0.35 + rnd() * 0.3 : 0.18} strokeLinecap="round" />)
        }
    }
    return (
        <g>
            <polygon points={poly(q)} fill={fill} />
            {lines.length > 0 && <g clipPath={`url(#cp-${id})`}>{lines}</g>}
            {lines.length > 0 && <clipPath id={`cp-${id}`}><polygon points={poly(q)} /></clipPath>}
            {grain === "stone" && <polygon points={poly(q)} fill="#fff" filter="url(#ch-noise)" opacity={0.7} />}
            {face === "front" && <polygon points={poly(q)} fill="url(#ch-sheen)" />}
        </g>
    )
}
// door seams on a front quad: columns, plus optional horizontal splits (t values from the bottom)
function Seams({ q, cols, rows, hex }: { q: V3[]; cols: number; rows: number[]; hex: string }) {
    const st = shade(hex, -0.42)
    const out: React.ReactNode[] = []
    for (let i = 1; i < cols; i++) out.push(<line key={"c" + i} {...xy(onQuad(q, i / cols, 0), onQuad(q, i / cols, 1))} stroke={st} strokeWidth={1.1} strokeOpacity={0.75} />)
    rows.forEach((t, i) => out.push(<line key={"r" + i} {...xy(onQuad(q, 0, t), onQuad(q, 1, t))} stroke={st} strokeWidth={1.1} strokeOpacity={0.75} />))
    return <g>{out}</g>
}
const xy = (a: V3, b: V3) => { const p = proj(a), q = proj(b); return { x1: p[0], y1: p[1], x2: q[0], y2: q[1] } }

function Cabinet({ b, it, cols, rows = [], grainDir = "h", id, gola = false }: { b: Box; it: Item; cols: number; rows?: number[]; grainDir?: "h" | "v"; id: string; gola?: boolean }) {
    return (
        <g>
            {boxFaces(b).map(({ k, q }) => (
                <g key={k}>
                    <Surface q={q} it={it} face={k} grain={grainDir} id={id + k} />
                    {k === "front" && <Seams q={q} cols={cols} rows={rows} hex={it.hex} />}
                    {k === "front" && gola && <polygon points={poly([onQuad(q, 0, 0.93), onQuad(q, 1, 0.93), onQuad(q, 1, 0.97), onQuad(q, 0, 0.97)])} fill={shade(it.hex, -0.55)} opacity={0.85} />}
                </g>
            ))}
        </g>
    )
}
function Slab({ b, it, id }: { b: Box; it: Item; id: string }) {
    return (
        <g>
            {boxFaces(b).map(({ k, q }) => <Surface key={k} q={q} it={it} face={k} grain="stone" id={id + k} />)}
        </g>
    )
}
function Outline({ boxes }: { boxes: Box[] }) {
    return <g pointerEvents="none">{boxes.flatMap((b, i) => boxFaces(b).map(({ k, q }) => <polygon key={i + k} points={poly(q)} fill="rgba(255,255,255,0.08)" stroke="#111" strokeWidth={2.4} strokeLinejoin="round" />))}</g>
}

// layout (metres): back wall at z=0, left wall at x=0
const B_TALL: Box = { x0: 0, x1: 1.24, y0: 0.08, y1: 2.42, z0: 0, z1: 0.62 }
const B_BASE: Box = { x0: 1.24, x1: 4.7, y0: 0.1, y1: 0.86, z0: 0, z1: 0.6 }
const B_TOP: Box = { x0: 1.24, x1: 4.72, y0: 0.86, y1: 0.92, z0: 0, z1: 0.64 }
const B_UP: Box = { x0: 1.9, x1: 4.7, y0: 1.5, y1: 2.22, z0: 0, z1: 0.36 }
const B_ISL: Box = { x0: 1.45, x1: 3.95, y0: 0.1, y1: 0.86, z0: 1.75, z1: 2.65 }
const B_ITOP: Box = { x0: 1.42, x1: 3.98, y0: 0.86, y1: 0.92, z0: 1.72, z1: 2.68 }
const ROLE_BOX: Record<Role, Box[]> = { tall: [B_TALL], base: [B_BASE, B_ISL], top: [B_TOP, B_ITOP], upper: [B_UP], wall: [] }

function Mockup({ c, active, onPick }: { c: Combo; active: Role | null; onPick: (r: Role) => void }) {
    const wallQ: V3[] = [[0, 0, 0], [6.4, 0, 0], [6.4, 2.75, 0], [0, 2.75, 0]]
    const lwallQ: V3[] = [[0, 0, 4.8], [0, 0, 0], [0, 2.75, 0], [0, 2.75, 4.8]]
    const floorQ: V3[] = [[0, 0, 6], [7, 0, 6], [7, 0, 0], [0, 0, 0]]
    const pick = (r: Role) => ({ onClick: () => onPick(r), style: { cursor: "pointer" } })
    const planks = Array.from({ length: 34 }, (_, i) => i * 0.2)
    const ovenQ: V3[] = [[0.66, 0.92, 0.621], [1.2, 0.92, 0.621], [1.2, 1.46, 0.621], [0.66, 1.46, 0.621]]
    return (
        <svg viewBox={`0 0 ${MW} ${MH}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="추천 조합 주방 미리보기">
            <defs>
                <linearGradient id="ch-sheen" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.12" />
                    <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.1" />
                </linearGradient>
                <linearGradient id="ch-led" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#FFF3DC" stopOpacity="0.55" />
                    <stop offset="1" stopColor="#FFF3DC" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="ch-wallshade" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#000" stopOpacity="0.1" />
                    <stop offset="0.6" stopColor="#000" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.06" />
                </linearGradient>
                <radialGradient id="ch-window" cx="0.08" cy="0.2" r="0.9">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
                    <stop offset="0.6" stopColor="#fff" stopOpacity="0.04" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.1" />
                </radialGradient>
                <filter id="ch-noise" x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" />
                    <feColorMatrix type="saturate" values="0" />
                    <feComponentTransfer><feFuncA type="table" tableValues="0 0.1" /></feComponentTransfer>
                    <feComposite in2="SourceGraphic" operator="in" />
                </filter>
                <filter id="ch-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
                <filter id="ch-blur-s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
                <radialGradient id="ch-glow" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0" stopColor="#FFE9C2" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#FFE9C2" stopOpacity="0" />
                </radialGradient>
            </defs>
            <rect width={MW} height={MH} fill="#E9E6E1" />
            {/* floor: light oak planks */}
            <polygon points={poly(floorQ)} fill="#CDBFAE" />
            {planks.map((x) => <line key={x} {...xy([x, 0, 0], [x, 0, 6])} stroke="#B3A390" strokeWidth={0.7} strokeOpacity={0.5} />)}
            <polygon points={poly(floorQ)} fill="#fff" filter="url(#ch-noise)" opacity={0.6} />
            {/* walls */}
            <g {...pick("wall")}>
                <polygon points={poly(wallQ)} fill={c.wall.hex} />
                <polygon points={poly(lwallQ)} fill={shade(c.wall.hex, -0.1)} />
                <polygon points={poly(wallQ)} fill="url(#ch-wallshade)" />
                {active === "wall" && <polygon points={poly(wallQ)} fill="none" stroke="#111" strokeWidth={2.4} />}
            </g>
            {/* contact shadows */}
            <polygon points={poly([[1.3, 0.001, 2.8], [4.15, 0.001, 2.8], [4.15, 0.001, 1.6], [1.3, 0.001, 1.6]])} fill="#000" opacity={0.28} filter="url(#ch-blur)" />
            <polygon points={poly([[0, 0.001, 0.8], [4.8, 0.001, 0.8], [4.8, 0.001, 0], [0, 0.001, 0]])} fill="#000" opacity={0.2} filter="url(#ch-blur)" />
            <polygon points={poly([[1.9, 1.3, 0.001], [4.7, 1.3, 0.001], [4.7, 1.5, 0.001], [1.9, 1.5, 0.001]])} fill="#000" opacity={0.22} filter="url(#ch-blur-s)" />
            {/* plinths */}
            <polygon points={poly([[1.24, 0, 0.54], [4.7, 0, 0.54], [4.7, 0.1, 0.54], [1.24, 0.1, 0.54]])} fill="#2B2926" />
            <polygon points={poly([[1.5, 0, 2.6], [3.9, 0, 2.6], [3.9, 0.1, 2.6], [1.5, 0.1, 2.6]])} fill="#2B2926" />
            <polygon points={poly([[3.9, 0, 2.6], [3.9, 0, 1.8], [3.9, 0.1, 1.8], [3.9, 0.1, 2.6]])} fill="#1E1C1A" />
            {/* tall unit with built-in oven */}
            <g {...pick("tall")}>
                <Cabinet b={B_TALL} it={c.tall} cols={2} rows={[0.36, 0.6]} grainDir="v" id="tall" />
                <polygon points={poly(ovenQ)} fill="#1B1B1C" />
                <polygon points={poly([onQuad(ovenQ, 0.08, 0.12), onQuad(ovenQ, 0.92, 0.12), onQuad(ovenQ, 0.92, 0.78), onQuad(ovenQ, 0.08, 0.78)])} fill="#2A2C2E" />
                <polygon points={poly([onQuad(ovenQ, 0.1, 0.5), onQuad(ovenQ, 0.5, 0.78), onQuad(ovenQ, 0.65, 0.78), onQuad(ovenQ, 0.25, 0.5)])} fill="#fff" opacity={0.07} />
                <line {...xy(onQuad(ovenQ, 0.1, 0.88), onQuad(ovenQ, 0.9, 0.88))} stroke="#9A9A9A" strokeWidth={1.5} />
            </g>
            {/* back run */}
            <g {...pick("base")}><Cabinet b={B_BASE} it={c.base} cols={6} rows={[0.62]} id="base" gola /></g>
            <polygon points={poly([[1.9, 0.921, 0.001], [4.7, 0.921, 0.001], [4.7, 1.5, 0.001], [1.9, 1.5, 0.001]])} fill="url(#ch-led)" pointerEvents="none" />
            <g {...pick("top")}><Slab b={B_TOP} it={c.top} id="top" /></g>
            {/* hob on the back top */}
            <polygon points={poly([[3.3, 0.922, 0.1], [4.05, 0.922, 0.1], [4.05, 0.922, 0.56], [3.3, 0.922, 0.56]])} fill="#141414" opacity={0.92} pointerEvents="none" />
            <g {...pick("upper")}><Cabinet b={B_UP} it={c.upper} cols={4} id="upper" /></g>
            {/* island */}
            <g {...pick("base")}><Cabinet b={B_ISL} it={c.base} cols={4} rows={[0.62]} id="isl" gola /></g>
            <g {...pick("top")}><Slab b={B_ITOP} it={c.top} id="itop" /></g>
            {/* tap + vase on the island */}
            <path d={(() => { const a = proj([2.75, 0.92, 1.85]), b = proj([2.75, 1.22, 1.85]), e = proj([2.75, 1.2, 2.02]); return `M${a[0]},${a[1]} L${b[0]},${b[1]} Q${b[0]},${b[1] - 8} ${e[0]},${e[1]}` })()} fill="none" stroke="#2A2A2A" strokeWidth={3.2} strokeLinecap="round" pointerEvents="none" />
            {(() => { const p = proj([3.55, 0.92, 2.3]), h = proj([3.55, 1.12, 2.3]); return <g pointerEvents="none"><ellipse cx={p[0]} cy={p[1] - 1} rx={10} ry={4} fill="#000" opacity={0.15} /><path d={`M${p[0] - 7},${p[1]} Q${p[0] - 11},${(p[1] + h[1]) / 2} ${p[0] - 4},${h[1]} L${p[0] + 4},${h[1]} Q${p[0] + 11},${(p[1] + h[1]) / 2} ${p[0] + 7},${p[1]} Z`} fill="#D9D4CB" /><path d={`M${p[0]},${h[1]} q-6,-22 -14,-30 M${p[0]},${h[1]} q4,-26 12,-34`} stroke="#6E7A5E" strokeWidth={1.4} fill="none" /></g> })()}
            {/* pendants */}
            {[2.15, 3.25].map((x) => {
                const top = proj([x, 2.75, 2.2]), lamp = proj([x, 1.78, 2.2])
                return (
                    <g key={x} pointerEvents="none">
                        <line x1={top[0]} y1={top[1]} x2={lamp[0]} y2={lamp[1]} stroke="#3A3A3A" strokeWidth={1} />
                        <circle cx={lamp[0]} cy={lamp[1] + 12} r={34} fill="url(#ch-glow)" opacity={0.6} />
                        <path d={`M${lamp[0] - 15},${lamp[1] + 13} Q${lamp[0]},${lamp[1] - 6} ${lamp[0] + 15},${lamp[1] + 13} Z`} fill="#2B2B2B" />
                        <ellipse cx={lamp[0]} cy={lamp[1] + 13} rx={15} ry={3} fill="#FFE7BA" />
                    </g>
                )
            })}
            {active && active !== "wall" && <Outline boxes={ROLE_BOX[active]} />}
            <rect width={MW} height={MH} fill="url(#ch-window)" pointerEvents="none" />
        </svg>
    )
}

/* ---------- photo kitchen: the Design Studio photograph re-materialised in WebGL ---------- */
/*KCGL*/
const PHOTO_URLS = [
    "https://framerusercontent.com/images/YUvfdQdYqevk9MQjlh9jJlFsa0M.jpg",
    "https://framerusercontent.com/images/PP1R6N7Q9mWnKjSXEQBDeuxjnU.png",
    "https://framerusercontent.com/images/7LCjNhnydOY0JIOJdtMvJCWTk.png",
]
const mixHex = (h: string, k: number) => {
    const [r, g, b] = hexToRgb(h)
    const m = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)))
    return "#" + [m(r), m(g), m(b)].map((v) => v.toString(16).padStart(2, "0")).join("")
}
function finishOf(it: Item): [number, string, string] {
    return it.wood ? [4, mixHex(it.hex, 0.03), mixHex(it.hex, it.lab[0] > 60 ? -0.14 : -0.24)] : [1, it.hex, it.hex]
}
function stoneOf(it: Item): Stone {
    if (/^s\d+\.\d+$/.test(it.id)) {
        const [g, i] = it.id.slice(1).split(".").map(Number)
        const s = STONE_GROUPS[g]?.items[i]
        if (s) return s
    }
    const L = it.lab[0]
    if (it.wood) return { name: it.name, type: 5, base: it.hex, vein: mixHex(it.hex, -0.35), accent: mixHex(it.hex, 0.12), amt: 1, scale: 1, polish: 0.05 }
    if (VEINY.test(it.name)) return { name: it.name, type: 0, base: it.hex, vein: L > 55 ? mixHex(it.hex, -0.5) : mixHex(it.hex, 0.55), accent: mixHex(it.hex, L > 55 ? -0.18 : 0.2), amt: 0.7, scale: 0.9, polish: 0.3 }
    return { name: it.name, type: 2, base: it.hex, vein: mixHex(it.hex, -0.1), accent: mixHex(it.hex, 0.08), amt: 0.5, scale: 1.2, polish: 0.1 }
}
// clickable regions in photo pixels
const REGIONS: { r: Role; pts: number[][] }[] = [
    { r: "upper", pts: [[432, 278], [1036, 317], [1036, 511], [432, 506]] },
    { r: "tall", pts: [[1092, 309], [1521, 252], [1521, 978], [1092, 901]] },
    { r: "top", pts: [[139, 690], [465, 668], [1016, 706], [1016, 1090], [690, 1139], [690, 742]] },
    { r: "base", pts: [[145, 703], [690, 743], [690, 1139], [145, 985]] },
    { r: "base", pts: [[1016, 690], [1090, 688], [1090, 900], [1016, 905]] },
]
function PhotoKitchen({ c, active, onPick, urls, onFail }: { c: Combo; active: Role | null; onPick: (r: Role) => void; urls: string[]; onFail: () => void }) {
    const cv = useRef<HTMLCanvasElement>(null)
    const ghost = useRef<HTMLCanvasElement>(null)
    const st = useRef<any>(null)
    const [ready, setReady] = useState(false)
    const [size, setSize] = useState(0)
    useEffect(() => {
        const el = cv.current
        if (!el) return
        const fit = () => {
            const dpr = Math.min(2, window.devicePixelRatio || 1)
            const tw = Math.min(IMG_W, Math.round(el.clientWidth * dpr))
            if (tw > 0 && el.width !== tw) { el.width = tw; el.height = Math.round((tw * IMG_H) / IMG_W); setSize(tw) }
        }
        const ro = new ResizeObserver(fit)
        ro.observe(el)
        fit()
        return () => ro.disconnect()
    }, [])
    useEffect(() => {
        const el = cv.current
        if (!el) return
        const gl = el.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext
        if (!gl) { onFail(); return }
        const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o }
        const pr = gl.createProgram()!
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS))
        gl.bindAttribLocation(pr, 0, "p"); gl.linkProgram(pr)
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { onFail(); return }
        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        let alive = true
        const load = (u: string) => new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = rej; im.src = u })
        Promise.all(urls.map(load)).then((ims) => {
            if (!alive) return
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
            ims.forEach((im, i) => {
                const t = gl.createTexture()
                gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t)
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
                if (i === 0) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR) }
                else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
            })
            gl.useProgram(pr)
            ;["uPhoto", "uMask", "uShade"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(pr, n), i))
            const M: [string, number[]][] = [["uHTop", H_TOP], ["uHFall", H_FALL], ["uHBack", H_BACK], ["uHFront", H_FRONT], ["uHUp", H_UP], ["uHTall", H_TALL]]
            M.forEach(([n, m]) => gl.uniformMatrix3fv(gl.getUniformLocation(pr, n), false, m))
            gl.uniform3fv(gl.getUniformLocation(pr, "uEnvTop"), ENV_TOP); gl.uniform3fv(gl.getUniformLocation(pr, "uEnvBot"), ENV_BOT)
            st.current = { gl, pr }
            setReady(true)
        }).catch(() => alive && onFail())
        return () => { alive = false }
    }, [urls.join("|")])
    useEffect(() => {
        const s = st.current, el = cv.current
        if (!s || !ready || !el) return
        // soft crossfade from the previous frame
        const g = ghost.current
        if (g && el.width) {
            g.width = el.width; g.height = el.height
            const x = g.getContext("2d")
            if (x) {
                x.drawImage(el, 0, 0)
                g.style.transition = "none"; g.style.opacity = "1"
                requestAnimationFrame(() => requestAnimationFrame(() => { g.style.transition = "opacity .6s cubic-bezier(.22,1,.36,1)"; g.style.opacity = "0" }))
            }
        }
        const { gl, pr } = s
        gl.viewport(0, 0, el.width, el.height)
        gl.useProgram(pr)
        const U = (n: string) => gl.getUniformLocation(pr, n)
        const set = (k: string, it: Item) => {
            const [m, a, b] = finishOf(it)
            gl.uniform1i(U(`u${k}Mat`), m); gl.uniform3fv(U(`u${k}A`), hexLin(a)); gl.uniform3fv(U(`u${k}B`), hexLin(b))
        }
        gl.uniform3fv(U("uKeep"), [0, 0, 0]); gl.uniform1f(U("uKeepUp"), 0)
        set("Door", c.base); set("Up", c.upper); set("Tall", c.tall)
        const sn = stoneOf(c.top)
        gl.uniform1i(U("uStoneType"), sn.type)
        gl.uniform3fv(U("uSB"), hexLin(sn.base)); gl.uniform3fv(U("uSV"), hexLin(sn.vein)); gl.uniform3fv(U("uSA"), hexLin(sn.accent))
        gl.uniform3fv(U("uSP"), [sn.amt, sn.scale, sn.polish])
        gl.uniform1f(U("uMix"), 1); gl.uniform4f(U("uView"), 0, 0, 1, 1); gl.uniform1f(U("uZoom"), 1)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }, [ready, c, size])
    return (
        <div style={{ position: "relative", width: "100%", aspectRatio: `${IMG_W} / ${IMG_H}`, background: "#E7E5E1" }}>
            <canvas ref={cv} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", opacity: ready ? 1 : 0, transition: "opacity .5s" }} />
            <canvas ref={ghost} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", opacity: 0, pointerEvents: "none" }} />
            <svg viewBox={`0 0 ${IMG_W} ${IMG_H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
                {REGIONS.map((g, i) => (
                    <polygon key={i} points={g.pts.map((p) => p.join(",")).join(" ")} onClick={() => onPick(g.r)} className="ch-reg"
                        fill={active === g.r ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0)"} stroke={active === g.r ? "#fff" : "none"} strokeWidth={4} strokeDasharray={active === g.r ? "14 10" : undefined}
                        style={{ cursor: "pointer", transition: "fill .2s" }} />
                ))}
            </svg>
            <style>{`.ch-reg:hover{fill:rgba(255,255,255,0.08)}`}</style>
            {!ready && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#888" }}>주방 사진을 불러오는 중…</div>}
        </div>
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
    const [glFail, setGlFail] = useState(false)
    const photoUrls = useMemo(() => [props.photo?.src || props.photo || PHOTO_URLS[0], props.mask?.src || props.mask || PHOTO_URLS[1], props.shade?.src || props.shade || PHOTO_URLS[2]], [props.photo, props.mask, props.shade])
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
    const md = useMemo(() => summary(combo), [combo])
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
          .filter((x, i, arr) => x.p.rel !== "same" || x.a === "top" || x.b === "top" || arr.findIndex((y) => y.p.rel === "same" && y.a !== "top" && y.b !== "top") === i)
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
    const lab11 = { fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase" as const, color: "#8A8A8A" }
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
                <div style={{ fontSize: 13, color: "#777", marginTop: 10 }}>{SCHEMES.find((s) => s.k === scheme)?.d}</div>
            </div>
        </div>
    )

    const stage = (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <div style={{ position: "relative", borderRadius: 4, overflow: "hidden", background: "#EEE" }}>
                {glFail
                    ? <Mockup c={combo} active={active} onPick={(r) => setActive((a) => (a === r ? null : r))} />
                    : <PhotoKitchen c={combo} active={active} urls={photoUrls} onFail={() => setGlFail(true)} onPick={(r) => setActive((a) => (a === r ? null : r))} />}
                {!glFail && (
                    <button onClick={() => setActive((a) => (a === "wall" ? null : "wall"))} style={{ position: "absolute", right: phone ? 10 : 16, bottom: phone ? 10 : 14, display: "flex", alignItems: "center", gap: 8, border: "none", cursor: "pointer", fontFamily: FONT, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderRadius: 999, padding: "5px 12px 5px 5px", fontSize: 12, color: "#333" }}>
                        <span style={{ width: 20, height: 20, borderRadius: 999, background: combo.wall.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)" }} />
                        추천 벽 · {combo.wall.name}
                    </button>
                )}
                <div style={{ position: "absolute", left: phone ? 10 : 16, top: phone ? 10 : 14, display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.86)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", borderRadius: 999, padding: phone ? "4px 12px 4px 4px" : "6px 16px 6px 6px" }}>
                    <Ring v={score} size={phone ? 40 : 52} />
                    <div>
                        <div style={{ fontSize: phone ? 12 : 13, fontWeight: 600 }}>{grade(score)}</div>
                        <div style={{ fontSize: 12, color: "#777" }}>조합 점수 / 100</div>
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
                            <span style={{ fontSize: 12, color: "#8A8A8A" }}>{r.t}{r.k === baseRole ? " · 기준" : ""}</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "#111", lineHeight: 1.3, minHeight: 34 }}>{it.name}</span>
                            <span style={{ fontSize: 12, color: "#999", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.kind === "wall" ? "추천 벽 컬러" : it.kind === "custom" ? it.sub : it.sub}</span>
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
                                        <span style={{ fontSize: 12, color: "#555" }}>{disp(s)}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
            {!active && <div style={{ fontSize: 13, color: "#999" }}>사진 속 가구나 아래 카드를 누르면 그 자리에 쓸 수 있는 다른 색을 비교할 수 있어요.</div>}
        </div>
    )

    const why = (
        <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1.1fr 1fr", gap: narrow ? 32 : 56, marginTop: narrow ? 40 : 56, paddingTop: narrow ? 32 : 44, borderTop: "1px solid rgba(0,0,0,0.1)" }}>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>디자이너 코멘트</div>
                <div style={{ fontSize: phone ? 20 : 24, fontWeight: 500, letterSpacing: "-0.02em", marginBottom: 10 }}>{md.title}</div>
                <p style={{ fontSize: phone ? 15 : 16, lineHeight: 1.75, margin: "0 0 24px", color: "#333", wordBreak: "keep-all" }}>{md.text}</p>
                <div style={{ display: "flex", flexDirection: "column" }}>
                    {pairs.map(({ a, b, p }) => (
                        <div key={a + b} style={{ display: "flex", gap: 14, padding: "16px 0", borderTop: "1px solid rgba(0,0,0,0.07)" }}>
                            <span style={{ display: "flex", flex: "0 0 auto", marginTop: 2 }}>
                                {dot(combo[a].hex, 26, combo[a].wood)}
                                <span style={{ marginLeft: -8 }}>{dot(combo[b].hex, 26, combo[b].wood)}</span>
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>{ROLE_T[a]} · {ROLE_T[b]}</span>
                                    <span style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: "#111" }}>{disp(p.score)}점</span>
                                </div>
                                <div style={{ height: 3, background: "rgba(0,0,0,0.07)", borderRadius: 2, margin: "8px 0 10px" }}>
                                    <div style={{ height: 3, width: `${disp(p.score)}%`, background: "#111", borderRadius: 2, transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
                                </div>
                                <div style={{ fontSize: 15, lineHeight: 1.7, color: "#444", wordBreak: "keep-all" }}>{note(a, b, combo[a], combo[b], p.rel)}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div>
                <div style={{ ...lab11, marginBottom: 14 }}>비슷한 실제 주방</div>
                <p style={{ fontSize: 14, lineHeight: 1.65, color: "#555", margin: "0 0 16px" }}>
                    이 조합과 색 구성이 가장 비슷한 STOSA 실제 주방입니다. 눌러서 모델을 자세히 볼 수 있어요.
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
                <button onClick={apply} style={{ marginTop: 20, width: "100%", height: 50, borderRadius: 999, border: "none", background: accent, color: "#fff", fontSize: 15, cursor: "pointer", fontFamily: FONT }}>
                    {applied ? "디자인 스튜디오에 적용했어요 ↑" : "이 조합을 디자인 스튜디오에 적용하기 ↑"}
                </button>
                <div style={{ fontSize: 13, color: "#999", marginTop: 8, lineHeight: 1.6 }}>스튜디오에서는 가장 가까운 도어 마감과 상판으로 바뀝니다. 실제 색은 조명과 소재에 따라 달라 보일 수 있으니 쇼룸에서 샘플로 확인하세요.</div>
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
                <p style={{ fontSize: 15, lineHeight: 1.7, color: "#555", margin: 0, maxWidth: 440 }}>
                    마음에 드는 색 하나를 고르면 하부장·상부장·키큰장·상판·벽에 어울리는 색을 실제 주방 사진 위에 맞춰 보여드립니다. STOSA 공식 마감 {OFFICIAL.length}종과 시공 사진 {N}장을 바탕으로 했습니다.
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
    photo: { type: ControlType.Image, title: "Photo" },
    mask: { type: ControlType.Image, title: "Mask" },
    shade: { type: ControlType.Image, title: "Shade" },
})
