// Colony: an ecosystem of small creatures. Each creature is a body of G points around a
// tiny neural net. The net reads 6 senses and drives 9 outputs. Creatures eat food to live,
// reproduce from the fitter of two random neighbours (natural selection with mutation),
// and a rare mutation unlocks carnivory (the attack output).

export const MAX = 15                  // creatures alive at once, at most
export const G = 80                    // body points per creature
export const MAXP = MAX * G            // 1600 body points in total
export const FOOD_MAX = 200
export const THINK_S = 4              // sim seconds between thoughts: senses read, net runs, outputs held (about 1.3 s real)
export const N_IN = 6                  // senses, signed to [-1, 1]: distance to closest, its hue, own speed, own health, x, y
export const H1 = 4                    // hidden layer 1
export const H2 = 4                    // hidden layer 2
export const N_OUT = 9                 // outputs, see OUT
export const OUT = {
  SX: 0, SY: 1, BREATH: 2, BEND: 3, RESHAPE: 4, STILL: 5, COLOR: 6, ATTACK: 7, RUN: 8,
}
export const NEURONS = N_IN + H1 + H2 + N_OUT            // 25 neurons per creature
export const OUT_BASE = N_IN + H1 + H2                    // index of the first output neuron
const W1 = N_IN * H1
const B1 = H1
const W2 = H1 * H2
const B2 = H2
const W3 = H2 * N_OUT
export const OFF2 = W1 + B1              // offset of layer-2 weights in the net
export const OFF3 = OFF2 + W2 + B2       // offset of layer-3 weights
export const INPUT_NAMES = ["distance", "colour", "speed", "health", "x", "y"]
export const OUTPUT_NAMES = ["steer x", "steer y", "breath", "bend", "reshape", "stay still", "change colour", "attack", "run"]
const B3 = N_OUT
export const NW = W1 + B1 + W2 + B2 + W3 + B3            // 4*6+6+6*6+6+6*9+9 = 135
export const EDGES = W1 + W2 + W3                          // 114 synapses drawn per creature
// Half-size of the square play area. main.js sets it from the visible frustum, so bodies stay on screen.
export const arena = { h: 3.8 }
export const REPRO_FRAC = 0.55      // each parent pays this share of max health; the child starts with it
export const REPRO_MIN = 0.55       // a parent needs at least this share of max health
export const REPRO_DIST = 2.0       // mate must be this close
export const REPRO_HUE = 0.08       // mate's colour must be within this hue gap (shades ok)
const REPRO_COOL = 2                 // sim seconds between a parent's births
export const MIN_BODY_R = 0.45      // smallest drawn body radius: no body shrinks under this circle
const ACC = 16                         // steering acceleration: strong enough that outputs move bodies
const FOOD_HUE = 0.09
const MUT_SIGMA = 0.18
export const CARN_ODDS = 10            // attack unlocks with probability 1 / 10 per birth
export const TRIGGER = 0.4
const STEER_RATE = 3                  // how fast velocity moves toward the steer target, per second
const RUN_ACC = 9                    // run push along heading, per second
const HUNT_RANGE = 2.5               // a carnivore brain looks this far for prey
const ATK_TRIGGER = 0.15            // attack fires at a lower bar: hunting is rarer than moving

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const gauss = () => {
  let u = 0
  while (u === 0) u = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random())
}

// Random creature names: two or three syllables.
const SYL_A = ["Ka", "Ro", "Mi", "Zu", "Vel", "Tan", "Sor", "Pi", "Qua", "Hem", "Lu", "Oro"]
const SYL_B = ["ri", "vo", "ta", "lo", "ne", "ko", "shi", "bu", "zen", "dar", "mi", "xa"]
export const randName = () => {
  const pick = (a) => a[(Math.random() * a.length) | 0]
  return pick(SYL_A) + pick(SYL_B) + (Math.random() < 0.4 ? pick(SYL_B) : "")
}

// Body stats come from the spread of the body points.
// Wide spread: big and strong. Tight spread: small and fast.
export function statsOf(spread) {
  const size = spread / 0.45
  return {
    size,
    maxSpeed: 1.6 * Math.pow(0.45 / spread, 2.2), // close-to-brain (small spread) = fast
    strength: Math.pow(size, 1.2),
    hpMax: 100 * Math.pow(size, 1.2),
  }
}

