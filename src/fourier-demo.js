// Fourier visualizer for the build log: a signal (or a drawn path) is sampled, the DFT gives
// complex coefficients c_n, and the epicycle chain sum_n c_n e^(i n t) redraws it. Top terms by |c_n|.

const cv = document.getElementById('fo-demo')
if (cv) {
  const W = 800
  const H = 420
  const N = 512                       // samples
  const KMAX = 120                    // harmonics kept in the DFT
  const TRACE = 900                   // trace points kept on screen
  const ctx = cv.getContext('2d')
  const DPR = Math.min(window.devicePixelRatio || 1, 2)
  cv.width = W * DPR
  cv.height = H * DPR
  cv.style.width = '100%'
  cv.style.height = 'auto'
  cv.style.aspectRatio = `${W} / ${H}`
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0)

  const sel = document.getElementById('fo-mode')
  const terms = document.getElementById('fo-terms')
  const speed = document.getElementById('fo-speed')
  const ro = document.getElementById('fo-readout')
  const TAU = Math.PI * 2

  // Signals: t in [0, 2 pi). Each returns a complex sample {re, im}.
  const SIGNALS = {
    square: (t) => ({ re: Math.sin(t) >= 0 ? 1 : -1, im: 0 }),
    sawtooth: (t) => ({ re: t / Math.PI - 1, im: 0 }),
    triangle: (t) => ({ re: t < Math.PI ? 2 * t / Math.PI - 1 : 3 - 2 * t / Math.PI, im: 0 }),
    heart: (t) => ({ re: Math.sin(t) ** 3, im: (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 }),
    flower: (t) => { const r = 0.45 + 0.55 * Math.cos(5 * t); return { re: r * Math.cos(t), im: r * Math.sin(t) } },
  }

  let samples = new Array(N)          // complex samples {re, im}
  let coef = new Map()                // n -> {re, im}
  let order = []                      // harmonic indices, largest |c_n| first
  let tau = 0
  let trace = []
  let drawn = null                    // points of a user path while drawing
  let drawing = false
  let mode = 'square'

  const cmul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re })
  const expi = (ang) => ({ re: Math.cos(ang), im: Math.sin(ang) })

  // DFT: c_n = (1/N) sum_k z_k e^(-i n t_k), for n in -KMAX..KMAX.
  const dft = () => {
    coef = new Map()
    for (let n = -KMAX; n <= KMAX; n++) {
      let re = 0
      let im = 0
      for (let k = 0; k < N; k++) {
        const e = expi(-n * (TAU * k / N))
        re += samples[k].re * e.re - samples[k].im * e.im
        im += samples[k].re * e.im + samples[k].im * e.re
      }
      coef.set(n, { re: re / N, im: im / N })
    }
    order = [...coef.keys()].sort((p, q) => {
      const a = coef.get(p), b = coef.get(q)
      return Math.hypot(b.re, b.im) - Math.hypot(a.re, a.im)
    })
    // keep the DC term first when it is the largest
  }

  const setSignal = (name) => {
    mode = name
    if (name === 'draw') {
      drawn = null
      samples = Array.from({ length: N }, () => ({ re: 0, im: 0 }))
    } else {
      const f = SIGNALS[name]
      samples = Array.from({ length: N }, (_, k) => f(TAU * k / N))
      dft()
    }
    tau = 0
    trace = []
  }

  // Resample a drawn stroke to N points by arc length, centre it and fit it to radius 1.
  const fromStroke = (pts) => {
    if (pts.length < 2) return
    const len = [0]
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
    const total = len[len.length - 1] || 1
    const out = []
    let j = 0
    for (let k = 0; k < N; k++) {
      const s = (k / N) * total
      while (j < pts.length - 2 && len[j + 1] < s) j++
      const seg = len[j + 1] - len[j] || 1
      const f = (s - len[j]) / seg
      out.push({ x: pts[j].x + (pts[j + 1].x - pts[j].x) * f, y: pts[j].y + (pts[j + 1].y - pts[j].y) * f })
    }
    const cx = out.reduce((a, p) => a + p.x, 0) / N
    const cy = out.reduce((a, p) => a + p.y, 0) / N
    let r = 1e-6
    for (const p of out) r = Math.max(r, Math.hypot(p.x - cx, p.y - cy))
    samples = out.map((p) => ({ re: (p.x - cx) / r, im: -(p.y - cy) / r }))
    dft()
    tau = 0
    trace = []
  }

  // Error of the partial sum with the current number of terms, RMS over the samples.
  const rmsError = (M) => {
    let err = 0
    for (let k = 0; k < N; k++) {
      const t = TAU * k / N
      let re = 0, im = 0
      for (let j = 0; j < M && j < order.length; j++) {
        const n = order[j]
        const v = cmul(coef.get(n), expi(n * t))
        re += v.re; im += v.im
      }
      err += (re - samples[k].re) ** 2 + (im - samples[k].im) ** 2
    }
    return Math.sqrt(err / N)
  }

  const pointAt = (M, t) => {
    let re = 0, im = 0
    for (let j = 0; j < M && j < order.length; j++) {
      const n = order[j]
      const v = cmul(coef.get(n), expi(n * t))
      re += v.re; im += v.im
    }
    return { re, im }
  }

  const SCALE = 95
  const LX = 190                     // epicycles centre
  const LY = 210
  const RX = 470                     // trace region origin

  const draw = (M) => {
    ctx.fillStyle = '#0b0a14'
    ctx.fillRect(0, 0, W, H)
    // Epicycles: each vector starts where the previous one ends.
    let x = LX, y = LY
    ctx.lineWidth = 1
    for (let j = 0; j < M && j < order.length; j++) {
      const n = order[j]
      const c = coef.get(n)
      const amp = Math.hypot(c.re, c.im) * SCALE
      const ang = n * tau
      const v = cmul(c, expi(ang))
      const nx = x + v.re * SCALE
      const ny = y - v.im * SCALE
      if (amp > 0.5) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'
        ctx.beginPath(); ctx.arc(x, y, amp, 0, TAU); ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(160,220,255,0.7)'
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke()
      x = nx; y = ny
    }
    ctx.fillStyle = 'rgba(255,220,120,1)'
    ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill()

    // Trace.
    const path = mode === 'heart' || mode === 'flower' || mode === 'draw'
    ctx.strokeStyle = 'rgba(255,200,120,0.9)'
    ctx.lineWidth = 2
    ctx.beginPath()
    trace.forEach((p, i) => {
      const px = path ? RX + p.re * SCALE : RX + (p.t / TAU) * 300
      const py = path ? LY - p.im * SCALE : LY - p.re * SCALE
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
    })
    ctx.stroke()
    if (!path) {
      // Real signal: the original, sampled, behind the trace.
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let k = 0; k < N; k++) {
        const px = RX + (k / N) * 300
        const py = LY - samples[k].re * SCALE
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
      }
      ctx.stroke()
    }
    if (mode === 'draw') {
      ctx.fillStyle = 'rgba(255,255,255,0.6)'
      ctx.font = '12px ui-monospace, Consolas, monospace'
      ctx.fillText('draw here', RX - 10, 30)
      if (drawn && drawn.length > 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'
        ctx.beginPath()
        drawn.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y) })
        ctx.stroke()
      }
    }
  }

  let errM = -1
  let errVal = 0
  let errMode = ''
  const readout = (M) => {
    if (!ro) return
    if (M !== errM || mode !== errMode) { errVal = rmsError(M); errM = M; errMode = mode }   // recompute only when terms or signal change
    ro.textContent = mode + ' · terms ' + M + ' · rms error ' + errVal.toFixed(3)
  }

  // Pointer: draw a path in the right panel (draw mode).
  const localXY = (e) => {
    const r = cv.getBoundingClientRect()
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }
  }
  cv.addEventListener('pointerdown', (e) => {
    if (mode !== 'draw') return
    drawing = true
    drawn = [localXY(e)]
  })
  cv.addEventListener('pointermove', (e) => { if (drawing) drawn.push(localXY(e)) })
  window.addEventListener('pointerup', () => {
    if (!drawing) return
    drawing = false
    if (drawn && drawn.length > 4) {
      // Map canvas points to the path frame: the stroke is fitted to radius 1 by fromStroke.
      fromStroke(drawn)
    }
  })

  sel?.addEventListener('change', () => setSignal(sel.value))
  setSignal(sel ? sel.value : 'square')

  let last = performance.now()
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const M = parseInt(terms ? terms.value : '40', 10)
    const sp = speed ? parseFloat(speed.value) : 0.6
    tau += dt * sp
    if (tau > TAU) { tau -= TAU; trace = [] }
    const p = pointAt(M, tau)
    trace.push({ re: p.re, im: p.im, t: tau })
    if (trace.length > TRACE) trace.shift()
    draw(M)
    readout(M)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
