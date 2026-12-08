import * as React from "react"
import { useEffect, useRef, useState } from "react"
import { motion, AnimatePresence, useMotionValue, useSpring } from "framer-motion"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

type Item = { image: any; title: string; meta: string }

function src(img: any): string {
    if (!img) return ""
    if (typeof img === "string") return img
    return img.src || ""
}

/**
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight auto
 */
export default function Lookbook(props) {
    const { items = [], imageHeight = 520, color = "#111111", muteColor = "#6E6E6E" } = props
    const height = Number(imageHeight) || 520
    const onCanvas = RenderTarget.current() === RenderTarget.canvas
    const track = useRef<HTMLDivElement>(null)
    const wrap = useRef<HTMLDivElement>(null)
    const [w, setW] = useState(1200)
    const [progress, setProgress] = useState(0)
    const [hover, setHover] = useState(false)
    const [light, setLight] = useState<number | null>(null)
    const drag = useRef<{ x: number; s: number; moved: boolean } | null>(null)
    const cx = useMotionValue(-100)
    const cy = useMotionValue(-100)
    const scx = useSpring(cx, { stiffness: 500, damping: 40 })
    const scy = useSpring(cy, { stiffness: 500, damping: 40 })
    const narrow = w < 700
    // align the first card with the site content grid (1280 max, 64/40 side padding)
    const side = narrow ? 20 : w >= 1200 ? Math.max(64, Math.round((w - 1280) / 2)) : 40
    const h = narrow ? Math.round(height * 0.66) : height

    useEffect(() => {
        const el = wrap.current
        if (!el) return
        const ro = new ResizeObserver(() => setW(el.clientWidth))
        ro.observe(el)
        setW(el.clientWidth)
        return () => ro.disconnect()
    }, [])

    useEffect(() => {
        if (light === null) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setLight(null)
            if (e.key === "ArrowRight") setLight((l) => (l! + 1) % items.length)
            if (e.key === "ArrowLeft") setLight((l) => (l! - 1 + items.length) % items.length)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [light, items.length])

    const onScroll = () => {
        const t = track.current
        if (!t) return
        const max = t.scrollWidth - t.clientWidth
        setProgress(max > 0 ? t.scrollLeft / max : 0)
    }

    const scrollBy = (d: number) => {
        const t = track.current
        if (t) t.scrollBy({ left: d * t.clientWidth * 0.7, behavior: "smooth" })
    }

    // width rhythm: wide / tall / regular
    const widthFor = (i: number) => {
        const k = i % 3
        const r = k === 0 ? 1.45 : k === 1 ? 0.78 : 1.05
        return Math.round(h * r)
    }

    return (
        <div ref={wrap} style={{ width: "100%", position: "relative", color, fontFamily: "Pretendard, Inter, sans-serif" }}>
            <div
                ref={track}
                onScroll={onScroll}
                onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
                onPointerLeave={() => {
                    setHover(false)
                    drag.current = null
                }}
                onPointerMove={(e) => {
                    const r = wrap.current!.getBoundingClientRect()
                    cx.set(e.clientX - r.left)
                    cy.set(e.clientY - r.top)
                    if (drag.current && e.pointerType === "mouse") {
                        const dx = e.clientX - drag.current.x
                        if (Math.abs(dx) > 4) drag.current.moved = true
                        track.current!.scrollLeft = drag.current.s - dx
                    }
                }}
                onPointerDown={(e) => {
                    if (e.pointerType !== "mouse") return
                    drag.current = { x: e.clientX, s: track.current!.scrollLeft, moved: false }
                }}
                onPointerUp={() => {
                    setTimeout(() => (drag.current = null), 0)
                }}
                style={{
                    display: "flex",
                    gap: narrow ? 12 : 20,
                    overflowX: "auto",
                    scrollSnapType: hover ? "none" : "x mandatory",
                    scrollPaddingLeft: side,
                    scrollbarWidth: "none",
                    padding: `0 ${side}px`,
                    cursor: hover ? "none" : "auto",
                    WebkitOverflowScrolling: "touch",
                }}
            >
                {items.map((it: Item, i: number) => (
                    <motion.figure
                        key={i}
                        initial={onCanvas ? false : { opacity: 0, y: 30 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.2 }}
                        transition={{ duration: 0.8, delay: Math.min(i, 5) * 0.06, ease: [0.22, 1, 0.36, 1] }}
                        onClick={() => {
                            if (drag.current && drag.current.moved) return
                            setLight(i)
                        }}
                        style={{ margin: 0, flex: "0 0 auto", width: narrow ? Math.round(w * 0.78) : widthFor(i), scrollSnapAlign: "start" }}
                    >
                        <div style={{ height: h, borderRadius: 14, overflow: "hidden", background: "#e9e9e7" }}>
                            <motion.img
                                src={src(it.image)}
                                alt={it.title}
                                draggable={false}
                                whileHover={{ scale: 1.05 }}
                                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                            />
                        </div>
                        <figcaption style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 12, fontSize: 14 }}>
                            <span style={{ fontWeight: 600 }}>{it.title}</span>
                            <span style={{ color: muteColor }}>{it.meta}</span>
                        </figcaption>
                    </motion.figure>
                ))}
                <div style={{ flex: "0 0 1px" }} />
            </div>

            {/* custom cursor */}
            <AnimatePresence>
                {hover && !narrow && (
                    <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        style={{ position: "absolute", left: 0, top: 0, x: scx, y: scy, marginLeft: -44, marginTop: -44, width: 88, height: 88, borderRadius: 44, background: "#111", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, letterSpacing: "0.1em", pointerEvents: "none", zIndex: 5 }}
                    >
                        DRAG · VIEW
                    </motion.div>
                )}
            </AnimatePresence>

            {/* controls */}
            <div style={{ display: "flex", alignItems: "center", gap: 20, padding: narrow ? "24px 20px 0" : `32px ${side}px 0` }}>
                <div style={{ flex: 1, height: 2, background: "rgba(17,17,17,0.12)", position: "relative" }}>
                    <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.max(8, progress * 100) + "%", background: color, transition: "width .15s linear" }} />
                </div>
                <div style={{ fontSize: 13, color: muteColor, minWidth: 64, textAlign: "right" }}>
                    {String(Math.min(items.length, Math.round(progress * (items.length - 1)) + 1)).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
                </div>
                {!narrow &&
                    [-1, 1].map((d) => (
                        <button
                            key={d}
                            aria-label={d < 0 ? "이전" : "다음"}
                            onClick={() => scrollBy(d)}
                            style={{ width: 44, height: 44, borderRadius: 22, border: "1px solid rgba(17,17,17,0.2)", background: "transparent", color, fontSize: 16, cursor: "pointer" }}
                        >
                            {d < 0 ? "←" : "→"}
                        </button>
                    ))}
            </div>

            {/* lightbox */}
            <AnimatePresence>
                {light !== null && items[light] && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setLight(null)}
                        style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(10,10,10,0.94)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: narrow ? 16 : 48, color: "#fff" }}
                    >
                        <AnimatePresence mode="wait">
                            <motion.img
                                key={light}
                                src={src(items[light].image)}
                                alt={items[light].title}
                                initial={{ opacity: 0, scale: 0.97 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.35 }}
                                onClick={(e) => e.stopPropagation()}
                                style={{ maxWidth: "100%", maxHeight: "80vh", objectFit: "contain", borderRadius: 8 }}
                            />
                        </AnimatePresence>
                        <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 20, fontSize: 14 }}>
                            <button onClick={() => setLight((light - 1 + items.length) % items.length)} style={lbBtn}>←</button>
                            <span>
                                <b style={{ fontWeight: 600 }}>{items[light].title}</b>
                                <span style={{ opacity: 0.6, marginLeft: 10 }}>{items[light].meta}</span>
                            </span>
                            <button onClick={() => setLight((light + 1) % items.length)} style={lbBtn}>→</button>
                        </div>
                        <button aria-label="닫기" onClick={() => setLight(null)} style={{ ...lbBtn, position: "absolute", top: 20, right: 20 }}>✕</button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

const lbBtn: React.CSSProperties = { width: 44, height: 44, borderRadius: 22, border: "1px solid rgba(255,255,255,0.4)", background: "transparent", color: "#fff", fontSize: 16, cursor: "pointer" }

addPropertyControls(Lookbook, {
    items: {
        type: ControlType.Array,
        control: {
            type: ControlType.Object,
            controls: {
                image: { type: ControlType.ResponsiveImage },
                title: { type: ControlType.String },
                meta: { type: ControlType.String },
            },
        },
    },
    imageHeight: { type: ControlType.Number, title: "Image Height", defaultValue: 520, min: 240, max: 900 },
    color: { type: ControlType.Color, defaultValue: "#111111" },
    muteColor: { type: ControlType.Color, defaultValue: "#6E6E6E" },
})