// Forward pass: 4 -> 6 -> 6 -> 9, all tanh. Net stored at w[off .. off + NW).
// Writes all activations: a[0..3] inputs, a[4..9] hidden 1, a[10..15] hidden 2, a[16..24] outputs.
export function forward(w, off, x, a) {
  const b1 = off + W1
  const o2 = b1 + B1
  const b2 = o2 + W2
  const o3 = b2 + B2
  const b3 = o3 + W3
  for (let i = 0; i < N_IN; i++) a[i] = x[i]
  for (let h = 0; h < H1; h++) {
    let s = w[b1 + h]
    const row = off + h * N_IN
    for (let i = 0; i < N_IN; i++) s += w[row + i] * x[i]
    a[N_IN + h] = Math.tanh(s)
  }
  for (let h = 0; h < H2; h++) {
    let s = w[b2 + h]
    const row = o2 + h * H1
    for (let i = 0; i < H1; i++) s += w[row + i] * a[N_IN + i]
    a[N_IN + H1 + h] = Math.tanh(s)
  }
  for (let o = 0; o < N_OUT; o++) {
    let s = w[b3 + o]
    const row = o3 + o * H2
    for (let i = 0; i < H2; i++) s += w[row + i] * a[N_IN + H1 + i]
    a[N_IN + H1 + H2 + o] = Math.tanh(s)
  }
}

export function createWorld() {
  const W = {
    t: 0,
    generation: 0,
    alive: new Uint8Array(MAX),
    carn: new Uint8Array(MAX),
    gen: new Int32Array(MAX),
    lastHit: new Int32Array(MAX).fill(-1),
    age: new Float32Array(MAX),
    hp: new Float32Array(MAX),
    names: new Array(MAX).fill(""),
    x: new Float32Array(MAX),
    y: new Float32Array(MAX),
    vx: new Float32Array(MAX),
    vy: new Float32Array(MAX),
    th: new Float32Array(MAX),
    spread: new Float32Array(MAX),
    hue: new Float32Array(MAX),
    shape: new Float32Array(MAX),
    dying: new Float32Array(MAX),
    eaten: new Float32Array(MAX),
    travel: new Float32Array(MAX),
    net: new Float32Array(MAX * NW),
    acts: new Float32Array(MAX * NEURONS),
    foodOn: new Uint8Array(FOOD_MAX),
    food: new Float32Array(FOOD_MAX * 2),
    births: 0,
    deaths: 0,
    kills: 0,
    hits: 0,
    feed: new Float32Array(MAX),
    feedBy: new Int32Array(MAX),
    running: new Float32Array(MAX),
    repro: new Float32Array(MAX),
    snap: [],
    kids: new Int32Array(MAX),
    on: new Float32Array(MAX * N_OUT), // 1 = this output may act until the next think (one action at a time)
    think: new Float32Array(MAX), // sim seconds until the next thought
    flash: new Float32Array(MAX), // input flash after a think, decays
    sex: new Uint8Array(MAX), // 0 female, 1 male
    uid: new Int32Array(MAX), // stable id of the creature in this slot
    tree: [], // lineage: tree[id] = {id, name, gen, sex, mom, dad} (mom/dad are ids, -1 = founder)
    carnUnlocks: 0,
  }
  // Ten founders, ten food each, dropped around them.
  for (let k = 0; k < MAX; k++) {
    spawnFounder(W, k)
    for (let f = 0; f < 10; f++) spawnFoodAt(W, W.x[k] + gauss() * 0.3, W.y[k] + gauss() * 0.3)
  }
  return W
}

