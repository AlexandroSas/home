// Colony: point groups become small creatures. Each creature is a tiny neural net that
// learns behaviours by an evolution strategy (1+1)-ES: mutate, run an episode, keep the
// candidate only if it scores better than the parent.

export const N_IN = 9          // inputs: heading (2), speed, target (2), neighbours (2), position (2)
export const HID = 10          // hidden tanh units
export const N_OUT = 4         // outputs: steer x, steer y, bend, breath
export const NW = N_IN * HID + HID + HID * N_OUT + N_OUT
export const BOUND = 3.2       // arena half-size in world units
export const MAXV = 1.2        // speed cap
export const EPISODE = 6       // seconds per candidate evaluation
export const LESSONS = ['walk', 'chase', 'flock']
const AUTO_SPAN = 45           // seconds per lesson when on auto
const ACC = 2.2                // steering acceleration scale
const SIGMA_MIN = 0.02
const SIGMA_MAX = 0.4

export const gauss = () => {
  let u = 0
  while (u === 0) u = Math.random()
  const v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// Forward pass for the net stored at w[off .. off + NW). Layout: W1, b1, W2, b2.
export function forward(w, off, x, out, hid) {
  const b1 = off + N_IN * HID
  for (let h = 0; h < HID; h++) {
    let s = w[b1 + h]
    const row = off + h * N_IN
    for (let i = 0; i < N_IN; i++) s += w[row + i] * x[i]
    hid[h] = Math.tanh(s)
  }
  const w2 = b1 + HID
  const b2 = w2 + HID * N_OUT
  for (let o = 0; o < N_OUT; o++) {
    let s = w[b2 + o]
    const row = w2 + o * HID
    for (let h = 0; h < HID; h++) s += w[row + h] * hid[h]
    out[o] = Math.tanh(s)
  }
}

export function createColony(n) {
  const c = {
    n,
    W: new Float32Array(n * NW),       // parent weights (kept when better)
    C: new Float32Array(n * NW),       // candidate weights (what runs now)
    sigma: new Float32Array(n).fill(0.15),
    x: new Float32Array(n),
    y: new Float32Array(n),
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    th: new Float32Array(n),
    bend: new Float32Array(n),
    breath: new Float32Array(n),
    ep: new Float32Array(n),           // time into the current episode
    sum: new Float32Array(n),          // reward sum this episode
    scoreP: new Float32Array(n).fill(-Infinity),
    fit: new Float32Array(n),          // display 0..1
    gen: new Int32Array(n),
    hid: new Float32Array(HID),
    xin: new Float32Array(N_IN),
    out: new Float32Array(N_OUT),
    lesson: 'auto',
    lessonT: 0,
    active: 'walk',
  }
  const scale = 1 / Math.sqrt(N_IN)
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < NW; j++) c.W[k * NW + j] = (Math.random() * 2 - 1) * scale * 1.5
    c.x[k] = (Math.random() * 2 - 1) * 2
    c.y[k] = (Math.random() * 2 - 1) * 2
    c.th[k] = Math.random() * Math.PI * 2
    c.ep[k] = Math.random() * EPISODE // stagger episodes so they do not all end together
    mutate(c, k)
  }
  return c
}

// Candidate = parent + sigma * noise.
function mutate(c, k) {
  const off = k * NW
  for (let j = 0; j < NW; j++) c.C[off + j] = c.W[off + j] + c.sigma[k] * gauss()
}

// Lesson name. Auto cycles through the list; a fixed choice stays put.
export function setLesson(c, name) {
  c.lesson = name
  c.lessonT = 0
  // New task: parents' scores are stale, so the next candidate is accepted.
  c.scoreP.fill(-Infinity)
}

function currentLesson(c, dt) {
  if (c.lesson !== 'auto') return c.lesson
  c.lessonT += dt
  if (c.lessonT >= AUTO_SPAN) {
    c.lessonT = 0
    const i = LESSONS.indexOf(c.active)
    c.active = LESSONS[(i + 1) % LESSONS.length]
    c.scoreP.fill(-Infinity)
  }
  return c.active
}

function finishEpisode(c, k) {
  const score = c.sum[k] / EPISODE
  const off = k * NW
  if (score > c.scoreP[k]) {
    for (let j = 0; j < NW; j++) c.W[off + j] = c.C[off + j]
    c.scoreP[k] = score
    c.sigma[k] = clamp(c.sigma[k] * 1.15, SIGMA_MIN, SIGMA_MAX)
  } else {
    c.sigma[k] = clamp(c.sigma[k] * 0.92, SIGMA_MIN, SIGMA_MAX)
  }
  c.sum[k] = 0
  c.ep[k] = 0
  c.gen[k]++
  c.fit[k] = (clamp(c.scoreP[k], -1, 1) + 1) / 2
  mutate(c, k)
}

