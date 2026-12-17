// Interactive cube for docs-rubik.html. Pure model from rubik.js, drawn as an unfolded net.
import { createCube, turnFace, isSolved, randomMoves, stickerList, matVec } from './rubik.js'

const HEX = ['#e8413a', '#f5891f', '#f2f2f2', '#f5d63a', '#3cb66b', '#3b73e0'] // +x red R, -x orange L, +y white U, -y yellow D, +z green F, -z blue B
const ORIGIN = { U: [3, 0], L: [0, 3], F: [3, 3], R: [6, 3], B: [9, 3], D: [3, 6] } // net cell of each face's top-left corner
const CELL = {
  U: (p) => [p[0] + 1, p[2] + 1],
  F: (p) => [p[0] + 1, 1 - p[1]],
  R: (p) => [1 - p[2], 1 - p[1]],
  B: (p) => [1 - p[0], 1 - p[1]],
  L: (p) => [p[2] + 1, 1 - p[1]],
  D: (p) => [p[0] + 1, 1 - p[2]],
}
const NORMAL_FACE = { '1,0,0': 'R', '-1,0,0': 'L', '0,1,0': 'U', '0,-1,0': 'D', '0,0,1': 'F', '0,0,-1': 'B' }

const net = document.getElementById('kb-net')
const stateEl = document.getElementById('kb-state')
const seqInput = document.getElementById('kb-seq')
const seqView = document.getElementById('kb-seq-view')
if (net) {
  const cells = []
  for (let i = 0; i < 108; i++) { const d = document.createElement('div'); d.className = 'kb-cell'; net.appendChild(d); cells.push(d) }

  let cube = createCube()
  let history = [] // [face, dir] applied, for Undo
  let tokens = [] // loaded algorithm, as strings
  let pos = 0 // tokens already applied
  let timer = null

  const parseToken = (tok) => {
    const m = tok.match(/^([UDLRFB])(2|'|′)?$/)
    if (!m) return null
    if (m[2] === '2') return [[m[1], 1], [m[1], 1]]
    return [[m[1], m[2] === "'" || m[2] === '′' ? -1 : 1]]
  }

  const draw = () => {
    cells.forEach((d) => { d.style.background = 'transparent' })
    for (const st of stickerList(cube)) {
      const c = cube[st.cubie]
      const n = matVec(c.m, st.n).map((v) => Math.round(v))
      const face = NORMAL_FACE[n.join(',')]
      const [col, row] = CELL[face](c.p)
      const [oc, or] = ORIGIN[face]
      const idx = (or + row) * 12 + (oc + col)
      cells[idx].style.background = HEX[st.colour]
    }
    const solved = isSolved(cube)
    if (stateEl) stateEl.textContent = (solved ? 'Solved' : 'Not solved') + ' · moves in history: ' + history.length
    if (seqView) {
      seqView.innerHTML = tokens.map((t, i) => `<span class="kb-tok${i < pos ? ' done' : ''}${i === pos ? ' next' : ''}">${t}</span>`).join(' ')
    }
  }

  const applyFace = (face, dir) => { turnFace(cube, face, dir); history.push([face, dir]) }

  const applyToken = (tok) => {
    const moves = parseToken(tok)
    if (!moves) return false
    for (const [f, d] of moves) applyFace(f, d)
    return true
  }

  const stop = () => { if (timer) { clearInterval(timer); timer = null } }

  const step = () => {
    if (pos >= tokens.length) { stop(); draw(); return }
    applyToken(tokens[pos])
    pos++
    draw()
  }

  net.parentElement.querySelectorAll('[data-face]').forEach((b) => {
    b.addEventListener('click', () => { stop(); applyFace(b.dataset.face, Number(b.dataset.dir)); draw() })
  })
  document.getElementById('kb-undo')?.addEventListener('click', () => {
    stop()
    const last = history.pop()
    if (last) turnFace(cube, last[0], -last[1])
    draw()
  })
  document.getElementById('kb-scr')?.addEventListener('click', () => {
    stop()
    for (const [f, d] of randomMoves(20)) applyFace(f, d)
    draw()
  })
  document.getElementById('kb-reset')?.addEventListener('click', () => {
    stop(); cube = createCube(); history = []; pos = 0; draw()
  })
  const load = (text) => {
    stop()
    const parts = text.trim().split(/\s+/).filter(Boolean)
    if (parts.some((p) => !parseToken(p))) { if (stateEl) stateEl.textContent = 'Bad move in: ' + text; return }
    tokens = parts
    pos = 0
    if (seqInput) seqInput.value = text
    draw()
  }
  document.getElementById('kb-load')?.addEventListener('click', () => load(seqInput.value))
  document.getElementById('kb-step')?.addEventListener('click', () => { stop(); if (!tokens.length) load(seqInput.value); step() })
  document.getElementById('kb-play')?.addEventListener('click', () => {
    if (!tokens.length) load(seqInput.value)
    stop()
    timer = setInterval(step, 650)
    step()
  })
  document.getElementById('kb-rewind')?.addEventListener('click', () => {
    // undo the tokens already applied in this sequence, then rewind
    stop()
    while (pos > 0) {
      pos--
      const moves = parseToken(tokens[pos])
      for (let i = moves.length - 1; i >= 0; i--) turnFace(cube, moves[i][0], -moves[i][1])
      history.splice(-moves.length, moves.length)
    }
    draw()
  })
  document.querySelectorAll('[data-alg]').forEach((b) => {
    b.addEventListener('click', () => { load(b.dataset.alg); document.getElementById('kb-demo')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) })
  })

  draw()
}
