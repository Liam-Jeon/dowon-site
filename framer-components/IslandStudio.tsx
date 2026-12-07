import * as React from "react"
import { useEffect, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { addPropertyControls, ControlType } from "framer"

const V = "0.160.0"
const THREE_URL = "https://esm.sh/three@" + V
const ROOM_URL = "https://esm.sh/three@" + V + "/examples/jsm/environments/RoomEnvironment.js"

type Finish = { name: string; kind: string; a: string; b: string }

const TOPS: Finish[] = [
    { name: "Calacatta", kind: "marble", a: "#F3F0EA", b: "#9A8468" },
    { name: "Nero Marquina", kind: "marble", a: "#141414", b: "#D8D2C6" },
    { name: "Pietra Grey", kind: "marble", a: "#8D8C88", b: "#D4D2CC" },
]
const DOORS: Finish[] = [
    { name: "Fluted Nero", kind: "flute", a: "#1D1D1D", b: "" },
    { name: "Salvia", kind: "flute", a: "#7E8B7A", b: "" },
    { name: "Rovere", kind: "oak", a: "#A98462", b: "#7A5A3E" },
    { name: "Petrolio", kind: "plain", a: "#2E4A55", b: "" },
]

function rand(seed: number) {
    let s = seed
    return () => {
        s = (s * 16807) % 2147483647
        return (s - 1) / 2147483646
    }
}

function marbleCanvas(base: string, vein: string, seed = 7) {
    const c = document.createElement("canvas")
    c.width = c.height = 1024
    const g = c.getContext("2d")!
    const r = rand(seed)
    g.fillStyle = base
    g.fillRect(0, 0, 1024, 1024)
    // soft clouds
    for (let i = 0; i < 60; i++) {
        const x = r() * 1024, y = r() * 1024, rad = 80 + r() * 260
        const gr = g.createRadialGradient(x, y, 0, x, y, rad)
        gr.addColorStop(0, vein + "14")
        gr.addColorStop(1, vein + "00")
        g.fillStyle = gr
        g.fillRect(0, 0, 1024, 1024)
    }
    // veins
    const drawVein = (w: number, alpha: string, blur: number) => {
        let x = r() * 1024, y = -20
        const ang0 = Math.PI / 2 + (r() - 0.5) * 1.2
        let ang = ang0
        g.beginPath()
        g.moveTo(x, y)
        while (y < 1044 && x > -40 && x < 1064) {
            ang += (r() - 0.5) * 0.5
            ang = ang0 + (ang - ang0) * 0.85
            x += Math.cos(ang) * 14
            y += Math.sin(ang) * 14
            g.lineTo(x, y)
        }
        g.strokeStyle = vein + alpha
        g.lineWidth = w
        g.shadowColor = vein
        g.shadowBlur = blur
        g.stroke()
        g.shadowBlur = 0
    }
    for (let i = 0; i < 5; i++) drawVein(10 + r() * 14, "22", 30)
    for (let i = 0; i < 9; i++) drawVein(1.2 + r() * 2.2, "AA", 4)
    for (let i = 0; i < 14; i++) drawVein(0.6, "66", 1)
    return c
}

function oakCanvas(a: string, b: string) {
    const c = document.createElement("canvas")
    c.width = 1024
    c.height = 1024
    const g = c.getContext("2d")!
    const r = rand(3)
    g.fillStyle = a
    g.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 520; i++) {
        const x = r() * 1024
        g.strokeStyle = b + (r() > 0.7 ? "55" : "22")
        g.lineWidth = 0.6 + r() * 2.4
        g.beginPath()
        g.moveTo(x, 0)
        let xx = x
        for (let y = 0; y <= 1024; y += 32) {
            xx += (r() - 0.5) * 3
            g.lineTo(xx, y)
        }
        g.stroke()
    }
    return c
}

