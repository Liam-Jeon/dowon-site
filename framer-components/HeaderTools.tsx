import * as React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/*
 * Header utilities: consultation link + three working icons.
 *  - Search: full-screen site search over models, guides, news and pages
 *  - Pin:    showroom panel (address, phone, maps, virtual tour)
 *  - Person: "My STOSA" panel (resume last Design Studio combination, contact)
 * Responsive behaviour uses CSS media queries so nothing flashes on load.
 */

const FONT = `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif`
const ease = [0.22, 1, 0.36, 1] as any
const ADDRESS = "경기도 안양시 동안구 흥안대로456번길 15, 4층"
const PHONE = "1522-5187"
const EMAIL = "stosakorea@hotmail.com"

type Entry = { t: string; s: string; h: string; k: string; g: string }
const INDEX: Entry[] = [
    ["Aliant", "모던 · 유리와 메탈, 래커의 정제된 조합", "/collection/aliant", "aliant 알리안트 모던 유리 메탈"],
    ["Natural", "모던 · 무늬목과 플루티드 디테일", "/collection/natural", "natural 내추럴 우드 무늬목 원목"],
    ["Color Trend", "모던 · 컬러 래커 컬렉션", "/collection/color-trend", "color trend 컬러트렌드 래커 컬러"],
    ["Metropolis", "모던 · 시멘트·스톤 질감", "/collection/metropolis", "metropolis 메트로폴리스 시멘트 콘크리트"],
    ["Infinity", "모던 · 우드 텍스처", "/collection/infinity", "infinity 인피니티 우드"],
    ["Karma", "모던 · 우드와 래커", "/collection/karma", "karma 카르마"],
    ["Beverly", "클래식 · 프레임 도어", "/collection/beverly", "beverly 베버리 클래식"],
    ["Bolgheri", "클래식 · 토스카나 감성", "/collection/bolgheri", "bolgheri 볼게리 클래식 원목"],
    ["Dolce Vita", "클래식 · 컬러 래커", "/collection/dolce-vita", "dolce vita 돌체비타 클래식"],
    ["Palio", "모던 · 전통과 모던의 균형", "/collection/palio", "palio 팔리오 클래식"],
].map(([t, s, h, k]) => ({ t, s, h, k, g: "모델" }))
    .concat(
        [
            ["디자인 스튜디오", "도어 마감과 상판을 직접 바꿔보기", "/configurator", "디자인 스튜디오 컨피규레이터 색상 조합 마감 상판 configurator 골골이 플루티드 유광 무광 도장 pet 무늬목 유리"],
            ["컬렉션", "모던 · 클래식 전체 모델", "/collection", "컬렉션 모델 collection 모던 클래식"],
            ["브랜드", "1964년부터 이어온 STOSA 이야기", "/about", "브랜드 회사 역사 스토리 about heritage"],
            ["쇼룸", "방문 상담 · 위치 안내", "/#showroom", "쇼룸 위치 주소 지도 방문 showroom"],
            ["상담 예약", "견적 · 설계 상담 신청", "/#consult", "상담 예약 견적 문의 contact"],
            ["필름", "STOSA 브랜드 영상", "/#film", "영상 동영상 film video 유튜브"],
        ].map(([t, s, h, k]) => ({ t, s, h, k, g: "페이지" })),
        [
            ["도어 마감, 무엇이 다를까", "래커 · PET · 무늬목 · 유리", "/insights/door-finishes", "도어 마감 래커 유광 무광 골골이 플루티드 pet 무늬목 유리"],
            ["상판 소재 고르는 법", "대리석 · 세라믹 · 엔지니어드 스톤", "/insights/worktops", "상판 대리석 세라믹 엔지니어드 스톤 화강석 쿼츠"],
            ["주방 레이아웃의 기본", "일자 · ㄱ자 · 아일랜드", "/insights/kitchen-layouts", "레이아웃 아일랜드 페닌슐라 동선 일자 ㄱ자 ㄷ자"],
            ["공간을 완성하는 컬러 조합", "톤온톤 · 포인트 컬러", "/insights/color-palette", "컬러 색상 조합 톤온톤"],
        ].map(([t, s, h, k]) => ({ t, s, h, k, g: "인사이트" })),
        [
            ["2026 국가소비자중심 브랜드대상", "수상 · 2026. 2. 26", "/news/donga-brand-award-2026", "수상 동아일보 브랜드대상"],
            ["스토사, 국내 시장 공략", "언론 · 2026. 1. 9", "/news/korea-market-2026", "언론 기사 국내 시장"],
            ["Salone del Mobile 버추얼 투어", "이벤트 · 2025. 11. 7", "/news/salone-virtual-tour", "살로네 밀라노 버추얼 투어 전시"],
            ["창립 60주년", "브랜드 · 2025. 2. 13", "/news/60-years-of-history", "60주년 역사 영상"],
            ["FSC® 어워드 수상", "지속가능성 · 2024. 10. 24", "/news/fsc-award", "fsc 친환경 지속가능성 수상"],
        ].map(([t, s, h, k]) => ({ t, s, h, k, g: "뉴스" }))
    )