// One simulation step. target: {x, y} (cursor) or null, then a moving prey is used.
// t: scene time (for the prey path). dt: seconds.
export function stepColony(c, dt, t, target) {
  const lesson = currentLesson(c, dt)
  const n = c.n

  // Means over all creatures: neighbours are everyone else.
  let sx = 0, sy = 0, sc = 0, ss = 0
  for (let k = 0; k < n; k++) {
    sx += c.x[k]; sy += c.y[k]
    sc += Math.cos(c.th[k]); ss += Math.sin(c.th[k])
  }
  const damp = Math.pow(0.985, dt * 60)

  for (let k = 0; k < n; k++) {
    const off = k * NW
    const x = c.x[k], y = c.y[k]
    const ox = n > 1 ? (sx - x) / (n - 1) : x
    const oy = n > 1 ? (sy - y) / (n - 1) : y
    const mh = Math.atan2(ss - Math.sin(c.th[k]), sc - Math.cos(c.th[k]))

    let tx, ty
    if (target) {
      tx = target.x; ty = target.y
    } else {
      tx = 2.4 * Math.cos(0.3 * t)
      ty = 1.6 * Math.sin(0.47 * t)
    }

    const speed = Math.hypot(c.vx[k], c.vy[k])
    const xin = c.xin
    xin[0] = Math.cos(c.th[k])
    xin[1] = Math.sin(c.th[k])
    xin[2] = speed / MAXV
    xin[3] = clamp((tx - x) / 4, -1, 1)
    xin[4] = clamp((ty - y) / 4, -1, 1)
    xin[5] = clamp((ox - x) / 4, -1, 1)
    xin[6] = clamp((oy - y) / 4, -1, 1)
    xin[7] = x / BOUND
    xin[8] = y / BOUND
    forward(c.C, off, xin, c.out, c.hid)

    // Physics: steer, drag, cap, arena walls.
    let vx = (c.vx[k] + c.out[0] * ACC * dt) * damp
    let vy = (c.vy[k] + c.out[1] * ACC * dt) * damp
    const sp = Math.hypot(vx, vy)
    if (sp > MAXV) { vx *= MAXV / sp; vy *= MAXV / sp }
    let nx = x + vx * dt
    let ny = y + vy * dt
    if (Math.abs(nx) > BOUND) { nx = clamp(nx, -BOUND, BOUND); vx = -vx * 0.5 }
    if (Math.abs(ny) > BOUND) { ny = clamp(ny, -BOUND, BOUND); vy = -vy * 0.5 }
    c.x[k] = nx; c.y[k] = ny
    c.vx[k] = vx; c.vy[k] = vy
    if (Math.hypot(vx, vy) > 0.03) {
      const want = Math.atan2(vy, vx)
      c.th[k] += wrap(want - c.th[k]) * Math.min(1, 6 * dt)
    }
    c.bend[k] = c.out[2]
    c.breath[k] = c.out[3]

    // Reward for the active lesson, per second.
    let r
    const dt2 = Math.hypot(tx - nx, ty - ny)
    if (lesson === 'chase') {
      r = -Math.min(dt2, 6) / 6
    } else if (lesson === 'flock') {
      const dn = Math.hypot(ox - nx, oy - ny)
      const align = Math.cos(c.th[k] - mh)
      r = 0.5 * align - Math.min(dn, 4) / 4 + 0.2 * Math.hypot(vx, vy) / MAXV
    } else {
      const edge = Math.abs(nx) > 0.9 * BOUND || Math.abs(ny) > 0.9 * BOUND
      r = Math.hypot(vx, vy) / MAXV - (edge ? 0.5 : 0)
    }
    c.sum[k] += r * dt

    c.ep[k] += dt
    if (c.ep[k] >= EPISODE) finishEpisode(c, k)
  }
}

// Points per creature. Template on a small sphere; the pose comes from the net outputs.
export function templateOf(G, radius) {
  const PHI = (1 + Math.sqrt(5)) / 2
  const GA = 2 * Math.PI * (1 - 1 / PHI)
  const t = new Float32Array(G * 3)
  for (let j = 0; j < G; j++) {
    const yy = 1 - (2 * j + 1) / G
    const r = Math.sqrt(1 - yy * yy)
    const a = GA * j
    t[j * 3] = Math.cos(a) * r * radius
    t[j * 3 + 1] = yy * radius
    t[j * 3 + 2] = Math.sin(a) * r * radius
  }
  return t
}