function spawnFounder(W, k) {
  W.names[k] = randName()
  W.kids[k] = 0
  W.think[k] = Math.random() * THINK_S
  W.flash[k] = 0
  W.sex[k] = Math.random() < 0.5 ? 0 : 1
  W.uid[k] = W.tree.length
  W.tree.push({ id: W.uid[k], name: W.names[k], gen: W.generation, sex: W.sex[k], mom: -1, dad: -1 })
  W.alive[k] = 1
  W.carn[k] = 0
  W.gen[k] = 0
  W.age[k] = 0
  W.x[k] = (Math.random() * 2 - 1) * 2.2
  W.y[k] = (Math.random() * 2 - 1) * 2.2
  W.vx[k] = 0
  W.vy[k] = 0
  W.th[k] = Math.random() * Math.PI * 2
  W.spread[k] = 0.3 + Math.random() * 0.15
  W.hue[k] = Math.random()
  W.shape[k] = 0
  W.dying[k] = 0
  W.eaten[k] = 0
  W.travel[k] = 0
  W.lastHit[k] = -1
  W.hp[k] = statsOf(W.spread[k]).hpMax * 0.8
  const scale = 3.5 / Math.sqrt(N_IN) // gain: outputs must react to senses (was 1.5)
  for (let j = 0; j < NW; j++) W.net[k * NW + j] = (Math.random() * 2 - 1) * scale
}

function spawnFoodAt(W, x, y) {
  for (let f = 0; f < FOOD_MAX; f++) {
    if (!W.foodOn[f]) {
      W.foodOn[f] = 1
      W.food[f * 2] = clamp(x, -arena.h, arena.h)
      W.food[f * 2 + 1] = clamp(y, -arena.h, arena.h)
      return
    }
  }
}

// Birth: tournament pick of two parents, mutate their net, inherit genes, rare carnivory.
// Child of mother mo and father fa in a free slot. Traits mix from both parents. False if no slot is free.
function spawnChild(W, mo, fa) {
  let s = -1
  for (let k = 0; k < MAX; k++) if (!W.alive[k]) { s = k; break }
  if (s < 0) return false
  W.alive[s] = 1
  W.gen[s] = W.generation
  W.names[s] = W.names[mo] + "-" + (++W.kids[mo])
  W.kids[s] = 0
  W.think[s] = 0
  W.flash[s] = 0
  W.sex[s] = Math.random() < 0.5 ? 0 : 1
  W.uid[s] = W.tree.length
  W.tree.push({ id: W.uid[s], name: W.names[s], gen: W.generation, sex: W.sex[s], mom: W.uid[mo], dad: W.uid[fa] })
  W.age[s] = 0
  W.eaten[s] = 0
  W.travel[s] = 0
  W.feed[s] = 0
  W.running[s] = 0
  W.dying[s] = 0
  W.lastHit[s] = -1
  W.vx[s] = 0
  W.vy[s] = 0
  W.x[s] = clamp((W.x[mo] + W.x[fa]) / 2 + gauss() * 0.2, -arena.h, arena.h)
  W.y[s] = clamp((W.y[mo] + W.y[fa]) / 2 + gauss() * 0.2, -arena.h, arena.h)
  W.th[s] = W.th[mo]
  W.spread[s] = clamp((W.spread[mo] + W.spread[fa]) / 2 + gauss() * 0.02, 0.3, 0.45)
  const dh = ((W.hue[fa] - W.hue[mo] + 1.5) % 1) - 0.5 // shortest hue arc between parents
  W.hue[s] = (W.hue[mo] + dh / 2 + gauss() * 0.01 + 1) % 1
  W.shape[s] = Math.random() < 0.5 ? W.shape[mo] : W.shape[fa]
  W.carn[s] = Math.random() < 0.5 ? W.carn[mo] : W.carn[fa]
  if (!W.carn[s] && Math.random() < 1 / CARN_ODDS) {
    W.carn[s] = 1
    W.carnUnlocks++
  }
  for (let j = 0; j < NW; j++) {
    const g = Math.random() < 0.5 ? W.net[mo * NW + j] : W.net[fa * NW + j] // each weight from one parent
    W.net[s * NW + j] = g + MUT_SIGMA * gauss()
  }
  W.hp[s] = REPRO_FRAC * statsOf(W.spread[s]).hpMax
  W.repro[s] = REPRO_COOL
  W.births++
  return true
}

function kill(W, k) {
  offerBest(W, k)
  W.alive[k] = 0
  W.dying[k] = 1
  W.deaths++
  const h = W.lastHit[k]
  if (h >= 0 && W.alive[h]) {
    W.eaten[h] += 4
    W.kills++
  }
  // The body feeds the rest: four food items drop where it died.
  for (let f = 0; f < 2; f++) spawnFoodAt(W, W.x[k] + gauss() * 0.25, W.y[k] + gauss() * 0.25)
  W.lastHit[k] = -1
}

