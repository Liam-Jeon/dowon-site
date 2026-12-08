import * as React from "react"
import { useState } from "react"
import { addPropertyControls, ControlType } from "framer"

/*
 * Lightweight YouTube film: shows the poster with a quiet play control and
 * only loads the player when pressed (no third-party script on page load).
 */

const FONT = `"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif`

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight any
 */
export default function FilmEmbed(props) {
    const { videoId = "Sa-sQVHHukA", title = "STOSA 60 Years", label = "필름 보기", poster } = props
    const [play, setPlay] = useState(false)
    const img = poster?.src || poster || `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
    return (
        <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 200, background: "#111", overflow: "hidden", fontFamily: FONT }}>
            {play ? (
                <iframe
                    src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&origin=${typeof window !== "undefined" ? encodeURIComponent(window.location.origin) : ""}`}
                    title={title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
                />
            ) : (
                <button
                    onClick={() => setPlay(true)}
                    aria-label={`${title} 재생`}
                    className="fe-btn"
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", padding: 0, border: 0, cursor: "pointer", background: "#111" }}
                >
                    <img src={img} alt="" loading="lazy" onError={(e) => { const t = e.currentTarget; if (!t.src.includes("hqdefault")) t.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }}
                        onLoad={(e) => { const t = e.currentTarget; if (t.naturalWidth > 0 && t.naturalWidth <= 120 && !t.src.includes("hqdefault")) t.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` }} className="fe-img" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.86 }} />
                    <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45))" }} />
                    <span style={{ position: "absolute", left: 28, bottom: 24, display: "flex", alignItems: "center", gap: 14, color: "#fff" }}>
                        <span className="fe-ring" style={{ width: 52, height: 52, borderRadius: 999, border: "1px solid rgba(255,255,255,0.85)", display: "flex", alignItems: "center", justifyContent: "center", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", background: "rgba(255,255,255,0.08)" }}>
                            <svg width="13" height="15" viewBox="0 0 16 18"><path d="M1 1l14 8-14 8z" fill="#fff" /></svg>
                        </span>
                        <span style={{ fontSize: 13, letterSpacing: "0.01em" }}>{label}</span>
                    </span>
                    <style>{`.fe-img{transition:transform 1.2s cubic-bezier(.22,1,.36,1),opacity .6s}.fe-btn:hover .fe-img{transform:scale(1.03);opacity:.95}.fe-ring{transition:transform .5s cubic-bezier(.22,1,.36,1)}.fe-btn:hover .fe-ring{transform:scale(1.08)}`}</style>
                </button>
            )}
            <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer" style={{ position: "absolute", right: 20, top: 18, zIndex: 3, fontSize: 12, color: "#fff", textDecoration: "none", padding: "7px 12px", borderRadius: 999, background: "rgba(0,0,0,0.35)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}>YouTube에서 보기 ↗</a>
        </div>
    )
}

addPropertyControls(FilmEmbed, {
    videoId: { type: ControlType.String, title: "YouTube ID", defaultValue: "Sa-sQVHHukA" },
    title: { type: ControlType.String, title: "Title", defaultValue: "STOSA 60 Years" },
    label: { type: ControlType.String, title: "Label", defaultValue: "필름 보기" },
    poster: { type: ControlType.ResponsiveImage, title: "Poster" },
})
