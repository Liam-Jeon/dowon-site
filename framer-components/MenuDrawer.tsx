import * as React from "react"
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/*
 * Site menu. A quiet "Menu" trigger (with a few inline links on wide screens)
 * opens a full-screen editorial overlay: STOSA mark on top, numbered
 * primary sections on the left, an image that follows the hovered section
 * on the right, and the model index underneath. Rendered in a portal.
 */

const FONT = `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif`
const ease = [0.22, 1, 0.36, 1] as any
const IMG = (n: string) => `https://framerusercontent.com/images/${n}`

const LOGO = `<svg viewBox="38.4 26 221.7 221.7" xmlns="http://www.w3.org/2000/svg" aria-label="STOSA"><path fill="#0F4379" d="M260.1,26H38.4v221.7h221.7V26"/><g fill="#fff"><polygon points="88,122.6 100.8,122.6 100.8,160 111.6,160 111.6,122.7 124.3,122.7 124.3,113.7 88,113.7"/><path d="M126.6,136.9c0,17.2,10.1,26.2,24.9,23.9c10.2-1.5,16.8-9.8,16.8-23.9c0-17.2-10.1-26.2-24.8-23.9C133.2,114.6,126.6,122.8,126.6,136.9 M138.8,136.9c0-1.1,0.1-2.1,0.1-3.2c0.5-8.2,2.8-11.5,6.7-12.4c5.6-1.4,9.7,2.5,10.3,12.3c0.1,2.2,0.1,4.4,0,6.6c-0.5,9-3.6,12.6-8.5,12.6s-7.9-3.6-8.5-12.7C138.9,139,138.8,137.9,138.8,136.9"/><path d="M209.8,160h11l3-9.9h13.7l3,9.9H252l-14.7-46.3h-12.7L209.8,160z M226.1,141.9l3.1-11.8c0.7-2.6,1.1-4.4,1.3-6.6c0.1-0.9,0.2-1.7,0.3-2.6c0.2,3.1,0.6,5.9,1.5,9.2l3.2,11.8H226.1z"/><path d="M171.3,148.9c2.3,7.3,9.1,12.1,18.4,12.1c9.5,0,16.2-5.1,17.8-12c1.7-7.3-1.4-12.5-10-15.9c-0.4-0.2-0.9-0.4-1.4-0.5l-1.9-0.7l-1.2-0.4l-2.6-1l-1.7-0.6l-0.7-0.3c-0.6-0.3-1.2-0.6-1.8-1c-2.3-1.5-2.4-4.6,0-6.4c1.6-1.3,4.2-1.7,6.5-0.8c2.1,0.8,3.7,2.4,4.7,4.8c0.1,0.4,0.3,0.9,0.4,1.4l9.1-3.5c-1.7-7.5-8.8-12.3-18.9-11.3c-7.1,0.8-12.3,5.3-13.8,11.1c-1.8,7.5,1.2,12.3,10.3,15.9c0.4,0.1,0.8,0.3,1.2,0.4l1.4,0.5l1.7,0.5l2.6,0.8c2.3,0.7,3,1.1,3.9,1.8c2.3,1.9,1.9,5.7-1,7.2c-1.6,0.8-4.1,1.1-6.3,0.6c-2.4-0.6-4.5-2.3-5.9-4.9c-0.3-0.5-0.5-1.1-0.6-1.7L171.3,148.9z"/><path d="M48.4,148.9c2.3,7.3,9.1,12.1,18.4,12.1c9.5,0,16.2-5.1,17.8-12c1.7-7.3-1.4-12.5-10-15.9c-0.5-0.2-0.9-0.4-1.4-0.5l-1.9-0.7l-1.2-0.4l-2.6-1l-1.7-0.6l-0.7-0.3c-0.6-0.3-1.2-0.6-1.8-1c-2.3-1.5-2.4-4.6,0-6.4c1.6-1.3,4.2-1.7,6.5-0.8c2.1,0.8,3.7,2.4,4.7,4.8c0.1,0.4,0.3,0.9,0.4,1.4l9.1-3.5c-1.7-7.5-8.8-12.3-18.9-11.3c-7.1,0.8-12.3,5.3-13.8,11.1c-1.8,7.5,1.2,12.3,10.3,15.9c0.4,0.1,0.8,0.3,1.2,0.4l1.4,0.5l1.7,0.5l2.6,0.8c2.3,0.7,3,1.1,3.9,1.8c2.3,1.9,1.9,5.7-1,7.2c-1.6,0.8-4.1,1.1-6.3,0.6c-2.4-0.6-4.5-2.3-5.9-4.9c-0.3-0.5-0.5-1.1-0.6-1.7L48.4,148.9z"/><path d="M87.6,187.9c-0.8,2.3-3.1,4.1-5.9,4.1c-3.8,0-6.6-3-6.6-6.5c0-3.4,2.7-6.5,6.5-6.5c3.4,0,5.4,2.4,6,4.1h-2.1c-0.4-0.8-1.7-2.3-3.9-2.4c-2.7,0-4.5,2.2-4.5,4.7c0,2.6,1.9,4.8,4.5,4.8c2.4,0,3.6-1.8,3.9-2.3L87.6,187.9L87.6,187.9z"/><path d="M108.4,179.1v7.8c0,0.8,0,1.5,0.5,2.2c0.4,0.6,1.1,1,1.9,1c0.9,0,1.6-0.4,1.9-1c0.5-0.7,0.5-1.4,0.5-2.2v-7.8h2v7.8c0,1.7-0.3,2.9-1.4,3.8c-0.7,0.7-1.7,1.1-3,1.1c-0.9,0-2.2-0.3-3-1.1c-1.2-1.1-1.4-2.3-1.4-3.9V179L108.4,179.1L108.4,179.1z"/><path d="M146.4,187.9c-0.8,2.3-3.1,4.1-5.9,4.1c-3.8,0-6.6-3-6.6-6.5c0-3.4,2.7-6.5,6.5-6.5c3.4,0,5.4,2.4,6,4.1h-2.1c-0.4-0.8-1.7-2.3-3.9-2.4c-2.7,0-4.5,2.2-4.5,4.7c0,2.6,1.9,4.8,4.5,4.8c2.4,0,3.6-1.8,3.9-2.3L146.4,187.9L146.4,187.9z"/><rect x="165.1" y="179.1" width="2" height="12.5"/><polygon points="194.9,188.7 194.8,179.1 196.8,179.1 196.8,191.7 194.9,191.7 188.4,182.1 188.4,191.7 186.5,191.7 186.5,179.1 188.4,179.1"/><polygon points="216.1,179.1 223.2,179.1 223.2,180.9 218.1,180.9 218.1,184.5 223.1,184.5 223.1,186.2 218.1,186.2 218.1,189.9 223.2,189.9 223.2,191.7 216.1,191.7"/></g></svg>`