// Body radius with cell-membrane lumps (1.25) and the brain inside the body.
const reach = (W, k) => W.spread[k] * 1.4 * 1.1

// No two creatures overlap, brain included. Pairs closer than their reach plus a gap are pushed
// apart along the line between them. Positions stay inside the arena.
function separate(W) {
  for (let pass = 0; pass < 4; pass++) {
    for (let a = 0; a < MAX; a++) {
      if (!W.alive[a]) continue
      for (let b = a + 1; b < MAX; b++) {
        if (!W.alive[b]) continue
        let dx = W.x[b] - W.x[a]
        let dy = W.y[b] - W.y[a]
        let d = Math.hypot(dx, dy)
        const minD = reach(W, a) + reach(W, b) + 0.08
        if (d >= minD) continue
        if (d < 1e-4) { dx = 1; dy = 0; d = 1 } // same spot: split along x
        const ux = dx / d
        const uy = dy / d
        const push = (minD - d) / 2
        W.x[a] -= ux * push
        W.y[a] -= uy * push
        W.x[b] += ux * push
        W.y[b] += uy * push
        W.vx[a] *= 0.97
        W.vy[a] *= 0.97
        W.vx[b] *= 0.97
        W.vy[b] *= 0.97
      }
    }
    for (let k = 0; k < MAX; k++) {
      W.x[k] = clamp(W.x[k], -arena.h, arena.h)
      W.y[k] = clamp(W.y[k], -arena.h, arena.h)
    }
  }
}

// Best survivors: the 7 longest-lived living creatures, saved every step so the colony
// can restart after extinction.
const SURVIVORS = 7
// Best pool of this generation: the SURVIVORS creatures with the longest lives, filled as they die.
// Dead creatures count, so the pool is full when the whole generation has died.
function offerBest(W, k) {
  const rec = {
    age: W.age[k], net: W.net.slice(k * NW, k * NW + NW),
    spread: W.spread[k], hue: W.hue[k], shape: W.shape[k], carn: W.carn[k], gen: W.gen[k],
    name: W.names[k], kids: W.kids[k], sex: W.sex[k], uid: W.uid[k],
  }
  const pool = W.snap
  if (pool.length < SURVIVORS) { pool.push(rec); return }
  let w = 0
  for (let i = 1; i < pool.length; i++) if (pool[i].age < pool[w].age) w = i
  if (rec.age > pool[w].age) pool[w] = rec
}

// Put a saved creature into slot c. sigma 0 = exact copy; > 0 = mutated child.
function restore(W, c, s, sigma) {
  W.alive[c] = 1
  W.dying[c] = 0
  W.age[c] = 0
  W.eaten[c] = 0
  W.travel[c] = 0
  W.feed[c] = 0
  W.running[c] = 0
  W.repro[c] = REPRO_COOL
  W.lastHit[c] = -1
  W.vx[c] = 0
  W.vy[c] = 0
  W.x[c] = (Math.random() * 2 - 1) * arena.h * 0.8
  W.y[c] = (Math.random() * 2 - 1) * arena.h * 0.8
  W.th[c] = Math.random() * Math.PI * 2
  W.spread[c] = clamp(s.spread + sigma * gauss() * 0.1, 0.3, 0.45)
  W.hue[c] = (s.hue + sigma * gauss() * 0.05 + 1) % 1
  W.shape[c] = s.shape
  W.carn[c] = s.carn
  W.gen[c] = W.generation
  W.kids[c] = sigma > 0 ? 0 : s.kids
  W.think[c] = 0
  W.flash[c] = 0
  W.sex[c] = sigma > 0 ? (Math.random() < 0.5 ? 0 : 1) : s.sex
  W.names[c] = sigma > 0 ? s.name + "-" + (++s.kids) : s.name
  W.uid[c] = sigma > 0 ? W.tree.length : s.uid
  if (sigma > 0) W.tree.push({ id: W.uid[c], name: W.names[c], gen: W.generation, sex: W.sex[c], mom: s.uid, dad: -1 })
  for (let j = 0; j < NW; j++) W.net[c * NW + j] = s.net[j] + sigma * gauss()
  W.hp[c] = statsOf(W.spread[c]).hpMax
}