function useFont() {
    useEffect(() => {
        if (typeof document === "undefined" || document.getElementById("pretendard-css")) return
        const l = document.createElement("link")
        l.id = "pretendard-css"; l.rel = "stylesheet"
        l.href = "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        document.head.appendChild(l)
    }, [])
}

const Icon = {
    search: (c: string) => (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" strokeLinecap="round" /></svg>
    ),
    pin: (c: string) => (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 1 1 13 0c0 4.9-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>
    ),
    user: (c: string) => (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.5"><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20.5c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6" strokeLinecap="round" /></svg>
    ),
    close: (c: string) => (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.3"><path d="M5 5l14 14M19 5L5 19" /></svg>
    ),
}

type Panel = null | "search" | "pin" | "user"

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight fixed
 */
export default function HeaderTools(props) {
    const { color = "#111111" } = props
    const [panel, setPanel] = useState<Panel>(null)
    const [mounted, setMounted] = useState(false)
    const [q, setQ] = useState("")
    const [last, setLast] = useState<string | null>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const onCanvas = RenderTarget.current() === RenderTarget.canvas
    useFont()

    useEffect(() => setMounted(true), [])
    useEffect(() => {
        if (!mounted) return
        document.documentElement.style.overflow = panel === "search" ? "hidden" : ""
        const k = (e: KeyboardEvent) => {
            if (e.key === "Escape") setPanel(null)
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPanel("search") }
        }
        window.addEventListener("keydown", k)
        if (panel === "search") setTimeout(() => inputRef.current?.focus(), 80)
        if (panel === "user") { try { setLast(localStorage.getItem("stosa-last-design")) } catch (e) {} }
        return () => { window.removeEventListener("keydown", k); document.documentElement.style.overflow = "" }
    }, [panel, mounted])

    const results = useMemo(() => {
        const s = q.trim().toLowerCase()
        if (!s) return INDEX.filter((e) => e.g === "페이지" || ["/collection/aliant", "/collection/natural", "/collection/beverly", "/insights/door-finishes"].includes(e.h)).slice(0, 8)
        const words = s.split(/\s+/)
        return INDEX.filter((e) => {
            const hay = (e.t + " " + e.s + " " + e.k).toLowerCase()
            return words.every((w) => hay.includes(w))
        })
    }, [q])

    const toggle = (p: Panel) => setPanel((c) => (c === p ? null : p))
    const btn = (p: Panel, label: string, icon: React.ReactNode) => (
        <button aria-label={label} title={label} onClick={() => toggle(p)} className="ht-icon" style={{ width: 42, height: 42, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", padding: 0, cursor: "pointer", borderRadius: 999 }}>
            {icon}
        </button>
    )

    const mapQ = encodeURIComponent(ADDRESS)
    const card: React.CSSProperties = {
        position: "fixed", top: 64, right: 16, width: "min(360px, calc(100vw - 32px))", zIndex: 9998, background: "#fff",
        color: "#111", boxShadow: "0 20px 60px rgba(0,0,0,0.14)", padding: 28, boxSizing: "border-box", fontFamily: FONT,
    }
    const row = (label: string, value: React.ReactNode) => (
        <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 12, fontSize: 14, lineHeight: 1.6, padding: "10px 0", borderTop: "1px solid rgba(0,0,0,0.07)" }}>
            <span style={{ color: "#8A8A8A", fontSize: 12 }}>{label}</span>
            <span>{value}</span>
        </div>
    )
    const pill = (href: string, text: string, dark = false, ext = false) => (
        <a href={href} target={ext ? "_blank" : undefined} rel={ext ? "noreferrer" : undefined} onClick={() => !ext && setPanel(null)}
            style={{ flex: 1, minWidth: 0, height: 42, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 999, fontSize: 13, textDecoration: "none", whiteSpace: "nowrap",
                background: dark ? "#111" : "transparent", color: dark ? "#fff" : "#111", border: dark ? "1px solid #111" : "1px solid rgba(0,0,0,0.15)" }}>
            {text}
        </a>
    )

    const overlay = (
        <AnimatePresence>
            {panel === "search" && (
                <motion.div key="search" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}
                    style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(255,255,255,0.98)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", fontFamily: FONT, color: "#111", overflowY: "auto" }}>
                    <div style={{ maxWidth: 880, margin: "0 auto", padding: "28px 20px 80px" }}>
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                            <button aria-label="검색 닫기" onClick={() => setPanel(null)} style={{ background: "none", border: "none", cursor: "pointer", padding: 8 }}>{Icon.close("#111")}</button>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "1px solid #111", padding: "28px 0 14px" }}>
                            {Icon.search("#111")}
                            <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="모델, 마감, 상판, 쇼룸…" aria-label="사이트 검색"
                                onKeyDown={(e) => { if (e.key === "Enter" && results[0]) window.location.href = results[0].h }}
                                style={{ flex: 1, border: "none", outline: "none", background: "transparent", fontSize: "clamp(22px, 4vw, 34px)", letterSpacing: "-0.03em", fontFamily: FONT, color: "#111", padding: 0 }} />
                        </div>
                        <div style={{ fontSize: 12, color: "#8A8A8A", margin: "28px 0 8px" }}>{q ? `검색 결과 ${results.length}` : "추천"}</div>
                        {results.length === 0 && <div style={{ padding: "24px 0", fontSize: 15, color: "#666" }}>검색 결과가 없습니다. 다른 단어로 찾아보세요.</div>}
                        <div>
                            {results.map((r, i) => (
                                <motion.a key={r.h} href={r.h} onClick={() => setPanel(null)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.02, duration: 0.4, ease }}
                                    style={{ display: "grid", gridTemplateColumns: "72px 1fr auto", alignItems: "baseline", gap: 12, padding: "16px 0", borderBottom: "1px solid rgba(0,0,0,0.08)", color: "#111", textDecoration: "none" }}>
                                    <span style={{ fontSize: 12, color: "#9A9A9A" }}>{r.g}</span>
                                    <span><span style={{ fontSize: 18, letterSpacing: "-0.02em" }}>{r.t}</span><span style={{ display: "block", fontSize: 13, color: "#8A8A8A", marginTop: 2 }}>{r.s}</span></span>
                                    <span style={{ color: "#BBB" }}>→</span>
                                </motion.a>
                            ))}
                        </div>
                    </div>
                </motion.div>
            )}
            {(panel === "pin" || panel === "user") && (
                <motion.div key="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPanel(null)}
                    style={{ position: "fixed", left: 0, right: 0, bottom: 0, top: 64, zIndex: 9997, background: "rgba(0,0,0,0.04)" }} />
            )}
            {panel === "pin" && (
                <motion.div key="pin" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease }} style={card}>
                    <div style={{ fontSize: 12, color: "#8A8A8A", marginBottom: 6 }}>Showroom</div>
                    <div style={{ fontSize: 22, letterSpacing: "-0.03em", marginBottom: 18 }}>STOSA 안양 쇼룸</div>
                    {row("주소", ADDRESS)}
                    {row("전화", <a href={`tel:${PHONE}`} style={{ color: "#111", textDecoration: "none", borderBottom: "1px solid rgba(0,0,0,0.2)" }}>{PHONE}</a>)}
                    {row("이메일", <a href={`mailto:${EMAIL}`} style={{ color: "#111", textDecoration: "none", borderBottom: "1px solid rgba(0,0,0,0.2)" }}>{EMAIL}</a>)}
                    {row("방문", "사전 예약 후 방문을 권해드립니다")}
                    <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
                        {pill(`https://map.naver.com/p/search/${mapQ}`, "네이버 지도", false, true)}
                        {pill(`https://map.kakao.com/?q=${mapQ}`, "카카오맵", false, true)}
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                        {pill("/#consult", "방문 예약", true)}
                    </div>
                    <a href="https://go.dimensione3.com/stosa-cucine-showroom-dic-2024" target="_blank" rel="noreferrer" style={{ display: "block", marginTop: 16, fontSize: 12, color: "#6E6E6E" }}>이탈리아 본사 쇼룸 버추얼 투어 →</a>
                </motion.div>
            )}
            {panel === "user" && (
                <motion.div key="user" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease }} style={card}>
                    <div style={{ fontSize: 12, color: "#8A8A8A", marginBottom: 6 }}>My STOSA</div>
                    <div style={{ fontSize: 22, letterSpacing: "-0.03em", marginBottom: 8 }}>나의 디자인</div>
                    <div style={{ fontSize: 14, color: "#666", lineHeight: 1.6, marginBottom: 18 }}>
                        {last ? "최근 디자인 스튜디오에서 만든 조합을 이어서 볼 수 있습니다." : "디자인 스튜디오에서 만든 조합이 이곳에 저장됩니다."}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                        {last ? pill(last, "최근 디자인 이어보기", true) : pill("/configurator", "디자인 시작", true)}
                    </div>
                    <div style={{ marginTop: 22 }}>
                        {row("상담", <a href="/#consult" onClick={() => setPanel(null)} style={{ color: "#111", textDecoration: "none", borderBottom: "1px solid rgba(0,0,0,0.2)" }}>견적 · 설계 상담 신청</a>)}
                        {row("전화", <a href={`tel:${PHONE}`} style={{ color: "#111", textDecoration: "none", borderBottom: "1px solid rgba(0,0,0,0.2)" }}>{PHONE}</a>)}
                        {row("이메일", <a href={`mailto:${EMAIL}`} style={{ color: "#111", textDecoration: "none", borderBottom: "1px solid rgba(0,0,0,0.2)" }}>{EMAIL}</a>)}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )

    return (
        <div className="ht-root" style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6, fontFamily: FONT }}>
            <a href="/#consult" className="ht-consult" style={{ fontSize: 15, fontWeight: 500, color, textDecoration: "none", marginRight: 12, whiteSpace: "nowrap" }}>상담 예약</a>
            {btn("search", "검색", Icon.search(color))}
            {btn("pin", "쇼룸 위치", Icon.pin(color))}
            {btn("user", "나의 디자인", Icon.user(color))}
            <style>{`.ht-icon:hover{background:rgba(0,0,0,0.05)!important}.ht-icon{transition:background .2s ease}@media (max-width:640px){.ht-consult{display:none}.ht-root{gap:0!important}}`}</style>
            {mounted && !onCanvas && createPortal(overlay, document.body)}
        </div>
    )
}

addPropertyControls(HeaderTools, {
    color: { type: ControlType.Color, title: "Color", defaultValue: "#111111" },
})