const PRIMARY = [
    { t: "컬렉션", e: "Collection", h: "/collection", img: IMG("9ZtbMMRf28OKJck495j2B4OUFQ.jpg") },
    { t: "디자인 스튜디오", e: "Design Studio", h: "/configurator", img: IMG("YUvfdQdYqevk9MQjlh9jJlFsa0M.jpg") },
    { t: "인사이트", e: "Insights", h: "/insights", img: IMG("vV2yM9S4rukqe9ODZLGoTGVBzuU.jpg") },
    { t: "브랜드", e: "Heritage", h: "/about", img: IMG("GdBtGIr3YpVL7ZhJj05O9MvK7zM.jpg") },
    { t: "뉴스", e: "News", h: "/news", img: IMG("5aTSWQqRrdeGV6WCfCrXfawU.jpg") },
    { t: "쇼룸", e: "Showroom", h: "/#showroom", img: IMG("zAL1qL08rIudmGSiniAnV7HQTE.jpg") },
]

const MODELS = [
    ["Aliant", "aliant"], ["Natural", "natural"], ["Color Trend", "color-trend"], ["Metropolis", "metropolis"], ["Infinity", "infinity"],
    ["Karma", "karma"], ["Beverly", "beverly"], ["Bolgheri", "bolgheri"], ["Dolce Vita", "dolce-vita"], ["Palio", "palio"],
]

const INLINE = [
    { t: "컬렉션", h: "/collection" },
    { t: "디자인 스튜디오", h: "/configurator" },
    { t: "인사이트", h: "/insights" },
    { t: "쇼룸", h: "/#showroom" },
]

function useFont() {
    useEffect(() => {
        if (typeof document === "undefined" || document.getElementById("pretendard-css")) return
        const l = document.createElement("link")
        l.id = "pretendard-css"
        l.rel = "stylesheet"
        l.href = "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        document.head.appendChild(l)
    }, [])
}

function Burger({ color }) {
    return (
        <span style={{ display: "flex", flexDirection: "column", gap: 7, width: 26 }}>
            <span style={{ height: 1.5, background: color, width: 26 }} />
            <span style={{ height: 1.5, background: color, width: 26 }} />
        </span>
    )
}


/*
 * Navigation landing: new pages start at the very top; links with a #section
 * land on that section, re-aligned a few times while images load so the view
 * does not drift. Stops as soon as the visitor scrolls on their own.
 */
