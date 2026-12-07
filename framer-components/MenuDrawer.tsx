import * as React from "react"
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/*
 * Site menu: a quiet "MENU" trigger (plus inline links on wide screens)
 * that opens a full-screen editorial drawer, rendered in a portal so it
 * always covers the page on every breakpoint.
 */

const ease = [0.22, 1, 0.36, 1] as any

const PRIMARY = [
    { t: "컬렉션", e: "Collection", h: "/collection" },
    { t: "나만의 주방 만들기", e: "Configurator", h: "/configurator" },
    { t: "쇼룸", e: "Showroom", h: "/#showroom" },
    { t: "스토리", e: "Story", h: "/about" },
    { t: "뉴스", e: "Journal", h: "/news" },
    { t: "상담 예약", e: "Consultation", h: "/#consult" },
]

const MODELS = [
    { t: "Aliant", h: "/collection/aliant" },
    { t: "Natural", h: "/collection/natural" },
    { t: "Color Trend", h: "/collection/color-trend" },
    { t: "Metropolis", h: "/collection/metropolis" },
    { t: "Infinity", h: "/collection/infinity" },
    { t: "Karma", h: "/collection/karma" },
    { t: "Beverly", h: "/collection/beverly" },
    { t: "Bolgheri", h: "/collection/bolgheri" },
    { t: "Dolce Vita", h: "/collection/dolce-vita" },
    { t: "Palio", h: "/collection/palio" },
]

const INLINE = [
    { t: "컬렉션", h: "/collection" },
    { t: "주방 만들기", h: "/configurator" },
    { t: "쇼룸", h: "/#showroom" },
    { t: "스토리", h: "/about" },
]

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight fixed
 */