// All dead: survivors back as they were, one mutant child per survivor, one random founder.
function respawnFromSnap(W) {
  const S = W.snap
  const n = S.length
  W.generation++
  // 7 best survive as they were; 7 copies of them, weights slightly changed; 1 random founder = 15.
  for (let i = 0; i < 2 * SURVIVORS; i++) restore(W, i, S[i % n], i < Math.min(n, SURVIVORS) ? 0 : MUT_SIGMA * 0.5)
  spawnFounder(W, 2 * SURVIVORS)
  W.gen[2 * SURVIVORS] = W.generation
  W.snap = []
}

// One simulation step. Creatures sense, decide, act, eat, age, die and reproduce.
const aOut = new Float32Array(N_OUT)
const aAct = new Float32Array(NEURONS)
const ins = new Float32Array(N_IN)

// One action at a time. At each think the strongest candidate above TRIGGER wins; every other
// output is switched off until the next think. No candidate above TRIGGER means idle.
function pickAction(W, k) {
  const b = k * NEURONS + OUT_BASE
  const v = (o) => W.acts[b + o]
  const cand = [
    [Math.hypot(v(OUT.SX), v(OUT.SY)) / Math.SQRT2, [OUT.SX, OUT.SY]],          // move
    [v(OUT.STILL), [OUT.STILL]],
    [v(OUT.RUN), [OUT.RUN, OUT.SX, OUT.SY]],                                    // run = move fast
    [v(OUT.COLOR), [OUT.COLOR]],
    [W.carn[k] ? v(OUT.ATTACK) : -1, [OUT.ATTACK]],
    [v(OUT.RESHAPE), [OUT.RESHAPE]],
    [v(OUT.BEND), [OUT.BEND]],
    [v(OUT.BREATH), [OUT.BREATH]],
  ]
  let best = -1
  let bestS = TRIGGER
  for (let i = 0; i < cand.length; i++) if (cand[i][0] > bestS) { bestS = cand[i][0]; best = i }
  const on = W.on.subarray(k * N_OUT, k * N_OUT + N_OUT)
  on.fill(0)
  if (best >= 0) for (const o of cand[best][1]) on[o] = 1
}