function installNavLanding() {
    const w = window as any
    if (w.__stosaNav) return
    w.__stosaNav = true
    let timers: any[] = []
    let userMoved = false
    const stopOnUser = () => (userMoved = true)
    window.addEventListener("wheel", stopOnUser, { passive: true })
    window.addEventListener("touchstart", stopOnUser, { passive: true })
    window.addEventListener("keydown", (e) => { if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"].includes(e.key)) userMoved = true })
    const land = (initial: boolean) => {
        timers.forEach(clearTimeout)
        timers = []
        userMoved = false
        const hash = decodeURIComponent(location.hash.slice(1))
        const go = () => {
            if (userMoved) return
            if (hash) {
                const el = document.getElementById(hash)
                if (el) {
                    const top = el.getBoundingClientRect().top + window.scrollY - 64
                    if (Math.abs(window.scrollY - top) > 2) window.scrollTo({ top, behavior: "auto" })
                }
            } else if (!initial) {
                window.scrollTo({ top: 0, behavior: "auto" })
            }
        }
        const steps = hash ? [0, 120, 400, 900, 1600] : initial ? [] : [0, 60, 250]
        steps.forEach((t) => timers.push(setTimeout(go, t)))
    }
    const push = history.pushState
    history.pushState = function (...args: any[]) {
        const before = location.pathname
        const r = push.apply(this, args as any)
        if (location.pathname !== before || location.hash) land(false)
        return r
    }
    window.addEventListener("hashchange", () => land(false))
    land(true)
}

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight fixed
 */
export default function MenuDrawer(props) {
    const { color = "#111111", showInline = true } = props
    const [open, setOpen] = useState(false)
    const [hover, setHover] = useState(0)
    const [mounted, setMounted] = useState(false)
    const [vw, setVw] = useState(1200)
    const onCanvas = RenderTarget.current() === RenderTarget.canvas
    useFont()

    useEffect(() => {
        if (!onCanvas) installNavLanding()
        setMounted(true)
        const r = () => setVw(window.innerWidth)
        r()
        window.addEventListener("resize", r)
        return () => window.removeEventListener("resize", r)
    }, [])
    useEffect(() => {
        if (!mounted) return
        document.documentElement.style.overflow = open ? "hidden" : ""
        const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
        window.addEventListener("keydown", k)
        return () => { window.removeEventListener("keydown", k); document.documentElement.style.overflow = "" }
    }, [open, mounted])

    const narrow = vw < 900
    const close = () => setOpen(false)

    const trigger = (
        <div style={{ display: "flex", alignItems: "center", gap: 34, height: "100%", width: "100%", fontFamily: FONT }}>
            <button
                aria-label="메뉴 열기"
                onClick={() => setOpen(true)}
                style={{ display: "flex", alignItems: "center", gap: 12, background: "none", border: "none", padding: 0, cursor: "pointer", color, height: 40, fontFamily: FONT }}
            >
                <Burger color={color} />
                <span className="md-label" style={{ fontSize: 15, fontWeight: 500, letterSpacing: "0.02em" }}>Menu</span>
            </button>
            <style>{`.md-inline{display:none;opacity:.86;transition:opacity .2s}.md-inline:hover{opacity:1}@media (min-width:1180px){.md-inline{display:inline}}@media (max-width:899px){.md-label{display:none}}`}</style>
            {showInline &&
                INLINE.map((l) => (
                    <a key={l.h} href={l.h} className="md-inline" style={{ fontSize: 15, fontWeight: 500, color, textDecoration: "none", letterSpacing: "-0.01em" }}>
                        {l.t}
                    </a>
                ))}
        </div>
    )

    const pad = narrow ? 20 : 40
    const drawer = (
        <AnimatePresence>
            {open && (
                <motion.div
                    key="drawer"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.3 } }}
                    transition={{ duration: 0.35, ease }}
                    style={{ position: "fixed", inset: 0, zIndex: 9999, background: "#FFFFFF", color: "#111", overflowY: "auto", fontFamily: FONT, WebkitFontSmoothing: "antialiased" }}
                >
                    {/* top bar mirrors the site header */}
                    <div style={{ position: "sticky", top: 0, zIndex: 2, height: 64, display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", padding: `0 ${pad}px`, background: "#fff", borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                        <button aria-label="메뉴 닫기" onClick={close} style={{ justifySelf: "start", display: "flex", alignItems: "center", gap: 12, background: "none", border: "none", cursor: "pointer", padding: 0, color: "#111", fontFamily: FONT }}>
                            <span style={{ position: "relative", width: 22, height: 22, display: "block" }}>
                                <span style={{ position: "absolute", top: 11, left: 0, width: 22, height: 1, background: "#111", transform: "rotate(45deg)" }} />
                                <span style={{ position: "absolute", top: 11, left: 0, width: 22, height: 1, background: "#111", transform: "rotate(-45deg)" }} />
                            </span>
                            {!narrow && <span style={{ fontSize: 13 }}>Close</span>}
                        </button>
                        <a href="/" onClick={close} aria-label="STOSA 홈" style={{ display: "block", width: 34, height: 34 }} dangerouslySetInnerHTML={{ __html: LOGO }} />
                        <a href="/#consult" onClick={close} style={{ justifySelf: "end", fontSize: 13, color: "#111", textDecoration: "none" }}>상담 예약</a>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0,1.1fr) minmax(0,1fr)", gap: narrow ? 0 : 64, padding: narrow ? `32px ${pad}px 48px` : `64px ${pad}px 56px`, minHeight: "calc(100vh - 64px)", boxSizing: "border-box" }}>
                        <div style={{ display: "flex", flexDirection: "column" }}>
                            <nav onMouseLeave={() => setHover(0)} style={{ display: "flex", flexDirection: "column", borderTop: "1px solid rgba(0,0,0,0.08)" }}>
                                {PRIMARY.map((l, i) => (
                                    <motion.a
                                        key={l.h}
                                        href={l.h}
                                        onClick={close}
                                        onMouseEnter={() => setHover(i)}
                                        initial={{ opacity: 0, y: 16 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.06 + i * 0.045, duration: 0.6, ease }}
                                        style={{
                                            display: "grid", gridTemplateColumns: "40px 1fr auto", alignItems: "baseline",
                                            padding: narrow ? "18px 0" : "22px 0", borderBottom: "1px solid rgba(0,0,0,0.08)",
                                            textDecoration: "none", color: "#111",
                                            opacity: !narrow && hover !== i ? 0.38 : 1, transition: "opacity .35s ease",
                                        }}
                                    >
                                        <span style={{ fontSize: 11, color: "#9A9A9A", fontVariantNumeric: "tabular-nums" }}>{String(i + 1).padStart(2, "0")}</span>
                                        <span style={{ fontSize: narrow ? 24 : 34, fontWeight: 400, letterSpacing: "-0.035em", lineHeight: 1.2 }}>{l.t}</span>
                                        <span style={{ fontSize: 12, color: "#8A8A8A", letterSpacing: "0.02em" }}>{l.e}</span>
                                    </motion.a>
                                ))}
                            </nav>

                            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4, duration: 0.7 }} style={{ marginTop: narrow ? 40 : "auto", paddingTop: 48 }}>
                                <div style={{ fontSize: 11, letterSpacing: "0.14em", color: "#9A9A9A", marginBottom: 16 }}>MODELS</div>
                                <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr 1fr" : "repeat(5, auto)", justifyContent: "start", gap: narrow ? "12px 16px" : "12px 36px" }}>
                                    {MODELS.map(([t, s]) => (
                                        <a key={s} href={`/collection/${s}`} onClick={close} style={{ fontSize: 14, color: "#111", textDecoration: "none", letterSpacing: "-0.01em" }}>{t}</a>
                                    ))}
                                </div>
                                <div style={{ marginTop: 40, display: "flex", flexWrap: "wrap", gap: 24, fontSize: 12, color: "#8A8A8A" }}>
                                    <a href="/#showroom" onClick={close} style={{ color: "#8A8A8A", textDecoration: "none" }}>쇼룸 안내</a>
                                    <a href="https://www.instagram.com/stosakorea_official/" target="_blank" rel="noreferrer" style={{ color: "#8A8A8A", textDecoration: "none" }}>Instagram</a>
                                    <a href="https://www.youtube.com/user/StosaOfficialTube" target="_blank" rel="noreferrer" style={{ color: "#8A8A8A", textDecoration: "none" }}>YouTube</a>
                                    <a href="https://www.stosacucine.com/en/" target="_blank" rel="noreferrer" style={{ color: "#8A8A8A", textDecoration: "none" }}>Stosa Cucine Italy</a>
                                </div>
                            </motion.div>
                        </div>

                        {!narrow && (
                            <motion.div
                                initial={{ opacity: 0, y: 24 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.1, duration: 0.9, ease }}
                                style={{ position: "relative", minHeight: 420, height: "100%", overflow: "hidden", background: "#EEECE8" }}
                            >
                                <AnimatePresence initial={false}>
                                    <motion.img
                                        key={hover}
                                        src={PRIMARY[hover].img}
                                        alt=""
                                        initial={{ opacity: 0, scale: 1.04 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.8, ease }}
                                        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                                    />
                                </AnimatePresence>
                                <div style={{ position: "absolute", left: 28, bottom: 24, color: "#fff", fontSize: 12, letterSpacing: "0.02em", textShadow: "0 1px 8px rgba(0,0,0,0.3)" }}>
                                    {PRIMARY[hover].e}
                                </div>
                            </motion.div>
                        )}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )

    return (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center" }}>
            {trigger}
            {mounted && !onCanvas && createPortal(drawer, document.body)}
        </div>
    )
}

addPropertyControls(MenuDrawer, {
    color: { type: ControlType.Color, title: "Color", defaultValue: "#111111" },
    showInline: { type: ControlType.Boolean, title: "Inline Links", defaultValue: true },
})