function fluteCanvas() {
    const c = document.createElement("canvas")
    c.width = 64
    c.height = 8
    const g = c.getContext("2d")!
    const gr = g.createLinearGradient(0, 0, 64, 0)
    gr.addColorStop(0, "#000")
    gr.addColorStop(0.12, "#fff")
    gr.addColorStop(0.88, "#fff")
    gr.addColorStop(1, "#000")
    g.fillStyle = gr
    g.fillRect(0, 0, 64, 8)
    return c
}

/**
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 */
export default function IslandStudio(props) {
    const { eyebrow, title, text, primaryLabel, primaryLink, secondaryLabel, secondaryLink, background = "#ECEAE5", fallback } = props
    const host = useRef<HTMLDivElement>(null)
    const api = useRef<any>({})
    const [ready, setReady] = useState(false)
    const [failed, setFailed] = useState(false)
    const [top, setTop] = useState(0)
    const [door, setDoor] = useState(0)
    const [w, setW] = useState(1200)
    const [dragging, setDragging] = useState(false)
    const narrow = w < 700

    useEffect(() => {
        let disposed = false
        let raf = 0
        let cleanup = () => {}
        const el = host.current
        if (!el) return
        ;(async () => {
            try {
                const THREE: any = await import(/* @vite-ignore */ THREE_URL)
                const { RoomEnvironment }: any = await import(/* @vite-ignore */ ROOM_URL)
                if (disposed) return
                const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
                renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
                renderer.outputColorSpace = THREE.SRGBColorSpace
                renderer.toneMapping = THREE.ACESFilmicToneMapping
                renderer.toneMappingExposure = 0.92
                renderer.shadowMap.enabled = true
                renderer.shadowMap.type = THREE.PCFSoftShadowMap
                renderer.domElement.style.width = "100%"
                renderer.domElement.style.height = "100%"
                renderer.domElement.style.display = "block"
                el.appendChild(renderer.domElement)

                const scene = new THREE.Scene()
                const bg = new THREE.Color(background)
                scene.background = bg
                scene.fog = new THREE.Fog(bg, 9, 20)
                const pmrem = new THREE.PMREMGenerator(renderer)
                scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
                scene.environmentIntensity = 0.55

                const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)
                const target = new THREE.Vector3(0, 0.62, -0.25)

                const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 0.35)
                scene.add(hemi)
                const key = new THREE.DirectionalLight(0xfff4e6, 2.4)
                key.position.set(-3.5, 6, 3.2)
                key.castShadow = true
                key.shadow.mapSize.set(2048, 2048)
                key.shadow.camera.left = -4
                key.shadow.camera.right = 4
                key.shadow.camera.top = 4
                key.shadow.camera.bottom = -4
                key.shadow.bias = -0.0004
                key.shadow.normalBias = 0.02
                scene.add(key)
                const fill = new THREE.DirectionalLight(0xe6eeff, 0.5)
                fill.position.set(4, 3, 4)
                scene.add(fill)

                const tex = (cv: HTMLCanvasElement, rx = 1, ry = 1, srgb = true) => {
                    const t = new THREE.CanvasTexture(cv)
                    t.wrapS = t.wrapT = THREE.RepeatWrapping
                    t.repeat.set(rx, ry)
                    t.anisotropy = renderer.capabilities.getMaxAnisotropy()
                    if (srgb) t.colorSpace = THREE.SRGBColorSpace
                    return t
                }

                // materials
                const topMat = new THREE.MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.12 })
                const doorMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 })
                const fluteBump = tex(fluteCanvas(), 26, 1, false)
                const plinthMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 })
                const tallMat = new THREE.MeshStandardMaterial({ color: 0xcfc8bc, roughness: 0.6 })
                const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0b, roughness: 0.05, metalness: 0.2, clearcoat: 1 })
                const metalMat = new THREE.MeshStandardMaterial({ color: 0x8a7354, roughness: 0.3, metalness: 1 })
                const blackMetal = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.35, metalness: 0.8 })
                const floorMat = new THREE.MeshStandardMaterial({ color: 0xd6d1c8, roughness: 0.85 })
                const wallMat = new THREE.MeshStandardMaterial({ color: 0xe4e0d8, roughness: 0.95 })
                const fabric = new THREE.MeshStandardMaterial({ color: 0xcfc6b8, roughness: 0.95 })

                const topTex: any[] = TOPS.map((f, i) => tex(marbleCanvas(f.a, f.b, 11 + i * 7), 1, 1))
                const oakTex = tex(oakCanvas(DOORS[2].a, DOORS[2].b), 2, 1)

                const box = (wd: number, h: number, d: number, mat: any, x: number, y: number, z: number, cast = true) => {
                    const m = new THREE.Mesh(new THREE.BoxGeometry(wd, h, d), mat)
                    m.position.set(x, y, z)
                    m.castShadow = cast
                    m.receiveShadow = true
                    scene.add(m)
                    return m
                }

                // room
                const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMat)
                floor.rotation.x = -Math.PI / 2
                floor.receiveShadow = true
                scene.add(floor)
                const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 8), wallMat)
                wall.position.set(0, 4, -2.6)
                wall.receiveShadow = true
                scene.add(wall)

                // soft contact shadow under the island
                const cs = document.createElement("canvas")
                cs.width = cs.height = 256
                const cg = cs.getContext("2d")!
                const grd = cg.createRadialGradient(128, 128, 10, 128, 128, 128)
                grd.addColorStop(0, "rgba(0,0,0,0.55)")
                grd.addColorStop(0.55, "rgba(0,0,0,0.18)")
                grd.addColorStop(1, "rgba(0,0,0,0)")
                cg.fillStyle = grd
                cg.fillRect(0, 0, 256, 256)
                const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cs), transparent: true, depthWrite: false }))
                contact.rotation.x = -Math.PI / 2
                contact.position.y = 0.002
                scene.add(contact)

                // tall units along the wall
                const tw = 0.6
                for (let i = 0; i < 6; i++) {
                    const x = -1.5 + i * (tw + 0.004)
                    box(tw, 2.4, 0.62, tallMat, x, 1.2 + 0.08, -2.28)
                }
                box(0.56, 0.58, 0.02, glassMat, -0.29 + 0.6 * 1 - 0.6, 1.25, -1.96, false)
                box(0.56, 0.45, 0.02, glassMat, -0.29 + 0.6 * 1 - 0.6, 0.68, -1.96, false)
                box(3.62, 0.08, 0.58, plinthMat, 0, 0.04, -2.3)
                // vertical bronze reveal
                box(0.012, 2.4, 0.02, metalMat, 0.62, 1.28, -1.96, false)

                // island
                const L = 2.8, D = 1.1, H = 0.92, T = 0.04
                box(L, T, D, topMat, 0, H - T / 2, 0)
                box(T, H, D, topMat, -L / 2 + T / 2, H / 2, 0)
                box(T, H, D, topMat, L / 2 - T / 2, H / 2, 0)
                const inner = L - 2 * T
                box(inner - 0.02, H - T - 0.1, D - 0.08, plinthMat, 0, (H - T - 0.1) / 2 + 0.1, 0)
                box(inner - 0.06, 0.1, D - 0.2, plinthMat, 0, 0.05, 0)
                const doors: any[] = []
                const n = 4, gap = 0.004
                const dw = (inner - gap * (n + 1)) / n
                const dh = H - T - 0.1 - 0.006
                for (const side of [1, -1]) {
                    for (let i = 0; i < n; i++) {
                        const x = -inner / 2 + gap + dw / 2 + i * (dw + gap)
                        const g = new THREE.BoxGeometry(dw, dh, 0.022)
                        const m = new THREE.Mesh(g, doorMat)
                        m.position.set(x, 0.1 + dh / 2 + 0.003, side * (D / 2 - 0.04 + 0.011))
                        m.castShadow = true
                        m.receiveShadow = true
                        scene.add(m)
                        doors.push(m)
                    }
                }
                // bronze grip channel
                box(inner - 0.02, 0.012, 0.01, metalMat, 0, H - T - 0.03, D / 2 - 0.02, false)

                // cooktop + sink + faucet
                box(0.78, 0.006, 0.5, glassMat, 0.55, H + 0.003, 0.05, false)
                box(0.6, 0.004, 0.42, blackMetal, -0.65, H + 0.002, 0.0, false)
                const faucet = new THREE.Group()
                const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.34, 24), blackMetal)
                stem.position.y = 0.17
                faucet.add(stem)
                const arc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.013, 16, 40, Math.PI), blackMetal)
                arc.position.set(0, 0.34, 0.11)
                arc.rotation.y = Math.PI / 2
                faucet.add(arc)
                faucet.position.set(-0.65, H, -0.32)
                faucet.traverse((o: any) => (o.castShadow = true))
                scene.add(faucet)

                // bowl
                const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.5, side: THREE.DoubleSide }))
                bowl.scale.y = 0.55
                bowl.position.set(0.05, H + 0.075, -0.25)
                bowl.castShadow = true
                scene.add(bowl)

                // stools on the seating side
                for (const x of [-0.6, 0.35]) {
                    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.07, 40), fabric)
                    seat.position.set(x, 0.68, -0.95)
                    seat.castShadow = true
                    scene.add(seat)
                    for (let k = 0; k < 4; k++) {
                        const a = (k / 4) * Math.PI * 2 + Math.PI / 4
                        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.66, 10), blackMetal)
                        leg.position.set(x + Math.cos(a) * 0.13, 0.33, -0.95 + Math.sin(a) * 0.13)
                        leg.rotation.z = Math.cos(a) * 0.08
                        leg.rotation.x = -Math.sin(a) * 0.08
                        leg.castShadow = true
                        scene.add(leg)
                    }
                }

                // pendants
                const pendants = new THREE.Group()
                scene.add(pendants)
                const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a8, emissiveIntensity: 1.6, roughness: 0.4 })
                for (const x of [-0.7, 0.7]) {
                    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1.3, 6), blackMetal)
                    cord.position.set(x, 2.6, 0)
                    pendants.add(cord)
                    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 40, 24), glow)
                    globe.position.set(x, 1.92, 0)
                    pendants.add(globe)
                    const pl = new THREE.PointLight(0xffd6a0, 0.9, 3, 2)
                    pl.position.set(x, 1.82, 0)
                    pendants.add(pl)
                }

                const applyTop = (i: number) => {
                    topMat.map = topTex[i]
                    topMat.color.set(0xffffff)
                    topMat.needsUpdate = true
                }
                const applyDoor = (i: number) => {
                    const f = DOORS[i]
                    doorMat.map = f.kind === "oak" ? oakTex : null
                    doorMat.color.set(f.kind === "oak" ? 0xffffff : f.a)
                    doorMat.bumpMap = f.kind === "flute" ? fluteBump : null
                    doorMat.bumpScale = 1.4
                    doorMat.roughness = f.kind === "oak" ? 0.6 : 0.5
                    doorMat.needsUpdate = true
                }
                applyTop(0)
                applyDoor(0)

                // orbit
                let yaw = 0.55, pitch = 0.27, dist = 9.2
                let tYaw = yaw, tPitch = pitch
                let userTime = -10
                const place = () => {
                    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist)
                    camera.lookAt(target)
                }

                const resize = () => {
                    const W = el.clientWidth, Hh = el.clientHeight
                    renderer.setSize(W, Hh, false)
                    camera.aspect = W / Math.max(1, Hh)
                    // fit the island on narrow screens
                    if (camera.aspect < 0.9) {
                        dist = 15.5
                        target.set(0.1, 1.95, -0.25)
                    } else if (camera.aspect < 1.3) {
                        dist = 12
                        target.set(-0.5, 1.15, -0.25)
                    } else {
                        dist = 11
                        target.set(-1.05, 1.0, -0.25)
                    }
                    pendants.visible = camera.aspect >= 0.9
                    scene.fog.near = dist + 1.5
                    scene.fog.far = dist + 12
                    camera.updateProjectionMatrix()
                    setW(W)
                }
                resize()
                const ro = new ResizeObserver(resize)
                ro.observe(el)

                let drag: { x: number; y: number } | null = null
                const down = (e: PointerEvent) => {
                    if (e.pointerType !== "mouse") return
                    drag = { x: e.clientX, y: e.clientY }
                    setDragging(true)
                }
                const move = (e: PointerEvent) => {
                    if (!drag) return
                    tYaw -= (e.clientX - drag.x) * 0.006
                    tPitch = Math.min(0.75, Math.max(0.08, tPitch + (e.clientY - drag.y) * 0.003))
                    drag = { x: e.clientX, y: e.clientY }
                    userTime = performance.now() / 1000
                }
                const up = () => {
                    drag = null
                    setDragging(false)
                }
                renderer.domElement.addEventListener("pointerdown", down)
                window.addEventListener("pointermove", move)
                window.addEventListener("pointerup", up)

                let visible = true
                const io = new IntersectionObserver((en) => (visible = en[0].isIntersecting))
                io.observe(el)

                const t0 = performance.now() / 1000
                const loop = () => {
                    raf = requestAnimationFrame(loop)
                    if (!visible) return
                    const t = performance.now() / 1000
                    if (t - userTime > 3) tYaw += 0.0012
                    yaw += (tYaw - yaw) * 0.08
                    pitch += (tPitch - pitch) * 0.08
                    // intro dolly
                    const k = Math.min(1, (t - t0) / 2.4)
                    const ease = 1 - Math.pow(1 - k, 3)
                    const saved = dist
                    dist = saved * (1.35 - 0.35 * ease)
                    place()
                    dist = saved
                    renderer.render(scene, camera)
                }
                loop()
                api.current = { applyTop, applyDoor }
                setReady(true)

                cleanup = () => {
                    cancelAnimationFrame(raf)
                    ro.disconnect()
                    io.disconnect()
                    renderer.domElement.removeEventListener("pointerdown", down)
                    window.removeEventListener("pointermove", move)
                    window.removeEventListener("pointerup", up)
                    renderer.dispose()
                    pmrem.dispose()
                    if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement)
                }
            } catch (e) {
                setFailed(true)
            }
        })()
        return () => {
            disposed = true
            cleanup()
        }
    }, [background])

    useEffect(() => {
        api.current.applyTop && api.current.applyTop(top)
    }, [top, ready])
    useEffect(() => {
        api.current.applyDoor && api.current.applyDoor(door)
    }, [door, ready])

    const pad = narrow ? 20 : 48
    const chip = (active: boolean): React.CSSProperties => ({
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "7px 12px 7px 7px",
        borderRadius: 999,
        border: "1px solid " + (active ? "#111" : "rgba(17,17,17,0.14)"),
        background: active ? "#fff" : "rgba(255,255,255,0.55)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        fontSize: 12.5,
        color: "#111",
        cursor: "pointer",
        whiteSpace: "nowrap",
        transition: "all .3s ease",
    })
    const swatch = (f: Finish): React.CSSProperties => ({
        width: 22,
        height: 22,
        borderRadius: 11,
        background: f.kind === "marble" ? "radial-gradient(circle at 30% 30%, " + f.a + " 40%, " + f.b + ")" : f.kind === "oak" ? "repeating-linear-gradient(90deg," + f.a + " 0 3px," + f.b + " 3px 4px)" : f.a,
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)",
    })

    return (
        <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background, fontFamily: "Pretendard, Inter, sans-serif", color: "#111" }}>
            <motion.div
                ref={host}
                initial={{ opacity: 0 }}
                animate={{ opacity: ready ? 1 : 0 }}
                transition={{ duration: 1.4, ease: "easeOut" }}
                style={{ position: "absolute", inset: 0, cursor: narrow ? "default" : dragging ? "grabbing" : "grab", touchAction: "pan-y" }}
            />
            {failed && fallback && <img src={typeof fallback === "string" ? fallback : fallback.src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />}
            {!ready && !failed && (
                <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.6, repeat: Infinity }} style={{ position: "absolute", left: "50%", top: "52%", transform: "translate(-50%,-50%)", fontSize: 12, letterSpacing: "0.16em", color: "#777" }}>
                    RENDERING…
                </motion.div>
            )}

            {/* headline */}
            <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1.1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                style={{ position: "absolute", left: pad, right: pad, top: narrow ? 88 : 120, maxWidth: 560, pointerEvents: "none" }}
            >
                <div style={{ fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", color: "#777", marginBottom: 14 }}>{eyebrow}</div>
                <h1 style={{ margin: 0, fontSize: narrow ? 32 : 54, lineHeight: 1.12, fontWeight: 600, letterSpacing: "-0.02em", wordBreak: "keep-all" }}>{title}</h1>
                <p style={{ margin: "16px 0 0", fontSize: narrow ? 14 : 16, lineHeight: 1.65, color: "#444", maxWidth: 440, wordBreak: "keep-all" }}>{text}</p>
                <div style={{ display: "flex", gap: 10, marginTop: 26, pointerEvents: "auto", flexWrap: "wrap" }}>
                    {primaryLabel && (
                        <motion.a whileHover={{ y: -2 }} href={primaryLink} style={{ padding: "13px 22px", borderRadius: 999, background: "#111", color: "#fff", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
                            {primaryLabel}
                        </motion.a>
                    )}
                    {secondaryLabel && (
                        <motion.a whileHover={{ y: -2 }} href={secondaryLink} style={{ padding: "13px 22px", borderRadius: 999, border: "1px solid rgba(17,17,17,0.25)", color: "#111", fontSize: 14, fontWeight: 500, textDecoration: "none", background: "rgba(255,255,255,0.5)" }}>
                            {secondaryLabel}
                        </motion.a>
                    )}
                </div>
            </motion.div>

            {/* configurator */}
            <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: ready ? 1 : 0, y: ready ? 0 : 24 }}
                transition={{ duration: 0.9, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}
                style={{ position: "absolute", left: pad, right: pad, bottom: narrow ? 20 : 36, display: "flex", flexDirection: narrow ? "column" : "row", gap: narrow ? 10 : 28, alignItems: narrow ? "stretch" : "flex-end", justifyContent: "space-between" }}
            >
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {[
                        ["상판", TOPS, top, setTop],
                        ["도어", DOORS, door, setDoor],
                    ].map(([label, list, val, set]: any) => (
                        <div key={label} style={{ display: "flex", alignItems: "center", gap: 8, overflowX: "auto", scrollbarWidth: "none" }}>
                            <span style={{ fontSize: 11, letterSpacing: "0.12em", color: "#777", width: 34, flex: "0 0 auto" }}>{label}</span>
                            {list.map((f: Finish, i: number) => (
                                <button key={f.name} onClick={() => set(i)} style={chip(val === i)}>
                                    <span style={swatch(f)} />
                                    {f.name}
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
                {!narrow && (
                    <div style={{ textAlign: "right", fontSize: 12, color: "#777", lineHeight: 1.7 }}>
                        <div style={{ color: "#111", fontWeight: 600, letterSpacing: "0.08em" }}>ISLAND · REAL-TIME RENDER</div>
                        드래그해서 돌려보고, 마감을 바꿔보세요
                    </div>
                )}
            </motion.div>
        </div>
    )
}

addPropertyControls(IslandStudio, {
    eyebrow: { type: ControlType.String, defaultValue: "Since 1964 · Made in Italy" },
    title: { type: ControlType.String, defaultValue: "세계가 선택한 이탈리아 주방" },
    text: { type: ControlType.String, displayTextArea: true, defaultValue: "" },
    primaryLabel: { type: ControlType.String, defaultValue: "견적 문의하기" },
    primaryLink: { type: ControlType.String, defaultValue: "/#consult" },
    secondaryLabel: { type: ControlType.String, defaultValue: "컬렉션 보기" },
    secondaryLink: { type: ControlType.String, defaultValue: "/collection" },
    background: { type: ControlType.Color, defaultValue: "#ECEAE5" },
    fallback: { type: ControlType.ResponsiveImage },
})