export function stepWorld(W, dt) {
  W.t += dt
  const s = dt * 60
  const damp = Math.pow(0.96, s)
  const slow = Math.pow(0.6, s)


  for (let k = 0; k < MAX; k++) {
    if (!W.alive[k]) continue
    const st = statsOf(W.spread[k])
    const sp0 = Math.hypot(W.vx[k], W.vy[k])

    // Think: every THINK_S the creature reads its senses and runs the net. In between, the last
    // inputs and outputs hold. Inputs flash on each think so the brain shows when it reasons.
    W.think[k] -= dt
    const tick = W.think[k] <= 0
    if (tick) W.think[k] += THINK_S
    W.flash[k] = Math.max(0, W.flash[k] - dt * 0.5) // linear: about 0.6 s real after each think
    if (tick) {
    W.flash[k] = 1
    // Senses: nearest other creature or food.
    let best = Infinity
    let bestHue = 0
    for (let j = 0; j < MAX; j++) {
      if (j === k || !W.alive[j]) continue
      const d = Math.hypot(W.x[j] - W.x[k], W.y[j] - W.y[k])
      if (d < best) { best = d; bestHue = W.hue[j] }
    }
    for (let f = 0; f < FOOD_MAX; f++) {
      if (!W.foodOn[f]) continue
      const d = Math.hypot(W.food[f * 2] - W.x[k], W.food[f * 2 + 1] - W.y[k])
      if (d < best) { best = d; bestHue = FOOD_HUE }
    }
    // Signed senses in [-1, 1]: 0 is neutral, so each change moves the net and shows on the brain.
    ins[0] = 1 - 2 * (Math.min(best, 4) / 4)     // near = positive
    ins[1] = 2 * bestHue - 1
    ins[2] = clamp(2 * (sp0 / st.maxSpeed) - 1, -1, 1)
    ins[3] = clamp(2 * (W.hp[k] / st.hpMax) - 1, -1, 1)
    ins[4] = clamp(W.x[k] / arena.h, -1, 1)      // position in the arena
    ins[5] = clamp(W.y[k] / arena.h, -1, 1)

    forward(W.net, k * NW, ins, aAct)
    for (let n = 0; n < NEURONS; n++) W.acts[k * NEURONS + n] = aAct[n]
    }
    if (tick) pickAction(W, k)
    for (let o = 0; o < N_OUT; o++) aOut[o] = W.acts[k * NEURONS + OUT_BASE + o] * W.on[k * N_OUT + o]

    // Movement: steer, stay still, run.
    const still = aOut[OUT.STILL] > TRIGGER
    const run = aOut[OUT.RUN] > TRIGGER && W.hp[k] > 5
    const ms = st.maxSpeed * (run ? 1.8 : 1)
    const acc = still ? 0.4 : 1
    // Velocity follows the steer command: steer output sets the target velocity, the body eases toward it.
    const cmd = still ? 0.3 : 1
    let tx = aOut[OUT.SX] * st.maxSpeed * cmd
    let ty = aOut[OUT.SY] * st.maxSpeed * cmd
    // Near an edge, drop the outward part of the target: the cell slides along the wall instead of pinning.
    if (Math.abs(W.x[k]) > 0.75 * arena.h && Math.sign(tx) === Math.sign(W.x[k])) tx = 0
    if (Math.abs(W.y[k]) > 0.75 * arena.h && Math.sign(ty) === Math.sign(W.y[k])) ty = 0
    const ease = Math.min(1, STEER_RATE * dt)
    let vx = (W.vx[k] + (tx - W.vx[k]) * ease) * damp
    let vy = (W.vy[k] + (ty - W.vy[k]) * ease) * damp
    // Run: a real push along heading, strength from the run output. Still: brakes hard, so the body stops.
    if (run) {
      const push = Math.min(1, (aOut[OUT.RUN] - TRIGGER) / (1 - TRIGGER))
      vx += Math.cos(W.th[k]) * RUN_ACC * push * dt
      vy += Math.sin(W.th[k]) * RUN_ACC * push * dt
    }
    if (still) { vx *= Math.pow(0.8, s); vy *= Math.pow(0.8, s) }
    const sp = Math.hypot(vx, vy)
    if (sp > ms) { vx *= ms / sp; vy *= ms / sp }
    let nx = W.x[k] + vx * dt
    let ny = W.y[k] + vy * dt
    if (Math.abs(nx) > arena.h) { nx = clamp(nx, -arena.h, arena.h); vx = -vx * 0.8 }
    if (Math.abs(ny) > arena.h) { ny = clamp(ny, -arena.h, arena.h); vy = -vy * 0.8 }
    W.travel[k] += Math.hypot(nx - W.x[k], ny - W.y[k])
    W.x[k] = nx
    W.y[k] = ny
    W.vx[k] = vx
    W.vy[k] = vy
    W.running[k] += ((run ? 1 : 0) - W.running[k]) * Math.min(1, 6 * dt)
    if (Math.hypot(vx, vy) > 0.03) W.th[k] += wrapA(Math.atan2(vy, vx) - W.th[k]) * Math.min(1, 6 * dt)

    // Metabolism: bigger bodies, faster moves, running and attacking cost more. Standing still saves.
    const cost = (0.5 + 3.2 * (sp / st.maxSpeed)) * Math.sqrt(st.size) * (run ? 1.8 : 1) // movement costs most
    W.hp[k] -= cost * dt

    // Colour and body shape are the other outputs, they change what the creature looks like.
    if (aOut[OUT.COLOR] > TRIGGER) W.hue[k] = (W.hue[k] + 0.15 * dt) % 1
    W.shape[k] = clamp(W.shape[k] + aOut[OUT.RESHAPE] * 0.8 * dt, -1, 1)

    // Attack: carnivores only. Hit the nearest creature in reach and feed on it.
    // Attack: a carnivore body chases the nearest prey and bites when touching.
    // Bitten prey feed decays over time; its points are drawn drifting into the predator.
    W.feed[k] *= Math.exp(-0.8 * dt)
    if (W.carn[k] && aOut[OUT.ATTACK] > ATK_TRIGGER) {
      let tgt = -1
      let best = HUNT_RANGE
      for (let j = 0; j < MAX; j++) {
        if (j === k || !W.alive[j]) continue
        const d = Math.hypot(W.x[j] - nx, W.y[j] - ny)
        if (d < best) { best = d; tgt = j }
      }
      if (tgt >= 0) {
        const dx = W.x[tgt] - nx
        const dy = W.y[tgt] - ny
        const d = Math.hypot(dx, dy) || 1
        W.vx[k] += (dx / d) * ACC * 0.8 * dt
        W.vy[k] += (dy / d) * ACC * 0.8 * dt
        if (d - (reach(W, k) + reach(W, tgt)) < 0.1) {
          const hit = 28 * st.strength * dt
          W.hp[tgt] -= hit
          W.hits++
          W.lastHit[tgt] = k
          W.hp[k] = Math.min(st.hpMax, W.hp[k] + hit * 0.7)
          W.feed[tgt] = 1
          W.feedBy[tgt] = k
        }
      }
    }

    // Eat: one food item per step at most, if in reach.
    const eatR = 0.35 * st.size + 0.2
    for (let f = 0; f < FOOD_MAX; f++) {
      if (!W.foodOn[f]) continue
      if (Math.hypot(W.food[f * 2] - nx, W.food[f * 2 + 1] - ny) < eatR) {
        W.foodOn[f] = 0
        if (W.carn[k]) W.carn[k] = 0 // carnivore that eats food turns herbivore
        W.hp[k] = Math.min(st.hpMax, W.hp[k] + 30 * st.strength)
        W.eaten[k] += 1
        break
      }
    }

    W.hp[k] = Math.min(W.hp[k], st.hpMax)
    W.age[k] += dt
  }

  separate(W)

  // Deaths: out of health, or killed by an attack.
  for (let k = 0; k < MAX; k++) {
    if (W.alive[k] && W.hp[k] <= 0) kill(W, k)
  }
  for (let k = 0; k < MAX; k++) {
    if (!W.alive[k] && W.dying[k] > 0) W.dying[k] = Math.max(0, W.dying[k] - dt * 0.8)
  }

  // Reproduction: a female and a male, both at least REPRO_MIN health, close and of similar colour.
  // Each parent pays REPRO_FRAC of its max health. The child takes traits from both.
  for (let k = 0; k < MAX; k++) if (W.alive[k]) W.repro[k] = Math.max(0, W.repro[k] - dt)
  const canBreed = (k) => W.alive[k] && W.repro[k] <= 0 && W.hp[k] >= REPRO_MIN * statsOf(W.spread[k]).hpMax
  for (let k = 0; k < MAX; k++) {
    if (!canBreed(k) || W.sex[k] !== 0) continue
    let mate = -1
    let best = REPRO_DIST
    for (let m = 0; m < MAX; m++) {
      if (m === k || W.sex[m] !== 1 || !canBreed(m)) continue
      const d = Math.hypot(W.x[m] - W.x[k], W.y[m] - W.y[k])
      const gap = Math.abs(((W.hue[m] - W.hue[k] + 1.5) % 1) - 0.5)
      if (d < best && gap <= REPRO_HUE) { best = d; mate = m }
    }
    if (mate < 0) continue
    const cost = REPRO_FRAC * statsOf(W.spread[k]).hpMax
    const costM = REPRO_FRAC * statsOf(W.spread[mate]).hpMax
    if (!spawnChild(W, k, mate)) break
    W.hp[k] -= cost
    W.hp[mate] -= costM
    W.repro[k] = REPRO_COOL
    W.repro[mate] = REPRO_COOL
    for (let f = 0; f < 10; f++) spawnFoodAt(W, W.x[k] + gauss() * 0.3, W.y[k] + gauss() * 0.3)
  }

  // Extinction: everyone dead. Restart from the saved best survivors.
  let anyAlive = 0
  for (let k = 0; k < MAX; k++) anyAlive += W.alive[k]
  if (!anyAlive && W.snap.length) respawnFromSnap(W)

  separate(W)

}

