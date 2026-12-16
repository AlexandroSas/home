import './style.css'
import hljs from 'highlight.js/lib/core'
import jsLang from 'highlight.js/lib/languages/javascript'
import bashLang from 'highlight.js/lib/languages/bash'
import cppLang from 'highlight.js/lib/languages/cpp'
import yamlLang from 'highlight.js/lib/languages/yaml'
import katex from 'katex'
import 'katex/dist/katex.min.css'

// ---------- Syntax highlighting + math ----------
hljs.registerLanguage('javascript', jsLang)
hljs.registerLanguage('bash', bashLang)
hljs.registerLanguage('glsl', cppLang) // GLSL is C-like enough for highlighting
hljs.registerLanguage('yaml', yamlLang)
document.querySelectorAll('pre code[class*="language-"]').forEach((el) => hljs.highlightElement(el))

document.querySelectorAll('.tex').forEach((el) => {
  katex.render(el.textContent.trim(), el, { displayMode: true, throwOnError: false })
})

// ---------- Shared constants (same values as src/main.js) ----------
const PHI = (1 + Math.sqrt(5)) / 2
const GA = 2 * Math.PI * (1 - 1 / PHI)
const dpr = Math.min(window.devicePixelRatio || 1, 2)
const COL = {
  purple: '#c9b6dc',
  warm: '#f5d0a9',
  blue: '#8fa8ff',
  grid: 'rgba(255,255,255,0.08)',
  text: '#9ca3af',
}
const FONT = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

const $ = (id) => document.getElementById(id)
const val = (id) => Number($(id).value)
const flag = (id) => $(id).checked

// ---------- Demo runner ----------
// Each demo owns a canvas. Animated demos run only while visible.
const list = []
const byId = {}

