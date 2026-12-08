import * as React from "react"
import { useEffect, useRef, useState, useCallback } from "react"
import { motion, AnimatePresence, useScroll, useTransform, useMotionValue, useSpring } from "framer-motion"
import { addPropertyControls, ControlType } from "framer"

type Spot = { x: number; y: number; label: string; text: string }
type Slide = { image: any; model: string; title: string; text: string; spots: string }

function src(img: any): string {
    if (!img) return ""
    if (typeof img === "string") return img
    return img.src || ""
}

function parseSpots(s: string): Spot[] {
    if (!s) return []
    return s
        .split("|")
        .map((p) => p.split(";"))
        .filter((a) => a.length >= 4)
        .map((a) => ({ x: parseFloat(a[0]), y: parseFloat(a[1]), label: a[2], text: a[3] }))
}

/**
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 */
export default function HeroCinema(props) {
    const { slides = [], interval = 7, accent = "#FFFFFF", primaryLabel, primaryLink, secondaryLabel, secondaryLink, eyebrow } = props
    const root = useRef<HTMLDivElement>(null)
    const [index, setIndex] = useState(0)
    const [prev, setPrev] = useState(-1)
    const [paused, setPaused] = useState(false)
    const [openSpot, setOpenSpot] = useState<number | null>(null)
    const [size, setSize] = useState({ w: 1200, h: 800 })
    const [natural, setNatural] = useState<Record<number, { w: number; h: number }>>({})
    const [progressKey, setProgressKey] = useState(0)
    const narrow = size.w < 700
    const count = slides.length || 1

    useEffect(() => {
        const el = root.current
        if (!el) return
        const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
        ro.observe(el)
        setSize({ w: el.clientWidth, h: el.clientHeight })
        return () => ro.disconnect()
    }, [])

    const go = useCallback(
        (i: number) => {
            setOpenSpot(null)
            setIndex((cur) => {
                const nx = ((i % count) + count) % count
                if (nx !== cur) setPrev(cur)
                return nx
            })
            setProgressKey((k) => k + 1)
        },
        [count]
    )

    useEffect(() => {
        if (paused || openSpot !== null || count < 2) return
        const t = setTimeout(() => go(index + 1), interval * 1000)
        return () => clearTimeout(t)
    }, [index, paused, openSpot, interval, count, go, progressKey])

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "ArrowRight") go(index + 1)
            if (e.key === "ArrowLeft") go(index - 1)
            if (e.key === "Escape") setOpenSpot(null)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [index, go])

    // pointer parallax
    const mx = useMotionValue(0)
    const my = useMotionValue(0)
    const sx = useSpring(mx, { stiffness: 60, damping: 20 })
    const sy = useSpring(my, { stiffness: 60, damping: 20 })
    const imgX = useTransform(sx, (v) => v * -18)
    const imgY = useTransform(sy, (v) => v * -12)
    const txtX = useTransform(sx, (v) => v * 8)
    const onMove = (e: React.PointerEvent) => {
        if (narrow || e.pointerType !== "mouse") return
        const r = root.current!.getBoundingClientRect()
        mx.set((e.clientX - r.left) / r.width - 0.5)
        my.set((e.clientY - r.top) / r.height - 0.5)
    }

    // scroll: sink + darken as the user leaves the hero
    const { scrollYProgress } = useScroll({ target: root, offset: ["start start", "end start"] })
    const sink = useTransform(scrollYProgress, [0, 1], [1, 1.12])
    const dim = useTransform(scrollYProgress, [0, 1], [0, 0.55])
    const lift = useTransform(scrollYProgress, [0, 1], [0, -80])

    // swipe
    const touch = useRef<number | null>(null)

    const slide: Slide = slides[index] || ({} as Slide)
    const spots: Spot[] = [] // hotspots removed for a calmer, editorial hero
    const nat = natural[index]

    // map image-space (0..1) to container px under object-fit: cover (+1.06 overscan for parallax)
    const OVER = 1.06
    const mapPt = (x: number, y: number) => {
        const W = size.w * OVER
        const H = size.h * OVER
        const ar = nat ? nat.w / nat.h : 1.5
        let dw = W, dh = W / ar
        if (dh < H) {
            dh = H
            dw = H * ar
        }
        const ox = (size.w - dw) / 2
        const oy = (size.h - dh) / 2
        return { left: ox + x * dw, top: oy + y * dh }
    }

    const pad = narrow ? 20 : size.w >= 1200 ? Math.max(64, Math.round((size.w - 1280) / 2)) : 40
    const titleSize = narrow ? 28 : size.w < 1200 ? 40 : Math.round(Math.min(64, Math.max(46, size.w * 0.034)))
    const leadSize = narrow ? 15 : size.w < 1200 ? 16 : Math.round(Math.min(19, Math.max(17, size.w * 0.0118)))
    const imgSrc = src(slide.image)

    return (
        <div
            ref={root}
            onPointerMove={onMove}
            onMouseLeave={() => {
                mx.set(0)
                my.set(0)
            }}
            onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
                if (touch.current === null) return
                const dx = e.changedTouches[0].clientX - touch.current
                if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1))
                touch.current = null
            }}
            style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: "#0d0d0d", color: "#fff", fontFamily: "Pretendard, Inter, sans-serif", userSelect: "none" }}
        >
            {/* image layer */}
            <motion.div style={{ position: "absolute", inset: 0, scale: sink }}>
                {/* stacked crossfade: the incoming slide fades in above the outgoing one, so there is never a dip to black */}
                {slides.map((sl: Slide, i: number) => {
                    const on = i === index
                    const was = i === prev
                    return (
                        <motion.div
                            key={i}
                            initial={false}
                            animate={{ opacity: on || was ? 1 : 0 }}
                            transition={on ? { duration: 1.8, ease: [0.45, 0, 0.2, 1] } : { duration: 0, delay: was ? 1.9 : 0 }}
                            style={{ position: "absolute", inset: 0, zIndex: on ? 2 : was ? 1 : 0, willChange: "opacity" }}
                        >
                            <motion.div style={{ position: "absolute", inset: 0, x: imgX, y: imgY }}>
                                <motion.img
                                    src={src(sl.image)}
                                    alt={sl.title}
                                    draggable={false}
                                    decoding="async"
                                    loading={i === 0 ? "eager" : "lazy"}
                                    onLoad={(e) => {
                                        const im = e.currentTarget
                                        setNatural((n) => ({ ...n, [i]: { w: im.naturalWidth, h: im.naturalHeight } }))
                                    }}
                                    initial={false}
                                    animate={{ scale: on ? OVER : OVER * 1.07 }}
                                    transition={on ? { duration: interval + 2.5, ease: [0.25, 0.1, 0.25, 1] } : { duration: 0, delay: was ? 1.9 : 0 }}
                                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", willChange: "transform" }}
                                />
                            </motion.div>
                        </motion.div>
                    )
                })}
            </motion.div>

            {/* legibility gradients */}
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.72) 100%)", pointerEvents: "none" }} />
            <motion.div style={{ position: "absolute", inset: 0, background: "#000", opacity: dim, pointerEvents: "none" }} />

            {/* hotspots */}
            {spots.length > 0
                ? spots.map((s, i) => {
                      const p = mapPt(s.x, s.y)
                      const open = openSpot === i
                      return (
                          <motion.div key={index + "-" + i} style={{ position: "absolute", left: p.left, top: p.top, x: imgX, y: imgY, zIndex: open ? 6 : 4 }}>
                              <motion.button
                                  aria-label={s.label}
                                  onClick={(e) => {
                                      e.stopPropagation()
                                      setOpenSpot(open ? null : i)
                                  }}
                                  initial={{ scale: 0, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  transition={{ delay: 1 + i * 0.15, type: "spring", stiffness: 300, damping: 18 }}
                                  style={{ position: "absolute", left: -18, top: -18, width: 36, height: 36, borderRadius: 18, border: "1px solid rgba(255,255,255,0.9)", background: open ? "#fff" : "rgba(255,255,255,0.18)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", cursor: "pointer", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
                              >
                                  <motion.span animate={{ rotate: open ? 45 : 0 }} style={{ fontSize: 18, lineHeight: "18px", color: open ? "#111" : "#fff", fontWeight: 300 }}>
                                      +
                                  </motion.span>
                                  {!open && (
                                      <motion.span
                                          animate={{ scale: [1, 1.9], opacity: [0.6, 0] }}
                                          transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut", delay: i * 0.4 }}
                                          style={{ position: "absolute", inset: -1, borderRadius: 18, border: "1px solid #fff", pointerEvents: "none" }}
                                      />
                                  )}
                              </motion.button>
                          </motion.div>
                      )
                  })
                : null}

            {/* detail card with loupe */}
            <AnimatePresence>
                {openSpot !== null && spots[openSpot] && (() => {
                    const s = spots[openSpot]
                    const p = mapPt(s.x, s.y)
                    const cardW = narrow ? size.w - 40 : 300
                    const right = p.left > size.w * 0.55
                    const style: React.CSSProperties = narrow
                        ? { left: 20, bottom: 150 }
                        : { left: right ? p.left - cardW - 34 : p.left + 34, top: Math.min(Math.max(p.top - 150, 90), size.h - 400) }
                    return (
                        <motion.div
                            key={"card-" + index + "-" + openSpot}
                            initial={{ opacity: 0, y: 16, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 10 }}
                            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                            onClick={(e) => e.stopPropagation()}
                            style={{ position: "absolute", width: cardW, zIndex: 8, background: "rgba(255,255,255,0.96)", color: "#111", borderRadius: 16, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,0.35)", ...style }}
                        >
                            <div style={{ height: narrow ? 140 : 200, backgroundImage: "url(" + imgSrc + ")", backgroundSize: "380%", backgroundPosition: s.x * 100 + "% " + s.y * 100 + "%", backgroundRepeat: "no-repeat" }} />
                            <div style={{ padding: "16px 18px 18px" }}>
                                <div style={{ fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "#888", marginBottom: 6 }}>Detail {String(openSpot + 1).padStart(2, "0")}</div>
                                <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 6 }}>{s.label}</div>
                                <div style={{ fontSize: 13.5, lineHeight: 1.6, color: "#444" }}>{s.text}</div>
                            </div>
                        </motion.div>
                    )
                })()}
            </AnimatePresence>

            {/* copy */}
            <motion.div style={{ position: "absolute", left: pad, right: pad, bottom: narrow ? 120 : 132, x: txtX, y: lift, zIndex: 3, pointerEvents: "none", maxWidth: narrow ? "none" : Math.round(titleSize * 13) }}>
                {eyebrow ? <div style={{ fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.8, marginBottom: 14 }}>{eyebrow}</div> : null}
                <AnimatePresence mode="wait">
                    <motion.div key={"t" + index} initial="hide" animate="show" exit="out" transition={{ staggerChildren: 0.08 }}>
                        <div style={{ overflow: "hidden" }}>
                            <motion.div
                                variants={{ hide: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 }, out: { opacity: 0, y: -6 } }}
                                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                                style={{ fontSize: narrow ? 13 : 15, fontWeight: 500, letterSpacing: "0.08em", marginBottom: 10, color: accent }}
                            >
                                {slide.model}
                            </motion.div>
                        </div>
                        <div style={{ overflow: "hidden" }}>
                            <motion.h1
                                variants={{ hide: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 }, out: { opacity: 0, y: -6 } }}
                                transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.08 }}
                                style={{ margin: 0, fontSize: titleSize, lineHeight: 1.2, fontWeight: narrow ? 600 : 500, letterSpacing: "-0.03em", wordBreak: "keep-all", textWrap: "balance" } as any}
                            >
                                {slide.title}
                            </motion.h1>
                        </div>
                        <motion.p
                            variants={{ hide: { opacity: 0, y: 12 }, show: { opacity: 0.88, y: 0 }, out: { opacity: 0, y: -4 } }}
                            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
                            style={{ margin: "16px 0 0", fontSize: leadSize, lineHeight: 1.7, maxWidth: Math.round(leadSize * 34), wordBreak: "keep-all", textWrap: "pretty" } as any}
                        >
                            {slide.text}
                        </motion.p>
                    </motion.div>
                </AnimatePresence>
                <div style={{ display: "flex", gap: 10, marginTop: narrow ? 24 : 32, pointerEvents: "auto", flexWrap: "wrap" }}>
                    {primaryLabel && (
                        <a href={primaryLink} style={{ padding: "13px 22px", borderRadius: 999, background: "#fff", color: "#111", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
                            {primaryLabel}
                        </a>
                    )}
                    {secondaryLabel && (
                        <a href={secondaryLink} style={{ padding: "13px 22px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.7)", color: "#fff", fontSize: 14, fontWeight: 500, textDecoration: "none", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}>
                            {secondaryLabel}
                        </a>
                    )}
                </div>
            </motion.div>

            {/* hint */}
            {spots.length > 0 && !narrow && (
                <div style={{ position: "absolute", right: pad, top: 28, zIndex: 3, fontSize: 12, padding: "8px 14px", borderRadius: 999, background: "rgba(0,0,0,0.35)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", opacity: 0.9 }}>
                    + 를 눌러 디테일 살펴보기
                </div>
            )}

            {/* slide index with progress */}
            <div style={{ position: "absolute", left: pad, right: pad, bottom: narrow ? 28 : 40, display: "flex", gap: narrow ? 8 : 16, zIndex: 5 }}>
                {slides.map((s: Slide, i: number) => (
                    <button
                        key={i}
                        onClick={() => go(i)}
                        style={{ flex: 1, background: "none", border: "none", padding: "10px 0 0", cursor: "pointer", textAlign: "left", color: "#fff", opacity: i === index ? 1 : 0.55, transition: "opacity .3s" }}
                    >
                        <div style={{ height: 2, background: "rgba(255,255,255,0.3)", position: "relative", overflow: "hidden" }}>
                            {i === index ? (
                                <motion.div
                                    key={"p" + progressKey}
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: openSpot !== null ? 0 : 1 }}
                                    transition={{ duration: interval, ease: "linear" }}
                                    style={{ position: "absolute", inset: 0, background: "#fff", transformOrigin: "0 50%" }}
                                />
                            ) : i < index ? (
                                <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.75)" }} />
                            ) : null}
                        </div>
                        {!narrow && (
                            <div style={{ marginTop: 10, fontSize: 12, letterSpacing: "0.06em" }}>
                                <span style={{ opacity: 0.6, marginRight: 8 }}>{String(i + 1).padStart(2, "0")}</span>
                                {s.model}
                            </div>
                        )}
                    </button>
                ))}
            </div>

            {/* arrows */}
            {!narrow && (
                <div style={{ position: "absolute", right: pad, bottom: 132, display: "flex", gap: 8, zIndex: 5 }}>
                    {[-1, 1].map((d) => (
                        <button
                            key={d}
                            aria-label={d < 0 ? "이전" : "다음"}
                            onClick={() => go(index + d)}
                            style={{ width: 48, height: 48, borderRadius: 24, border: "1px solid rgba(255,255,255,0.6)", background: "rgba(0,0,0,0.15)", color: "#fff", fontSize: 18, cursor: "pointer", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
                        >
                            {d < 0 ? "←" : "→"}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}

addPropertyControls(HeroCinema, {
    eyebrow: { type: ControlType.String, defaultValue: "" },
    slides: {
        type: ControlType.Array,
        control: {
            type: ControlType.Object,
            controls: {
                image: { type: ControlType.ResponsiveImage },
                model: { type: ControlType.String },
                title: { type: ControlType.String },
                text: { type: ControlType.String, displayTextArea: true },
                spots: { type: ControlType.String, displayTextArea: true, description: "x;y;제목;설명 | ..." },
            },
        },
    },
    interval: { type: ControlType.Number, defaultValue: 7, min: 3, max: 20, unit: "s" },
    accent: { type: ControlType.Color, defaultValue: "#FFFFFF" },
    primaryLabel: { type: ControlType.String, defaultValue: "견적 문의하기" },
    primaryLink: { type: ControlType.String, defaultValue: "/#consult" },
    secondaryLabel: { type: ControlType.String, defaultValue: "컬렉션 보기" },
    secondaryLink: { type: ControlType.String, defaultValue: "/collection" },
})