// Creature summary for rendering and the HUD.
export function census(W) {
  let alive = 0
  let carn = 0
  let gen = 0
  let food = 0
  for (let k = 0; k < MAX; k++) {
    if (W.alive[k]) {
      alive++
      if (W.carn[k]) carn++
      if (W.gen[k] > gen) gen = W.gen[k]
    }
  }
  for (let f = 0; f < FOOD_MAX; f++) food += W.foodOn[f]
  return { alive, carn, gen: W.generation, food, births: W.births, deaths: W.deaths, kills: W.kills }
}

// Template points for one body, on a small golden-spaced sphere of the given radius.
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

// Fixed 3D brain layout, unit scale: x = layer (inputs to outputs), y and z = position in the
// layer. Brain sits inside the body, so the caller scales it by body radius. Same shape for every creature.
// Output: x, y, z per neuron (NEURONS * 3).
export function neuronLayout() {
  const out = new Float32Array(NEURONS * 3)
  let idx = 0
  const put = (x, y, z) => {
    out[idx * 3] = x
    out[idx * 3 + 1] = y
    out[idx * 3 + 2] = z
    idx++
  }
  // Inputs: square in the y-z plane, left side.
  const sq = [[-0.35, -0.35], [0.35, -0.35], [0.35, 0.35], [-0.35, 0.35]]
  for (const [y, z] of sq) put(-0.5, y, z)
  // Hidden 1: ring of six.
  for (let k = 0; k < H1; k++) {
    const a = (k / H1) * Math.PI * 2
    put(-0.17, 0.42 * Math.cos(a), 0.42 * Math.sin(a))
  }
  // Hidden 2: ring of six, rotated half a step.
  for (let k = 0; k < H2; k++) {
    const a = ((k + 0.5) / H2) * Math.PI * 2
    put(0.17, 0.42 * Math.cos(a), 0.42 * Math.sin(a))
  }
  // Outputs: 3 by 3 grid, right side.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) put(0.5, -0.4 + 0.4 * i, -0.4 + 0.4 * j)
  return out
}

