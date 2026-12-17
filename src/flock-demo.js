// Interactive flock for the project 05 build log. Same rules as the homepage flock, drawn in 2D
// with overlays: 330 degree field of view, neighbour radius, collisions, and the pointer ray.

const cv = document.getElementById('f-demo')
if (cv) {
  const ctx = cv.getContext('2d')
  const DPR = Math.min(window.devicePixelRatio || 1, 2)
  const CW = 800
  const CH = 420
  cv.width = CW * DPR
  cv.height = CH * DPR
  // .demo-canvas sets a fixed height; override it so the drawing keeps its aspect ratio (top view, not squashed).
  cv.style.width = "100%"
  cv.style.height = "auto"
  cv.style.aspectRatio = `${CW} / ${CH}`
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0)

  // Same constants as src/main.js (world units). The scale maps world units to pixels.
  const N = 40
  const R = 0.9            // neighbour radius
  const RS = 0.3           // separation radius
  const FOV_COS = Math.cos((330 / 2) * Math.PI / 180)
  const RAY = 1.5          // pointer attraction radius
  const KICK = 2.5         // click scatter radius
  const SCALE = 58         // px per world unit
  const HX = CW / 2 / SCALE
  const HY = CH / 2 / SCALE
  const L = 0.22           // triangle length (drawn larger than the homepage for legibility)
  const WD = 0.09          // triangle half-width

  const x = new Float32Array(N)
  const y = new Float32Array(N)
  const vx = new Float32Array(N)
  const vy = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    x[i] = (Math.random() * 2 - 1) * HX * 0.6
    y[i] = (Math.random() * 2 - 1) * HY * 0.6
    vx[i] = (Math.random() * 2 - 1) * 0.8
    vy[i] = (Math.random() * 2 - 1) * 0.8
  }

  const on = { fov: true, radius: true, collide: true, ray: true, colour: true }
  let sel = 0
  let pointer = null          // world coords of the pointer, null when outside
  let kick = null             // pending scatter at world coords
  const inv = (px, py) => [(px - CW / 2) / SCALE, (CH / 2 - py) / SCALE]
  const toPx = (wx, wy) => [CW / 2 + wx * SCALE, CH / 2 - wy * SCALE]

  const toggles = [...document.querySelectorAll('[data-f]')]
  toggles.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(on[btn.dataset.f]))
    btn.addEventListener('click', () => {
      on[btn.dataset.f] = !on[btn.dataset.f]
      btn.setAttribute('aria-pressed', String(on[btn.dataset.f]))
    })
  })

  const rect = () => cv.getBoundingClientRect()
  cv.addEventListener('pointermove', (e) => {
    const r = rect()
    const [wx, wy] = inv((e.clientX - r.left) * (CW / r.width), (e.clientY - r.top) * (CH / r.height))
    pointer = [wx, wy]
  })
  cv.addEventListener('pointerleave', () => { pointer = null })
  cv.addEventListener('pointerdown', (e) => {
    const r = rect()
    const [wx, wy] = inv((e.clientX - r.left) * (CW / r.width), (e.clientY - r.top) * (CH / r.height))
    kick = [wx, wy]
    let best = 0.5
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(x[i] - wx, y[i] - wy)
      if (d < best) { best = d; sel = i }
    }
  })

  const step = (dt) => {
    for (let i = 0; i < N; i++) {
      let n = 0
      let ax = 0, ay = 0, cx = 0, cy = 0, sx = 0, sy = 0
      const hs = Math.hypot(vx[i], vy[i]) || 1e-6
      const hx = vx[i] / hs
      const hy = vy[i] / hs
      for (let j = 0; j < N; j++) {
        if (j === i) continue
        const dx = x[j] - x[i]
        const dy = y[j] - y[i]
        const d2 = dx * dx + dy * dy
        if (d2 >= R * R || d2 === 0) continue
        const d = Math.sqrt(d2)
        if (dx * hx + dy * hy < FOV_COS * d) continue // outside the field of view
        n++
        ax += vx[j]; ay += vy[j]
        cx += x[j]; cy += y[j]
        if (d2 < RS * RS) { sx -= dx / d2; sy -= dy / d2 }
      }
      let fx = sx * 1.6
      let fy = sy * 1.6
      if (n > 0) {
        fx += (ax / n - vx[i]) * 1.2 + (cx / n - x[i]) * 0.6
        fy += (ay / n - vy[i]) * 1.2 + (cy / n - y[i]) * 0.6
      }
      if (Math.abs(x[i]) > 0.8 * HX) fx -= Math.sign(x[i]) * (Math.abs(x[i]) - 0.8 * HX) * 4
      if (Math.abs(y[i]) > 0.8 * HY) fy -= Math.sign(y[i]) * (Math.abs(y[i]) - 0.8 * HY) * 4
      if (pointer) {
        const dx = pointer[0] - x[i]
        const dy = pointer[1] - y[i]
        const d = Math.hypot(dx, dy)
        if (d < RAY && d > 0) { fx += (dx / d) * 1.2; fy += (dy / d) * 1.2 }
      }
      vx[i] += fx * dt
      vy[i] += fy * dt
    }
    if (kick) {
      for (let i = 0; i < N; i++) {
        const dx = x[i] - kick[0]
        const dy = y[i] - kick[1]
        const d = Math.hypot(dx, dy)
        if (d < KICK && d > 0) { vx[i] += (dx / d) * 2; vy[i] += (dy / d) * 2 }
      }
      kick = null
    }
    for (let i = 0; i < N; i++) {
      const sp = Math.hypot(vx[i], vy[i]) || 1e-6
      const target = Math.min(1.5, Math.max(0.5, sp))
      vx[i] *= target / sp
      vy[i] *= target / sp
      x[i] += vx[i] * dt
      y[i] += vy[i] * dt
    }
  }

  // Heading -> hue, same mapping as the homepage: h = heading / 2pi + 1/2, hue = base + span * h.
  // The demo uses base 250 and span 110 so the wheel stays in blues and violets.
  const headingOf = (i) => Math.atan2(vy[i], vx[i])
  const hOf = (i) => headingOf(i) / (2 * Math.PI) + 0.5
  const boidFill = (i, light) => on.colour
    ? `hsl(${(250 + 110 * hOf(i)) % 360}, 75%, ${light}%)`
    : 'rgb(190,180,230)'

  const drawBoid = (i, colour, alpha) => {
    const sp = Math.hypot(vx[i], vy[i]) || 1e-6
    const ux = vx[i] / sp
    const uy = vy[i] / sp
    const [tx, ty] = toPx(x[i] + ux * L, y[i] + uy * L)
    const bx = x[i] - ux * L * 0.4
    const by = y[i] - uy * L * 0.4
    const [lx, ly] = toPx(bx - uy * WD, by + ux * WD)
    const [rx, ry] = toPx(bx + uy * WD, by - ux * WD)
    ctx.globalAlpha = alpha
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.moveTo(tx, ty)
    ctx.lineTo(lx, ly)
    ctx.lineTo(rx, ry)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1
  }

  const circle = (wx, wy, r, style, dash) => {
    const [px, py] = toPx(wx, wy)
    ctx.beginPath()
    ctx.arc(px, py, r * SCALE, 0, Math.PI * 2)
    ctx.setLineDash(dash || [])
    ctx.strokeStyle = style
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.setLineDash([])
  }

  const label = (text, wx, wy, colour) => {
    const [px, py] = toPx(wx, wy)
    ctx.font = '11px ui-monospace, Consolas, monospace'
    ctx.fillStyle = colour
    ctx.fillText(text, px, py)
  }

  const draw = () => {
    ctx.fillStyle = '#0b0a14'
    ctx.fillRect(0, 0, CW, CH)

    // Walls: soft-wall zone and the field edge.
    const [ax, ay] = toPx(-HX * 0.8, HY * 0.8)
    const [bx, by] = toPx(HX * 0.8, -HY * 0.8)
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.setLineDash([4, 4])
    ctx.strokeRect(ax, ay, bx - ax, by - ay)
    ctx.setLineDash([])

    // Collisions: boids closer than the separation radius, ringed red.
    if (on.collide) {
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          if (Math.hypot(x[i] - x[j], y[i] - y[j]) < RS) {
            circle(x[i], y[i], RS / 2, 'rgba(255,80,90,0.9)')
            circle(x[j], y[j], RS / 2, 'rgba(255,80,90,0.9)')
          }
        }
      }
    }

    // Pointer raycast: the hit point on the plane, the attraction radius, and pulled boids.
    if (on.ray && pointer) {
      const [px, py] = toPx(pointer[0], pointer[1])
      circle(pointer[0], pointer[1], RAY, 'rgba(120,200,255,0.35)', [3, 4])
      ctx.fillStyle = 'rgba(120,200,255,0.9)'
      ctx.beginPath()
      ctx.arc(px, py, 3, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < N; i++) {
        const d = Math.hypot(pointer[0] - x[i], pointer[1] - y[i])
        if (d < RAY) {
          const [qx, qy] = toPx(x[i], y[i])
          ctx.strokeStyle = 'rgba(120,200,255,0.25)'
          ctx.beginPath()
          ctx.moveTo(qx, qy)
          ctx.lineTo(px, py)
          ctx.stroke()
        }
      }
      label('ray → plane hit', pointer[0] + 0.08, pointer[1] - 0.12, 'rgba(120,200,255,0.9)')
    }

    // Boids.
    for (let i = 0; i < N; i++) if (i !== sel) drawBoid(i, boidFill(i, 66), 0.75)

    // Selected boid: field of view, neighbour radius, neighbour links.
    const sp = Math.hypot(vx[sel], vy[sel]) || 1e-6
    const hx = vx[sel] / sp
    const hy = vy[sel] / sp
    const heading = Math.atan2(hy, hx)
    const [sx, sy] = toPx(x[sel], y[sel])
    if (on.radius) circle(x[sel], y[sel], R, 'rgba(255,255,255,0.35)', [4, 4])
    if (on.fov) {
      // Seen cone: 330 degrees. Blind wedge: the 30 degrees behind, drawn red.
      const r = R * SCALE
      ctx.fillStyle = 'rgba(120,255,160,0.10)'
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.arc(sx, sy, r, -heading - (165 * Math.PI) / 180, -heading + (165 * Math.PI) / 180, false) // canvas y is flipped
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = 'rgba(255,80,90,0.12)'
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      const a0 = -heading - (15 * Math.PI) / 180 + Math.PI
      const a1 = -heading + (15 * Math.PI) / 180 + Math.PI
      ctx.arc(sx, sy, r, a0, a1, false)
      ctx.closePath()
      ctx.fill()
    }
    for (let j = 0; j < N; j++) {
      if (j === sel) continue
      const dx = x[j] - x[sel]
      const dy = y[j] - y[sel]
      const d2 = dx * dx + dy * dy
      if (d2 >= R * R) continue
      const d = Math.sqrt(d2)
      const seen = dx * hx + dy * hy >= FOV_COS * d
      const [qx, qy] = toPx(x[j], y[j])
      ctx.strokeStyle = seen ? 'rgba(120,255,160,0.8)' : 'rgba(255,255,255,0.25)'
      ctx.setLineDash(seen ? [] : [3, 3])
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(qx, qy)
      ctx.stroke()
      ctx.setLineDash([])
      if (seen) drawBoid(j, boidFill(j, 66), 0.9)
    }
    drawBoid(sel, boidFill(sel, 80), 1)
    label('selected', x[sel] + 0.25, y[sel] + 0.25, 'rgba(255,220,120,0.9)')
    const ro = document.getElementById('f-readout')
    if (ro) {
      const deg = ((heading * 180 / Math.PI) + 360) % 360
      const hv = hOf(sel)
      ro.textContent = `selected heading ${deg.toFixed(0)}°  →  h ${hv.toFixed(2)}  →  hue ${((250 + 110 * hv) % 360).toFixed(0)}°`
    }
    label('330° view · green seen · dashed ignored', -HX + 0.2, -HY + 0.3, 'rgba(255,255,255,0.5)')
  }

  let last = performance.now()
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    step(dt)
    draw()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
