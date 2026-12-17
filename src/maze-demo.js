// Interactive maze for the project 07 build log: Kruskal with union-find builds a spanning tree
// one wall at a time, a loop probability keeps some cycles, BFS solves from entrance to exit.

const cv = document.getElementById('mz-demo')
if (cv) {
  const N = 21
  const CW = 800
  const CH = 800
  const ctx = cv.getContext('2d')
  const DPR = Math.min(window.devicePixelRatio || 1, 2)
  cv.width = CW * DPR
  cv.height = CH * DPR
  cv.style.width = '100%'
  cv.style.height = 'auto'
  cv.style.aspectRatio = '1 / 1'
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0)

  const V = N * N
  const PAD = 30
  const C = (CW - 2 * PAD) / N           // cell size in px
  const open = new Uint8Array(2 * V)     // pid 2i: right of i, pid 2i+1: below i
  const parent = new Int32Array(V)
  const cx = (i) => i % N
  const cy = (i) => (i / N) | 0
  const px = (i) => PAD + (cx(i) + 0.5) * C
  const py = (i) => PAD + (cy(i) + 0.5) * C
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }

  const edges = []
  for (let i = 0; i < V; i++) {
    if (cx(i) < N - 1) edges.push([i, i + 1, 2 * i])
    if (cy(i) < N - 1) edges.push([i, i + N, 2 * i + 1])
  }

  const sl = document.getElementById('mz-loop')
  const btnNew = document.getElementById('mz-new')
  const btnSolve = document.getElementById('mz-solve')
  const ro = document.getElementById('mz-readout')

  let phase = 'build'
  let next = 0
  let loops = 0
  let entry = 0
  let exit = V - 1
  let path = []
  let head = 0
  let hold = 0
  let gaps = {}

  const degree = (i) => {
    let d = 0
    if (cx(i) < N - 1 && open[2 * i]) d++
    if (cx(i) > 0 && open[2 * (i - 1)]) d++
    if (cy(i) < N - 1 && open[2 * i + 1]) d++
    if (cy(i) > 0 && open[2 * (i - N) + 1]) d++
    return d
  }
  const neighbours = (i) => {
    const out = []
    if (cx(i) < N - 1 && open[2 * i]) out.push(i + 1)
    if (cx(i) > 0 && open[2 * (i - 1)]) out.push(i - 1)
    if (cy(i) < N - 1 && open[2 * i + 1]) out.push(i + N)
    if (cy(i) > 0 && open[2 * (i - N) + 1]) out.push(i - N)
    return out
  }

  // Perimeter cells: each exposes one outer side. Entrance and exit are two of them.
  const perim = []
  for (let i = 0; i < V; i++) {
    if (cx(i) === 0) perim.push([i, 'L'])
    if (cx(i) === N - 1) perim.push([i, 'R'])
    if (cy(i) === 0) perim.push([i, 'T'])
    if (cy(i) === N - 1) perim.push([i, 'B'])
  }

  const reset = () => {
    open.fill(0)
    for (let i = 0; i < V; i++) parent[i] = i
    edges.sort(() => Math.random() - 0.5)
    next = 0
    loops = 0
    phase = 'build'
    path = []
    head = 0
    hold = 0
    const a = perim[(Math.random() * perim.length) | 0]
    let b = perim[(Math.random() * perim.length) | 0]
    while (b[0] === a[0]) b = perim[(Math.random() * perim.length) | 0]
    entry = a[0]
    exit = b[0]
    gaps = { [a[1] + a[0]]: 'in', [b[1] + b[0]]: 'out' }
  }
  reset()
  btnNew?.addEventListener('click', reset)
  btnSolve?.addEventListener('click', () => { if (phase === 'build') finishBuild() })

  const finishBuild = () => {
    // BFS from entry to exit over open passages.
    const prev = new Int32Array(V).fill(-1)
    const seen = new Uint8Array(V)
    const q = [entry]
    seen[entry] = 1
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi]
      if (c === exit) break
      for (const n of neighbours(c)) if (!seen[n]) { seen[n] = 1; prev[n] = c; q.push(n) }
    }
    path = []
    for (let c = exit; c !== -1; c = prev[c]) path.push(c)
    path.reverse()
    head = 0
    hold = 0
    phase = 'solve'
  }

  const loopP = () => parseFloat(sl ? sl.value : '0.03')

  const step = (dt) => {
    if (phase === 'build') {
      for (let s = 0; s < 8 && next < edges.length; s++) {
        const [a, b, pid] = edges[next++]
        const ra = find(a)
        const rb = find(b)
        if (ra !== rb) { parent[ra] = rb; open[pid] = 1 }
        else if (Math.random() < loopP()) { open[pid] = 1; loops++ }
      }
      if (next >= edges.length) finishBuild()
    } else {
      head += dt * 18
      if (head >= path.length) hold += dt
      if (hold > 3) reset()
    }
  }

  const draw = () => {
    ctx.fillStyle = '#0b0a14'
    ctx.fillRect(0, 0, CW, CH)
    // Walls: outer frame with gaps, then interior walls where no passage is open.
    ctx.strokeStyle = 'rgba(200,200,230,0.55)'
    ctx.lineWidth = 2
    const gapSide = (key) => gaps[key]
    ctx.beginPath()
    for (let i = 0; i < V; i++) {
      const x = PAD + cx(i) * C
      const y = PAD + cy(i) * C
      const right = cx(i) < N - 1 ? !open[2 * i] : true
      const below = cy(i) < N - 1 ? !open[2 * i + 1] : true
      if (right && !(cx(i) === N - 1 && gapSide('R' + i))) { ctx.moveTo(x + C, y); ctx.lineTo(x + C, y + C) }
      if (below && !(cy(i) === N - 1 && gapSide('B' + i))) { ctx.moveTo(x, y + C); ctx.lineTo(x + C, y + C) }
      if (cx(i) === 0 && !gapSide('L' + i)) { ctx.moveTo(x, y); ctx.lineTo(x, y + C) }
      if (cy(i) === 0 && !gapSide('T' + i)) { ctx.moveTo(x, y); ctx.lineTo(x + C, y) }
    }
    ctx.stroke()
    // Frame corners so the outer walls join cleanly.
    // Entrance and exit markers.
    const marker = (i, colour) => {
      ctx.fillStyle = colour
      ctx.beginPath()
      ctx.arc(px(i), py(i), 6, 0, Math.PI * 2)
      ctx.fill()
    }
    marker(entry, 'rgb(80,255,230)')
    marker(exit, 'rgb(255,200,90)')

    // Nodes: degree colours. Dead end red, junction amber, plain passage blue.
    for (let i = 0; i < V; i++) {
      const d = degree(i)
      ctx.fillStyle = d === 1 ? 'rgb(255,90,90)' : d >= 3 ? 'rgb(255,200,90)' : 'rgb(120,140,230)'
      ctx.beginPath()
      ctx.arc(px(i), py(i), d === 1 || d >= 3 ? 3.2 : 2, 0, Math.PI * 2)
      ctx.fill()
    }

    // Solve: the path so far, with a bright head.
    if (phase === 'solve' && path.length) {
      ctx.strokeStyle = 'rgb(120,255,220)'
      ctx.lineWidth = 4
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const upto = Math.min(path.length - 1, Math.floor(head))
      for (let k = 0; k <= upto; k++) {
        const i = path[k]
        if (k === 0) ctx.moveTo(px(i), py(i))
        else ctx.lineTo(px(i), py(i))
      }
      ctx.stroke()
      const h = path[upto]
      ctx.fillStyle = 'rgb(255,255,255)'
      ctx.beginPath()
      ctx.arc(px(h), py(h), 6, 0, Math.PI * 2)
      ctx.fill()
    }

    if (ro) {
      let e = 0
      for (let p = 0; p < 2 * V; p++) e += open[p]
      let dead = 0, junc = 0
      for (let i = 0; i < V; i++) { const d = degree(i); if (d === 1) dead++; else if (d >= 3) junc++ }
      ro.textContent = phase === 'build'
        ? `V ${V} · E ${e}/${edges.length} · cycles ${Math.max(0, e - (V - 1))} · building`
        : `V ${V} · E ${e} · cycles ${Math.max(0, e - (V - 1))} · dead ends ${dead} · junctions ${junc} · path ${path.length}`
    }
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