export default function MenuDrawer(props) {
    const { image = "", color = "#111111", showInline = true } = props
    const [open, setOpen] = useState(false)
    const [mounted, setMounted] = useState(false)
    const [vw, setVw] = useState(1200)
    const onCanvas = RenderTarget.current() === RenderTarget.canvas
    const img = typeof image === "string" ? image : image?.src || ""

    useEffect(() => {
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
        return () => window.removeEventListener("keydown", k)
    }, [open, mounted])

    const narrow = vw < 900
    const wide = vw >= 1100

    const trigger = (
        <div style={{ display: "flex", alignItems: "center", gap: 28, height: "100%", width: "100%", fontFamily: "inherit" }}>
            <button
                aria-label="메뉴 열기"
                onClick={() => setOpen(true)}
                style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, cursor: "pointer", color, height: 40 }}
            >
                <span style={{ display: "flex", flexDirection: "column", gap: 5, width: 20 }}>
                    <span style={{ height: 1.5, background: color, width: 20 }} />
                    <span style={{ height: 1.5, background: color, width: 14 }} />
                </span>
                {!narrow && <span style={{ fontSize: 12, letterSpacing: "0.18em" }}>MENU</span>}
            </button>
            {showInline && wide &&
                INLINE.map((l) => (
                    <a key={l.h} href={l.h} style={{ fontSize: 13, color, textDecoration: "none", letterSpacing: "-0.01em", opacity: 0.85 }}>
                        {l.t}
                    </a>
                ))}
        </div>
    )

    const drawer = (
        <AnimatePresence>
            {open && (
                <motion.div
                    key="drawer"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.35 } }}
                    transition={{ duration: 0.4, ease }}
                    style={{
                        position: "fixed", inset: 0, zIndex: 9999, background: "#F4F2EE", color: "#111",
                        display: "flex", flexDirection: narrow ? "column" : "row", overflowY: "auto", fontFamily: "inherit",
                    }}
                >
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: narrow ? "20px 24px 40px" : "28px 56px 56px", minHeight: narrow ? "100%" : "auto", boxSizing: "border-box" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 40 }}>
                            <span style={{ fontSize: 12, letterSpacing: "0.22em" }}>STOSA KOREA</span>
                            <button aria-label="메뉴 닫기" onClick={() => setOpen(false)} style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", cursor: "pointer", padding: 0, color: "#111" }}>
                                {!narrow && <span style={{ fontSize: 12, letterSpacing: "0.18em" }}>CLOSE</span>}
                                <span style={{ position: "relative", width: 20, height: 20, display: "block" }}>
                                    <span style={{ position: "absolute", top: 9, left: 0, width: 20, height: 1.5, background: "#111", transform: "rotate(45deg)" }} />
                                    <span style={{ position: "absolute", top: 9, left: 0, width: 20, height: 1.5, background: "#111", transform: "rotate(-45deg)" }} />
                                </span>
                            </button>
                        </div>

                        <nav style={{ marginTop: narrow ? 40 : 72, display: "flex", flexDirection: "column", gap: narrow ? 6 : 10 }}>
                            {PRIMARY.map((l, i) => (
                                <motion.a
                                    key={l.h}
                                    href={l.h}
                                    onClick={() => setOpen(false)}
                                    initial={{ opacity: 0, y: 24 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: 0.08 + i * 0.05, duration: 0.7, ease }}
                                    whileHover={{ x: 8 }}
                                    style={{ display: "flex", alignItems: "baseline", gap: 16, textDecoration: "none", color: "#111", padding: "4px 0" }}
                                >
                                    <span style={{ fontSize: narrow ? 30 : 46, letterSpacing: "-0.03em", lineHeight: 1.15, fontWeight: 400 }}>{l.t}</span>
                                    <span style={{ fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: "#8A8A8A" }}>{l.e}</span>
                                </motion.a>
                            ))}
                        </nav>

                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.45, duration: 0.8 }}
                            style={{ marginTop: narrow ? 40 : "auto", paddingTop: 40 }}
                        >
                            <div style={{ fontSize: 11, letterSpacing: "0.18em", color: "#8A8A8A", marginBottom: 14 }}>MODELS</div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 22px" }}>
                                {MODELS.map((m) => (
                                    <a key={m.h} href={m.h} onClick={() => setOpen(false)} style={{ fontSize: 14, color: "#111", textDecoration: "none" }}>
                                        {m.t}
                                    </a>
                                ))}
                            </div>
                            <div style={{ marginTop: 32, display: "flex", flexWrap: "wrap", gap: 20, fontSize: 12, color: "#6E6E6E" }}>
                                <a href="/#showroom" onClick={() => setOpen(false)} style={{ color: "#6E6E6E" }}>쇼룸 위치 · 방문 안내</a>
                                <a href="https://www.instagram.com/stosakorea_official/" target="_blank" rel="noreferrer" style={{ color: "#6E6E6E" }}>Instagram</a>
                            </div>
                        </motion.div>
                    </div>
                    {!narrow && img && (
                        <motion.div
                            initial={{ clipPath: "inset(0 0 0 100%)" }}
                            animate={{ clipPath: "inset(0 0 0 0%)" }}
                            transition={{ duration: 1.0, ease }}
                            style={{ width: "42%", position: "relative", minHeight: "100vh" }}
                        >
                            <img src={img} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                            <a href="/configurator" onClick={() => setOpen(false)} style={{ position: "absolute", left: 32, right: 32, bottom: 32, padding: "22px 24px", background: "rgba(255,255,255,0.88)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)", color: "#111", textDecoration: "none", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span>
                                    <span style={{ display: "block", fontSize: 11, letterSpacing: "0.18em", color: "#8A8A8A", marginBottom: 6 }}>CONFIGURATOR</span>
                                    <span style={{ fontSize: 18, letterSpacing: "-0.02em" }}>도어와 상판을 직접 골라보세요</span>
                                </span>
                                <span style={{ fontSize: 20 }}>→</span>
                            </a>
                        </motion.div>
                    )}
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
    image: { type: ControlType.Image, title: "Image" },
    color: { type: ControlType.Color, title: "Color", defaultValue: "#111111" },
    showInline: { type: ControlType.Boolean, title: "Inline Links", defaultValue: true },
})
