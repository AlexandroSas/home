import './style.css'
import hljs from 'highlight.js/lib/core'
import jsLang from 'highlight.js/lib/languages/javascript'
import bashLang from 'highlight.js/lib/languages/bash'
import cppLang from 'highlight.js/lib/languages/cpp'
import yamlLang from 'highlight.js/lib/languages/yaml'
import katex from 'katex'
import { tilt } from './tilt.js'
import { forward, NW, N_IN, HID, N_OUT, gauss } from './creatures.js'
import { i18n } from './i18n.js'
import { theme } from './theme.js'
import 'katex/dist/katex.min.css'

// ---------- Syntax highlighting + math ----------
hljs.registerLanguage('javascript', jsLang)
hljs.registerLanguage('bash', bashLang)
hljs.registerLanguage('glsl', cppLang) // GLSL is C-like enough for highlighting
hljs.registerLanguage('yaml', yamlLang)
document.querySelectorAll('pre code[class*="language-"]').forEach((el) => hljs.highlightElement(el))

document.querySelectorAll('.tex').forEach((el) => {
  katex.render(el.textContent.trim(), el, { displayMode: true, throwOnError: false, trust: true })
})

// ---------- Shared constants (same values as src/main.js) ----------
const PHI = (1 + Math.sqrt(5)) / 2
const GA = 2 * Math.PI * (1 - 1 / PHI)
const dpr = Math.min(window.devicePixelRatio || 1, 2)
// Palette follows the active theme (CSS variables in style.css).
const COL = { rgb: {}, hue: { base: 0, span: 360 } }
function readPalette() {
  const s = getComputedStyle(document.documentElement)
  const v = (n) => s.getPropertyValue(n).trim()
  COL.rgb = { accent: v('--accent-rgb'), accent2: v('--accent2-rgb'), link: v('--link-rgb'), alt: v('--alt-rgb') }
  COL.purple = `rgb(${COL.rgb.accent})`
  COL.warm = `rgb(${COL.rgb.accent2})`
  COL.blue = `rgb(${COL.rgb.link})`
  COL.text = `rgb(${v('--muted-rgb')})`
  COL.grid = 'rgba(255,255,255,0.08)'
  COL.hue = { base: parseFloat(v('--hue-base')), span: parseFloat(v('--hue-span')) }
  COL.sat = Math.round(parseFloat(v('--sat')) * 100)
}
const RGB = (key, a) => `rgba(${COL.rgb[key]},${a})`
readPalette()
const FONT = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

const $ = (id) => document.getElementById(id)
const val = (id) => { const e = $(id); return e ? Number(e.value) : 0 }
const flag = (id) => { const e = $(id); return e ? e.checked : false }

// ---------- Demo runner ----------
// Each demo owns a canvas. Animated demos run only while visible.
const list = []
const byId = {}

function demo(id, frame, { animate = false, pointer = false, click = false } = {}) {
  const canvas = $(id)
  if (!canvas) return null // this canvas is on another page
  const ctx = canvas.getContext('2d')
  const d = { id, canvas, ctx, frame, animate, visible: false, t: 0, t0: 0, w: 0, h: 0, mx: null, my: null }

  const size = () => {
    const r = canvas.getBoundingClientRect()
    d.w = r.width
    d.h = r.height
    canvas.width = Math.round(r.width * dpr)
    canvas.height = Math.round(r.height * dpr)
  }
  d.draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, d.w, d.h)
    frame(d)
  }

  size()
  if (pointer) {
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect()
      d.mx = e.clientX - r.left
      d.my = e.clientY - r.top
      if (!d.animate) d.draw()
    })
    canvas.addEventListener('pointerleave', () => {
      d.mx = null
      d.my = null
      if (!d.animate) d.draw()
    })
  }
  if (click) {
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect()
      d.ripples = d.ripples || []
      d.ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t0: d.t })
      if (d.ripples.length > 10) d.ripples.shift()
      if (!d.animate) d.draw()
    })
  }

  new IntersectionObserver(([entry]) => { d.visible = entry.isIntersecting }).observe(canvas)
  window.addEventListener('resize', () => { size(); d.draw() })

  byId[id] = d
  list.push(d)
  d.draw()
  return d
}

