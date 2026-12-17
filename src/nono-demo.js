// Interactive nonogram for the project 08 build log. Same clue and line-solver logic as the homepage.

const cv = document.getElementById('nn-demo')
if (cv) {
  const N = 17
  const S = 0.82
  const CW = 800
  const MARGIN = 120                         // room for the clue numbers
  const ctx = cv.getContext('2d')
  const DPR = Math.min(window.devicePixelRatio || 1, 2)
  cv.width = CW * DPR
  cv.height = CW * DPR
  cv.style.width = '100%'
  cv.style.height = 'auto'
  cv.style.aspectRatio = '1 / 1'
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
  const C = (CW - MARGIN - 20) / N

  // Shapes: same formulas as the homepage.
  const SHAPES = {
    heart: (u, v) => {
      const X = u * 1.25, Y = v * 1.25 + 0.23
      const q = X * X + Y * Y - 1
      return q * q * q - X * X * Y * Y * Y <= 0
    },
    diamond: (u, v) => Math.abs(u) + Math.abs(v) <= 1,
    flower: (u, v) => {
      const r = Math.hypot(u, v)
      return r > 0.24 && r <= 0.28 + 0.62 * Math.abs(Math.cos(2.5 * Math.atan2(v, u)))
    },
    smile: (u, v) => {
      if (Math.hypot(u, v) > 0.94) return false
      if (Math.hypot(u + 0.36, v - 0.3) < 0.14 || Math.hypot(u - 0.36, v - 0.3) < 0.14) return false
      const m2 = Math.hypot(u, v - 0.1)
      return !(v < 0 && Math.abs(u) < 0.5 && m2 > 0.5 && m2 < 0.62)
    },
  }
  const sel = document.getElementById('nn-shape')
  const btnStep = document.getElementById('nn-step')
  const btnPlay = document.getElementById('nn-play')
  const btnReset = document.getElementById('nn-reset')
  const ro = document.getElementById('nn-readout')

  let pic = new Uint8Array(N * N)
  let clues = { rows: [], cols: [] }
  let known = new Int8Array(N * N)
  let cursor = 0
  let idle = 0
  let done = false
  let active = -1
  let playing = false
  let playT = 0

  const runs = (bits) => {
    const out = []
    let r = 0
    for (const b of bits) { if (b) r++; else if (r) { out.push(r); r = 0 } }
    if (r) out.push(r)
    return out.length ? out : [0]
  }

  // Every arrangement of the runs that fits the known cells; keep what is certain.
  const solveLine = (clue, kn) => {
    const len = kn.length
    if (clue.length === 1 && clue[0] === 0) return kn.map((x) => (x === 1 ? -2 : 0))
    const count = new Uint16Array(len)
    let total = 0
    const cur = new Uint8Array(len)
    const rec = (ri, pos) => {
      if (ri === clue.length) {
        for (let k = pos; k < len; k++) if (kn[k] === 1) return
        for (let k = 0; k < len; k++) count[k] += cur[k]
        total++
        return
      }
      const run = clue[ri]
      for (let p = pos; p + run <= len; p++) {
        let blocked = false
        for (let k = pos; k < p; k++) if (kn[k] === 1) { blocked = true; break }
        if (blocked) break
        let fits = true
        for (let k = p; k < p + run; k++) if (kn[k] === 0) { fits = false; break }
        if (!fits) continue
        for (let k = p; k < p + run; k++) cur[k] = 1
        const gap = p + run
        if (gap >= len || kn[gap] !== 1) rec(ri + 1, gap + 1)
        for (let k = p; k < p + run; k++) cur[k] = 0
      }
    }
    rec(0, 0)
    return Array.from(count, (c) => (total === 0 ? -2 : c === total ? 1 : c === 0 ? 0 : -1))
  }

  const reset = () => {
    const f = SHAPES[sel.value]
    for (let i = 0; i < N * N; i++) {
      const r = (i / N) | 0
      const c = i % N
      const u = (((c + 0.5) / N) * 2 - 1) / S
      const v = (1 - ((r + 0.5) / N) * 2) / S
      pic[i] = f(u, v) ? 1 : 0
    }
    clues.rows = []
    clues.cols = []
    for (let r = 0; r < N; r++) clues.rows.push(runs(Array.from({ length: N }, (_, c) => pic[r * N + c])))
    for (let c = 0; c < N; c++) clues.cols.push(runs(Array.from({ length: N }, (_, r) => pic[r * N + c])))
    known.fill(-1)
    cursor = 0
    idle = 0
    done = false
    active = -1
    playing = false
  }

  // One line: rows 0..N-1, then columns. Done after a full cycle with no change.
  const step = () => {
    if (done) return
    const idx = cursor % (2 * N)
    active = idx
    const isRow = idx < N
    const k = isRow ? idx : idx - N
    const line = Array.from({ length: N }, (_, j) => known[isRow ? k * N + j : j * N + k])
    const res = solveLine(isRow ? clues.rows[k] : clues.cols[k], line)
    let changed = false
    for (let j = 0; j < N; j++) {
      const cell = isRow ? k * N + j : j * N + k
      if (res[j] >= 0 && known[cell] !== res[j]) { known[cell] = res[j]; changed = true }
    }
    cursor++
    idle = changed ? 0 : idle + 1
    if (idle >= 2 * N) {
      done = true
      active = -1
      playing = false
    }
  }

  const draw = () => {
    ctx.fillStyle = '#0b0a14'
    ctx.fillRect(0, 0, CW, CW)
    const X0 = MARGIN
    const Y0 = MARGIN
    // Active line highlight.
    if (active >= 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      if (active < N) ctx.fillRect(X0, Y0 + active * C, N * C, C)
      else ctx.fillRect(X0 + (active - N) * C, Y0, C, N * C)
    }
    // Cells: filled, empty (crossed), unknown.
    for (let i = 0; i < N * N; i++) {
      const r = (i / N) | 0
      const c = i % N
      const x = X0 + c * C
      const y = Y0 + r * C
      if (known[i] === 1) { ctx.fillStyle = 'rgb(140,220,255)'; ctx.fillRect(x + 2, y + 2, C - 4, C - 4) }
      else if (known[i] === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'
        ctx.beginPath(); ctx.moveTo(x + 6, y + 6); ctx.lineTo(x + C - 6, y + C - 6); ctx.moveTo(x + C - 6, y + 6); ctx.lineTo(x + 6, y + C - 6); ctx.stroke()
      }
    }
    // Grid lines.
    ctx.strokeStyle = 'rgba(200,200,230,0.3)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let k = 0; k <= N; k++) {
      ctx.moveTo(X0 + k * C, Y0); ctx.lineTo(X0 + k * C, Y0 + N * C)
      ctx.moveTo(X0, Y0 + k * C); ctx.lineTo(X0 + N * C, Y0 + k * C)
    }
    ctx.stroke()
    // Clue numbers: row clues left (right-aligned), column clues above.
    ctx.font = '13px ui-monospace, Consolas, monospace'
    ctx.fillStyle = 'rgba(220,220,235,0.9)'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    for (let r = 0; r < N; r++) {
      const hot = active === r
      ctx.fillStyle = hot ? '#ffffff' : 'rgba(220,220,235,0.8)'
      ctx.fillText(clues.rows[r].join(' '), X0 - 8, Y0 + r * C + C / 2)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    for (let c = 0; c < N; c++) {
      const hot = active === N + c
      ctx.fillStyle = hot ? '#ffffff' : 'rgba(220,220,235,0.8)'
      clues.cols[c].forEach((n, k) => {
        ctx.fillText(String(n), X0 + c * C + C / 2, Y0 - 6 - (clues.cols[c].length - 1 - k) * 15)
      })
    }
    const determined = known.reduce((a, v) => a + (v >= 0 ? 1 : 0), 0)
    if (ro) ro.textContent = (done ? 'done' : 'line ' + cursor + ' · ') + ' solved ' + determined + '/' + N * N
  }

  sel.addEventListener('change', reset)
  btnReset?.addEventListener('click', reset)
  btnStep?.addEventListener('click', () => { playing = false; step() })
  btnPlay?.addEventListener('click', () => { playing = !playing; playT = 0 })
  reset()

  let last = performance.now()
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (playing && !done) {
      playT += dt
      while (playT >= 0.5 && !done) { playT -= 0.5; step() }
    }
    draw()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