// Synapses for the drawn net: [from neuron, to neuron, index of its weight in the net].
export function synapses() {
  const pairs = []
  const L1 = N_IN
  const L2 = N_IN + H1
  const L3 = N_IN + H1 + H2
  const o2 = W1 + B1          // first weight of layer 2
  const o3 = o2 + W2 + B2     // first weight of layer 3
  for (let h = 0; h < H1; h++) for (let i = 0; i < N_IN; i++) pairs.push([i, L1 + h, h * N_IN + i])
  for (let h = 0; h < H2; h++) for (let i = 0; i < H1; i++) pairs.push([L1 + i, L2 + h, o2 + h * H1 + i])
  for (let o = 0; o < N_OUT; o++) for (let h = 0; h < H2; h++) pairs.push([L2 + h, L3 + o, o3 + o * H2 + h])
  return pairs
}

// Reasoning: for each firing output, the strongest greedy chain back to an input.
// Output -> best H2 unit -> best H1 unit -> best input, by |activation * weight| at each hop.
export function explain(W, g) {
  const A = W.acts
  const net = W.net
  const base = g * NW
  const act = g * NEURONS
  const res = []
  for (let o = 0; o < N_OUT; o++) {
    const v = A[act + OUT_BASE + o]
    if (v <= TRIGGER) continue
    let h2 = 0
    let best = -1
    for (let h = 0; h < H2; h++) {
      const s = Math.abs(A[act + N_IN + H1 + h] * net[base + OFF3 + o * H2 + h])
      if (s > best) { best = s; h2 = h }
    }
    let h1 = 0
    best = -1
    for (let h = 0; h < H1; h++) {
      const s = Math.abs(A[act + N_IN + h] * net[base + OFF2 + h2 * H1 + h])
      if (s > best) { best = s; h1 = h }
    }
    let i = 0
    best = -1
    for (let k = 0; k < N_IN; k++) {
      const s = Math.abs(A[act + k] * net[base + h1 * N_IN + k])
      if (s > best) { best = s; i = k }
    }
    res.push({
      out: OUTPUT_NAMES[o],
      v,
      locked: o === OUT.ATTACK && !W.carn[g],
      chain: [
        { n: INPUT_NAMES[i], v: A[act + i] },
        { n: "H1-" + h1, v: A[act + N_IN + h1] },
        { n: "H2-" + h2, v: A[act + N_IN + H1 + h2] },
        { n: OUTPUT_NAMES[o], v },
      ],
    })
  }
  return res
}