let last = performance.now()
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now
  for (const d of list) {
    if (d.animate && d.visible) {
      d.t += dt
      d.draw()
    }
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// Any control with data-redraw="<canvas id>" redraws its demo.
const redrawFrom = (e) => {
  const id = e.target.dataset.redraw
  if (id && byId[id] && !byId[id].animate) byId[id].draw()
}
document.addEventListener('input', redrawFrom)
document.addEventListener('change', redrawFrom)

// Preset buttons for the golden angle demo.
document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('phyl-angle').value = btn.dataset.preset
    byId['c-phyllo'].draw()
  })
})

// ---------- 04: Fibonacci ratio zig-zag over bars ----------
// Full ratio range 1 .. 2, tall canvas, no clamping.
demo('c-fib', (d) => {
  const { ctx, w, h } = d
  const n = val('fib-n')
  const F = [1, 1]
  while (F.length < n) F.push(F[F.length - 1] + F[F.length - 2])
  const pad = 40
  const bw = (w - pad * 2) / n
  const xOf = (i) => pad + i * bw + bw / 2

  const LO = 1
  const HI = 2
  const top = 34
  const bandH = h * 0.7
  const yR = (r) => top + (HI - r) / (HI - LO) * bandH
  const yBase = h - 24
  const maxH = h * 0.12

  ctx.font = FONT
  ctx.textBaseline = 'middle'

  // Scale lines every 0.1.
  ctx.strokeStyle = COL.grid
  ctx.lineWidth = 1
  ctx.fillStyle = COL.text
  for (let r = LO; r <= HI + 1e-9; r += 0.1) {
    ctx.beginPath()
    ctx.moveTo(pad, yR(r))
    ctx.lineTo(w - pad, yR(r))
    ctx.stroke()
    ctx.fillText(r.toFixed(1), 4, yR(r))
  }

  // Dashed phi reference line.
  ctx.setLineDash([5, 5])
  ctx.strokeStyle = RGB('accent2', 0.7)
  ctx.beginPath()
  ctx.moveTo(pad, yR(PHI))
  ctx.lineTo(w - pad, yR(PHI))
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = COL.warm
  ctx.fillText('φ ≈ 1.618', pad + 4, yR(PHI) - 11)

  // Zig-zag: ratio F(i)/F(i-1).
  ctx.strokeStyle = COL.warm
  ctx.lineWidth = 2.5
  ctx.beginPath()
  for (let i = 1; i < n; i++) {
    const x = xOf(i)
    const y = yR(F[i] / F[i - 1])
    if (i === 1) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  for (let i = 1; i < n; i++) {
    const r = F[i] / F[i - 1]
    const x = xOf(i)
    const y = yR(r)
    ctx.fillStyle = COL.warm
    ctx.beginPath()
    ctx.arc(x, y, 3.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = COL.text
    ctx.fillText(r.toFixed(3), x + 6, y - 10)
  }

  // Bars: the Fibonacci numbers, aligned under the ratio points.
  ctx.textBaseline = 'alphabetic'
  for (let i = 0; i < n; i++) {
    const bh = (F[i] / F[n - 1]) * maxH
    const x = xOf(i)
    ctx.globalAlpha = 0.35 + 0.65 * (i / n)
    ctx.fillStyle = COL.purple
    ctx.fillRect(x - bw * 0.35, yBase - bh, bw * 0.7, bh)
    ctx.globalAlpha = 1
    ctx.fillStyle = COL.text
    ctx.textAlign = 'center'
    ctx.fillText(String(F[i]), x, yBase + 14)
  }
  ctx.textAlign = 'start'

  ctx.fillStyle = COL.text
  ctx.fillText(`${i18n.t('cv.ratio')} F(${n})/F(${n - 1}) = ${(F[n - 1] / F[n - 2]).toFixed(5)}`, pad, 14)
}, {})

// ---------- 05: Phyllotaxis (flat golden spiral) ----------
demo('c-phyllo', (d) => {
  const { ctx, w, h } = d
  const N = 600
  const angleDeg = val('phyl-angle')
  const angle = (angleDeg * Math.PI) / 180
  const c = (Math.min(w, h) * 0.46) / Math.sqrt(N)
  const cx = w / 2
  const cy = h / 2
  for (let i = 0; i < N; i++) {
    const r = c * Math.sqrt(i)
    const th = i * angle
    ctx.fillStyle = `hsl(${COL.hue.base + ((i * 0.618034) % 1) * COL.hue.span}, ${COL.sat}%, 68%)`
    ctx.beginPath()
    ctx.arc(cx + r * Math.cos(th), cy + r * Math.sin(th), 2.2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(`${i18n.t('cv.step')} ${angleDeg.toFixed(3)}°`, 12, h - 12)
}, {})

// ---------- 05/06: Fibonacci sphere, projected ----------
demo('c-sphere', (d) => {
  const { ctx, w, h, t } = d
  const n = val('sph-n')
  const mode = $('sph-mode').value
  const links = flag('sph-links')

  // Rebuild points only when count or mode changes.
  const key = `${n}|${mode}`
  if (d.key !== key) {
    d.key = key
    d.pts = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      let x, y, z
      if (mode === 'golden') {
        y = 1 - (2 * i + 1) / n
        const r = Math.sqrt(1 - y * y)
        const a = GA * i
        x = Math.cos(a) * r
        z = Math.sin(a) * r
      } else {
        y = Math.random() * 2 - 1
        const r = Math.sqrt(1 - y * y)
        const a = Math.random() * Math.PI * 2
        x = Math.cos(a) * r
        z = Math.sin(a) * r
      }
      d.pts.set([x, y, z], i * 3)
    }
  }

  // Rotate around y (spin) and x (fixed tilt), then perspective project.
  const ay = t * 0.3
  const ax = 0.3
  const S = Math.min(w, h) * 0.38
  const cx = w / 2
  const cy = h / 2
  const P = new Float32Array(n * 2)
  const Z = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = d.pts[i * 3]
    const y = d.pts[i * 3 + 1]
    const z = d.pts[i * 3 + 2]
    const x1 = x * Math.cos(ay) + z * Math.sin(ay)
    const z1 = -x * Math.sin(ay) + z * Math.cos(ay)
    const y2 = y * Math.cos(ax) - z1 * Math.sin(ax)
    const z2 = y * Math.sin(ax) + z1 * Math.cos(ax)
    const f = 4 / (4 - z2)
    P[i * 2] = cx + x1 * f * S
    P[i * 2 + 1] = cy + y2 * f * S
    Z[i] = z2
  }

  if (links) {
    ctx.lineWidth = 1
    for (const step of [8, 13]) {
      ctx.strokeStyle = step === 8 ? RGB('accent', 0.22) : RGB('accent2', 0.16)
      for (let i = 0; i + step < n; i++) {
        ctx.beginPath()
        ctx.moveTo(P[i * 2], P[i * 2 + 1])
        ctx.lineTo(P[(i + step) * 2], P[(i + step) * 2 + 1])
        ctx.stroke()
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const a = 0.25 + (0.75 * (Z[i] + 1)) / 2
    ctx.fillStyle = `hsla(${COL.hue.base + ((i * 0.618034) % 1) * COL.hue.span}, ${COL.sat}%, 70%, ${a})`
    ctx.beginPath()
    ctx.arc(P[i * 2], P[i * 2 + 1], 1.6, 0, Math.PI * 2)
    ctx.fill()
  }
}, { animate: true })

// ---------- 06: Glow sprites + falloff curve ----------
demo('c-glow', (d) => {
  const { ctx, w, h } = d
  const gap = val('glow-gap')
  const cx = w / 2
  const cy = h * 0.36
  const r = Math.min(w, h) * 0.13

  ctx.globalCompositeOperation = 'lighter'
  for (const [dx, col] of [[-gap, COL.rgb.accent], [0, COL.rgb.accent2], [gap, COL.rgb.link]]) {
    const x = cx + dx * r * 1.6
    const g = ctx.createRadialGradient(x, cy, 0, x, cy, r)
    g.addColorStop(0, `rgba(${col},1)`)
    g.addColorStop(0.5, `rgba(${col},0.35)`)
    g.addColorStop(1, `rgba(${col},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, cy, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'

  // Falloff plot: a(d) = smoothstep(0.5, 0, d), alpha = a².
  const left = 28
  const right = w - 16
  const top = h * 0.62
  const bot = h - 26
  const smooth = (x) => {
    const t = Math.min(1, Math.max(0, (0.5 - x) / 0.5))
    return t * t * (3 - 2 * t)
  }
  ctx.strokeStyle = COL.grid
  ctx.beginPath()
  ctx.moveTo(left, bot)
  ctx.lineTo(right, bot)
  ctx.stroke()
  const plot = (fn, color) => {
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i <= 60; i++) {
      const x = i / 60 / 2 // d from 0 to 0.5
      const px = left + (x / 0.5) * (right - left)
      const py = bot - fn(x) * (bot - top)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
  }
  plot(smooth, COL.purple)
  plot((x) => smooth(x) ** 2, COL.warm)
  ctx.font = FONT
  ctx.fillStyle = COL.purple
  ctx.fillText('a = smoothstep(0.5, 0, d)', left, top - 8)
  ctx.fillStyle = COL.warm
  ctx.fillText('alpha = a²', right - 80, bot - 6)
  ctx.fillStyle = COL.text
  ctx.fillText(i18n.t('cv.radius'), left, h - 8)
}, {})

// ---------- 07: Spring + damping, one particle ----------
demo('c-spring', (d) => {
  const { ctx, w, h } = d
  const k = val('spr-k')
  const damp = val('spr-d')
  const pad = 34
  const L = w - pad * 2
  const mid = h / 2
  const A = h / 2 - 20
  const steps = 360 // 6 s at 60 fps

  ctx.strokeStyle = COL.grid
  ctx.beginPath()
  ctx.moveTo(pad, mid)
  ctx.lineTo(w - pad, mid)
  ctx.stroke()

  let x = 1
  let v = 0
  let lastBig = 0
  ctx.strokeStyle = COL.purple
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 0; i <= steps; i++) {
    if (i > 0) {
      v = damp * (v + k * (0 - x)) // v ← δ(v + k(h − x))
      x = x + v                    // x ← x + v
      if (Math.abs(x) > 0.02) lastBig = i
    }
    const px = pad + (i / steps) * L
    const py = mid - x * A
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.stroke()

  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(i18n.t('cv.time'), pad, 14)
  ctx.fillStyle = COL.warm
  ctx.fillText(`${i18n.t('cv.settle')} ${(lastBig / 60).toFixed(2)} s`, w - pad - 130, 14)
}, {})

// ---------- 08: Cursor on the z = 0 plane ----------
demo('c-ray', (d) => {
  const { ctx, w, h } = d
  const cx = w / 2
  const cy = h / 2
  const S = (Math.min(w, h) * 0.46) / 3 // world radius 3 -> 46% of the box
  const R = 1.4                          // REACH, world units

  // Hit on the z = 0 plane. Hover moves it; default sits off-centre.
  const hx = d.mx === null ? -1.1 : (d.mx - cx) / S
  const hy = d.my === null ? 0.9 : -(d.my - cy) / S

  const N = 500
  for (let i = 0; i < N; i++) {
    const y0 = 1 - (2 * i + 1) / N
    const r0 = Math.sqrt(1 - y0 * y0)
    const a = GA * i
    const X = Math.cos(a) * r0 * 3
    const Y = y0 * 3
    const Z = Math.sin(a) * r0 * 3
    const d2 = (X - hx) ** 2 + (Y - hy) ** 2 + Z * Z
    const f = d2 < R * R ? (1 - d2 / (R * R)) ** 2 : 0
    ctx.fillStyle = f > 0 ? `rgba(${COL.rgb.accent2},${0.3 + 0.7 * f})` : RGB('accent', 0.25)
    ctx.beginPath()
    ctx.arc(cx + X * S, cy - Y * S, f > 0 ? 2.6 : 1.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Reach circle and hit marker.
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = RGB('link', 0.5)
  ctx.beginPath()
  ctx.arc(cx + hx * S, cy - hy * S, R * S, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = COL.blue
  ctx.beginPath()
  ctx.arc(cx + hx * S, cy - hy * S, 4, 0, Math.PI * 2)
  ctx.fill()

  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(`${i18n.t('cv.hit')} (${hx.toFixed(2)}, ${hy.toFixed(2)}, 0)   ${i18n.t('cv.move')}`, 12, h - 12)
}, { pointer: true })

// ---------- 08: Click ripple height field (superposition) ----------
// h(x,t) = sum over rings k of A cos(pi/2 (d_k - rho_k)/w) / sqrt(1 + d_k), only where |d_k - rho_k| < w.
// Rings add linearly, so a crossing point gets the sum of both heights.
demo('c-ripple', (d) => {
  const { ctx, w, h, t } = d
  const m = Math.min(w, h)
  const U = m * 0.22      // ring speed, px per second
  const WID = m * 0.14    // ring width w, px
  const A = 14            // amplitude, px
  // Ring lives until its front passes the farthest canvas corner from its origin.
  const reach = (rp) => Math.hypot(Math.max(rp.x, w - rp.x), Math.max(rp.y, h - rp.y))
  const rings = (d.ripples || []).filter((rp) => U * (t - rp.t0) < reach(rp))
  d.ripples = rings

  for (const rp of rings) {
    ctx.strokeStyle = RGB('accent', 0.3)
    ctx.beginPath()
    ctx.arc(rp.x, rp.y, U * (t - rp.t0), 0, Math.PI * 2)
    ctx.stroke()
  }

  const cols = 36
  const rows = 20
  let peak = 0
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = (w * (c + 0.5)) / cols
      const y0 = (h * (r + 0.5)) / rows
      let H = 0
      for (const rp of rings) {
        const dx = x - rp.x
        const dy = y0 - rp.y
        const dist = Math.hypot(dx, dy)
        const diff = (dist - U * (t - rp.t0)) / WID
        if (Math.abs(diff) < 1) H += (Math.cos((diff * Math.PI) / 2) * A) / Math.sqrt(1 + (10 * dist) / m)
      }
      peak = Math.max(peak, Math.abs(H))
      ctx.fillStyle = Math.abs(H) > A * 0.5 ? COL.warm : RGB('accent', 0.45)
      ctx.beginPath()
      ctx.arc(x, y0 - H, 1.4 + Math.abs(H) * 0.08, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(rings.length ? `${i18n.t('cv.shell')} × ${rings.length} · max h ${peak.toFixed(1)} px` : i18n.t('cv.fire'), 12, h - 12)
}, { animate: true, click: true })

// Tilt is off by default. Turn on with tilt.attach() in the console.
window.tilt = tilt

// Re-draw static canvases in the new language.
window.addEventListener('langchange', () => list.forEach((d) => { if (!d.animate) d.draw() }))

window.addEventListener('themechange', () => { readPalette(); list.forEach((x) => x.draw()) })

// ---------- Golden torus (project 2 on the homepage) ----------
// Same constants as src/main.js: R, r, flow rate. Only the maths here, not the render loop.
const TR = 2.3
const Tr = 0.85
const TFLOW = 0.25
const TAU2 = Math.PI * 2
const frac = (x) => x - Math.floor(x)
// Point i on the torus at flow time t. u: around the ring, v: around the tube.
function torusPt(i, t) {
  const u0 = TAU2 * frac(i / PHI)
  const v = TAU2 * frac(i / (PHI * PHI))
  const u = u0 + TFLOW * (1 + 0.5 * Math.cos(v)) * t
  const ring = TR + Tr * Math.cos(v)
  return { x: ring * Math.cos(u), y: ring * Math.sin(u), z: Tr * Math.sin(v), v, u0 }
}
// Point i on the sphere, radius 3 (same golden-angle layout as the homepage).
function spherePt(i, N) {
  const y = 1 - (2 * i + 1) / N
  const r = Math.sqrt(1 - y * y)
  const a = GA * i
  return { x: Math.cos(a) * r * 3, y: y * 3, z: Math.sin(a) * r * 3 }
}

// Top view, tilted, slowly turning. Inner and outer tube get different colours.
demo('c-torus-param', (d) => {
  const { ctx, w, h, t } = d
  const N = 610
  const sc = (Math.min(w, h) * 0.36) / 3.2
  const cx = w / 2
  const cy = h / 2
  const tilt = 0.7
  const spin = t * 0.15
  const pts = []
  for (let i = 0; i < N; i++) {
    const p = torusPt(i, 0)
    const x = p.x * Math.cos(spin) - p.y * Math.sin(spin)
    const y = p.x * Math.sin(spin) + p.y * Math.cos(spin)
    const ya = y * Math.cos(tilt) - p.z * Math.sin(tilt)
    const depth = y * Math.sin(tilt) + p.z * Math.cos(tilt)
    pts.push({ sx: cx + x * sc, sy: cy - ya * sc, depth, v: p.v })
  }
  pts.sort((a, b) => a.depth - b.depth)
  for (const q of pts) {
    ctx.fillStyle = Math.cos(q.v) > 0 ? RGB('accent', 0.85) : RGB('accent2', 0.7)
    ctx.beginPath()
    ctx.arc(q.sx, q.sy, 1.6, 0, TAU2)
    ctx.fill()
  }
  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(`N = ${N} · R = ${TR} · r = ${Tr}`, 12, h - 12)
}, { animate: true })

// Flat top view: each point drifts around the ring at its own speed.
demo('c-torus-flow', (d) => {
  const { ctx, w, h, t } = d
  const N = 610
  const sc = (Math.min(w, h) * 0.36) / 3.2
  const cx = w / 2
  const cy = h / 2
  // Guide rings at the inner and outer edge of the tube.
  ctx.strokeStyle = RGB('link', 0.25)
  for (const rr of [TR - Tr, TR + Tr]) {
    ctx.beginPath()
    ctx.arc(cx, cy, rr * sc, 0, TAU2)
    ctx.stroke()
  }
  for (let i = 0; i < N; i++) {
    const p = torusPt(i, t)
    const inner = Math.cos(p.v) < 0
    ctx.fillStyle = inner ? COL.warm : RGB('accent', 0.8)
    ctx.beginPath()
    ctx.arc(cx + p.x * sc, cy - p.y * sc, inner ? 1.9 : 1.5, 0, TAU2)
    ctx.fill()
  }
  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText('ω(v) = 0.25 · (1 + ½ cos v) rad/s · inner in warm', 12, h - 12)
}, { animate: true })

// Morph: front projection, blend of sphere and torus driven by the slider.
const morphDemo = demo('c-torus-morph', (d) => {
  const { ctx, w, h } = d
  const N = 610
  const e = val('torus-mix')
  const sc = (Math.min(w, h) * 0.36) / 3.2
  const cx = w / 2
  const cy = h / 2
  for (let i = 0; i < N; i++) {
    const s0 = spherePt(i, N)
    const t0 = torusPt(i, 0)
    const x = s0.x * (1 - e) + t0.x * e
    const y = s0.y * (1 - e) + t0.y * e
    ctx.fillStyle = e < 0.5 ? RGB('accent', 0.8) : COL.warm
    ctx.beginPath()
    ctx.arc(cx + x * sc, cy - y * sc, 1.6, 0, TAU2)
    ctx.fill()
  }
  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(`e = ${e.toFixed(2)} · ${e < 0.5 ? 'sphere' : 'torus'}`, 12, h - 12)
})
if (morphDemo && $('torus-mix')) $('torus-mix').addEventListener('input', () => morphDemo.draw())

// ---------- Colony: brain and learning (project 3 on the homepage) ----------
// Seeded noise so the brain demo has the same weights on every load.
let seed = 7
const rnd = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const brainW = new Float32Array(NW)
for (let j = 0; j < NW; j++) brainW[j] = (rnd() * 2 - 1) * 0.9
const brainHid = new Float32Array(HID)
const brainOut = new Float32Array(N_OUT)
const brainIn = new Float32Array(N_IN)

// Layer positions in a canvas: inputs left, outputs right.
const layerX = (l, w) => w * (0.14 + 0.72 * (l / 2))
const layerY = (i, n, h) => h * (0.12 + (0.76 * (i + 0.5)) / n)

demo('c-brain', (d) => {
  const { ctx, w, h, t } = d
  // Sensors sweep around the arena, so the activations move.
  brainIn[0] = Math.cos(t * 0.8)
  brainIn[1] = Math.sin(t * 0.8)
  brainIn[2] = 0.5 + 0.5 * Math.sin(t * 0.3)
  brainIn[3] = Math.cos(t * 0.5)
  brainIn[4] = Math.sin(t * 0.5)
  brainIn[5] = -0.4
  brainIn[6] = 0.3
  brainIn[7] = Math.sin(t * 0.2)
  brainIn[8] = Math.cos(t * 0.2)
  forward(brainW, 0, brainIn, brainOut, brainHid)

  const layers = [
    { n: N_IN, v: brainIn },
    { n: HID, v: brainHid },
    { n: N_OUT, v: brainOut },
  ]
  // Edges: input to hidden, hidden to output. Weight sign picks the colour.
  const b1 = N_IN * HID
  const w2 = b1 + HID
  ctx.lineWidth = 1
  for (let hI = 0; hI < HID; hI++) {
    for (let i = 0; i < N_IN; i++) {
      const wt = brainW[hI * N_IN + i]
      ctx.strokeStyle = wt > 0 ? RGB('accent', Math.min(0.35, Math.abs(wt) * 0.3)) : RGB('link', Math.min(0.3, Math.abs(wt) * 0.3))
      ctx.beginPath()
      ctx.moveTo(layerX(0, w), layerY(i, N_IN, h))
      ctx.lineTo(layerX(1, w), layerY(hI, HID, h))
      ctx.stroke()
    }
  }
  for (let o = 0; o < N_OUT; o++) {
    for (let hI = 0; hI < HID; hI++) {
      const wt = brainW[w2 + o * HID + hI] // W2 row o, column hI
      ctx.strokeStyle = wt > 0 ? RGB('accent', Math.min(0.35, Math.abs(wt) * 0.3)) : RGB('link', Math.min(0.3, Math.abs(wt) * 0.3))
      ctx.beginPath()
      ctx.moveTo(layerX(1, w), layerY(hI, HID, h))
      ctx.lineTo(layerX(2, w), layerY(o, N_OUT, h))
      ctx.stroke()
    }
  }
  // Nodes: brightness is the activation.
  layers.forEach((L, l) => {
    for (let i = 0; i < L.n; i++) {
      const a = Math.min(1, Math.abs(L.v[i]))
      ctx.fillStyle = L.v[i] >= 0 ? RGB('accent2', 0.3 + 0.7 * a) : RGB('link', 0.3 + 0.7 * a)
      ctx.beginPath()
      ctx.arc(layerX(l, w), layerY(i, L.n, h), 4 + 3 * a, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  const names = ['steer x', 'steer y', 'bend', 'breath']
  ctx.font = FONT
  ctx.fillStyle = COL.text
  for (let o = 0; o < N_OUT; o++) {
    ctx.fillText(names[o] + ' ' + brainOut[o].toFixed(2), layerX(2, w) + 12, layerY(o, N_OUT, h) + 4)
  }
  ctx.fillText('9 inputs · 10 tanh · 4 tanh', 12, h - 12)
}, { animate: true })

// Evolution strategy on a toy job: fit sin(2x) with a 9-10-4 net, one candidate per frame.
const esFit = { parent: new Float32Array(NW), parentScore: -Infinity, sigma: 0.2, cand: new Float32Array(NW), hist: [], gens: 0 }
for (let j = 0; j < NW; j++) esFit.parent[j] = (rnd() * 2 - 1) * 0.5
const esXs = Array.from({ length: 16 }, (_, i) => -2 + (4 * i) / 15)
const esIn = new Float32Array(N_IN)
const esOut = new Float32Array(N_OUT)
const esHid = new Float32Array(HID)
// Score: negative mean squared error over the sample points.
const esScore = (wv) => {
  let err = 0
  for (const x of esXs) {
    esIn.fill(0)
    esIn[0] = x / 2
    forward(wv, 0, esIn, esOut, esHid)
    const pred = esOut[0] * 1.5
    const diff = pred - Math.sin(2 * x)
    err += diff * diff
  }
  return -err / esXs.length
}
const esStep = () => {
  for (let j = 0; j < NW; j++) esFit.cand[j] = esFit.parent[j] + esFit.sigma * gauss()
  const sc = esScore(esFit.cand)
  if (sc > esFit.parentScore) {
    esFit.parent.set(esFit.cand)
    esFit.parentScore = sc
    esFit.sigma = Math.min(0.5, esFit.sigma * 1.15)
  } else {
    esFit.sigma = Math.max(0.01, esFit.sigma * 0.92)
  }
  esFit.gens++
  esFit.hist.push(esFit.parentScore)
  if (esFit.hist.length > 400) esFit.hist.shift()
}

demo('c-learn', (d) => {
  const { ctx, w, h } = d
  for (let k = 0; k < 4; k++) esStep()
  const top = h * 0.08
  const plotH = h * 0.4
  // Top: target sin(2x) and the net's prediction.
  const px = (x) => ((x + 2) / 4) * w * 0.94 + w * 0.03
  const py = (y) => top + plotH / 2 - y * (plotH / 2) * 0.9
  ctx.strokeStyle = COL.grid
  ctx.beginPath(); ctx.moveTo(0, py(0)); ctx.lineTo(w, py(0)); ctx.stroke()
  ctx.strokeStyle = RGB('link', 0.9)
  ctx.beginPath()
  for (let i = 0; i <= 80; i++) {
    const x = -2 + (4 * i) / 80
    const y = Math.sin(2 * x)
    i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y))
  }
  ctx.stroke()
  ctx.strokeStyle = COL.warm
  ctx.beginPath()
  for (let i = 0; i <= 80; i++) {
    const x = -2 + (4 * i) / 80
    esIn.fill(0)
    esIn[0] = x / 2
    forward(esFit.parent, 0, esIn, esOut, esHid)
    const y = esOut[0] * 1.5
    i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y))
  }
  ctx.stroke()
  // Bottom: score history, best so far.
  const baseY = h * 0.92
  const lossTop = h * 0.56
  ctx.strokeStyle = RGB('accent', 0.9)
  ctx.beginPath()
  const H = esFit.hist
  for (let i = 0; i < H.length; i++) {
    const x = (i / 400) * w * 0.94 + w * 0.03
    const y = baseY - Math.min(1, -H[i] / 1.5) * (baseY - lossTop)
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
  }
  ctx.stroke()
  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText('gen ' + esFit.gens + ' · score ' + esFit.parentScore.toFixed(3) + ' · sigma ' + esFit.sigma.toFixed(3), 12, h - 12)
}, { animate: true })