function demo(id, frame, { animate = false, pointer = false, click = false } = {}) {
  const canvas = $(id)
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
  if (click) canvas.addEventListener('pointerdown', () => { d.t0 = d.t })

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

// ---------- 04: Fibonacci ratio bars ----------
demo('c-fib', (d) => {
  const { ctx, w, h } = d
  const n = val('fib-n')
  const F = [1, 1]
  while (F.length < n) F.push(F[F.length - 1] + F[F.length - 2])
  const max = F[n - 1]
  const pad = 28
  const bw = (w - pad * 2) / n
  const yBase = h - 26
  const maxH = h * 0.42
  const yR = (r) => h * 0.42 - (r - 1) * h * 0.34

  ctx.font = FONT
  for (let i = 0; i < n; i++) {
    const bh = (F[i] / max) * maxH
    const x = pad + i * bw + bw * 0.15
    ctx.globalAlpha = 0.3 + 0.7 * (i / n)
    ctx.fillStyle = COL.purple
    ctx.fillRect(x, yBase - bh, bw * 0.7, bh)
    ctx.globalAlpha = 1
    ctx.fillStyle = COL.text
    ctx.fillText(String(F[i]), x, yBase + 14)
  }

  // Ratio F(n)/F(n-1) climbing toward phi.
  ctx.strokeStyle = COL.warm
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let i = 1; i < n; i++) {
    const x = pad + i * bw + bw / 2
    const y = yR(F[i] / F[i - 1])
    if (i === 1) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Dashed phi reference line.
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = 'rgba(245,208,169,0.5)'
  ctx.beginPath()
  ctx.moveTo(pad, yR(PHI))
  ctx.lineTo(w - pad, yR(PHI))
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = COL.warm
  ctx.fillText('φ ≈ 1.618', w - pad - 62, yR(PHI) - 6)
  ctx.fillText(`ratio F(${n})/F(${n - 1}) = ${(F[n - 1] / F[n - 2]).toFixed(5)}`, pad, 14)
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
    ctx.fillStyle = `hsl(${(i * 137.508) % 360}, 70%, 68%)`
    ctx.beginPath()
    ctx.arc(cx + r * Math.cos(th), cy + r * Math.sin(th), 2.2, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(`θ step = ${angleDeg.toFixed(3)}°`, 12, h - 12)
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
      ctx.strokeStyle = step === 8 ? 'rgba(201,182,220,0.22)' : 'rgba(245,208,169,0.16)'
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
    ctx.fillStyle = `hsla(${((i * 0.618034) % 1) * 360}, 70%, 70%, ${a})`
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
  for (const [dx, col] of [[-gap, '201,182,220'], [0, '245,208,169'], [gap, '143,168,255']]) {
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
  ctx.fillText('d: 0 → 0.5 (point radius)', left, h - 8)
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
  ctx.fillText('x(t), 0 → 6 s at 60 fps', pad, 14)
  ctx.fillStyle = COL.warm
  ctx.fillText(`settles ≈ ${(lastBig / 60).toFixed(2)} s`, w - pad - 130, 14)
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
    ctx.fillStyle = f > 0 ? `rgba(245,208,169,${0.3 + 0.7 * f})` : 'rgba(201,182,220,0.25)'
    ctx.beginPath()
    ctx.arc(cx + X * S, cy - Y * S, f > 0 ? 2.6 : 1.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Reach circle and hit marker.
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = 'rgba(143,168,255,0.5)'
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
  ctx.fillText(`hit = (${hx.toFixed(2)}, ${hy.toFixed(2)}, 0)   move the cursor here`, 12, h - 12)
}, { pointer: true })

// ---------- 08: Click ripple shell ----------
demo('c-ripple', (d) => {
  const { ctx, w, h, t, t0 } = d
  const cx = w / 2
  const cy = h / 2
  const m = Math.min(w, h)
  const U = m * 0.22      // shell speed, px per second
  const WID = m * 0.14    // shell width, px
  const K = 10            // kick strength, px
  const age = t - t0
  const live = age < 3.5
  const Rr = U * age

  if (live) {
    ctx.strokeStyle = 'rgba(201,182,220,0.3)'
    ctx.beginPath()
    ctx.arc(cx, cy, Rr, 0, Math.PI * 2)
    ctx.stroke()
  }

  const cols = 36
  const rows = 20
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = (w * (c + 0.5)) / cols
      const y = (h * (r + 0.5)) / rows
      const dx = x - cx
      const dy = y - cy
      const dist = Math.hypot(dx, dy) + 1e-6
      const diff = (dist - Rr) / WID
      let kick = 0
      if (live && Math.abs(diff) < 1) kick = Math.cos((diff * Math.PI) / 2) * K
      ctx.fillStyle = kick > 0.5 ? COL.warm : 'rgba(201,182,220,0.45)'
      ctx.beginPath()
      ctx.arc(x + (dx / dist) * kick, y + (dy / dist) * kick, 1.4 + Math.abs(kick) * 0.08, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.font = FONT
  ctx.fillStyle = COL.text
  ctx.fillText(live ? `shell radius ρ = ${Rr.toFixed(0)} px` : 'click the canvas to fire a ripple', 12, h - 12)
}, { animate: true, click: true })

// ---------- 3D hover tilt: eased lean toward the cursor ----------
const TILT_DEG = 4
const EASE = 0.12
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.querySelectorAll(".card, .demo, .tex").forEach((el) => {
    el.classList.add("tilt")
    // Bounds are cached on enter so the element's own tilt does not feed back into the maths.
    let rect = null
    let hovering = false
    let raf = 0
    const target = { x: 0, y: 0 }
    const cur = { x: 0, y: 0 }

    const step = () => {
      cur.x += (target.x - cur.x) * EASE
      cur.y += (target.y - cur.y) * EASE
      const settled = Math.abs(target.x - cur.x) < 0.01 && Math.abs(target.y - cur.y) < 0.01
      if (settled && !hovering) {
        cur.x = 0
        cur.y = 0
        el.style.transform = ""
        raf = 0
        return
      }
      el.style.transform = `perspective(900px) rotateX(${cur.x.toFixed(3)}deg) rotateY(${cur.y.toFixed(3)}deg)`
      raf = requestAnimationFrame(step)
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(step) }

    el.addEventListener("pointerenter", () => {
      rect = el.getBoundingClientRect()
      hovering = true
      el.classList.add("is-hover")
      kick()
    })
    el.addEventListener("pointermove", (e) => {
      if (!rect) return
      const px = (e.clientX - rect.left) / rect.width
      const py = (e.clientY - rect.top) / rect.height
      target.x = (py - 0.5) * 2 * TILT_DEG
      target.y = (0.5 - px) * 2 * TILT_DEG
      el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`)
      el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`)
      kick()
    })
    el.addEventListener("pointerleave", () => {
      hovering = false
      rect = null
      target.x = 0
      target.y = 0
      el.classList.remove("is-hover")
      kick()
    })
  })
}
