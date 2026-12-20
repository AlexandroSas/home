import './style.css'
import * as THREE from 'three'
import { i18n } from './i18n.js'
// Phone layout: narrow screens, and tablets held upright. Desktop layout: everything else.
const PHONE_Q = '(max-width: 767px), (orientation: portrait) and (max-width: 1100px)'
const DESK_Q = '(min-width: 1101px), (orientation: landscape) and (min-width: 768px)'
const isPhone = () => window.matchMedia(PHONE_Q).matches
import './theme.js'
import { enhanceSelects } from './dropdown.js'
import { initSound, sfx, soundMood, soundFrame, soundDuck } from './sound.js'
import { createCube, turnFace, isSolved, randomMoves, inverseMoves, stickerList, FACE } from './rubik.js'
import { arena,
  MAX, G as BODY, MIN_BODY_R, N_IN, H1, H2, N_OUT, NEURONS, NW, OUT_BASE, OUT, FOOD_MAX, OFF2, OFF3,
  INPUT_NAMES, OUTPUT_NAMES, TRIGGER, createWorld, stepWorld, census, statsOf, explain,
  neuronLayout, synapses, templateOf,
} from './creatures.js'

// Golden ratio, golden angle (rad) and golden conjugate.
const PHI = (1 + Math.sqrt(5)) / 2
const GOLDEN_ANGLE = 2 * Math.PI * (1 - 1 / PHI)
const GOLDEN_CONJ = 1 / PHI
const TAU = Math.PI * 2
const fract = (x) => x - Math.floor(x)
const clamp01 = (x) => Math.min(1, Math.max(0, x))

const RADIUS = 3
const LINKS = [8, 13]              // Fibonacci offsets for neighbour links
const RIPPLE_WIDTH = 0.6
const LINK_MAX = 1.5               // links longer than this are hidden

// Project 2: golden torus. Same point count, different maths.
const TORUS_R = 2.3                // major radius
let TORUS_r = 0.85               // tube radius
let TORUS_FLOW = 0.25            // base flow speed, rad/s, sped up on the inner tube

// User-tunable effects. Every value is read live by the animation loop.
const DEFAULTS = {
  shape: 'sphere',                 // sphere | spiral | random (project 1 only)
  count: 1597,                     // Fibonacci number
  stepDeg: 137.508,                // spiral step (golden angle)
  pull: 0.02,                      // pull toward cursor
  swirl: 0.02,                     // vortex around cursor
  reach: 1.4,                      // cursor influence radius
  spring: 0.05,                    // return to home shape
  damping: 0.85,                   // velocity kept per step
  breath: 0.02,                    // breathing amplitude
  kick: 0.12,                      // ripple push
  rippleSpeed: 4,                  // ripple travel speed
  links: true,
  linkOpacity: 0.07,
  size: 1,                         // point size multiplier
  spin: 0.05,                      // automatic spin
}
const fx = { ...DEFAULTS }

// Theme colours (CSS variables), re-read on theme change.
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
const palette = {}
const readPalette = () => {
  palette.bg = cssVar('--bg')
  palette.link = cssVar('--link')
  palette.hueBase = parseFloat(cssVar('--hue-base'))
  palette.hueSpan = parseFloat(cssVar('--hue-span'))
  palette.sat = parseFloat(cssVar('--sat'))
}
readPalette()

const canvas = document.querySelector('#scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setClearColor(palette.bg)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
camera.position.z = 9

const field = new THREE.Group()
scene.add(field)
// Sphere and torus points only: this group turns with the sphere. Flat projects stay in the fixed plane.
const shape = new THREE.Group()
field.add(shape)

// Glowing points: soft radial falloff, additive blending, size by depth.
const pointMat = new THREE.ShaderMaterial({
  uniforms: { uPixelRatio: { value: renderer.getPixelRatio() }, uSize: { value: fx.size } },
  vertexShader: `
    attribute float aSize;
    attribute vec3 aColor;
    uniform float uPixelRatio;
    uniform float uSize;
    varying vec3 vColor;
    void main() {
      vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uSize * uPixelRatio * (38.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(vColor * (0.6 + a), a * a);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
})

const lineMat = new THREE.LineBasicMaterial({
  color: palette.link,
  transparent: true,
  opacity: fx.linkOpacity,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
})

// Field state. Rebuilt when count changes.
// homeA / nrmA / colA: project 1 (sphere, spiral or random).
// colB: project 2 (golden torus) colour. Its positions are evaluated per frame because they flow.
// home / nrm / aColor: blend of the two projects by mix, used by the physics and the renderer.
let COUNT = 0
let homeA = new Float32Array(0)
let nrmA = new Float32Array(0)
let colA = new Float32Array(0)
let colB = new Float32Array(0)
let home = new Float32Array(0)
let nrm = new Float32Array(0)
let pos = new Float32Array(0)
let rend = new Float32Array(0)   // rendered positions: physics state plus ripple height
let vel = new Float32Array(0)
let aColor = new Float32Array(0)
let aSize = new Float32Array(0)
let randDirs = new Float32Array(0)
let linePos = new Float32Array(0)
let pointGeo = null
let lineGeo = null
let linePosAttr = null
let points = null
let lines = null
const tmp = new THREE.Color()
const torusOut = new Float64Array(6)

// Project mix: 0 = sphere, 1 = torus. Driven by scroll, smoothed for inertia.
let mix = 0
let mixTarget = 0
let lastSide = 0

const colourA = (i) => {
  tmp.setHSL(((palette.hueBase + palette.hueSpan * ((i * GOLDEN_CONJ) % 1)) / 360) % 1, palette.sat, 0.62)
  colA[i * 3] = tmp.r
  colA[i * 3 + 1] = tmp.g
  colA[i * 3 + 2] = tmp.b
}

// Torus colour follows the tube angle v, so the hue wraps around the tube.
const colourB = (i) => {
  const v = TAU * fract(i / (PHI * PHI))
  tmp.setHSL(((palette.hueBase + palette.hueSpan * (v / TAU)) / 360) % 1, palette.sat, 0.6)
  colB[i * 3] = tmp.r
  colB[i * 3 + 1] = tmp.g
  colB[i * 3 + 2] = tmp.b
}

// Project 1 target positions for the current shape.
const fillHome = () => {
  const stepRad = (fx.stepDeg * Math.PI) / 180
  for (let i = 0; i < COUNT; i++) {
    let x, y, z
    if (fx.shape === 'spiral') {
      const rad = RADIUS * Math.sqrt((i + 0.5) / COUNT)
      const a = stepRad * i
      x = Math.cos(a) * rad
      y = Math.sin(a) * rad
      z = 0
    } else if (fx.shape === 'random') {
      x = randDirs[i * 3] * RADIUS
      y = randDirs[i * 3 + 1] * RADIUS
      z = randDirs[i * 3 + 2] * RADIUS
    } else {
      const yy = 1 - (2 * i + 1) / COUNT
      const r = Math.sqrt(1 - yy * yy)
      const a = GOLDEN_ANGLE * i
      x = Math.cos(a) * r * RADIUS
      y = yy * RADIUS
      z = Math.sin(a) * r * RADIUS
    }
    homeA[i * 3] = x
    homeA[i * 3 + 1] = y
    homeA[i * 3 + 2] = z
    // Ripple displacement direction: out of the sheet for the flat spiral, radial otherwise.
    if (fx.shape === 'spiral') {
      nrmA[i * 3] = 0
      nrmA[i * 3 + 1] = 0
      nrmA[i * 3 + 2] = 1
    } else {
      const len = Math.hypot(x, y, z) || 1
      nrmA[i * 3] = x / len
      nrmA[i * 3 + 1] = y / len
      nrmA[i * 3 + 2] = z / len
    }
  }
}

const buildGeometry = () => {
  COUNT = fx.count
  homeA = new Float32Array(COUNT * 3)
  nrmA = new Float32Array(COUNT * 3)
  colA = new Float32Array(COUNT * 3)
  colB = new Float32Array(COUNT * 3)
  home = new Float32Array(COUNT * 3)
  nrm = new Float32Array(COUNT * 3)
  pos = new Float32Array(COUNT * 3)
  vel = new Float32Array(COUNT * 3)
  aColor = new Float32Array(COUNT * 3)
  aSize = new Float32Array(COUNT)
  randDirs = new Float32Array(COUNT * 3)
  rend = new Float32Array(COUNT * 3)
  for (let i = 0; i < COUNT; i++) {
    const u = Math.random() * 2 - 1
    const th = Math.random() * Math.PI * 2
    const r = Math.sqrt(1 - u * u)
    randDirs[i * 3] = Math.cos(th) * r
    randDirs[i * 3 + 1] = u
    randDirs[i * 3 + 2] = Math.sin(th) * r
    aSize[i] = 0.6 + 0.8 * ((i * PHI) % 1)
    colourA(i)
    colourB(i)
  }
  fillHome()
  home.set(homeA)
  nrm.set(nrmA)
  aColor.set(colA)
  pos.set(home)
  rend.set(pos)

  if (points) shape.remove(points)
  if (lines) shape.remove(lines)
  pointGeo = new THREE.BufferGeometry()
  pointGeo.setAttribute('position', new THREE.BufferAttribute(rend, 3).setUsage(THREE.DynamicDrawUsage))
  pointGeo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3).setUsage(THREE.DynamicDrawUsage))
  pointGeo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1))
  points = new THREE.Points(pointGeo, pointMat)
  shape.add(points)

  linePos = new Float32Array(COUNT * LINKS.length * 6)
  lineGeo = new THREE.BufferGeometry()
  linePosAttr = new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage)
  lineGeo.setAttribute('position', linePosAttr)
  lines = new THREE.LineSegments(lineGeo, lineMat)
  shape.add(lines)
}
buildGeometry()

// Project 2 point i at flow time t: golden spacing on the tube (v) and around it (u).
// The flow rate depends on the tube angle, so the inner tube turns faster than the outer.
// Writes point into out[0..2] and surface normal into out[3..5].
const torusPoint = (i, t, out) => {
  const u0 = TAU * fract(i / PHI)
  const v = TAU * fract(i / (PHI * PHI))
  const u = u0 + TORUS_FLOW * (1 + 0.5 * Math.cos(v)) * t
  const ring = TORUS_R + TORUS_r * Math.cos(v)
  out[0] = ring * Math.cos(u)
  out[1] = ring * Math.sin(u)
  out[2] = TORUS_r * Math.sin(v)
  out[3] = Math.cos(v) * Math.cos(u)
  out[4] = Math.cos(v) * Math.sin(u)
  out[5] = Math.sin(v)
}

// ---------- Project 3: colony of creatures ----------
// Creature g owns BODY consecutive points: its body, a unit-sphere template scaled by spread and
// posed by bend, breath and reshape. Beside each body sits its fixed neuron net (same shape for
// every creature), drawn as neurons and synapses that glow with activation.
const GROUP = BODY
const NC = MAX
const BODY_SCALE = 1.4
const BRAIN_S = 0.3                  // fixed brain radius, identical for every creature
const world = createWorld()
const TEMPLATE = templateOf(GROUP, 1)
const LAYOUT = neuronLayout()
const SYN = synapses()
const NS = SYN.length
let wS = 1                             // weight of sphere
let wT = 0                             // weight of torus
let wC = 0                             // weight of creatures (archived: only on index.html?solo=colony)
const SOLO_COLONY = new URLSearchParams(location.search).get('solo') === 'colony'
if (SOLO_COLONY) document.body.classList.add('solo')
let wL = 0                             // weight of the game of life
let wF = 0                             // weight of the flock
let wR = 0                             // weight of reaction-diffusion
let wM = 0                             // weight of the maze
let wN = 0                             // weight of the nonogram
let wG = 0                             // weight of the Fourier project
let wB = 0                             // weight of the three-body problem
let wK = 0                             // weight of the Rubik's cube

// Per-creature pose, written once per frame.
const cX = new Float32Array(NC)
const cY = new Float32Array(NC)
const cCs = new Float32Array(NC)
const cSn = new Float32Array(NC)
const cR = new Float32Array(NC)
const cSx = new Float32Array(NC)
const cSy = new Float32Array(NC)
const cSz = new Float32Array(NC)
const cSize = new Float32Array(NC)
const cFade = new Float32Array(NC)     // 1 alive, falls to 0 after death
const aliveG = new Uint8Array(NC)
const colC = new Float32Array(NC * 3)  // creature colour, from its hue gene

const hueOf = (h) => ((palette.hueBase + palette.hueSpan * h) / 360) % 1

// Neurons: one point per neuron, all creatures in one buffer.
const neuPos = new Float32Array(NC * NEURONS * 3)
const neuCol = new Float32Array(NC * NEURONS * 3)
const neuSize = new Float32Array(NC * NEURONS)
const neuGeo = new THREE.BufferGeometry()
neuGeo.setAttribute('position', new THREE.BufferAttribute(neuPos, 3).setUsage(THREE.DynamicDrawUsage))
neuGeo.setAttribute('aColor', new THREE.BufferAttribute(neuCol, 3).setUsage(THREE.DynamicDrawUsage))
neuGeo.setAttribute('aSize', new THREE.BufferAttribute(neuSize, 1).setUsage(THREE.DynamicDrawUsage))
field.add(new THREE.Points(neuGeo, pointMat))

// Synapses: two vertices per edge, coloured by signal strength (additive).
const synPos = new Float32Array(NC * NS * 6)
const synCol = new Float32Array(NC * NS * 6)
const synGeo = new THREE.BufferGeometry()
synGeo.setAttribute('position', new THREE.BufferAttribute(synPos, 3).setUsage(THREE.DynamicDrawUsage))
synGeo.setAttribute('color', new THREE.BufferAttribute(synCol, 3).setUsage(THREE.DynamicDrawUsage))
const synMat = new THREE.LineBasicMaterial({
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
})
field.add(new THREE.LineSegments(synGeo, synMat))

// Read the world: creature centre, heading, body pose, colour, fade.
const updateCreatures = () => {
  const A = world.acts
  for (let g = 0; g < NC; g++) {
    const alive = world.alive[g]
    aliveG[g] = alive
    cFade[g] = alive ? 1 : world.dying[g]
    const st = statsOf(world.spread[g])
    cSize[g] = st.size
    const o = g * NEURONS + OUT_BASE
    const bend = A[o + OUT.BEND] * world.on[g * N_OUT + OUT.BEND]
    const breath = A[o + OUT.BREATH] * world.on[g * N_OUT + OUT.BREATH]
    const shape = world.shape[g]
    cX[g] = world.x[g]
    cY[g] = world.y[g]
    // Bodies keep a fixed orientation in the plane: no z rotation with heading. Heading still drives movement.
    cCs[g] = 1
    cSn[g] = 0
    cR[g] = Math.max(MIN_BODY_R, world.spread[g] * BODY_SCALE * (1 + 0.12 * breath))
    cSx[g] = (1 + 0.4 * bend + 0.3 * shape) * (1 + 0.9 * world.running[g]) // running: body stretches along heading
    cSy[g] = Math.max(0.2, 1 - 0.3 * bend - 0.3 * shape)
    cSz[g] = 1 + 0.25 * breath
    tmp.setHSL(hueOf(world.hue[g]), palette.sat, 0.58)
    colC[g * 3] = tmp.r
    colC[g * 3 + 1] = tmp.g
    colC[g * 3 + 2] = tmp.b
  }
}

// Torus -> life: each torus point owns one random grid cell. The cells it owns are the life
// start pattern. Mid-transition the points scatter at random, then settle onto their cells.
let lifeLinkN = 0
let lifeCellOf = new Int32Array(0)
let lifeTarget = new Float32Array(0)
let lifeScatter = new Float32Array(0)
let lifeSeededFromTorus = false
const buildLifeLink = () => {
  const cells = Array.from({ length: LIFE_N * LIFE_N }, (_, c) => c)
  for (let c = cells.length - 1; c > 0; c--) {
    const r = (Math.random() * (c + 1)) | 0
    ;[cells[c], cells[r]] = [cells[r], cells[c]]
  }
  lifeLinkN = COUNT
  lifeCellOf = Int32Array.from(cells.slice(0, COUNT))
  lifeTarget = new Float32Array(COUNT * 3)
  lifeScatter = new Float32Array(COUNT * 3)
  for (let i = 0; i < COUNT; i++) {
    const c = lifeCellOf[i]
    lifeTarget[i * 3] = lifePos[c * 3]
    lifeTarget[i * 3 + 1] = lifePos[c * 3 + 1]
    lifeScatter[i * 3] = (Math.random() * 2 - 1) * LIFE_EXTENT
    lifeScatter[i * 3 + 1] = (Math.random() * 2 - 1) * LIFE_EXTENT
    lifeScatter[i * 3 + 2] = (Math.random() * 2 - 1) * 1.5
  }
}
// Start pattern: exactly the torus points' cells alive, the rest dead. Life then runs on from here.
const seedLifeFromTorus = () => {
  life.fill(0)
  lifeAge.fill(0)
  for (let i = 0; i < lifeLinkN; i++) life[lifeCellOf[i]] = 1
  lifeStill = 0
  lifeSeededFromTorus = true
}

// Blend the three targets into home, nrm, colour and size, per point.
const blendHome = (t) => {
  // Torus -> life segment: wT and wL both active. u = wL runs 0 -> 1.
  const torusToLife = wT > 0.0005 && wL > 0.0005
  if (torusToLife) {
    if (lifeLinkN !== COUNT) buildLifeLink()
    if (!lifeSeededFromTorus) seedLifeFromTorus()
  } else if (wT <= 0.0005) {
    lifeSeededFromTorus = false
  }
  const u = wL
  for (let i = 0; i < COUNT; i++) {
    const k = i * 3
    const g0 = (i / GROUP) | 0
    // Points past the last creature (COUNT > NC * GROUP) get no creature terms: they stay on the sphere.
    const g = g0 < NC ? g0 : 0
    const wCg = g0 < NC ? wC : 0
    const j = g0 < NC ? i - g * GROUP : 0 // template index stays in range for extra points
    if (wT > 0) torusPoint(i, t, torusOut)
    const base = 0.6 + 0.8 * ((i * PHI) % 1)

    // Body point of creature g in world space.
    // Cell membrane: the unit template is lumpy, so the body reads as a cell, not a ball.
    const ti = j * 3
    const tx = TEMPLATE[ti]
    const ty = TEMPLATE[ti + 1]
    const tz = TEMPLATE[ti + 2]
    const lump = 1 + 0.16 * Math.sin(3.1 * tx + 1.7 * ty) * Math.cos(2.3 * tz) + 0.08 * Math.sin(5 * tz + 2 * ty)
    const lx = tx * lump * cSx[g] * cR[g]
    const ly = ty * lump * cSy[g] * cR[g]
    const lz = tz * lump * cSz[g] * cR[g]
    const rx = cCs[g] * lx - cSn[g] * ly
    const ry = cSn[g] * lx + cCs[g] * ly
    const len = Math.hypot(rx, ry, lz) || 1
    let bx = cX[g] + rx
    let by = cY[g] + ry
    // Prey being bitten: its points are eaten one by one, drifting into the predator.
    const pe = g0 >= NC ? 0 : Math.max(0, Math.min(1, world.feed[g] * 1.6 - ((j * 0.618) % 1)))
    if (pe > 0) {
      const pr = world.feedBy[g]
      bx += (cX[pr] - bx) * pe * 0.8
      by += (cY[pr] - by) * pe * 0.8
    }

    if (torusToLife) {
      // First half: torus -> random scatter. Second half: scatter -> own grid cell.
      if (u < 0.5) {
        const e = smooth(2 * u)
        home[k] = torusOut[0] + (lifeScatter[k] - torusOut[0]) * e
        home[k + 1] = torusOut[1] + (lifeScatter[k + 1] - torusOut[1]) * e
        home[k + 2] = torusOut[2] + (lifeScatter[k + 2] - torusOut[2]) * e
      } else {
        const e = smooth(2 * u - 1)
        home[k] = lifeScatter[k] + (lifeTarget[k] - lifeScatter[k]) * e
        home[k + 1] = lifeScatter[k + 1] + (lifeTarget[k + 1] - lifeScatter[k + 1]) * e
        home[k + 2] = lifeScatter[k + 2] + (0 - lifeScatter[k + 2]) * e
      }
    } else {
      home[k] = homeA[k] * wS + torusOut[0] * wT + bx * wCg
      home[k + 1] = homeA[k + 1] * wS + torusOut[1] * wT + by * wCg
      home[k + 2] = homeA[k + 2] * wS + torusOut[2] * wT + lz * wCg
    }
    nrm[k] = nrmA[k] * wS + torusOut[3] * wT + (rx / len) * wCg
    nrm[k + 1] = nrmA[k + 1] * wS + torusOut[4] * wT + (ry / len) * wCg
    nrm[k + 2] = nrmA[k + 2] * wS + torusOut[5] * wT + (lz / len) * wCg
    aColor[k] = colA[k] * wS + colB[k] * wT + colC[g * 3] * cFade[g] * wCg
    aColor[k + 1] = colA[k + 1] * wS + colB[k + 1] * wT + colC[g * 3 + 1] * cFade[g] * wCg
    aColor[k + 2] = colA[k + 2] * wS + colB[k + 2] * wT + colC[g * 3 + 2] * cFade[g] * wCg
    aSize[i] = (base * Math.max(0, 1 - wC - wL - wF - wR - wM - wN - wG - wB - wK) + base * wCg * cFade[g] * Math.min(1.4, cSize[g])) * (g === selG ? 1.8 : 1) * (1 - 0.8 * pe) * (1 + 0.5 * world.running[g] * wCg)
  }
}

// Neurons and synapses of every creature. Fixed layout in the creature frame, beside the body.
// Dead creatures fade out with their last activations; the whole net is hidden while the
// colony is off screen (wC = 0).
const updateNet = () => {
  const A = world.acts
  for (let g = 0; g < NC; g++) {
    const fade = cFade[g] * wC
    const cs = cCs[g]
    const sn = cSn[g]
    const ox = cX[g] // brain stays inside its body
    const oy = cY[g]
    const cr = colC[g * 3]
    const cg = colC[g * 3 + 1]
    const cb = colC[g * 3 + 2]
    for (let n = 0; n < NEURONS; n++) {
      const k = g * NEURONS + n
      // Brain inside the body: local 3D layout scaled by body radius, turned by heading in xy only.
      const bs = BRAIN_S
      const lx = LAYOUT[n * 3] * bs
      const ly = LAYOUT[n * 3 + 1] * bs
      const lz = LAYOUT[n * 3 + 2] * bs
      neuPos[k * 3] = ox + cs * lx - sn * ly
      neuPos[k * 3 + 1] = oy + sn * lx + cs * ly
      neuPos[k * 3 + 2] = lz

      const a = A[k]
      const mag = Math.abs(a)
      let gate = 1
      let flash = 0
      if (n < N_IN) flash = world.flash[g] * 0.9 // inputs flash when the creature thinks
      if (n >= OUT_BASE) {
        const o = n - OUT_BASE
        if (o === OUT.ATTACK && !world.carn[g]) gate = 0.2 // locked until carnivory
        if (a > TRIGGER) flash = 0.5                        // fired: bright flash
      }
      const br = (0.25 + 0.9 * mag) * gate * fade
      neuCol[k * 3] = cr * br + flash * fade
      neuCol[k * 3 + 1] = cg * br + flash * fade
      neuCol[k * 3 + 2] = cb * br + flash * fade
      neuSize[k] = fade * (0.6 + 1.1 * mag * gate + flash * 0.9)
    }
    for (let e = 0; e < NS; e++) {
      const syn = SYN[e]
      const pre = A[g * NEURONS + syn[0]]
      // Links dimmer than neurons: additive links would otherwise hide the nodes.
      const strength = Math.min(1, Math.abs(pre * world.net[g * NW + syn[2]]) * 2.5) * fade * 0.35
      const pa = (g * NEURONS + syn[0]) * 3
      const pb = (g * NEURONS + syn[1]) * 3
      const v = (g * NS + e) * 6
      synPos[v] = neuPos[pa]
      synPos[v + 1] = neuPos[pa + 1]
      synPos[v + 2] = neuPos[pa + 2]
      synPos[v + 3] = neuPos[pb]
      synPos[v + 4] = neuPos[pb + 1]
      synPos[v + 5] = neuPos[pb + 2]
      synCol[v] = synCol[v + 3] = cr * strength
      synCol[v + 1] = synCol[v + 4] = cg * strength
      synCol[v + 2] = synCol[v + 5] = cb * strength
    }
  }
  neuGeo.attributes.position.needsUpdate = true
  neuGeo.attributes.aColor.needsUpdate = true
  neuGeo.attributes.aSize.needsUpdate = true
  synGeo.attributes.position.needsUpdate = true
  synGeo.attributes.color.needsUpdate = true
}

// Pointer state. Cursor is projected to the z=0 plane (field equator).
const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
const hit = new THREE.Vector3()
const cursor = new THREE.Vector3(1e6, 1e6, 1e6)
const ripples = [] // {x, y, z, t, reach}: one shell per click or switch, all live at once
let hasPointer = false

const toPlane = () => {
  raycaster.setFromCamera(pointer, camera)
  return raycaster.ray.intersectPlane(plane, hit)
}

// Start a shell at a local point. It lives until its front leaves the visible area.
const addRipple = (p, t) => {
  const halfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const halfW = halfH * camera.aspect
  const reach = Math.hypot(halfW, halfH) + Math.hypot(p.x, p.y)
  ripples.push({ x: p.x, y: p.y, z: p.z, t, reach })
  if (ripples.length > 10) ripples.shift()
}

window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  hasPointer = true
})

window.addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('#fx, #dots, #cells, #win, #tb-ui, #kb-ui, a, button, select, input')) return // UI clicks do not ripple
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  if (toPlane()) addRipple(field.worldToLocal(hit.clone()), clock.elapsedTime)
})

const resize = () => {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  // Play area: square inside the visible frustum, minus a margin for body and brain.
  const halfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  arena.h = Math.max(1.2, Math.min(halfH * camera.aspect, halfH) - 0.8)
}
window.addEventListener('resize', resize)
resize()

// ---------- Scroll: project switch ----------
const track = document.querySelector('#track')
const copies = [document.querySelector('#copy-1'), document.querySelector('#copy-2'), document.querySelector('#copy-4'), document.querySelector('#copy-5'), document.querySelector('#copy-6'), document.querySelector('#copy-7'), document.querySelector('#copy-8'), document.querySelector('#copy-9'), document.querySelector('#copy-10'), document.querySelector('#copy-11')]
const dots = [...document.querySelectorAll('#dots button')]
const scrollMax = () => Math.max(1, track.offsetHeight - window.innerHeight)
const P_AT = [0.01, 0.12, 0.23, 0.34, 0.45, 0.56, 0.67, 0.78, 0.87, 0.96] // scroll position of each project (the colony is archived)
dots.forEach((btn, idx) => {
  btn.addEventListener('click', () => window.scrollTo({ top: P_AT[idx] * scrollMax(), behavior: 'smooth' }))
})

// Snap: once scrolling settles, glide to the nearest project. Exact middle: the one ahead in the scroll direction.
let snapDir = 0, snapLastY = window.scrollY, snapTimer = 0, snapAnim = 0, snapBusy = false
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const snapPick = (p, dir) => {
  let best = 0
  for (let i = 1; i < P_AT.length; i++) {
    const dB = Math.abs(P_AT[best] - p), dI = Math.abs(P_AT[i] - p)
    if (dI < dB - 1e-9 || (Math.abs(dI - dB) <= 1e-9 && dir !== 0 && (P_AT[i] - p) * dir > 0)) best = i
  }
  return P_AT[best]
}
const snapCancel = () => { cancelAnimationFrame(snapAnim); snapBusy = false; clearTimeout(snapTimer) }
const snapTo = (target) => {
  const from = window.scrollY
  const to = target * scrollMax()
  if (Math.abs(to - from) < 1) return
  const dist = Math.abs(to - from)
  const dur = reduceMotion.matches ? 0 : Math.min(950, 420 + dist * 0.5)
  const t0 = performance.now()
  snapBusy = true
  sfx('swish')
  const step = (now) => {
    const k = dur ? Math.min(1, (now - t0) / dur) : 1
    const e = 1 - Math.pow(1 - k, 4)          // ease out quart: fast start, soft landing
    window.scrollTo(0, from + (to - from) * e)
    if (k < 1) snapAnim = requestAnimationFrame(step)
    else snapBusy = false
  }
  snapAnim = requestAnimationFrame(step)
}
window.addEventListener('scroll', () => {
  const y = window.scrollY
  if (y !== snapLastY) snapDir = Math.sign(y - snapLastY) || snapDir
  snapLastY = y
  if (snapBusy) return                       // our own glide
  clearTimeout(snapTimer)
  snapTimer = setTimeout(() => snapTo(snapPick(clamp01(window.scrollY / scrollMax()), snapDir)), 160)
}, { passive: true })
// Touch: a finger drag that moved snaps the project as soon as the finger lifts (no waiting for idle).
let touchMoved = false
window.addEventListener('touchstart', () => { touchMoved = false }, { passive: true })
window.addEventListener('touchmove', () => { touchMoved = true }, { passive: true })
window.addEventListener('touchend', () => {
  if (!touchMoved) return
  touchMoved = false
  clearTimeout(snapTimer)
  snapTo(snapPick(clamp01(window.scrollY / scrollMax()), snapDir))
}, { passive: true })
// Any user input takes over from a glide in progress.
for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(ev, snapCancel, { passive: true })
const smooth = (x) => x * x * (3 - 2 * x)
// Scroll to mix m: 0 sphere, 1 torus, 2 creatures. Each step eases in the middle and holds at the project.
const mapScroll = (p) => {
  // Between each pair of project positions the mix eases from k to k + 1 and holds at the ends.
  let k = 0
  while (k < P_AT.length - 2 && p >= P_AT[k + 1]) k++
  const f = clamp01((p - P_AT[k]) / (P_AT[k + 1] - P_AT[k]))
  return k + smooth(clamp01((f - 0.2) / 0.6))
}
const dotIdx = (m) => Math.round(m)

// Big heading shows the current project name (translated through i18n keys).
const PROJ_KEYS = ['proj.sphere', 'proj.torus', 'proj.life', 'proj.flock', 'proj.reaction', 'proj.maze', 'proj.nonogram', 'proj.fourier', 'proj.threebody', 'proj.rubik']
const titleEl = document.querySelector('#proj-title')
let titleIdx = -1
let projUI = null                       // project panel sync, set at the end of this file
const setTitle = (idx) => {
  if (!titleEl || idx === titleIdx) return
  titleIdx = idx
  soundMood(idx)
  window.dispatchEvent(new Event('project-change'))
  titleEl.dataset.i18n = PROJ_KEYS[idx]
  titleEl.textContent = i18n.t(PROJ_KEYS[idx])
  if (projUI) projUI.number()
  if (noFade()) rollText(titleEl)
}

// Phone with the project sheet open: text does not fade. The new project's text rolls in letter by letter.
const sheetIsOpen = () => isPhone() && document.querySelector('.info-panel').classList.contains('is-open')
// No crossfade on larger screens, or on phone with the sheet open: text switches at once and rolls in.
const noFade = () => !isPhone() || sheetIsOpen()
function rollText(root) {
  if (!root) return
  const els = root.matches('.copy-kicker, p, #proj-title') ? [root] : [...root.querySelectorAll('.copy-kicker, p')]
  const total = els.reduce((n, el) => n + (el.children.length ? 0 : el.textContent.length), 0)
  const step = Math.min(14, 700 / Math.max(1, total))
  let k = 0
  for (const el of els) {
    if (el.children.length) continue
    const text = el.textContent
    el.textContent = ''
    for (const part of text.split(/( )/)) {
      if (part === ' ') { el.append(' '); continue }
      if (!part) continue
      const word = document.createElement('span')
      word.className = 'roll-w'
      for (const ch of part) {
        const c = document.createElement('span')
        c.className = 'roll'
        c.textContent = ch
        c.style.animationDelay = (k++ * step).toFixed(0) + 'ms'
        word.append(c)
      }
      el.append(word)
    }
  }
}
let rollIdx = -1
// Copy and dots follow the three weights, so text crossfades with the points.
const applyCopy = (m) => {
  const act = dotIdx(m)
  setTitle(act)
  const snap = noFade()
  const w = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (snap ? (i === act ? 1 : 0) : Math.max(0, 1 - Math.abs(m - i))))
  copies.forEach((el, idx) => {
    el.style.opacity = String(w[idx])
    el.style.transform = snap ? 'none' : `translateY(${((1 - w[idx]) * 18).toFixed(1)}px)`
    el.style.visibility = w[idx] < 0.02 ? 'hidden' : 'visible'
  })
  if (snap && act !== rollIdx) { rollIdx = act; rollText(copies[act]) }
  if (!snap) rollIdx = -1
  dots.forEach((d, idx) => d.classList.toggle('is-on', idx === act))
  return w
}

// ---------- Minimum body circle: a faint ring at MIN_BODY_R, so small cells stay visible ----------
const RING_N = 24
const ringPos = new Float32Array(NC * RING_N * 6)
const ringCol = new Float32Array(NC * RING_N * 6)
const ringGeo = new THREE.BufferGeometry()
ringGeo.setAttribute("position", new THREE.BufferAttribute(ringPos, 3).setUsage(THREE.DynamicDrawUsage))
ringGeo.setAttribute("color", new THREE.BufferAttribute(ringCol, 3).setUsage(THREE.DynamicDrawUsage))
field.add(new THREE.LineSegments(ringGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })))

const updateRings = () => {
  for (let g = 0; g < NC; g++) {
    const on = 0.5 * wC * cFade[g]
    for (let s = 0; s < RING_N; s++) {
      const a0 = (s / RING_N) * Math.PI * 2
      const a1 = ((s + 1) / RING_N) * Math.PI * 2
      const v = (g * RING_N + s) * 6
      ringPos[v] = cX[g] + MIN_BODY_R * Math.cos(a0)
      ringPos[v + 1] = cY[g] + MIN_BODY_R * Math.sin(a0)
      ringPos[v + 2] = 0
      ringPos[v + 3] = cX[g] + MIN_BODY_R * Math.cos(a1)
      ringPos[v + 4] = cY[g] + MIN_BODY_R * Math.sin(a1)
      ringPos[v + 5] = 0
      for (let q = 0; q < 6; q += 3) {
        ringCol[v + q] = colC[g * 3] * on
        ringCol[v + q + 1] = colC[g * 3 + 1] * on
        ringCol[v + q + 2] = colC[g * 3 + 2] * on
      }
    }
  }
  ringGeo.attributes.position.needsUpdate = true
  ringGeo.attributes.color.needsUpdate = true
}

// ---------- Food: small bright points where the world has food ----------
const foodPos = new Float32Array(FOOD_MAX * 3)
const foodCol = new Float32Array(FOOD_MAX * 3)
const foodSize = new Float32Array(FOOD_MAX)
const foodGeo = new THREE.BufferGeometry()
foodGeo.setAttribute("position", new THREE.BufferAttribute(foodPos, 3).setUsage(THREE.DynamicDrawUsage))
foodGeo.setAttribute("aColor", new THREE.BufferAttribute(foodCol, 3).setUsage(THREE.DynamicDrawUsage))
foodGeo.setAttribute("aSize", new THREE.BufferAttribute(foodSize, 1).setUsage(THREE.DynamicDrawUsage))
field.add(new THREE.Points(foodGeo, pointMat))

const updateFood = () => {
  for (let f = 0; f < FOOD_MAX; f++) {
    const on = world.foodOn[f] ? wC : 0
    foodPos[f * 3] = world.food[f * 2]
    foodPos[f * 3 + 1] = world.food[f * 2 + 1]
    foodPos[f * 3 + 2] = 0.05
    foodSize[f] = on * 2.4
    foodCol[f * 3] = 0.75 * on
    foodCol[f * 3 + 1] = 1.0 * on
    foodCol[f * 3 + 2] = 0.45 * on
  }
  foodGeo.attributes.position.needsUpdate = true
  foodGeo.attributes.aColor.needsUpdate = true
  foodGeo.attributes.aSize.needsUpdate = true
}

// ---------- Game of life: Conway's rules on a torus, drawn as points in the xy plane ----------
const LIFE_N = 100
const LIFE_EXTENT = 4.6
let LIFE_STEP = 0.15                 // real seconds per generation
let LIFE_DENS = 0.3                  // share of live cells when a new run starts
const LIFE_CELL = (2 * LIFE_EXTENT) / LIFE_N
let life = new Uint8Array(LIFE_N * LIFE_N)
let lifeNext = new Uint8Array(LIFE_N * LIFE_N)
const lifeAge = new Uint16Array(LIFE_N * LIFE_N)
const lifePos = new Float32Array(LIFE_N * LIFE_N * 3)
const lifeCol = new Float32Array(LIFE_N * LIFE_N * 3)
const lifeSize = new Float32Array(LIFE_N * LIFE_N)
for (let i = 0; i < LIFE_N * LIFE_N; i++) {
  lifePos[i * 3] = ((i % LIFE_N) - LIFE_N / 2 + 0.5) * LIFE_CELL
  lifePos[i * 3 + 1] = (((i / LIFE_N) | 0) - LIFE_N / 2 + 0.5) * LIFE_CELL
}
const lifeGeo = new THREE.BufferGeometry()
lifeGeo.setAttribute("position", new THREE.BufferAttribute(lifePos, 3).setUsage(THREE.DynamicDrawUsage))
lifeGeo.setAttribute("aColor", new THREE.BufferAttribute(lifeCol, 3).setUsage(THREE.DynamicDrawUsage))
lifeGeo.setAttribute("aSize", new THREE.BufferAttribute(lifeSize, 1).setUsage(THREE.DynamicDrawUsage))
const lifePoints = new THREE.Points(lifeGeo, pointMat)
field.add(lifePoints)

// Mask: 1 at the centre, smooth falloff to 0 at the grid's inscribed square.
const lifeMaskAt = (x, y) => {
  // p-norm (p = 5): nearly square, still rounded at the corners
  const r = Math.pow(Math.pow(Math.abs(x), 5) + Math.pow(Math.abs(y), 5), 1 / 5) / LIFE_EXTENT
  const t = 1 - Math.min(1, r)
  return t * t * (3 - 2 * t)
}
const lifeMask = new Float32Array(LIFE_N * LIFE_N)
for (let i = 0; i < LIFE_N * LIFE_N; i++) lifeMask[i] = lifeMaskAt(lifePos[i * 3], lifePos[i * 3 + 1])

// Cell edges: one line per row and column of the grid, dim, so the cells read as a grid.
// Each line is cut into LIFE_SUB pieces, so the radial mask can fade it along its length.
const LIFE_SUB = 16
const lifeEdgePos = new Float32Array((LIFE_N + 1) * 2 * LIFE_SUB * 6)
let lifeEdgeQ = 0
for (let i = 0; i <= LIFE_N; i++) {
  const p = (i - LIFE_N / 2) * LIFE_CELL
  const e = LIFE_EXTENT
  for (let q = 0; q < LIFE_SUB; q++) {
    const u = -e + (2 * e * q) / LIFE_SUB
    const w = -e + (2 * e * (q + 1)) / LIFE_SUB
    lifeEdgePos.set([p, u, 0, p, w, 0], lifeEdgeQ); lifeEdgeQ += 6 // vertical
  }
  for (let q = 0; q < LIFE_SUB; q++) {
    const u = -e + (2 * e * q) / LIFE_SUB
    const w = -e + (2 * e * (q + 1)) / LIFE_SUB
    lifeEdgePos.set([u, p, 0, w, p, 0], lifeEdgeQ); lifeEdgeQ += 6 // horizontal
  }
}
const lifeEdgeGeo = new THREE.BufferGeometry()
lifeEdgeGeo.setAttribute("position", new THREE.BufferAttribute(lifeEdgePos, 3))
const lifeEdgeCol = new Float32Array(lifeEdgePos.length)
for (let v = 0; v < lifeEdgePos.length; v += 3) {
  const f = lifeMaskAt(lifeEdgePos[v], lifeEdgePos[v + 1])
  lifeEdgeCol[v] = f
  lifeEdgeCol[v + 1] = f
  lifeEdgeCol[v + 2] = f
}
lifeEdgeGeo.setAttribute("color", new THREE.BufferAttribute(lifeEdgeCol, 3))
const lifeLines = new THREE.LineSegments(lifeEdgeGeo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0, vertexColors: true, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(lifeLines)

let lifeT = 0
let lifeStill = 0
const lifeSeed = () => {
  for (let i = 0; i < life.length; i++) { life[i] = Math.random() < LIFE_DENS ? 1 : 0; lifeAge[i] = 0 }
  lifeStill = 0
}
lifeSeed()

const lifeGeneration = () => {
  sfx('life')
  const N = LIFE_N
  let pop = 0
  let changed = 0
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx || dy) n += life[((y + dy + N) % N) * N + ((x + dx + N) % N)]
        }
      }
      const i = y * N + x
      const alive = life[i]
      const next = alive ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0)
      lifeAge[i] = next ? (alive ? Math.min(65535, lifeAge[i] + 1) : 0) : 0
      if (next !== alive) changed++
      lifeNext[i] = next
      pop += next
    }
  }
  const tmpGrid = life
  life = lifeNext
  lifeNext = tmpGrid
  lifeStill = changed === 0 ? lifeStill + 1 : 0
  if (pop === 0 || lifeStill > 40) lifeSeed() // dead or frozen: reseed
}

// Known figures (LifeWiki). Strings: X or O = live cell, rows top to bottom. Gosper gun: list of [x, y].
const LIFE_ART = {
  glider: [".X.", "..X", "XXX"],
  lwss: [".X..X", "X....", "X...X", "XXXX."],
  rpent: [".XX", "XX.", ".X."],
  gun: [[24,0],[22,1],[24,1],[12,2],[13,2],[20,2],[21,2],[34,2],[35,2],[11,3],[15,3],[20,3],[21,3],[34,3],[35,3],[0,4],[1,4],[10,4],[16,4],[20,4],[21,4],[0,5],[1,5],[10,5],[14,5],[16,5],[17,5],[22,5],[24,5],[10,6],[16,6],[24,6],[11,7],[15,7],[12,8],[13,8]],
  block: ["XX", "XX"],
  beehive: [".XX.", "X..X", ".XX."],
  loaf: [".XX.", "X..X", ".X.X", "..X."],
  blinker: ["XXX"],
  toad: [".XXX", "XXX."],
  beacon: ["XX..", "XX..", "..XX", "..XX"],
  pulsar: ["..XXX...XXX..", ".............", "X....X.X....X", "X....X.X....X", "X....X.X....X", "..XXX...XXX..", ".............", "..XXX...XXX..", "X....X.X....X", "X....X.X....X", "X....X.X....X", ".............", "..XXX...XXX.."],
  penta: ["..X....X..", "XX.XXXX.XX", "..X....X.."],
}
const LIFE_CELLS = Object.fromEntries(Object.entries(LIFE_ART).map(([k, v]) => [k,
  typeof v[0] === 'string'
    ? v.flatMap((row, y) => [...row].flatMap((c, x) => (c === 'X' || c === 'O' ? [[x, y]] : [])))
    : v]))
// Figure cells as [x, y] with their box size. Art reads as on screen: row 0 at the top, highest y.
const lifeBox = (k) => {
  let w = 0, h = 0
  for (const [x, y] of LIFE_CELLS[k]) { w = Math.max(w, x + 1); h = Math.max(h, y + 1) }
  return { w, h }
}
// Stamp one or more figures side by side, centred on a local point. Gap of 3 cells between figures.
const lifeStamp = (local, keys) => {
  sfx('stamp')
  const boxes = keys.map((k) => ({ k, ...lifeBox(k) }))
  const total = boxes.reduce((a, b) => a + b.w, 0) + 3 * (boxes.length - 1)
  const maxH = Math.max(...boxes.map((b) => b.h))
  let ox = Math.floor(local.x / LIFE_CELL + LIFE_N / 2) - (total >> 1)
  const gy = Math.floor(local.y / LIFE_CELL + LIFE_N / 2) - (maxH >> 1)
  for (const b of boxes) {
    const oy = gy + ((maxH - b.h) >> 1)
    for (const [x, y] of LIFE_CELLS[b.k]) {
      const cx = (((ox + x) % LIFE_N) + LIFE_N) % LIFE_N
      const cy = (((oy + b.h - 1 - y) % LIFE_N) + LIFE_N) % LIFE_N
      life[cy * LIFE_N + cx] = 1
      lifeAge[cy * LIFE_N + cx] = 0
    }
    ox += b.w + 3
  }
}

let lifeDown = false
let lifePattern = null                  // selected figure card (array of keys); null = nothing to place
window.addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('#fx, #dots, #cells, #win, #tb-ui, #kb-ui, a, button, select, input')) return
  if (lifePattern && wL > 0.001) {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
    if (toPlane()) lifeStamp(field.worldToLocal(hit.clone()), lifePattern)
  }
  lifeDown = true
})
window.addEventListener('pointerup', () => { lifeDown = false })

const updateLife = (dt) => {
  if (wL > 0.001) {
    lifeT += dt
    if (lifeT >= LIFE_STEP) { lifeT -= LIFE_STEP; lifeGeneration() }
  }
  tmp.setHSL(hueOf(0.6), palette.sat, 0.72)
  lifeLines.material.color.setHSL(hueOf(0.6), palette.sat, 0.5)
  lifeLines.material.opacity = 0.22 * wL
  const r = tmp.r
  const g = tmp.g
  const b = tmp.b
  for (let i = 0; i < LIFE_N * LIFE_N; i++) {
    const on = life[i]
    const fresh = on && lifeAge[i] < 3 ? 1 : 0
    const k = on ? (fresh ? 1 : 0.85) * lifeMask[i] : 0
    lifeSize[i] = on ? (1.4 + 0.6 * fresh) * wL * lifeMask[i] : 0
    lifeCol[i * 3] = r * k
    lifeCol[i * 3 + 1] = g * k
    lifeCol[i * 3 + 2] = b * k
  }
  lifeGeo.attributes.aColor.needsUpdate = true
  lifeGeo.attributes.aSize.needsUpdate = true
}

// ---------- Project 05: flocking (boids). Separation, alignment, cohesion, soft walls, pointer steer ----------
const FLOCK_N = 160
const FLOCK_EXT = 4.2                  // soft walls start at 80% of this
const flockX = new Float32Array(FLOCK_N)
const flockY = new Float32Array(FLOCK_N)
const flockVX = new Float32Array(FLOCK_N)
const flockVY = new Float32Array(FLOCK_N)
const flockPos = new Float32Array(FLOCK_N * 9) // 3 vertices per boid
const flockCol = new Float32Array(FLOCK_N * 9)
const flockSize = new Float32Array(FLOCK_N)
for (let i = 0; i < FLOCK_N; i++) {
  flockX[i] = (Math.random() * 2 - 1) * 3
  flockY[i] = (Math.random() * 2 - 1) * 3
  flockVX[i] = (Math.random() * 2 - 1) * 0.8
  flockVY[i] = (Math.random() * 2 - 1) * 0.8
}
const flockGeo = new THREE.BufferGeometry()
flockGeo.setAttribute("position", new THREE.BufferAttribute(flockPos, 3).setUsage(THREE.DynamicDrawUsage))
flockGeo.setAttribute("color", new THREE.BufferAttribute(flockCol, 3).setUsage(THREE.DynamicDrawUsage))
const FLOCK_FOV_COS = Math.cos((330 / 2) * Math.PI / 180) // 330 degree field of view: boids ignore what is directly behind
const flockMesh = new THREE.Mesh(flockGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
field.add(flockMesh)

let flockKick = false
let flockSpeed = 1                      // play settings: time scale
let flockBaseL = 0.14, flockBaseW = 0.053
window.addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('#fx, #dots, #cells, #win, #tb-ui, #kb-ui, a, button, select, input')) return
  if (wF > 0.3) sfx('shot')
  flockKick = true
})

const flockStep = (dt) => {
  const R2 = FLOCK_R * FLOCK_R   // neighbour radius squared
  const S2 = 0.3 * 0.3           // separation radius squared
  const E = FLOCK_EXT
  let px = 0
  let py = 0
  let pointer = false
  if (wF > 0.001 && hasPointer && toPlane()) {
    const lp = field.worldToLocal(hit.clone())
    px = lp.x
    py = lp.y
    pointer = true
  }
  for (let i = 0; i < FLOCK_N; i++) {
    const x = flockX[i]
    const y = flockY[i]
    const hs = Math.hypot(flockVX[i], flockVY[i]) || 1e-6
    const hx = flockVX[i] / hs
    const hy = flockVY[i] / hs
    let n = 0
    let ax = 0, ay = 0, cx = 0, cy = 0, sx = 0, sy = 0
    for (let j = 0; j < FLOCK_N; j++) {
      if (j === i) continue
      const dx = flockX[j] - x
      const dy = flockY[j] - y
      const d2 = dx * dx + dy * dy
      if (d2 >= R2 || d2 === 0) continue
      if (dx * hx + dy * hy < FLOCK_FOV_COS * Math.sqrt(d2)) continue // outside the field of view
      n++
      ax += flockVX[j]
      ay += flockVY[j]
      cx += flockX[j]
      cy += flockY[j]
      if (d2 < S2) { sx -= dx / d2; sy -= dy / d2 } // push away, harder when closer
    }
    let fx = sx * FLOCK_SEP
    let fy = sy * FLOCK_SEP
    if (n > 0) {
      fx += (ax / n - flockVX[i]) * FLOCK_ALIGN + (cx / n - x) * FLOCK_COH   // alignment + cohesion
      fy += (ay / n - flockVY[i]) * FLOCK_ALIGN + (cy / n - y) * FLOCK_COH
    }
    // Soft walls: steer back inside before the edge.
    if (Math.abs(x) > 0.8 * E) fx -= Math.sign(x) * (Math.abs(x) - 0.8 * E) * 4
    if (Math.abs(y) > 0.8 * E) fy -= Math.sign(y) * (Math.abs(y) - 0.8 * E) * 4
    if (pointer) {
      const dx = px - x
      const dy = py - y
      const d = Math.hypot(dx, dy)
      if (d < 1.5 && d > 0) { fx += (dx / d) * 1.2; fy += (dy / d) * 1.2 } // pointer attracts
    }
    flockVX[i] += fx * dt
    flockVY[i] += fy * dt
  }
  if (flockKick && pointer) {
    for (let i = 0; i < FLOCK_N; i++) {
      const dx = flockX[i] - px
      const dy = flockY[i] - py
      const d = Math.hypot(dx, dy)
      const R = 3.2                                  // shot radius: birds near the click bolt hardest
      if (d < R && d > 0) {
        const k = (1 - d / R) * 3.5 + 0.8
        flockVX[i] += (dx / d) * k; flockVY[i] += (dy / d) * k
      }
    }
  }
  flockKick = false
  // Speed band: keep moving, never faster than the cap.
  for (let i = 0; i < FLOCK_N; i++) {
    const sp = Math.hypot(flockVX[i], flockVY[i]) || 1e-6
    const target = Math.min(1.5, Math.max(0.5, sp))
    flockVX[i] *= target / sp
    flockVY[i] *= target / sp
    flockX[i] += flockVX[i] * dt
    flockY[i] += flockVY[i] * dt
  }
}

// Triangles: tip ahead, base behind, oriented by heading.
let FLOCK_L = 0.14
let FLOCK_ALIGN = 1.2, FLOCK_COH = 0.6, FLOCK_SEP = 1.6, FLOCK_R = 0.9
let FLOCK_W = 0.053
const updateFlock = (dt) => {
  if (wF > 0.001) flockStep(dt * flockSpeed)
  for (let i = 0; i < FLOCK_N; i++) {
    const x = flockX[i]
    const y = flockY[i]
    const sp = Math.hypot(flockVX[i], flockVY[i]) || 1e-6
    const ux = flockVX[i] / sp
    const uy = flockVY[i] / sp
    const tx = x + ux * FLOCK_L
    const ty = y + uy * FLOCK_L
    const bx = x - ux * FLOCK_L * 0.4
    const by = y - uy * FLOCK_L * 0.4
    const v = i * 9
    flockPos.set([tx, ty, 0, bx - uy * FLOCK_W, by + ux * FLOCK_W, 0, bx + uy * FLOCK_W, by - ux * FLOCK_W, 0], v)
    tmp.setHSL(hueOf(Math.atan2(uy, ux) / (2 * Math.PI) + 0.5), palette.sat, 0.66)
    const r = tmp.r * wF
    const g = tmp.g * wF
    const b2 = tmp.b * wF
    flockCol.set([r, g, b2, r * 0.5, g * 0.5, b2 * 0.5, r * 0.5, g * 0.5, b2 * 0.5], v)
  }
  flockGeo.attributes.position.needsUpdate = true
  flockGeo.attributes.color.needsUpdate = true
}

// Corner flocks: two small flocks held in the top-right and bottom-left of the landing view.
// Same triangles as the flock project; they stay in their corner and fade with the sphere.
const CF_K = 14                        // birds per corner
const CF_N = CF_K * 2
const cfX = new Float32Array(CF_N), cfY = new Float32Array(CF_N)
const cfVX = new Float32Array(CF_N), cfVY = new Float32Array(CF_N)
const cfPos = new Float32Array(CF_N * 9), cfCol = new Float32Array(CF_N * 9)
const cfGeo = new THREE.BufferGeometry()
cfGeo.setAttribute("position", new THREE.BufferAttribute(cfPos, 3).setUsage(THREE.DynamicDrawUsage))
cfGeo.setAttribute("color", new THREE.BufferAttribute(cfCol, 3).setUsage(THREE.DynamicDrawUsage))
const cornerFlock = new THREE.Mesh(cfGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
field.add(cornerFlock)
const CF_SIGN = [[1, 1], [-1, -1]]     // top-right, bottom-left, as fractions of the half view
let cfSpawned = false
const updateCorners = (dt) => {
  if (wS <= 0.001) { cornerFlock.visible = false; return }
  cornerFlock.visible = true
  const halfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const halfW = halfH * camera.aspect
  const boxR = Math.min(halfW, halfH) * 0.32      // each flock wanders about its corner centre
  const cx = (g) => CF_SIGN[g][0] * halfW * 0.6
  const cy = (g) => CF_SIGN[g][1] * halfH * 0.5
  if (!cfSpawned) {
    cfSpawned = true
    for (let i = 0; i < CF_N; i++) {
      const g = i < CF_K ? 0 : 1
      cfX[i] = cx(g) + (Math.random() - 0.5) * boxR
      cfY[i] = cy(g) + (Math.random() - 0.5) * boxR
      const a = Math.random() * Math.PI * 2
      cfVX[i] = Math.cos(a) * 0.5; cfVY[i] = Math.sin(a) * 0.5
    }
  }
  const R2 = FLOCK_R * FLOCK_R
  const S2 = 0.3 * 0.3
  for (let i = 0; i < CF_N; i++) {
    const g = i < CF_K ? 0 : 1
    const lo = g * CF_K, hi = lo + CF_K
    const x = cfX[i], y = cfY[i]
    const hs = Math.hypot(cfVX[i], cfVY[i]) || 1e-6
    const hx = cfVX[i] / hs, hy = cfVY[i] / hs
    let n = 0, ax = 0, ay = 0, px = 0, py = 0, sx = 0, sy = 0
    for (let j = lo; j < hi; j++) {
      if (j === i) continue
      const dx = cfX[j] - x, dy = cfY[j] - y
      const d2 = dx * dx + dy * dy
      if (d2 >= R2 || d2 === 0) continue
      if (dx * hx + dy * hy < FLOCK_FOV_COS * Math.sqrt(d2)) continue
      n++
      ax += cfVX[j]; ay += cfVY[j]; px += cfX[j]; py += cfY[j]
      if (d2 < S2) { sx -= dx / d2; sy -= dy / d2 }
    }
    let fx = sx * FLOCK_SEP, fy = sy * FLOCK_SEP
    if (n > 0) {
      fx += (ax / n - cfVX[i]) * FLOCK_ALIGN + (px / n - x) * FLOCK_COH
      fy += (ay / n - cfVY[i]) * FLOCK_ALIGN + (py / n - y) * FLOCK_COH
    }
    // Stay near the corner centre: pull back past the box edge.
    const ox = x - cx(g), oy = y - cy(g)
    const od = Math.hypot(ox, oy)
    if (od > boxR && od > 0) { fx -= (ox / od) * (od - boxR) * 3; fy -= (oy / od) * (od - boxR) * 3 }
    cfVX[i] += fx * dt * 0.6
    cfVY[i] += fy * dt * 0.6
    const sp = Math.hypot(cfVX[i], cfVY[i]) || 1e-6
    const clamped = Math.min(0.55, Math.max(0.2, sp))
    cfVX[i] = (cfVX[i] / sp) * clamped; cfVY[i] = (cfVY[i] / sp) * clamped
    cfX[i] += cfVX[i] * dt
    cfY[i] += cfVY[i] * dt
  }
  for (let i = 0; i < CF_N; i++) {
    const x = cfX[i], y = cfY[i]
    const sp = Math.hypot(cfVX[i], cfVY[i]) || 1e-6
    const ux = cfVX[i] / sp, uy = cfVY[i] / sp
    const tx = x + ux * FLOCK_L, ty = y + uy * FLOCK_L
    const bx = x - ux * FLOCK_L * 0.4, by = y - uy * FLOCK_L * 0.4
    const v = i * 9
    cfPos.set([tx, ty, 0, bx - uy * FLOCK_W, by + ux * FLOCK_W, 0, bx + uy * FLOCK_W, by - ux * FLOCK_W, 0], v)
    tmp.setHSL(hueOf(Math.atan2(uy, ux) / (2 * Math.PI) + 0.5), palette.sat, 0.66)
    const r = tmp.r * wS, g2 = tmp.g * wS, b2 = tmp.b * wS
    cfCol.set([r, g2, b2, r * 0.5, g2 * 0.5, b2 * 0.5, r * 0.5, g2 * 0.5, b2 * 0.5], v)
  }
  cfGeo.attributes.position.needsUpdate = true
  cfGeo.attributes.color.needsUpdate = true
}

// ---------- Project 06: reaction-diffusion (Gray-Scott). Two chemicals on a torus, one equation ----------
const RD_N = 120
const RD_EXT = 5.4
const RD_CELL = (2 * RD_EXT) / RD_N
let RD_DU = 0.16                     // diffusion of U
let RD_DV = 0.08                     // diffusion of V
let RD_K = 0.06                      // kill rate
let RD_FEED = 0.037                  // feed rate: base of the slowly drifting feed
let RD_STEPS = 4                     // simulation steps per frame
let rdU = new Float32Array(RD_N * RD_N)
let rdV = new Float32Array(RD_N * RD_N)
let rdU2 = new Float32Array(RD_N * RD_N)
let rdV2 = new Float32Array(RD_N * RD_N)
const rdPos = new Float32Array(RD_N * RD_N * 3)
const rdCol = new Float32Array(RD_N * RD_N * 3)
const rdSize = new Float32Array(RD_N * RD_N)
for (let i = 0; i < RD_N * RD_N; i++) {
  rdPos[i * 3] = ((i % RD_N) - RD_N / 2 + 0.5) * RD_CELL
  rdPos[i * 3 + 1] = (((i / RD_N) | 0) - RD_N / 2 + 0.5) * RD_CELL
}
// Same radial mask as project 04, computed for this grid size.
const rdMask = new Float32Array(RD_N * RD_N)
for (let i = 0; i < RD_N * RD_N; i++) {
  const r = Math.pow(Math.pow(Math.abs(rdPos[i * 3]), 5) + Math.pow(Math.abs(rdPos[i * 3 + 1]), 5), 1 / 5) / RD_EXT
  const t = 1 - Math.min(1, r)
  rdMask[i] = t * t * (3 - 2 * t)
}
const rdGeo = new THREE.BufferGeometry()
rdGeo.setAttribute("position", new THREE.BufferAttribute(rdPos, 3).setUsage(THREE.DynamicDrawUsage))
rdGeo.setAttribute("aColor", new THREE.BufferAttribute(rdCol, 3).setUsage(THREE.DynamicDrawUsage))
rdGeo.setAttribute("aSize", new THREE.BufferAttribute(rdSize, 1).setUsage(THREE.DynamicDrawUsage))
const rdPoints = new THREE.Points(rdGeo, pointMat)
field.add(rdPoints)

let rdT = 0
// Start: U full everywhere, V in a few random blobs.
const rdSeed = () => {
  rdU.fill(1)
  rdV.fill(0)
  for (let b = 0; b < 14; b++) {
    const cx = (Math.random() * RD_N) | 0
    const cy = (Math.random() * RD_N) | 0
    const r = 2 + ((Math.random() * 4) | 0)
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue
        const idx = ((cy + dy + RD_N * 4) % RD_N) * RD_N + ((cx + dx + RD_N * 4) % RD_N)
        rdU[idx] = 0.5
        rdV[idx] = 1
      }
    }
  }
}
rdSeed()

const rdStep = () => {
  const N = RD_N
  // Feed drifts slowly: the pattern changes kind (spots, stripes, moving cells) over time.
  const F = RD_FEED + 0.012 * Math.sin(rdT * 0.07)
  for (let y = 0; y < N; y++) {
    const ym = ((y - 1 + N) % N) * N
    const yp = ((y + 1) % N) * N
    const yc = y * N
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N
      const xp = (x + 1) % N
      const i = yc + x
      const u = rdU[i]
      const v = rdV[i]
      // Laplacian: 0.2 for the four neighbours, 0.05 for the diagonals, minus the centre.
      const lapU = 0.2 * (rdU[ym + x] + rdU[yp + x] + rdU[yc + xm] + rdU[yc + xp]) + 0.05 * (rdU[ym + xm] + rdU[ym + xp] + rdU[yp + xm] + rdU[yp + xp]) - u
      const lapV = 0.2 * (rdV[ym + x] + rdV[yp + x] + rdV[yc + xm] + rdV[yc + xp]) + 0.05 * (rdV[ym + xm] + rdV[ym + xp] + rdV[yp + xm] + rdV[yp + xp]) - v
      const uvv = u * v * v
      rdU2[i] = Math.min(1, Math.max(0, u + RD_DU * lapU - uvv + F * (1 - u)))
      rdV2[i] = Math.min(1, Math.max(0, v + RD_DV * lapV + uvv - (F + RD_K) * v))
    }
  }
  const tu = rdU; rdU = rdU2; rdU2 = tu
  const tv = rdV; rdV = rdV2; rdV2 = tv
}

// Paint: seed V in a disc under the pointer.
const rdPaint = (local) => {
  sfx('paint')
  const gx = Math.floor(local.x / RD_CELL + RD_N / 2)
  const gy = Math.floor(local.y / RD_CELL + RD_N / 2)
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy > 4) continue
      const idx = ((gy + dy + RD_N * 4) % RD_N) * RD_N + ((gx + dx + RD_N * 4) % RD_N)
      rdU[idx] = 0.5
      rdV[idx] = 1
    }
  }
}

const updateRD = (dt) => {
  if (wR > 0.001) {
    rdT += dt
    for (let s = 0; s < RD_STEPS; s++) rdStep()
    if (lifeDown && toPlane()) rdPaint(field.worldToLocal(hit.clone()))
    let sum = 0
    for (let i = 0; i < RD_N * RD_N; i++) sum += rdV[i]
    if (sum / (RD_N * RD_N) < 0.004) rdSeed() // chemical died out: seed again
  }
  for (let i = 0; i < RD_N * RD_N; i++) {
    // V sits mostly below 0.5: stretch it so patterns read, and keep empty ground nearly invisible.
    const v = Math.min(1, rdV[i] * 2.2)
    rdSize[i] = wR * (0.15 + 2.6 * v * v) * rdMask[i]
    tmp.setHSL(hueOf(0.3 + 0.4 * v), palette.sat, 0.1 + 0.65 * v)
    rdCol[i * 3] = tmp.r * wR * rdMask[i]
    rdCol[i * 3 + 1] = tmp.g * wR * rdMask[i]
    rdCol[i * 3 + 2] = tmp.b * wR * rdMask[i]
  }
  rdGeo.attributes.position.needsUpdate = true
  rdGeo.attributes.aColor.needsUpdate = true
  rdGeo.attributes.aSize.needsUpdate = true
}

// ---------- Project 07: maze built by graph algorithms. Kruskal (union-find) grows a spanning tree,
// a few loops are kept, BFS solves it. Cells are nodes, open passages are edges. ----------
// Grid sizes: each completed maze moves to the next, finer size and stays at the largest.
// The board keeps the same width at every size, so finer grids are denser, not bigger.
const MZ_SIZES = [26, 32, 38, 44]
const MZ_MAX = 44
const MZ_BOARD = 0.25 * 26
let mzLevel = 0
let MZ_N = MZ_SIZES[0]
let MZ_CELL = MZ_BOARD / MZ_N       // cell size for the current grid
let MZ_LOOP_P = 0.03               // chance that a rejected edge is kept as a loop (a cycle)
let MZ_EDGES_PER_FRAME = 5         // Kruskal steps per frame while building
let MZ_PATH_SPEED = 22             // cells per second while solving
let MZ_V = MZ_N * MZ_N
let MZ_PIDS = 2 * MZ_V
const mzCx = (i) => i % MZ_N
const mzCy = (i) => (i / MZ_N) | 0
const mzX = (i) => (mzCx(i) - (MZ_N - 1) / 2) * MZ_CELL
const mzY = (i) => ((MZ_N - 1) / 2 - mzCy(i)) * MZ_CELL

// Passages: pid 2i = right neighbour of cell i, pid 2i+1 = neighbour below cell i.
// Buffers are sized for the largest grid; each layout uses the first part of them.
const MZ_CELLS_MAX = MZ_MAX * MZ_MAX
const mzOpen = new Uint8Array(2 * MZ_CELLS_MAX)
let mzEdges = []
const mzParent = new Int32Array(MZ_CELLS_MAX)
const mzFind = (a) => { while (mzParent[a] !== a) { mzParent[a] = mzParent[mzParent[a]]; a = mzParent[a] } return a }

// Wall segments: right and bottom boundary of each cell, plus the left and top border.
const MZ_SEG_MAX = 2 * MZ_CELLS_MAX + 2 * MZ_MAX
let mzSegPid = []
let mzPerim = []                     // [segment index, cell] for every outer wall segment
const mzWallPos = new Float32Array(MZ_SEG_MAX * 6)
const mzWallCol = new Float32Array(MZ_SEG_MAX * 6)
const mzWallGeo = new THREE.BufferGeometry()
mzWallGeo.setAttribute("position", new THREE.BufferAttribute(mzWallPos, 3).setUsage(THREE.DynamicDrawUsage))
mzWallGeo.setAttribute("color", new THREE.BufferAttribute(mzWallCol, 3).setUsage(THREE.DynamicDrawUsage))
const mazeWalls = new THREE.LineSegments(mzWallGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(mazeWalls)

// Cell nodes: points coloured by degree (dead end, passage, junction), path and head highlighted.
const mzCellPos = new Float32Array(MZ_CELLS_MAX * 3)
const mzCellCol = new Float32Array(MZ_CELLS_MAX * 3)
const mzCellSize = new Float32Array(MZ_CELLS_MAX)
const mzCellGeo = new THREE.BufferGeometry()
mzCellGeo.setAttribute("position", new THREE.BufferAttribute(mzCellPos, 3).setUsage(THREE.DynamicDrawUsage))
mzCellGeo.setAttribute("aColor", new THREE.BufferAttribute(mzCellCol, 3).setUsage(THREE.DynamicDrawUsage))
mzCellGeo.setAttribute("aSize", new THREE.BufferAttribute(mzCellSize, 1).setUsage(THREE.DynamicDrawUsage))
const mazeCells = new THREE.Points(mzCellGeo, pointMat)
field.add(mazeCells)

// Rebuild the grid for size n: edges, wall segments and cell positions.
const mzLayout = (n) => {
  MZ_N = n
  MZ_CELL = MZ_BOARD / n
  MZ_V = n * n
  MZ_PIDS = 2 * MZ_V
  mzEdges = []
  for (let i = 0; i < MZ_V; i++) {
    if (mzCx(i) < MZ_N - 1) mzEdges.push([i, i + 1, 2 * i])
    if (mzCy(i) < MZ_N - 1) mzEdges.push([i, i + MZ_N, 2 * i + 1])
  }
  mzSegPid = []
  mzPerim = []
  let seg = 0
  const addSeg = (x0, y0, x1, y1, pid) => {
    const o = seg * 6
    mzWallPos[o] = x0; mzWallPos[o + 1] = y0; mzWallPos[o + 2] = 0
    mzWallPos[o + 3] = x1; mzWallPos[o + 4] = y1; mzWallPos[o + 5] = 0
    mzSegPid.push(pid)
    seg++
  }
  const h = MZ_CELL / 2
  for (let i = 0; i < MZ_V; i++) {
    const x = mzX(i)
    const y = mzY(i)
    addSeg(x + h, y - h, x + h, y + h, mzCx(i) < MZ_N - 1 ? 2 * i : -1)     // right
    if (mzCx(i) === MZ_N - 1) mzPerim.push([mzSegPid.length - 1, i])
    addSeg(x - h, y - h, x + h, y - h, mzCy(i) < MZ_N - 1 ? 2 * i + 1 : -1) // bottom
    if (mzCy(i) === MZ_N - 1) mzPerim.push([mzSegPid.length - 1, i])
    if (mzCx(i) === 0) { addSeg(x - h, y - h, x - h, y + h, -1); mzPerim.push([mzSegPid.length - 1, i]) } // left border
    if (mzCy(i) === 0) { addSeg(x - h, y + h, x + h, y + h, -1); mzPerim.push([mzSegPid.length - 1, i]) } // top border
  }
  mzWallGeo.setDrawRange(0, seg * 2)
  mzWallGeo.attributes.position.needsUpdate = true
  for (let i = 0; i < MZ_V; i++) { mzCellPos[i * 3] = mzX(i); mzCellPos[i * 3 + 1] = mzY(i) }
  mzCellGeo.setDrawRange(0, MZ_V)
  mzCellGeo.attributes.position.needsUpdate = true
}

// Project panel stats: status line, labelled tiles, optional progress bar. Used by maze, nonogram, three-body, Rubik.
const renderHud = (el, status, tiles = [], frac = undefined) => {
  if (!el) return
  el.className = 'proj-hud'
  // Tiles run in cards of three, swiped sideways with dots underneath (same idea as the controls carousel).
  const cards = []
  for (let i = 0; i < tiles.length; i += 3) cards.push(tiles.slice(i, i + 3))
  const tileHtml = (t) => '<div class="proj-tile"><span class="proj-k">' + t[0] + '</span><span class="proj-v">' + t[1] + '</span></div>'
  el.innerHTML = '<div class="proj-head"><span class="proj-status">' + status + '</span>'
    + (frac === undefined ? '' : '<div class="proj-bar"><i style="width:' + (Math.min(1, Math.max(0, frac || 0)) * 100).toFixed(1) + '%"></i></div>') + '</div>'
    + (cards.length ? '<div class="proj-track">' + cards.map((c) => '<div class="proj-card">' + c.map(tileHtml).join('') + '</div>').join('') + '</div>' : '')
    + (cards.length > 1 ? '<div class="proj-dots">' + cards.map((_, i) => '<i' + (i === 0 ? ' class="on"' : '') + '></i>').join('') + '</div>' : '')
}
const mzHud = document.getElementById('maze-hud')
let mzPhase = 'build'
let mzNext = 0                       // next Kruskal edge to consider
let mzLast = -1                      // passage opened most recently (drawn bright)
let mzPath = []
let mzHead = 0
let mzHold = 0
let mzStepped = 0                    // path cells already sounded
let mzChimed = false                 // goal chime played for this maze
let mzLoops = 0
let mzDeg = new Uint8Array(MZ_CELLS_MAX)
let mzHudT = 0
let mzDim = 0                        // 0 to 1: how far off-path points have faded during the solve

const mzDegree = (i) => {
  let d = 0
  if (mzCx(i) < MZ_N - 1 && mzOpen[2 * i]) d++
  if (mzCx(i) > 0 && mzOpen[2 * (i - 1)]) d++
  if (mzCy(i) < MZ_N - 1 && mzOpen[2 * i + 1]) d++
  if (mzCy(i) > 0 && mzOpen[2 * (i - MZ_N) + 1]) d++
  return d
}
const mzNeighbours = (i) => {
  const out = []
  if (mzCx(i) < MZ_N - 1 && mzOpen[2 * i]) out.push(i + 1)
  if (mzCx(i) > 0 && mzOpen[2 * (i - 1)]) out.push(i - 1)
  if (mzCy(i) < MZ_N - 1 && mzOpen[2 * i + 1]) out.push(i + MZ_N)
  if (mzCy(i) > 0 && mzOpen[2 * (i - MZ_N) + 1]) out.push(i - MZ_N)
  return out
}

let mzGaps = new Map()              // wall segment -> 'in' or 'out' (entrance and exit gaps)
let mzStart = 0                      // entrance cell
let mzGoal = MZ_V - 1                // exit cell
const mzSeed = () => {
  mzLayout(MZ_SIZES[mzLevel])
  mzOpen.fill(0)
  // Random entrance and exit on the perimeter, in different cells.
  const pickPerim = () => mzPerim[(Math.random() * mzPerim.length) | 0]
  let en = pickPerim()
  let ex = pickPerim()
  while (ex[1] === en[1]) ex = pickPerim()
  mzGaps = new Map([[en[0], "in"], [ex[0], "out"]])
  mzStart = en[1]
  mzGoal = ex[1]
  for (let i = 0; i < MZ_V; i++) mzParent[i] = i
  mzEdges.sort(() => Math.random() - 0.5) // Fisher-Yates would be fine; sort gives an equivalent shuffle here
  mzNext = 0
  mzLast = -1
  mzLoops = 0
  mzDim = 0
  mzPhase = 'build'
  mzStepped = 0
  mzChimed = false
  soundDuck(false)
}
mzSeed()

// BFS over open passages from cell 0 to the last cell; returns the cell path.
const mzSolve = () => {
  const start = mzStart
  const goal = mzGoal
  const prev = new Int32Array(MZ_V).fill(-1)
  const seen = new Uint8Array(MZ_V)
  const q = [start]
  seen[start] = 1
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi]
    if (c === goal) break
    for (const n of mzNeighbours(c)) if (!seen[n]) { seen[n] = 1; prev[n] = c; q.push(n) }
  }
  const path = []
  for (let c = goal; c !== -1; c = prev[c]) path.push(c)
  return path.reverse()
}

const updateMaze = (dt) => {
  if (wM > 0.001) {
    if (mzPhase === 'build') {
      for (let s = 0; s < MZ_EDGES_PER_FRAME && mzNext < mzEdges.length; s++) {
        const [a, b, pid] = mzEdges[mzNext++]
        const ra = mzFind(a)
        const rb = mzFind(b)
        if (ra !== rb) { mzParent[ra] = rb; mzOpen[pid] = 1; mzLast = pid }
        else if (Math.random() < MZ_LOOP_P) { mzOpen[pid] = 1; mzLast = pid; mzLoops++ }
      }
      if (mzNext >= mzEdges.length) {
        mzPath = mzSolve()
        mzHead = 0
        mzHold = 0
        mzPhase = 'solve'
        soundDuck(true)
      }
    } else {
      mzDim = Math.min(1, mzDim + dt * 0.4) // slow fade: about 2.5 s to full dim
      if (mzDim >= 1) mzHead += dt * MZ_PATH_SPEED // the run starts once the dim has finished
      // One rising step per path cell; the goal gets the chime.
      while (mzStepped < Math.min(mzPath.length, Math.floor(mzHead))) { mzStepped++; sfx('mzstep', mzStepped / mzPath.length) }
      if (mzStepped >= mzPath.length && !mzChimed) { mzChimed = true; sfx('solve') }
      if (mzHead >= mzPath.length) {
        mzHold += dt
        if (mzHold > 2.5) {
          mzLevel = Math.min(MZ_SIZES.length - 1, mzLevel + 1)   // completed: next maze is finer
          mzSeed()
        }
      }
    }
  }
  // Walls: closed passages are lines, open ones vanish; the newest passage flashes.
  for (let s = 0; s < mzSegPid.length; s++) {
    const gap = mzGaps.get(s)
    if (gap) {
      const gc = gap === "in" ? [0.3, 1, 0.9] : [1, 0.8, 0.35]
      for (let v = 0; v < 2; v++) for (let c = 0; c < 3; c++) mzWallCol[s * 6 + v * 3 + c] = gc[c] * wM
      continue
    }
    const pid = mzSegPid[s]
    const isOpen = pid >= 0 && mzOpen[pid]
    const bright = pid >= 0 && pid === mzLast && mzPhase === 'build' ? 1 : 0
    const k = isOpen ? (bright ? 0.9 : 0) : 0.35
    mzWallCol[s * 6] = mzWallCol[s * 6 + 3] = 0.45 * k * wM + bright * 0.5 * wM
    mzWallCol[s * 6 + 1] = mzWallCol[s * 6 + 4] = 0.4 * k * wM + bright * 0.5 * wM
    mzWallCol[s * 6 + 2] = mzWallCol[s * 6 + 5] = 0.7 * k * wM + bright * 0.5 * wM
  }
  mzWallGeo.attributes.color.needsUpdate = true

  // Nodes: degree-coloured. Dead ends red, junctions amber, path cyan, head white.
  const inPath = new Int32Array(MZ_V).fill(-1)
  for (let p = 0; p < mzPath.length; p++) inPath[mzPath[p]] = p
  for (let i = 0; i < MZ_V; i++) {
    const d = mzDegree(i)
    mzDeg[i] = d
    let r = 0.35, g = 0.4, b = 0.7, size = 0.9
    if (d === 1) { r = 1.0; g = 0.35; b = 0.35; size = 1.6 }
    else if (d >= 3) { r = 1.0; g = 0.8; b = 0.35; size = 1.6 }
    if (inPath[i] >= 0 && inPath[i] <= mzHead) { r = 0.3; g = 1.0; b = 0.9; size = 2.2 }
    if (mzPhase === 'solve' && Math.abs(inPath[i] - mzHead) < 1.5 && inPath[i] >= 0) { r = 1; g = 1; b = 1; size = 3 }
    // Solving: off-path points dim so the path reads.
    if (mzPhase === "solve" && inPath[i] < 0) { const k = 1 - 0.7 * mzDim; r *= k; g *= k; b *= k; size *= 1 - 0.4 * mzDim }
    if (i === mzStart || i === mzGoal) { r = 1; g = 1; b = 1; size = 2.6 } // entrance and exit
    mzCellCol[i * 3] = r * wM
    mzCellCol[i * 3 + 1] = g * wM
    mzCellCol[i * 3 + 2] = b * wM
    mzCellSize[i] = size * wM
  }
  mzCellGeo.attributes.aColor.needsUpdate = true
  mzCellGeo.attributes.aSize.needsUpdate = true

  // Graph readout: V nodes, E open passages, cycles = E - (V - 1) for a connected graph.
  mzHudT += dt
  if (mzHud && mzHudT > 0.25) {
    mzHudT = 0
    let e = 0
    for (let p = 0; p < MZ_PIDS; p++) e += mzOpen[p]
    let dead = 0, junc = 0
    for (let i = 0; i < MZ_V; i++) { if (mzDeg[i] === 1) dead++; else if (mzDeg[i] >= 3) junc++ }
    const cycles = Math.max(0, e - (MZ_V - 1))
    // Card 1 = building stats, card 2 = solving stats (always both, building first, solving last).
    const build = [['Vertices', MZ_V], ['Edges', e + '/' + mzEdges.length], ['Cycles', cycles]]
    const solve = [['Dead ends', mzPhase === 'build' ? '—' : dead], ['Junctions', mzPhase === 'build' ? '—' : junc], ['Path', mzPhase === 'build' ? '—' : mzPath.length]]
    if (mzPhase === 'build') renderHud(mzHud, 'building', [...build, ...solve], e / mzEdges.length)
    else renderHud(mzHud, 'solving', [...build, ...solve], mzPath.length ? Math.min(1, mzHead / mzPath.length) : 0)
  }
}

// ---------- Project 08: nonogram. Famous shapes, coloured. Image -> clues -> solver -> image ----------
// Grid sizes: each completed picture moves to the next, finer size and stays at the largest.
// The board keeps its width, so finer grids are denser, not bigger.
const NG_SIZES = [17, 21, 25, 29]
const NG_MAX = 29
const NG_BOARD = 0.27 * 17
let ngLevel = 0
let NG_N = NG_SIZES[0]
let NG_SP = NG_BOARD / NG_N            // spacing between cell centres
const NG_OX = 0                        // grid centred; row clues sit to its right
const NG_SHAPE_S = 0.82                // shapes use 82% of the grid: a margin around the image
let NG_LINE_TIME = 0.4               // seconds per solver line, so the steps can be followed
let NG_V = NG_N * NG_N
const NG_T_IMAGE = 3.0                 // seconds showing the picture
const NG_T_CLUES = 1.6                 // seconds the picture turns into clues
const NG_T_HOLD = 3.5                  // seconds showing the solved picture
const NG_T_POP = 0.6                   // seconds a newly determined cell takes to pop in
const ngX = (i) => (i % NG_N - (NG_N - 1) / 2) * NG_SP + NG_OX
const ngY = (i) => ((NG_N - 1) / 2 - ((i / NG_N) | 0)) * NG_SP
let ngHalf = NG_BOARD / 2

// Famous shapes. Each returns a hue in [0, 1] for a filled cell, or -1 for empty. u, v in [-1, 1], v up.
const NG_SHAPES = [
  { name: "heart", f: (u, v) => {
    const X = u * 1.25, Y = v * 1.25 + 0.23   // one cell lower than before
    const q = X * X + Y * Y - 1
    if (q * q * q - X * X * Y * Y * Y > 0) return -1
    return Y > 0.1 ? 0.97 : 0.02                           // red lobes, deep pink point
  } },
  { name: "diamond", f: (u, v) => (Math.abs(u) + Math.abs(v) <= 1 ? 0.5 : -1) },
  { name: "flower", f: (u, v) => {
    const r = Math.hypot(u, v)
    if (r <= 0.24) return 0.14                              // yellow centre
    const th = Math.atan2(v, u)
    return r <= 0.28 + 0.62 * Math.abs(Math.cos(2.5 * th)) ? 0.86 : -1 // magenta petals
  } },
  { name: "smile", f: (u, v) => {
    if (Math.hypot(u, v) > 0.94) return -1
    if (Math.hypot(u + 0.36, v - 0.3) < 0.14 || Math.hypot(u - 0.36, v - 0.3) < 0.14) return -1 // eyes
    const m2 = Math.hypot(u, v - 0.1)
    if (v < 0 && Math.abs(u) < 0.5 && m2 > 0.5 && m2 < 0.62) return -1                         // mouth
    return 0.14                                              // yellow face
  } },
]
let ngShapeIdx = 0

// Clue for a line: lengths of the filled runs, in order.
const ngClue = (bits) => {
  const out = []
  let run = 0
  for (const bit of bits) {
    if (bit) run++
    else if (run) { out.push(run); run = 0 }
  }
  if (run) out.push(run)
  return out.length ? out : [0]
}

// Every run arrangement that fits the clue and the known cells (-1 unknown, 0 empty, 1 filled).
// Returns per cell: 1 filled in every arrangement, 0 empty in every one, -1 undetermined.
const ngSolveLine = (clue, known) => {
  const len = known.length
  if (clue.length === 1 && clue[0] === 0) {
    const out = new Int8Array(len)
    for (let k = 0; k < len; k++) out[k] = known[k] === 1 ? -2 : 0
    return out
  }
  const count = new Uint16Array(len)
  let total = 0
  const cur = new Uint8Array(len)
  const rec = (ri, pos) => {
    if (ri === clue.length) {
      for (let k = pos; k < len; k++) if (known[k] === 1) return
      for (let k = 0; k < len; k++) count[k] += cur[k]
      total++
      return
    }
    const run = clue[ri]
    for (let p = pos; p + run <= len; p++) {
      let blocked = false
      for (let k = pos; k < p; k++) if (known[k] === 1) { blocked = true; break }
      if (blocked) break
      let fits = true
      for (let k = p; k < p + run; k++) if (known[k] === 0) { fits = false; break }
      if (!fits) continue
      for (let k = p; k < p + run; k++) cur[k] = 1
      const gap = p + run
      if (gap >= len || known[gap] !== 1) rec(ri + 1, gap + 1)
      for (let k = p; k < p + run; k++) cur[k] = 0
    }
  }
  rec(0, 0)
  const out = new Int8Array(len)
  for (let k = 0; k < len; k++) out[k] = total === 0 ? -2 : count[k] === total ? 1 : count[k] === 0 ? 0 : -1
  return out
}

// Puzzle state.
const NG_CELLS_MAX = NG_MAX * NG_MAX
let ngPic = new Uint8Array(NG_CELLS_MAX)       // 1 = filled
let ngHue = new Float32Array(NG_CELLS_MAX)     // hue of each filled cell
let ngShape = ""
let ngClues = { rows: [], cols: [] }   // run lengths per line
let ngRuns = { rows: [], cols: [] }    // runs per line with the hue of their cells
let ngKnown = new Int8Array(NG_CELLS_MAX).fill(-1)
let ngStamp = new Float32Array(NG_CELLS_MAX).fill(-10) // time a cell was last determined (pop in)
let ngCursor = 0                       // next line: 0..NG_N-1 rows, NG_N.. cols
let ngIdle = 0
let ngDone = false
let ngPhase = "image"                  // image -> clues -> solve -> hold -> image
let ngPhaseT = 0
let ngTime = 0
let ngActive = -1                      // line being solved: 0..NG_N-1 rows, NG_N.. cols
let ngSolveT = 0                       // time since the last solver line
let ngStepN = 0                        // cells determined by the solver so far (drives the rising step sound)
const ngLineDone = new Uint8Array(2 * NG_MAX) // 1 once a line has been scanned: its clue goes black

// Clue dots: row clues left of the grid, column clues above it. Each dot takes its run's hue.
const ngClueMax = 2 * NG_CELLS_MAX
const ngClueGeo = new THREE.BufferGeometry()
const ngClueArr = new Float32Array(ngClueMax * 3)
const ngClueCol = new Float32Array(ngClueMax * 3)
const ngClueSize = new Float32Array(ngClueMax)
const ngClueHue = new Float32Array(ngClueMax)
const ngClueLine = new Int16Array(ngClueMax)   // which line (0..2N-1) a dot belongs to
const ngClueCell = new Int16Array(ngClueMax)   // the grid cell a dot stands for: it goes black once that cell is drawn
let ngClueCount = 0
ngClueGeo.setAttribute("position", new THREE.BufferAttribute(ngClueArr, 3).setUsage(THREE.DynamicDrawUsage))
ngClueGeo.setAttribute("aColor", new THREE.BufferAttribute(ngClueCol, 3).setUsage(THREE.DynamicDrawUsage))
ngClueGeo.setAttribute("aSize", new THREE.BufferAttribute(ngClueSize, 1).setUsage(THREE.DynamicDrawUsage))
const nonoClues = new THREE.Points(ngClueGeo, pointMat)
field.add(nonoClues)

// Runs of one line: cells idx in order. Each run carries the hue of its first cell.
const ngRunsOf = (idx) => {
  const out = []
  let cur = null
  for (let t = 0; t < idx.length; t++) {
    const i = idx[t]
    if (ngPic[i]) {
      if (cur) cur.len++
      else { cur = { len: 1, hue: ngHue[i], start: t }; out.push(cur) }
    } else cur = null
  }
  return out
}

// Phone: row clues sit to the left of the grid, right-aligned to it. Desktop: to the right.
const ngMq = window.matchMedia(PHONE_Q)
let ngRowLeft = ngMq.matches
let ngClueXMin = -ngHalf, ngClueXMax = ngHalf   // extent of all clues, for the fit
let ngClueYMin = -ngHalf, ngClueYMax = ngHalf
ngMq.addEventListener('change', () => { ngRowLeft = ngMq.matches; layoutClues() })
const layoutClues = () => {
  let q = 0
  ngClueXMin = -ngHalf; ngClueXMax = ngHalf
  ngClueYMin = -ngHalf; ngClueYMax = ngHalf
  const put = (x, y, hue, line, cell) => {
    if (y < ngClueYMin) ngClueYMin = y
    if (y > ngClueYMax) ngClueYMax = y
    if (x < ngClueXMin) ngClueXMin = x
    if (x > ngClueXMax) ngClueXMax = x
    ngClueArr[q * 3] = x; ngClueArr[q * 3 + 1] = y; ngClueArr[q * 3 + 2] = 0
    ngClueHue[q] = hue; ngClueLine[q] = line; ngClueCell[q] = cell; q++
  }
  for (let r = 0; r < NG_N; r++) {
    const y = ngY(r * NG_N)
    const runs = ngRuns.rows[r]
    // Runs keep left-to-right order. Right side: start next to the grid. Left side: start far left so the last run touches the grid.
    let cursor = ngRowLeft
      ? -ngHalf - NG_OX - 0.2 - runs.reduce((w, run) => w + run.len * 0.1 + 0.12, 0)
      : ngHalf + NG_OX + 0.2
    for (const run of runs) {
      for (let k = 0; k < run.len; k++) { put(cursor, y, run.hue, r, r * NG_N + run.start + k); cursor += 0.1 }
      cursor += 0.12
    }
  }
  for (let c = 0; c < NG_N; c++) {
    const x = ngX(c)
    let cursor = ngHalf + 0.2
    for (const run of ngRuns.cols[c].slice().reverse()) {
      for (let k = 0; k < run.len; k++) { put(x, cursor, run.hue, NG_N + c, (run.start + k) * NG_N + c); cursor += 0.1 }
      cursor += 0.12
    }
  }
  ngClueCount = q
  ngClueGeo.setDrawRange(0, q)
  ngClueGeo.attributes.position.needsUpdate = true
}

const ngNewPuzzle = () => {
  ngLayout(NG_SIZES[ngLevel])
  ngStepN = 0
  soundDuck(false)
  const shape = NG_SHAPES[ngShapeIdx % NG_SHAPES.length]
  ngShapeIdx++
  ngShape = shape.name
  for (let i = 0; i < NG_V; i++) {
    const r = (i / NG_N) | 0
    const c = i % NG_N
    const u = (((c + 0.5) / NG_N) * 2 - 1) / NG_SHAPE_S
    const v = (1 - ((r + 0.5) / NG_N) * 2) / NG_SHAPE_S
    const h = shape.f(u, v)
    ngPic[i] = h >= 0 ? 1 : 0
    ngHue[i] = h >= 0 ? h : 0
  }
  ngRuns.rows = []
  ngRuns.cols = []
  for (let r = 0; r < NG_N; r++) {
    const idx = []
    for (let c = 0; c < NG_N; c++) idx.push(r * NG_N + c)
    ngRuns.rows.push(ngRunsOf(idx))
  }
  for (let c = 0; c < NG_N; c++) {
    const idx = []
    for (let r = 0; r < NG_N; r++) idx.push(r * NG_N + c)
    ngRuns.cols.push(ngRunsOf(idx))
  }
  ngClues.rows = ngRuns.rows.map((runs) => (runs.length ? runs.map((x) => x.len) : [0]))
  ngClues.cols = ngRuns.cols.map((runs) => (runs.length ? runs.map((x) => x.len) : [0]))
  layoutClues()
  ngKnown.fill(-1)
  ngStamp.fill(-10)
  ngCursor = 0
  ngIdle = 0
  ngDone = false
  ngActive = -1
  ngLineDone.fill(0)
  ngPhase = "image"
  ngPhaseT = 0
}

const ngPoints = new Float32Array(NG_CELLS_MAX * 3)
const ngColour = new Float32Array(NG_CELLS_MAX * 3)
const ngSize = new Float32Array(NG_CELLS_MAX)
const ngGeo = new THREE.BufferGeometry()
ngGeo.setAttribute("position", new THREE.BufferAttribute(ngPoints, 3))
ngGeo.setAttribute("aColor", new THREE.BufferAttribute(ngColour, 3).setUsage(THREE.DynamicDrawUsage))
ngGeo.setAttribute("aSize", new THREE.BufferAttribute(ngSize, 1).setUsage(THREE.DynamicDrawUsage))
const nonoPoints = new THREE.Points(ngGeo, pointMat)
field.add(nonoPoints)

// Grid lines: one per row and column boundary.
const ngLineGeo = new THREE.BufferGeometry()
ngLineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3))
const nonoLines = new THREE.LineSegments(ngLineGeo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(nonoLines)

// Highlight of the line being solved: one bright segment across the active row or column.
const ngHiGeo = new THREE.BufferGeometry()
ngHiGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage))
const nonoActive = new THREE.Line(ngHiGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(nonoActive)

// Lay out the grid for size n: cell positions and grid lines. Edges of the board stay put.
function ngLayout(n) {
  NG_N = n
  NG_SP = NG_BOARD / n
  NG_V = n * n
  ngHalf = NG_BOARD / 2
  for (let i = 0; i < NG_V; i++) { ngPoints[i * 3] = ngX(i); ngPoints[i * 3 + 1] = ngY(i) }
  ngGeo.setDrawRange(0, NG_V)
  ngGeo.attributes.position.needsUpdate = true
  const verts = []
  for (let k = 0; k <= n; k++) {
    const p = (k - n / 2) * NG_SP
    verts.push(p + NG_OX, -ngHalf, 0, p + NG_OX, ngHalf, 0, -ngHalf + NG_OX, p, 0, ngHalf + NG_OX, p, 0)
  }
  ngLineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3))
}
ngNewPuzzle()

const ngHud = document.getElementById("nono-hud")
let ngHudT = 0

// One solver line per step: rows then columns, repeated. Done when a full cycle changes nothing.
const ngSolveOne = () => {
  const idx = ngCursor % (2 * NG_N)
  ngActive = idx
  const isRow = idx < NG_N
  const k = isRow ? idx : idx - NG_N
  const line = []
  for (let j = 0; j < NG_N; j++) line.push(isRow ? ngKnown[k * NG_N + j] : ngKnown[j * NG_N + k])
  const res = ngSolveLine(isRow ? ngClues.rows[k] : ngClues.cols[k], line)
  let changed = false
  for (let j = 0; j < NG_N; j++) {
    const cell = isRow ? k * NG_N + j : j * NG_N + k
    const v = res[j]
    // Point by point: cells appear in scan order along the line, spread over the line time.
    if (v >= 0 && ngKnown[cell] !== v) { ngKnown[cell] = v; ngStamp[cell] = ngTime + j * (NG_LINE_TIME / NG_N); changed = true; ngStepN++; sfx('ngstep', ngStepN / NG_V) }
  }
  ngLineDone[idx] = 1
  ngCursor++
  ngIdle = changed ? 0 : ngIdle + 1
  if (ngIdle >= 2 * NG_N) {
    // Stuck: the rest needs a guess. Show it from the picture so the image is complete.
    for (let i = 0; i < NG_V; i++) if (ngKnown[i] < 0) { ngKnown[i] = ngPic[i]; ngStamp[i] = ngTime }
    ngDone = true
    ngActive = -1
  }
}

const setPhase = (p) => { ngPhase = p; ngPhaseT = 0; ngSolveT = 0; soundDuck(p === 'solve') }

// Position the highlight segment on the active row or column.
const updateHighlight = (on) => {
  const p = ngHiGeo.attributes.position.array
  if (!on || ngActive < 0) { nonoActive.visible = false; return }
  nonoActive.visible = true
  const isRow = ngActive < NG_N
  const k = isRow ? ngActive : ngActive - NG_N
  if (isRow) {
    const y = ngY(k * NG_N)
    p[0] = -ngHalf + NG_OX; p[1] = y; p[2] = 0.02
    p[3] = ngHalf + NG_OX; p[4] = y; p[5] = 0.02
  } else {
    const x = ngX(k)
    p[0] = x; p[1] = -ngHalf; p[2] = 0.02
    p[3] = x; p[4] = ngHalf; p[5] = 0.02
  }
  ngHiGeo.attributes.position.needsUpdate = true
}

const updateNono = (dt) => {
  if (wN > 0.001) {
    ngTime += dt
    ngPhaseT += dt
    if (ngPhase === "image" && ngPhaseT > NG_T_IMAGE) setPhase("clues")
    else if (ngPhase === "clues" && ngPhaseT > NG_T_CLUES) setPhase("solve")
    else if (ngPhase === "solve") {
      ngSolveT += dt
      while (ngSolveT >= NG_LINE_TIME && !ngDone) { ngSolveT -= NG_LINE_TIME; ngSolveOne() }
      if (ngDone) setPhase("hold")
    } else if (ngPhase === "hold" && ngPhaseT > NG_T_HOLD) {
      ngLevel = Math.min(NG_SIZES.length - 1, ngLevel + 1)   // completed: next picture is finer
      ngNewPuzzle()
    }
  }
  const sol = ngPhase === "solve" || ngPhase === "hold"
  const picA = ngPhase === "image" ? 1 : ngPhase === "clues" ? 1 - Math.min(1, ngPhaseT / NG_T_CLUES) : 0
  const clueA = ngPhase === "image" ? 0 : ngPhase === "clues" ? Math.min(1, ngPhaseT / NG_T_CLUES) : 1
  updateHighlight(ngPhase === "solve" && wN > 0.001)

  // Cells in the active line, so the line being worked on is visible.
  const inLine = (i) => {
    if (ngActive < 0) return false
    return ngActive < NG_N ? ((i / NG_N) | 0) === ngActive : i % NG_N === ngActive - NG_N
  }
  let determined = 0
  for (let i = 0; i < NG_V; i++) {
    let active
    if (!sol) active = ngPic[i] ? picA : 0
    else active = ngKnown[i] === 1 ? 1 : 0
    if (ngKnown[i] >= 0) determined++
    // Newly determined cells pop in: grow from nothing, then settle.
    const age = ngTime - ngStamp[i]
    const pop = Math.min(1, Math.max(0, age / NG_T_POP))
    const flash = Math.max(0, 1 - Math.max(0, age) * 1.5)
    tmp.setHSL(hueOf(ngHue[i]), palette.sat, 0.64)
    const dim = 0.05
    const lit = sol && inLine(i) ? 0.12 : 0
    ngColour[i * 3] = tmp.r * active * wN + (dim + lit) * wN
    ngColour[i * 3 + 1] = tmp.g * active * wN + (dim + lit) * wN
    ngColour[i * 3 + 2] = tmp.b * active * wN + (dim + lit) * wN
    const base = wN * (0.3 + 2.1 * active)
    ngSize[i] = sol ? base * (age < NG_T_POP ? pop : 1) + wN * 0.8 * flash : base
  }
  ngGeo.attributes.aColor.needsUpdate = true
  ngGeo.attributes.aSize.needsUpdate = true

  // Clue dots: each in its run's hue; the active line's clue turns white.
  for (let q = 0; q < ngClueCount; q++) {
    const line = ngClueLine[q]
    const hot = sol && ngActive >= 0 && line === ngActive
    const cell = ngClueCell[q]
    const used = sol && !hot && ngKnown[cell] >= 0 && ngStamp[cell] <= ngTime // this dot's cell is drawn: black
    if (used) { // shut off: a visible dim grey dot, smaller than a live one
      ngClueCol[q * 3] = ngClueCol[q * 3 + 1] = 0.3 * wN
      ngClueCol[q * 3 + 2] = 0.36 * wN
      ngClueSize[q] = wN * 0.9
      continue
    }
    tmp.setHSL(hueOf(ngClueHue[q]), palette.sat, hot ? 0.9 : 0.6)
    const k = used ? 0 : hot ? 1 : 0.8 * clueA
    ngClueCol[q * 3] = (hot ? 1 : tmp.r) * k * wN
    ngClueCol[q * 3 + 1] = (hot ? 1 : tmp.g) * k * wN
    ngClueCol[q * 3 + 2] = (hot ? 1 : tmp.b) * k * wN
    ngClueSize[q] = wN * (hot ? 1.8 : 1.1)
  }
  ngClueGeo.attributes.aColor.needsUpdate = true
  ngClueGeo.attributes.aSize.needsUpdate = true

  ngHudT += dt
  if (ngHud && ngHudT > 0.25) {
    ngHudT = 0
    const linesLeft = Math.max(0, 2 * NG_N - (ngCursor % (2 * NG_N)))
    if (ngPhase === "solve") renderHud(ngHud, "solving · " + ngShape, [["Lines left", linesLeft], ["Solved", determined + "/" + NG_V]], determined / NG_V)
    else if (ngPhase === "image") renderHud(ngHud, "image · " + ngShape, [], 0)
    else if (ngPhase === "clues") renderHud(ngHud, "computing clues · " + ngShape, [], 0)
    else renderHud(ngHud, "solved · " + ngShape, [["Solved", NG_V + "/" + NG_V]], 1)
  }
}

// ---------- Project 09: Fourier. A closed path as a sum of rotating circles (epicycles) ----------
const FO_N = 256                       // samples of the path
const FO_K = 60                        // harmonics computed: n from -60 to 60
const FO_MAX = 2 * FO_K + 1            // most circles the sum can draw
let foM = 36                           // circles drawn (play setting): the largest |c_n| first
const FO_TRACE = 420                   // trace points kept
const FO_SCALE = 2.0                   // path units to world units

// Target shapes: parameter t in [0, 2pi). Each is normalised to a unit box before use.
const FO_SHAPES = {
  heart: (t) => [Math.sin(t) ** 3, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16],
  rose: (t) => { const r = Math.cos(3 * t); return [r * Math.cos(t), r * Math.sin(t)] },
  infinity: (t) => { const d = 1 + Math.sin(t) ** 2; return [Math.cos(t) / d, (Math.sin(t) * Math.cos(t)) / d] },
  astroid: (t) => [Math.cos(t) ** 3, Math.sin(t) ** 3],
}
let foImgAlpha = 0.25                  // opacity of the target outline (play setting)

// Centre the loop on the origin and scale its larger half-extent to 1.
const foNormalise = (pts) => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const sc = 1 / Math.max((x1 - x0) / 2, (y1 - y0) / 2, 1e-9)
  return pts.map(([x, y]) => [(x - cx) * sc, (y - cy) * sc])
}
const foSampleShape = (fn) => foNormalise(Array.from({ length: FO_N }, (_, k) => fn((2 * Math.PI * k) / FO_N)))

// DFT of the loop: c_n = (1/N) sum z_k e^(-i n t_k), z = x + i y. Largest circles first.
let foCoef = new Map()
let foOrder = []
let foReach = 1
// Horizontal reach of the drawing over one cycle, for the phone fit. Uses the circles drawn now.
const foComputeReach = () => {
  let reach = 0
  for (let k = 0; k < 360; k++) {
    const t = (2 * Math.PI * k) / 360
    let x = 0
    for (let j = 0; j < foM; j++) {
      const n = foOrder[j]
      const c = foCoef.get(n)
      const a = n * t
      const cs = Math.cos(a), sn = Math.sin(a)
      const vr = c.re * cs - c.im * sn
      const vi = c.re * sn + c.im * cs
      reach = Math.max(reach, Math.abs(x) + Math.hypot(vr, vi) * FO_SCALE)
      x += vr * FO_SCALE
    }
    reach = Math.max(reach, Math.abs(x))
  }
  foReach = Math.max(reach, 1e-3)
}
const foSetCoef = (pts) => {
  const coef = new Map()
  for (let n = -FO_K; n <= FO_K; n++) {
    let sr = 0, si = 0
    for (let k = 0; k < FO_N; k++) {
      const t = (2 * Math.PI * k) / FO_N
      const x = pts[k][0], y = pts[k][1]
      const cs = Math.cos(n * t), sn = Math.sin(n * t)
      sr += x * cs + y * sn                // (x + i y)(cos - i sin)
      si += y * cs - x * sn
    }
    coef.set(n, { re: sr / FO_N, im: si / FO_N })
  }
  const mag = (n) => Math.hypot(coef.get(n).re, coef.get(n).im)
  foCoef = coef
  foOrder = [...coef.keys()].sort((p, q) => mag(q) - mag(p))
  foComputeReach()
}

// Target outline, drawn faint under the epicycles. Opacity from the play settings.
const foGhostPos = new Float32Array(FO_N * 3)
const foGhostGeo = new THREE.BufferGeometry()
foGhostGeo.setAttribute("position", new THREE.BufferAttribute(foGhostPos, 3).setUsage(THREE.DynamicDrawUsage))
const foGhost = new THREE.LineLoop(foGhostGeo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(foGhost)
const foSetGhost = (pts) => {
  for (let i = 0; i < FO_N; i++) { foGhostPos[i * 3] = pts[i][0] * FO_SCALE; foGhostPos[i * 3 + 1] = pts[i][1] * FO_SCALE; foGhostPos[i * 3 + 2] = 0 }
  foGhostGeo.attributes.position.needsUpdate = true
}
const foApplyShape = (pts) => { foSetCoef(pts); foSetGhost(pts) }
foApplyShape(foSampleShape(FO_SHAPES.heart))

const foLinePos = new Float32Array(FO_MAX * 6)
const foLineGeo = new THREE.BufferGeometry()
foLineGeo.setAttribute("position", new THREE.BufferAttribute(foLinePos, 3).setUsage(THREE.DynamicDrawUsage))
const foLines = new THREE.LineSegments(foLineGeo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(foLines)

const foJointPos = new Float32Array((FO_MAX + 1) * 3)
const foJointCol = new Float32Array((FO_MAX + 1) * 3)
const foJointSize = new Float32Array(FO_MAX + 1)
const foJointGeo = new THREE.BufferGeometry()
foJointGeo.setAttribute("position", new THREE.BufferAttribute(foJointPos, 3).setUsage(THREE.DynamicDrawUsage))
foJointGeo.setAttribute("aColor", new THREE.BufferAttribute(foJointCol, 3).setUsage(THREE.DynamicDrawUsage))
foJointGeo.setAttribute("aSize", new THREE.BufferAttribute(foJointSize, 1).setUsage(THREE.DynamicDrawUsage))
const foJoints = new THREE.Points(foJointGeo, pointMat)
field.add(foJoints)

const foTracePos = new Float32Array(FO_TRACE * 3)
const foTraceCol = new Float32Array(FO_TRACE * 3)
const foTraceSize = new Float32Array(FO_TRACE)
const foTraceGeo = new THREE.BufferGeometry()
foTraceGeo.setAttribute("position", new THREE.BufferAttribute(foTracePos, 3).setUsage(THREE.DynamicDrawUsage))
foTraceGeo.setAttribute("aColor", new THREE.BufferAttribute(foTraceCol, 3).setUsage(THREE.DynamicDrawUsage))
foTraceGeo.setAttribute("aSize", new THREE.BufferAttribute(foTraceSize, 1).setUsage(THREE.DynamicDrawUsage))
const foTrace = new THREE.Points(foTraceGeo, pointMat)
field.add(foTrace)

let foT = 0                            // time along the loop
let foSpeed = 0.5                      // play settings
let foRingAlpha = 0.18
let foI = 0                            // trace write index

// Epicycles: each circle starts where the previous one ends. The last tip is the path.
// Each circle is drawn as a faint outline centred on its start point, radius = its step length.
const FO_SEG = 40
const FO_COS = Array.from({ length: FO_SEG + 1 }, (_, s) => Math.cos((2 * Math.PI * s) / FO_SEG))
const FO_SIN = Array.from({ length: FO_SEG + 1 }, (_, s) => Math.sin((2 * Math.PI * s) / FO_SEG))
const foRingPos = new Float32Array(FO_MAX * FO_SEG * 2 * 3)
const foRingGeo = new THREE.BufferGeometry()
foRingGeo.setAttribute("position", new THREE.BufferAttribute(foRingPos, 3).setUsage(THREE.DynamicDrawUsage))
const foRings = new THREE.LineSegments(foRingGeo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }))
field.add(foRings)

// Live formula panel (DOM): the sum, the time, and the first steps of the sum.
const foFormulaEl = document.getElementById('fo-formula')
const foFmt = (v) => (v >= 0 ? '+' : '\u2212') + Math.abs(v).toFixed(3)
const foStep = (v) => (v >= 0 ? '' : '\u2212') + Math.abs(v).toFixed(2)

const updateFourier = (dt) => {
  if (wG <= 0.001) { foFormulaEl.style.opacity = '0'; return }
  foT += dt * foSpeed
  const hue = hueOf(0.6)
  foGhost.material.opacity = foImgAlpha * wG
  foGhost.material.color.setHSL(hueOf(0.6), palette.sat, 0.6)
  let x = 0, y = 0
  foJointPos[0] = 0; foJointPos[1] = 0; foJointPos[2] = 0.02
  const lines = []
  for (let j = 0; j < foM; j++) {
    const n = foOrder[j]
    const c = foCoef.get(n)
    const a = n * foT
    const cs = Math.cos(a), sn = Math.sin(a)
    const vr = c.re * cs - c.im * sn
    const vi = c.re * sn + c.im * cs
    // outline of circle j, centred at (x, y)
    const r = Math.hypot(vr, vi) * FO_SCALE
    for (let s = 0; s < FO_SEG; s++) {
      const q = (j * FO_SEG + s) * 6
      foRingPos[q] = x + r * FO_COS[s]; foRingPos[q + 1] = y + r * FO_SIN[s]; foRingPos[q + 2] = 0
      foRingPos[q + 3] = x + r * FO_COS[s + 1]; foRingPos[q + 4] = y + r * FO_SIN[s + 1]; foRingPos[q + 5] = 0
    }
    const nx = x + vr * FO_SCALE
    const ny = y + vi * FO_SCALE
    if (j < 3) lines.push(`n = ${String(n).padStart(3)}  c\u2099 = ${c.re.toFixed(3)} ${foFmt(c.im)}i  step = (${foStep(vr * FO_SCALE)}, ${foStep(vi * FO_SCALE)})`)
    foLinePos[j * 6] = x; foLinePos[j * 6 + 1] = y; foLinePos[j * 6 + 2] = 0
    foLinePos[j * 6 + 3] = nx; foLinePos[j * 6 + 4] = ny; foLinePos[j * 6 + 5] = 0
    foJointPos[(j + 1) * 3] = nx; foJointPos[(j + 1) * 3 + 1] = ny; foJointPos[(j + 1) * 3 + 2] = 0.02
    x = nx
    y = ny
  }
  foLineGeo.attributes.position.needsUpdate = true
  foRingGeo.attributes.position.needsUpdate = true
  foRingGeo.setDrawRange(0, foM * FO_SEG * 2)
  foRings.material.opacity = foRingAlpha * wG
  tmp.setHSL(hue, palette.sat, 0.7)
  for (let j = 0; j <= foM; j++) {
    const k = j === 0 || j === foM ? 1.0 : 0.55       // origin and tip brighter
    foJointCol[j * 3] = tmp.r * k * wG
    foJointCol[j * 3 + 1] = tmp.g * k * wG
    foJointCol[j * 3 + 2] = tmp.b * k * wG
    foJointSize[j] = wG * (j === foM ? 2.4 : 1.2)
  }
  foJointGeo.attributes.position.needsUpdate = true
  foJointGeo.attributes.aColor.needsUpdate = true
  foJointGeo.attributes.aSize.needsUpdate = true
  foLineGeo.setDrawRange(0, foM * 2)

  // Formula: sum of the terms, with the live step of the largest circles.
  const tMod = foT % (2 * Math.PI)
  foFormulaEl.style.opacity = String(wG)
  foFormulaEl.textContent =
    'x(t) + i\u00b7y(t) = \u03a3\u2099 c\u2099 \u00b7 e^(i\u00b7n\u00b7t)\n' +
    `t = ${tMod.toFixed(2)} rad\n` +
    lines.join('\n') + '\n' +
    `\u2026 ${foM - 3} more terms\n` +
    `tip = \u03a3 steps = (${foStep(x)}, ${foStep(y)})`

  // Trace: the tip, one point per frame. Older points fade.
  foTracePos[foI * 3] = x; foTracePos[foI * 3 + 1] = y; foTracePos[foI * 3 + 2] = 0
  foI = (foI + 1) % FO_TRACE
  tmp.setHSL(hueOf(0.12), palette.sat, 0.65)
  for (let i = 0; i < FO_TRACE; i++) {
    const age = ((foI - 1 - i + FO_TRACE * 2) % FO_TRACE) / FO_TRACE   // 0 newest, 1 oldest
    const k = (1 - age) * (1 - age) * wG
    foTraceCol[i * 3] = tmp.r * k
    foTraceCol[i * 3 + 1] = tmp.g * k
    foTraceCol[i * 3 + 2] = tmp.b * k
    foTraceSize[i] = wG * (0.4 + 1.6 * (1 - age))
  }
  foTraceGeo.attributes.position.needsUpdate = true
  foTraceGeo.attributes.aColor.needsUpdate = true
  foTraceGeo.attributes.aSize.needsUpdate = true
}

// ---------- Project 10: three-body problem. Newtonian gravity, RK4, figure-eight and chaos ----------
const TB_G = 1
const TB_EPS = 0.02                    // softening: keeps the force finite at close approach
const TB_H = 0.002                     // RK4 step, in sim time
const TB_RATE = 0.5                    // sim time per real second at speed 1
const TB_TRAIL = 260                   // trail buffer per body (the slider sets how much of it shows)
const TB_SCALE = 1.9                   // sim units to world units
let TB_LIFE = 30                     // sim time per episode
const TB_M = [1, 1, 1]
const tbCfg = { trail: TB_TRAIL, size: 1, speed: 1, mode: "auto", paused: false, showTrail: true }
const tbS = new Float64Array(12)       // x1 y1 x2 y2 x3 y3, then vx1 vy1 vx2 vy2 vx3 vy3
const tbK1 = new Float64Array(12), tbK2 = new Float64Array(12), tbK3 = new Float64Array(12), tbK4 = new Float64Array(12)
const tbTmp = new Float64Array(12)
const tbAcc6 = new Float64Array(6)

// Acceleration of each body from the other two, softened.
const tbAcc = (s, out) => {
  out.fill(0)
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const dx = s[2 * j] - s[2 * i]
      const dy = s[2 * j + 1] - s[2 * i + 1]
      const r2 = dx * dx + dy * dy + TB_EPS * TB_EPS
      const inv = TB_G / (r2 * Math.sqrt(r2))
      out[2 * i] += TB_M[j] * inv * dx
      out[2 * i + 1] += TB_M[j] * inv * dy
      out[2 * j] -= TB_M[i] * inv * dx
      out[2 * j + 1] -= TB_M[i] * inv * dy
    }
  }
}
const tbDeriv = (s, d) => {
  for (let k = 0; k < 6; k++) d[k] = s[6 + k]
  tbAcc(s, tbAcc6)
  for (let k = 0; k < 6; k++) d[6 + k] = tbAcc6[k]
}
// Classic RK4 step.
const tbStep = (s, h) => {
  tbDeriv(s, tbK1)
  for (let k = 0; k < 12; k++) tbTmp[k] = s[k] + 0.5 * h * tbK1[k]
  tbDeriv(tbTmp, tbK2)
  for (let k = 0; k < 12; k++) tbTmp[k] = s[k] + 0.5 * h * tbK2[k]
  tbDeriv(tbTmp, tbK3)
  for (let k = 0; k < 12; k++) tbTmp[k] = s[k] + h * tbK3[k]
  tbDeriv(tbTmp, tbK4)
  for (let k = 0; k < 12; k++) s[k] += (h / 6) * (tbK1[k] + 2 * tbK2[k] + 2 * tbK3[k] + tbK4[k])
}
// Total energy: kinetic plus softened pairwise potential.
const tbEnergy = (s) => {
  let e = 0
  for (let i = 0; i < 3; i++) e += 0.5 * TB_M[i] * (s[6 + 2 * i] ** 2 + s[7 + 2 * i] ** 2)
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const dx = s[2 * j] - s[2 * i]
      const dy = s[2 * j + 1] - s[2 * i + 1]
      e -= TB_G * TB_M[i] * TB_M[j] / Math.sqrt(dx * dx + dy * dy + TB_EPS * TB_EPS)
    }
  }
  return e
}

// Figure-eight: Chenciner-Montgomery initial conditions, periodic.
const tbSetFigureEight = () => {
  const p = [0.97000436, -0.24308753, -0.97000436, 0.24308753, 0, 0]
  const v = [0.46620369, 0.43236573, 0.46620369, 0.43236573, -0.93240737, -0.86473146]
  for (let k = 0; k < 6; k++) { tbS[k] = p[k]; tbS[6 + k] = v[k] }
}
// Random start, centre of mass removed so the system stays in view.
const tbSetRandom = () => {
  for (let i = 0; i < 3; i++) {
    tbS[2 * i] = (Math.random() * 2 - 1) * 1.2
    tbS[2 * i + 1] = (Math.random() * 2 - 1) * 1.2
    tbS[6 + 2 * i] = (Math.random() * 2 - 1) * 0.5
    tbS[7 + 2 * i] = (Math.random() * 2 - 1) * 0.5
  }
  let cx = 0, cy = 0, vx = 0, vy = 0
  for (let i = 0; i < 3; i++) { cx += tbS[2 * i] / 3; cy += tbS[2 * i + 1] / 3; vx += tbS[6 + 2 * i] / 3; vy += tbS[7 + 2 * i] / 3 }
  for (let i = 0; i < 3; i++) {
    tbS[2 * i] -= cx; tbS[2 * i + 1] -= cy
    tbS[6 + 2 * i] -= vx; tbS[7 + 2 * i] -= vy
  }
}

let tbEpisode = 0
let tbIsFig = true                     // current episode is the figure-eight
let tbT = 0                            // sim time in this episode
let tbAcc2 = 0                         // sim time not yet stepped
let tbE0 = 0
let tbTi = 0                           // trail write index
let tbWasOn = false                    // was the scene visible last frame (for the fresh start)
const tbBodyPos = new Float32Array(9)
const tbBodyCol = new Float32Array(9)
const tbBodySize = new Float32Array(3)
const tbBodyGeo = new THREE.BufferGeometry()
tbBodyGeo.setAttribute("position", new THREE.BufferAttribute(tbBodyPos, 3).setUsage(THREE.DynamicDrawUsage))
tbBodyGeo.setAttribute("aColor", new THREE.BufferAttribute(tbBodyCol, 3).setUsage(THREE.DynamicDrawUsage))
tbBodyGeo.setAttribute("aSize", new THREE.BufferAttribute(tbBodySize, 1).setUsage(THREE.DynamicDrawUsage))
const tbBodies = new THREE.Points(tbBodyGeo, pointMat)
field.add(tbBodies)

const tbTrailPos = new Float32Array(3 * TB_TRAIL * 3)
const tbTrailCol = new Float32Array(3 * TB_TRAIL * 3)
const tbTrailSize = new Float32Array(3 * TB_TRAIL)
const tbTrailGeo = new THREE.BufferGeometry()
tbTrailGeo.setAttribute("position", new THREE.BufferAttribute(tbTrailPos, 3).setUsage(THREE.DynamicDrawUsage))
tbTrailGeo.setAttribute("aColor", new THREE.BufferAttribute(tbTrailCol, 3).setUsage(THREE.DynamicDrawUsage))
tbTrailGeo.setAttribute("aSize", new THREE.BufferAttribute(tbTrailSize, 1).setUsage(THREE.DynamicDrawUsage))
const tbTrails = new THREE.Points(tbTrailGeo, pointMat)
field.add(tbTrails)

const tbHud = document.getElementById("tb-hud")
const tbTrailOut = document.getElementById("tb-trail-out")
const tbSizeOut = document.getElementById("tb-size-out")
const tbSpeedOut = document.getElementById("tb-speed-out")
let tbHudT = 0
const tbHue = [0.02, 0.38, 0.68]       // one hue per body

// Start a new episode. Trails are cleared, so every run begins clean.
const tbNewEpisode = () => {
  const fig = tbCfg.mode === "fig" || (tbCfg.mode === "auto" && tbEpisode % 2 === 0)
  tbIsFig = fig
  if (fig) tbSetFigureEight(); else tbSetRandom()
  tbE0 = tbEnergy(tbS)
  tbT = 0
  tbAcc2 = 0
  tbTrailPos.fill(0)
  tbTrailSize.fill(0)
  tbEpisode++
}
tbNewEpisode()

// Controls: the copy block holds the sliders. Ids are read once here.
const tbEl = (id) => document.getElementById(id)
const tbTrailEl = tbEl("tb-trail")
const tbSizeEl = tbEl("tb-size")
const tbSpeedEl = tbEl("tb-speed")
{
  const el = document.getElementById("tb-life"), out = document.getElementById("tb-life-out")
  el?.addEventListener("input", () => { TB_LIFE = parseFloat(el.value); out.textContent = TB_LIFE + " s" })
}
const tbModeEl = tbEl("tb-mode")
const tbPauseEl = tbEl("tb-pause")
const tbTrailsEl = tbEl("tb-trails")
const tbNewEl = tbEl("tb-new")
tbTrailEl?.addEventListener("input", () => { tbCfg.trail = parseInt(tbTrailEl.value, 10) })
tbSizeEl?.addEventListener("input", () => { tbCfg.size = parseFloat(tbSizeEl.value) })
tbSpeedEl?.addEventListener("input", () => { tbCfg.speed = parseFloat(tbSpeedEl.value) })
tbModeEl?.addEventListener("change", () => { tbCfg.mode = tbModeEl.value; tbNewEpisode() })
tbPauseEl?.addEventListener("click", () => {
  tbCfg.paused = !tbCfg.paused
  tbPauseEl.textContent = tbCfg.paused ? "Resume" : "Pause"
})
tbTrailsEl?.addEventListener("click", () => {
  tbCfg.showTrail = !tbCfg.showTrail
  tbTrailsEl.textContent = tbCfg.showTrail ? "Trails on" : "Trails off"
})
tbNewEl?.addEventListener("click", () => tbNewEpisode())

const updateTB = (dt) => {
  const on = wB > 0.001
  // Fresh start: every time the scene fades in, it begins a new run with clean trails.
  if (on && !tbWasOn) tbNewEpisode()
  tbWasOn = on

  if (on) {
    if (!tbCfg.paused) {
      tbAcc2 += dt * TB_RATE * tbCfg.speed
      while (tbAcc2 >= TB_H) {
        tbStep(tbS, TB_H)
        tbAcc2 -= TB_H
        tbT += TB_H
      }
    }
    let escaped = false
    for (let k = 0; k < 6; k++) if (Math.abs(tbS[k]) > 4) escaped = true
    if (tbT >= TB_LIFE || escaped) tbNewEpisode()
  }

  // Bodies, and one trail sample per body per frame (not while paused).
  const bodyScale = wB * tbCfg.size
  for (let i = 0; i < 3; i++) {
    const px = tbS[2 * i] * TB_SCALE
    const py = tbS[2 * i + 1] * TB_SCALE
    tbBodyPos[i * 3] = px; tbBodyPos[i * 3 + 1] = py; tbBodyPos[i * 3 + 2] = 0.02
    tmp.setHSL(hueOf(tbHue[i]), palette.sat, 0.68)
    tbBodyCol[i * 3] = tmp.r * wB; tbBodyCol[i * 3 + 1] = tmp.g * wB; tbBodyCol[i * 3 + 2] = tmp.b * wB
    tbBodySize[i] = bodyScale * 3.2
    if (!tbCfg.paused) {
      const slot = i * TB_TRAIL + tbTi
      tbTrailPos[slot * 3] = px; tbTrailPos[slot * 3 + 1] = py; tbTrailPos[slot * 3 + 2] = 0
    }
  }
  if (!tbCfg.paused) tbTi = (tbTi + 1) % TB_TRAIL

  // Trail shading: newest brightest, only the last tbCfg.trail samples are shown.
  const shown = tbCfg.showTrail ? tbCfg.trail : 0
  for (let i = 0; i < 3; i++) {
    tmp.setHSL(hueOf(tbHue[i]), palette.sat, 0.62)
    for (let q = 0; q < TB_TRAIL; q++) {
      const slot = i * TB_TRAIL + q
      const idx = (tbTi - 1 - q + TB_TRAIL * 2) % TB_TRAIL      // 0 newest
      const age = idx / TB_TRAIL
      const active = idx < shown
      const k = active ? (1 - age) * (1 - age) * 0.8 * wB : 0
      tbTrailCol[slot * 3] = tmp.r * k; tbTrailCol[slot * 3 + 1] = tmp.g * k; tbTrailCol[slot * 3 + 2] = tmp.b * k
      tbTrailSize[slot] = active ? wB * tbCfg.size * (0.3 + 1.2 * (1 - age)) : 0
    }
  }
  tbBodyGeo.attributes.position.needsUpdate = true
  tbBodyGeo.attributes.aColor.needsUpdate = true
  tbBodyGeo.attributes.aSize.needsUpdate = true
  tbTrailGeo.attributes.position.needsUpdate = true
  tbTrailGeo.attributes.aColor.needsUpdate = true
  tbTrailGeo.attributes.aSize.needsUpdate = true

  tbHudT += dt
  if (tbHud && tbHudT > 0.25) {
    tbHudT = 0
    if (tbTrailOut) tbTrailOut.textContent = String(tbCfg.trail)
    if (tbSizeOut) tbSizeOut.textContent = tbCfg.size.toFixed(1) + '×'
    if (tbSpeedOut) tbSpeedOut.textContent = tbCfg.speed.toFixed(2) + '×'
    const drift = Math.abs((tbEnergy(tbS) - tbE0) / tbE0)
    renderHud(tbHud, (tbIsFig ? "figure-eight" : "random start") + (tbCfg.paused ? " · paused" : ""), [["Time t", tbT.toFixed(1)], ["Energy drift", drift.toExponential(1)]])
  }
}

// ---------- Project 10 (number follows the copy order): Rubik's cube. Stickers are points. ----------
// Moves, scramble and Solve live in rubik.js. Solve replays the recorded moves in reverse; it is not a general solver.
const KB_COLOUR_RAW = [[0.9, 0.2, 0.2], [0.95, 0.5, 0.12], [0.93, 0.93, 0.93], [0.95, 0.85, 0.2], [0.2, 0.7, 0.35], [0.2, 0.4, 0.9]] // +x -x +y -y +z -z
// Saturation boost around each colour's own mean: 1 = original, 1.2 = a bit more vivid.
const KB_SAT = 1.2
const KB_COLOUR = KB_COLOUR_RAW.map((c) => { const mean = (c[0] + c[1] + c[2]) / 3; return c.map((v) => Math.min(1, Math.max(0, mean + (v - mean) * KB_SAT))) })
// Linear copies for vertex colours on MeshBasicMaterial (three colour management converts them back to sRGB).
const KB_COLOUR_LIN = KB_COLOUR.map(([r, g, b]) => { const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); return [c.r, c.g, c.b] })
const KB_SUB = [-0.46, 0, 0.46]        // 3x3 sample grid per sticker
const KB_SPAN = 1.0                    // cubie spacing in world units (1 = blocks touch)
const kbStickers = stickerList(createCube())
const KB_PTS = kbStickers.length * 9
let kbCube = createCube()
let kbAnim = null                      // { set, a, turn, p }: the layer turning now, p 0..1
let kbQueue = []                       // [face, dir] waiting to turn
let kbHistory = []                     // every enqueued user or scramble move, in order
let kbMoveS = 0.32                     // seconds per quarter turn
let kbT = 0
let kbHudT = 0
const kbPos = new Float32Array(KB_PTS * 3)
const kbCol = new Float32Array(KB_PTS * 3)
const kbSize = new Float32Array(KB_PTS)
const kbGeo = new THREE.BufferGeometry()
kbGeo.setAttribute("position", new THREE.BufferAttribute(kbPos, 3).setUsage(THREE.DynamicDrawUsage))
kbGeo.setAttribute("aColor", new THREE.BufferAttribute(kbCol, 3).setUsage(THREE.DynamicDrawUsage))
kbGeo.setAttribute("aSize", new THREE.BufferAttribute(kbSize, 1).setUsage(THREE.DynamicDrawUsage))
// Solid dots for the cube: no glow, normal blending, so they sit crisp on the faces.
const kbDotMat = new THREE.ShaderMaterial({
  uniforms: { uPixelRatio: { value: renderer.getPixelRatio() } },
  vertexShader: `
    attribute float aSize;
    attribute vec3 aColor;
    uniform float uPixelRatio;
    varying vec3 vColor;
    void main() {
      vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uPixelRatio * (38.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying vec3 vColor;
    void main() {
      if (length(gl_PointCoord - 0.5) > 0.5) discard;
      gl_FragColor = vec4(vColor, 1.0);
    }`,
})
const kbPoints = new THREE.Points(kbGeo, kbDotMat)
kbPoints.visible = false
scene.add(kbPoints)
// Links: sample pairs of the same colour that sit next to each other on the solved cube. Endpoints follow the points each frame.
const kbSolved = []
kbStickers.forEach((st, s) => {
  const c = kbCube[st.cubie]
  const na = st.n[0] !== 0 ? 0 : st.n[1] !== 0 ? 1 : 2
  const t1 = (na + 1) % 3, t2 = (na + 2) % 3
  for (const u of KB_SUB) for (const v of KB_SUB) {
    const loc = [0, 0, 0]
    loc[na] = st.n[na] * 0.5; loc[t1] = u; loc[t2] = v
    kbSolved.push([loc[0] + c.home[0], loc[1] + c.home[1], loc[2] + c.home[2]])
  }
})
const kbEdges = []
for (let i = 0; i < KB_PTS; i++) for (let j = i + 1; j < KB_PTS; j++) {
  const si = kbStickers[Math.floor(i / 9)], sj = kbStickers[Math.floor(j / 9)]
  if (si.colour !== sj.colour || si.cubie !== sj.cubie) continue // links stay inside one small block
  const a = kbSolved[i], b = kbSolved[j]
  const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  if (d > 0.7) continue // axis and diagonal neighbours inside a block
  kbEdges.push(i, j)
}
const KB_EDGES = kbEdges.length / 2
const kbLinePos = new Float32Array(KB_EDGES * 6)
const kbLineCol = new Float32Array(KB_EDGES * 6)
const kbLineGeo = new THREE.BufferGeometry()
kbLineGeo.setAttribute("position", new THREE.BufferAttribute(kbLinePos, 3).setUsage(THREE.DynamicDrawUsage))
kbLineGeo.setAttribute("color", new THREE.BufferAttribute(kbLineCol, 3).setUsage(THREE.DynamicDrawUsage))
const kbLines = new THREE.LineSegments(kbLineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false }))
kbLines.visible = false
scene.add(kbLines)
// Faces: one quad per cell of the dot grid (each sticker is a 3x3 dot grid, so 2x2 cells), so the fill matches the dots and links.
const KB_FACE_Q = kbStickers.length * 4
const kbFillPos = new Float32Array(KB_FACE_Q * 12)
const kbFillCol = new Float32Array(KB_FACE_Q * 12)
const kbFillIdx = new Uint16Array(KB_FACE_Q * 6)
const kbFillZ = new Float32Array(KB_FACE_Q)
const kbFillOrder = Array.from({ length: KB_FACE_Q }, (_, q) => q)
const kbFillGeo = new THREE.BufferGeometry()
kbFillGeo.setAttribute("position", new THREE.BufferAttribute(kbFillPos, 3).setUsage(THREE.DynamicDrawUsage))
kbFillGeo.setAttribute("color", new THREE.BufferAttribute(kbFillCol, 3).setUsage(THREE.DynamicDrawUsage))
kbFillGeo.setIndex(new THREE.BufferAttribute(kbFillIdx, 1))
const kbFill = new THREE.Mesh(kbFillGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: true }))
kbFill.visible = false
scene.add(kbFill)
const kbStatusEl = document.getElementById("kb-status")
const kbHudEl = document.getElementById("kb-hud")
const kbSpeedOut = document.getElementById("kb-speed-out")

// Rotate a vector by th about axis a (0 x, 1 y, 2 z), right-hand.
const kbRot = (v, a, th) => {
  const c = Math.cos(th), s = Math.sin(th), x = v[0], y = v[1], z = v[2]
  if (a === 0) return [x, y * c - z * s, y * s + z * c]
  if (a === 1) return [x * c + z * s, y, -x * s + z * c]
  return [x * c - y * s, x * s + y * c, z]
}
const kbEnqueue = (moves) => { for (const mv of moves) { kbQueue.push(mv); kbHistory.push(mv) } }
const kbStart = ([face, dir]) => {
  sfx('turn', face)
  const { a, l, s } = FACE[face]
  const set = new Set()
  kbCube.forEach((c, i) => { if (c.p[a] === l) set.add(i) })
  turnFace(kbCube, face, dir)
  kbAnim = { set, a, turn: s * dir, p: 0 }
}

// Static view: yaw and pitch for each preset (yaw first, then pitch, as in the render below).
const KB_VIEWS = {
  front: [0, 0], back: [Math.PI, 0], left: [Math.PI / 2, 0], right: [-Math.PI / 2, 0],
  top: [0, Math.PI / 2], bottom: [0, -Math.PI / 2],
  '3d': [-Math.PI / 4, 0.5], '3dback': [(3 * Math.PI) / 4, 0.5],
}
let kbView = null                      // null: the cube spins; a view key holds that view
let kbYaw = 0, kbPitch = 0.42
const kbAngDiff = (a) => Math.atan2(Math.sin(a), Math.cos(a))

const updateKube = (dt) => {
  if (wK <= 0.001) return
  kbT += dt
  if (!kbAnim && kbQueue.length) kbStart(kbQueue.shift())
  if (kbAnim) {
    kbAnim.p = Math.min(1, kbAnim.p + dt / kbMoveS)
    if (kbAnim.p >= 1) kbAnim = null
  }
  if (kbView) {
    // Glide to the chosen view along the shortest way round.
    const [ty, tp] = KB_VIEWS[kbView]
    const k = 1 - Math.exp(-dt * 5)
    kbYaw += kbAngDiff(ty - kbYaw) * k
    kbPitch += (tp - kbPitch) * k
  } else {
    kbYaw = kbT * 0.22
    kbPitch = 0.42 + 0.14 * Math.sin(kbT * 0.31)
  }
  const yaw = kbYaw
  const pitch = kbPitch
  let o = 0
  for (let s = 0; s < kbStickers.length; s++) {
    const st = kbStickers[s]
    const c = kbCube[st.cubie]
    const na = st.n[0] !== 0 ? 0 : st.n[1] !== 0 ? 1 : 2
    const t1 = (na + 1) % 3, t2 = (na + 2) % 3
    const moving = kbAnim !== null && kbAnim.set.has(st.cubie)
    const th = moving ? -kbAnim.turn * (Math.PI / 2) * (1 - kbAnim.p) : 0
    const col = KB_COLOUR[st.colour]
    for (const u of KB_SUB) for (const v of KB_SUB) {
      const loc = [0, 0, 0]
      loc[na] = st.n[na] * 0.53 // dots sit just outside the fill so they draw over it
      loc[t1] = u
      loc[t2] = v
      const mv = matVecK(c.m, loc)
      let w = [mv[0] + c.p[0], mv[1] + c.p[1], mv[2] + c.p[2]]
      if (moving) w = kbRot(w, kbAnim.a, th)
      w = kbRot(kbRot(w, 1, yaw), 0, pitch)
      kbPos[o] = w[0] * KB_SPAN; kbPos[o + 1] = w[1] * KB_SPAN; kbPos[o + 2] = w[2] * KB_SPAN
      kbCol[o] = col[0] * wK; kbCol[o + 1] = col[1] * wK; kbCol[o + 2] = col[2] * wK
      kbSize[o / 3] = wK * 2.0
      o += 3
    }
  }
  kbGeo.attributes.position.needsUpdate = true
  kbGeo.attributes.aColor.needsUpdate = true
  kbGeo.attributes.aSize.needsUpdate = true
  for (let e = 0; e < KB_EDGES; e++) {
    const i = kbEdges[2 * e], j = kbEdges[2 * e + 1]
    for (let k = 0; k < 3; k++) {
      kbLinePos[6 * e + k] = kbPos[3 * i + k]; kbLinePos[6 * e + 3 + k] = kbPos[3 * j + k]
      kbLineCol[6 * e + k] = kbCol[3 * i + k]; kbLineCol[6 * e + 3 + k] = kbCol[3 * j + k]
    }
  }
  kbLineGeo.attributes.position.needsUpdate = true
  kbLineGeo.attributes.color.needsUpdate = true
  kbLines.material.opacity = 0.35 * wK
  for (let s = 0; s < kbStickers.length; s++) {
    const st = kbStickers[s]
    const c = kbCube[st.cubie]
    const na = st.n[0] !== 0 ? 0 : st.n[1] !== 0 ? 1 : 2
    const t1 = (na + 1) % 3, t2 = (na + 2) % 3
    const moving = kbAnim !== null && kbAnim.set.has(st.cubie)
    const th = moving ? -kbAnim.turn * (Math.PI / 2) * (1 - kbAnim.p) : 0
    const col = KB_COLOUR_LIN[st.colour]
    for (let cell = 0; cell < 4; cell++) {
      const q = s * 4 + cell
      const ci = cell & 1, cj = cell >> 1 // lower-left sample index of this cell
      const corners = [[ci, cj], [ci + 1, cj], [ci + 1, cj + 1], [ci, cj + 1]]
      let zsum = 0
      for (let k = 0; k < 4; k++) {
        const [iu, iv] = corners[k]
        const loc = [0, 0, 0]
        loc[na] = st.n[na] * 0.5; loc[t1] = KB_SUB[iu]; loc[t2] = KB_SUB[iv]
        let w = matVecK(c.m, loc)
        w = [w[0] + c.p[0], w[1] + c.p[1], w[2] + c.p[2]]
        if (moving) w = kbRot(w, kbAnim.a, th)
        w = kbRot(kbRot(w, 1, yaw), 0, pitch)
        const o = (q * 4 + k) * 3
        kbFillPos[o] = w[0] * KB_SPAN; kbFillPos[o + 1] = w[1] * KB_SPAN; kbFillPos[o + 2] = w[2] * KB_SPAN
        kbFillCol[o] = col[0]; kbFillCol[o + 1] = col[1]; kbFillCol[o + 2] = col[2]
        zsum += kbFillPos[o + 2]
      }
      kbFillZ[q] = zsum / 4
    }
  }
  // Transparent quads: draw far to near (camera on +z, so smaller z is farther) so blending reads right.
  kbFillOrder.sort((a, b) => kbFillZ[a] - kbFillZ[b])
  for (let i = 0; i < KB_FACE_Q; i++) { const b = 4 * kbFillOrder[i]; kbFillIdx.set([b, b + 1, b + 2, b, b + 2, b + 3], 6 * i) }
  kbFillGeo.index.needsUpdate = true
  kbFillGeo.attributes.position.needsUpdate = true
  kbFillGeo.attributes.color.needsUpdate = true
  kbFill.material.opacity = 0.8 * wK

  kbHudT += dt
  if (kbHudT > 0.25) {
    kbHudT = 0
    const turning = kbAnim || kbQueue.length
    if (kbHudEl) kbHudEl.textContent = (isSolved(kbCube) ? "solved" : "scrambled") + " · moves " + kbHistory.length + " · turning " + (turning ? "yes" : "no")
    if (kbStatusEl) kbStatusEl.textContent = ""
  }
}

// Matrix times vector for the cubie rotation (row-major 3x3).
const matVecK = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
]

document.querySelectorAll("[data-kb-face]").forEach((b) => {
  b.addEventListener("click", () => kbEnqueue([[b.dataset.kbFace, 1]]))
})
let kbScrambleN = 20
{
  const sc = document.getElementById('kb-scr'), scOut = document.getElementById('kb-scr-out')
  sc?.addEventListener('input', () => { kbScrambleN = parseInt(sc.value, 10); scOut.textContent = String(kbScrambleN) })
}
document.getElementById("kb-scramble")?.addEventListener("click", () => kbEnqueue(randomMoves(kbScrambleN)))
document.getElementById("kb-solve")?.addEventListener("click", () => {
  const undo = inverseMoves(kbHistory)
  kbHistory = []
  kbQueue.push(...undo)
})
// View tiles: tap a tile to hold that view, tap it again (or none) to spin.
document.querySelectorAll("[data-kb-view]").forEach((b) => {
  b.addEventListener("click", () => {
    kbView = kbView === b.dataset.kbView ? null : b.dataset.kbView
    document.querySelectorAll("[data-kb-view]").forEach((x) => x.classList.toggle("is-on", x.dataset.kbView === kbView))
  })
})
const kbSpeedEl = document.getElementById("kb-speed")
kbSpeedEl?.addEventListener("input", () => {
  kbMoveS = parseFloat(kbSpeedEl.value)
  if (kbSpeedOut) kbSpeedOut.textContent = kbMoveS.toFixed(2) + " s"
})

// ---------- Cell menu: names, stats, live brain and reasoning of one creature ----------
const cellsEl = document.querySelector("#cells")
const fxEl = document.querySelector("#fx")
const fxToggleEl = document.querySelector("#fx-toggle")
const fxBodyEl = document.querySelector("#fx-body")
let fxPanelMode = "fx"
// Bottom-right panel: Effects sliders on projects 01-03, three-body settings on project 10.
// Label and content follow the weights each frame, so a language switch cannot leave them stale.
const syncFxPanel = (mode) => {
  const label = i18n.t(mode === "tb" ? "tb.panel" : mode === "kb" ? "kb.panel" : "fx.title")
  if (fxToggleEl.textContent !== label) fxToggleEl.textContent = label
  if (mode === fxPanelMode) return
  fxPanelMode = mode
  for (const el of fxBodyEl.children) {
    if (el.id === "tb-ui") el.hidden = mode !== "tb"
    else if (el.id === "kb-ui") el.hidden = mode !== "kb"
    else if (el.classList.contains("fx-head")) el.hidden = false
    else if (el.id.startsWith("ps-")) el.hidden = el.id !== "ps-" + mode
    else if (el.dataset.only) el.hidden = el.dataset.only !== mode
    else el.hidden = mode !== "fx" && mode !== "torus"   // sphere and torus share the base controls
  }
}
const cellsList = document.querySelector("#cells-list")
const cellsStats = document.querySelector("#cells-stats")
const cellsGen = document.querySelector("#cells-gen")
const cellsReason = document.querySelector("#cells-reason")
const cellsBody = document.querySelector("#cells-body")
const cellsToggle = document.querySelector("#cells-toggle")
let cellsOpen = false
const brainCv = document.querySelector("#cells-brain")
const brainCtx = brainCv.getContext("2d")
const BRAIN_W = 420
const BRAIN_H = 220
const COLS = [80, 160, 240, 310]          // x of input, hidden 1, hidden 2, output columns
const COL_N = [N_IN, H1, H2, N_OUT]
const COL_START = [0, N_IN, N_IN + H1, N_IN + H1 + H2]
let selName = ""
let selG = -1
let cellsT = -1
let cellsKey = ""
const nodeXY = (col, i) => [COLS[col], ((i + 0.5) * BRAIN_H) / COL_N[col]]
const hue = (h, s, l, a) => "hsla(" + ((palette.hueBase + palette.hueSpan * h) % 360) + ", " + s + "%, " + l + "%, " + a + ")"

// Draw one creature's net. Edge brightness = |sender activation * weight|: the signal it carries now.
const drawBrain = (g, ctx = brainCtx) => {
  const c = ctx
  const A = world.acts
  const net = world.net
  const base = g * NW
  const act = g * NEURONS
  c.clearRect(0, 0, BRAIN_W, BRAIN_H)
  const edge = (ca, ia, cb, ib, wi) => {
    const v = A[act + COL_START[ca] + ia] * net[base + wi]
    const m = Math.min(1, Math.abs(v) * 3)
    const p1 = nodeXY(ca, ia)
    const p2 = nodeXY(cb, ib)
    c.strokeStyle = v >= 0 ? hue(0.3, 85, 65, 0.1 + 0.9 * m) : hue(0.8, 70, 60, 0.08 + 0.7 * m)
    c.lineWidth = 0.6 + 2.2 * m
    c.beginPath()
    c.moveTo(p1[0], p1[1])
    c.lineTo(p2[0], p2[1])
    c.stroke()
  }
  for (let h = 0; h < H1; h++) for (let i = 0; i < N_IN; i++) edge(0, i, 1, h, h * N_IN + i)
  for (let h2 = 0; h2 < H2; h2++) for (let h1 = 0; h1 < H1; h1++) edge(1, h1, 2, h2, OFF2 + h2 * H1 + h1)
  for (let o = 0; o < N_OUT; o++) for (let h2 = 0; h2 < H2; h2++) edge(2, h2, 3, o, OFF3 + o * H2 + h2)

  for (let col = 0; col < 4; col++) {
    for (let i = 0; i < COL_N[col]; i++) {
      const a = A[act + COL_START[col] + i]
      const m = Math.min(1, Math.abs(a))
      const p = nodeXY(col, i)
      c.fillStyle = a >= 0 ? hue(0.3, 85, 55 + 20 * m, 0.25 + 0.75 * m) : hue(0.8, 70, 50 + 15 * m, 0.25 + 0.75 * m)
      c.beginPath()
      c.arc(p[0], p[1], 3.5 + 2.5 * m, 0, Math.PI * 2)
      c.fill()
    }
  }
  c.font = "10px ui-monospace, Consolas, monospace"
  c.textBaseline = "middle"
  for (let i = 0; i < N_IN; i++) {
    const p = nodeXY(0, i)
    c.fillStyle = "rgba(200,200,210,0.85)"
    c.textAlign = "right"
    c.fillText(INPUT_NAMES[i] + " " + A[act + i].toFixed(2), p[0] - 10, p[1])
  }
  for (let o = 0; o < N_OUT; o++) {
    const a = A[act + OUT_BASE + o]
    const p = nodeXY(3, o)
    const fired = a > TRIGGER && world.on[g * N_OUT + o] > 0 && !(o === OUT.ATTACK && !world.carn[g])
    c.fillStyle = fired ? "rgba(255,255,255,1)" : "rgba(160,160,170,0.6)"
    c.textAlign = "left"
    c.fillText(OUTPUT_NAMES[o] + " " + a.toFixed(2), p[0] + 10, p[1])
  }
}

const reasonLine = (r) => {
  const parts = r.chain.map((c) => c.n).join(" → ")
  const lock = r.locked ? " (" + i18n.t("cells.locked") + ")" : ""
  return "<li><b>" + r.out + lock + "</b><span>" + parts + "</span></li>"
}

const updateCells = (t) => {
  if (t - cellsT < 0.05) return
  cellsT = t
  cellsEl.style.opacity = String(wC)
  cellsEl.style.visibility = wC < 0.02 ? "hidden" : "visible"
  cellsEl.style.pointerEvents = wC > 0.5 ? "auto" : "none"
  // Bottom-right panel: visible on projects 01-03 (Effects) and 10 (three-body settings).
  const fxW = Math.max(wS, wT, wL, wF, wR, wM, wN, wG, wB, wK)
  fxEl.style.opacity = String(fxW)
  fxEl.style.visibility = fxW < 0.02 ? "hidden" : "visible"
  fxEl.style.pointerEvents = fxW > 0.5 ? "auto" : "none"
  syncFxPanel(fxModeNow())
  cellsBody.hidden = !cellsOpen
  cellsToggle.setAttribute("aria-expanded", String(cellsOpen))
  cellsGen.textContent = String(census(world).gen)

  // Default selection: first living creature.
  if (!selName) for (let g = 0; g < MAX; g++) if (world.alive[g]) { selName = world.names[g]; break }

  // Creature list: one row per fixed slot. Empty slots keep their row. Rebuilt only when content changes.
  let rows = ""
  selG = -1
  for (let g = 0; g < MAX; g++) {
    if (!world.alive[g]) {
      rows += '<li class="is-empty"><b>—</b></li>'
      continue
    }
    const name = world.names[g]
    if (name === selName) selG = g
    const life = Math.round((100 * world.hp[g]) / statsOf(world.spread[g]).hpMax)
    rows += '<li data-name="' + name + '"' + (name === selName ? ' class="is-on"' : "") + "><b>" + name + "</b><span>" +
      (world.carn[g] ? i18n.t("cells.carn") : i18n.t("cells.herb")) + "</span><span>" + i18n.t("cells.gen") + " " + world.gen[g] +
      '</span><i style="width:' + Math.max(0, Math.min(100, life)) + '%"></i></li>'
  }
  if (rows !== cellsKey) {
    cellsKey = rows
    cellsList.innerHTML = rows
  }

  if (selG < 0) {
    // Selected creature is dead: keep its last stats and brain on screen, add a dead marker.
    if (!cellsStats.dataset.dead) {
      cellsStats.dataset.dead = "1"
      cellsStats.insertAdjacentHTML("afterbegin", '<p class="dead">' + i18n.t("cells.dead") + "</p>")
    }
    return
  }
  delete cellsStats.dataset.dead
  const st = statsOf(world.spread[selG])
  const sp = Math.hypot(world.vx[selG], world.vy[selG])
  const sizeKey = st.size < 0.8 ? "cells.small" : st.size < 1.1 ? "cells.medium" : "cells.large"
  cellsStats.innerHTML =
    "<h3>" + selName + "</h3><dl>" +
    "<dt>" + i18n.t("cells.sex") + "</dt><dd>" + i18n.t(world.sex[selG] ? "cells.male" : "cells.female") + "</dd>" +
    "<dt>" + i18n.t("cells.type") + "</dt><dd>" + (world.carn[selG] ? i18n.t("cells.carn") : i18n.t("cells.herb")) + " · " + i18n.t(sizeKey) + "</dd>" +
    "<dt>" + i18n.t("cells.life") + "</dt><dd>" + Math.round(world.hp[selG]) + " / " + Math.round(st.hpMax) + "</dd>" +
    "<dt>" + i18n.t("cells.speed") + "</dt><dd>" + sp.toFixed(2) + " / " + st.maxSpeed.toFixed(2) + "</dd>" +
    "<dt>" + i18n.t("cells.gen") + "</dt><dd>" + world.gen[selG] + "</dd>" +
    "<dt>" + i18n.t("cells.age") + "</dt><dd>" + Math.round(world.age[selG]) + " s</dd>" +
    "<dt>" + i18n.t("cells.eaten") + "</dt><dd>" + world.eaten[selG] + "</dd>" + lineageHTML(selG) + "</dl>"
  drawBrain(selG)
  const rs = explain(world, selG)
  cellsReason.innerHTML = rs.length ? rs.map(reasonLine).join("") : '<li class="none">' + i18n.t("cells.none") + "</li>"
}

cellsToggle.addEventListener("click", () => {
  cellsOpen = !cellsOpen
  cellsT = -1
  updateCells(clock.elapsedTime)
})

cellsList.addEventListener("click", (e) => {
  const li = e.target.closest("li[data-name]:not(.is-empty)")
  if (!li) return
  selName = li.dataset.name
  cellsT = -1
  updateCells(clock.elapsedTime)
})

// ---------- Floating creature window: click a body to open its stats and net ----------
const winEl = document.querySelector("#win")
const winHead = document.querySelector("#win-head")
const winTitle = document.querySelector("#win-title")
const winStats = document.querySelector("#win-stats")
const winCv = document.querySelector("#win-brain")
const winCtx = winCv.getContext("2d")
const winReason = document.querySelector("#win-reason")
let winName = ""
let winT = -1

const lineageHTML = (g) => {
  const T = world.tree
  const node = T[world.uid[g]]
  if (!node) return ""
  const label = (id) => (id >= 0 && T[id] ? T[id].name + " #" + id : "—")
  const up = []
  const walk = (id, depth) => {
    if (id < 0 || !T[id] || depth === 0) return
    up.push(label(id))
    walk(T[id].mom, depth - 1)
    walk(T[id].dad, depth - 1)
  }
  walk(node.mom, 3)
  walk(node.dad, 3)
  return '<dt>' + i18n.t("cells.parents") + '</dt><dd>' + label(node.mom) + " × " + label(node.dad) + "</dd>" +
    '<dt>' + i18n.t("cells.ancestors") + '</dt><dd>' + (up.length ? up.join(", ") : "—") + "</dd>"
}

const statsHTML = (g) => {
  const st = statsOf(world.spread[g])
  const sp = Math.hypot(world.vx[g], world.vy[g])
  const sizeKey = st.size < 0.8 ? "cells.small" : st.size < 1.1 ? "cells.medium" : "cells.large"
  return "<dl>" +
    "<dt>" + i18n.t("cells.sex") + "</dt><dd>" + i18n.t(world.sex[g] ? "cells.male" : "cells.female") + "</dd>" + "<dt>" + i18n.t("cells.type") + "</dt><dd>" + (world.carn[g] ? i18n.t("cells.carn") : i18n.t("cells.herb")) + " · " + i18n.t(sizeKey) + "</dd>" +
    "<dt>" + i18n.t("cells.life") + "</dt><dd>" + Math.round(world.hp[g]) + " / " + Math.round(st.hpMax) + "</dd>" +
    "<dt>" + i18n.t("cells.speed") + "</dt><dd>" + sp.toFixed(2) + " / " + st.maxSpeed.toFixed(2) + "</dd>" +
    "<dt>" + i18n.t("cells.gen") + "</dt><dd>" + world.gen[g] + "</dd>" +
    "<dt>" + i18n.t("cells.age") + "</dt><dd>" + Math.round(world.age[g]) + " s</dd>" +
    "<dt>" + i18n.t("cells.eaten") + "</dt><dd>" + world.eaten[g] + "</dd>" + lineageHTML(g) + "</dl>"
}

const openWin = (g, x, y) => {
  winName = world.names[g]
  delete winEl.dataset.dead
  winEl.hidden = false
  winEl.style.left = Math.max(8, Math.min(x + 16, innerWidth - 340)) + "px"
  winEl.style.top = Math.max(8, Math.min(y + 16, innerHeight - 460)) + "px"
  winT = -1
}

// Live while the creature lives; on death the last stats and brain stay, marked dead.
const updateWin = (t) => {
  if (!winName || winT >= 0 && t - winT < 0.05) return
  winT = t
  let g = -1
  for (let k = 0; k < MAX; k++) if (world.alive[k] && world.names[k] === winName) { g = k; break }
  winTitle.textContent = winName
  if (g < 0) {
    if (!winEl.dataset.dead) {
      winEl.dataset.dead = "1"
      winStats.insertAdjacentHTML("afterbegin", '<p class="dead">' + i18n.t("cells.dead") + "</p>")
    }
    return
  }
  delete winEl.dataset.dead
  winStats.innerHTML = statsHTML(g)
  drawBrain(g, winCtx)
  const rs = explain(world, g)
  winReason.innerHTML = rs.length ? rs.map(reasonLine).join("") : ""
}

document.querySelector("#win-close").addEventListener("click", () => {
  winEl.hidden = true
  winName = ""
})

let winDrag = null
winHead.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) return // the close button keeps its click: no pointer capture
  winDrag = { x: e.clientX - winEl.offsetLeft, y: e.clientY - winEl.offsetTop }
  winHead.setPointerCapture(e.pointerId)
})
winHead.addEventListener("pointermove", (e) => {
  if (!winDrag) return
  winEl.style.left = e.clientX - winDrag.x + "px"
  winEl.style.top = e.clientY - winDrag.y + "px"
})
winHead.addEventListener("pointerup", () => { winDrag = null })

// Pick: nearest living body under the click, within its drawn radius (at least 18 px).
const pickV = new THREE.Vector3()
const screenOf = (x, y) => {
  pickV.set(x, y, 0)
  field.localToWorld(pickV)
  pickV.project(camera)
  return [((pickV.x + 1) / 2) * innerWidth, ((1 - pickV.y) / 2) * innerHeight]
}
window.addEventListener("click", (e) => {
  if (wC <= 0.5) return
  if (e.target.closest && e.target.closest("#win, #fx, #dots, #cells, a, button, select")) return
  field.updateMatrixWorld(true)
  let best = -1
  let bestD = Infinity
  for (let g = 0; g < NC; g++) {
    if (!world.alive[g]) continue
    const [sx, sy] = screenOf(cX[g], cY[g])
    const d = Math.hypot(sx - e.clientX, sy - e.clientY)
    const [rx] = screenOf(cX[g] + cR[g], cY[g])
    const r = Math.max(18, Math.abs(rx - sx))
    if (d < r && d < bestD) { bestD = d; best = g }
  }
  if (best >= 0) openWin(best, e.clientX, e.clientY)
})

const hud = document.querySelector('#hud')
let hudT = -1
let genLife = 0 // real seconds the current generation has lived on screen
let genSeen = 0
const updateHud = (t) => {
  if (t - hudT < 0.5) return
  hudT = t
  const c = census(world)
  const mm = Math.floor(genLife / 60)
  const ss = String(Math.floor(genLife % 60)).padStart(2, '0')
  hud.textContent = `${i18n.t('hud.gen')} ${c.gen} · ${i18n.t('hud.life')} ${mm}:${ss} · ${i18n.t('hud.alive')} ${c.alive}/${MAX} · ${i18n.t('hud.carn')} ${c.carn} · ${i18n.t('hud.food')} ${c.food}`
}

const clock = new THREE.Clock()
const tiltTarget = new THREE.Vector2()
const tiltCur = new THREE.Vector2()
let spinAng = 0                        // field turn: only the sphere turns it; torus and flat projects hold the angle

let soundT = 0
const tick = () => {
  const dt = Math.min(clock.getDelta(), 0.05)
  const s = dt * 60 // frame-rate independent step
  const t = clock.elapsedTime
  const damp = Math.pow(fx.damping, s)
  const R2 = fx.reach * fx.reach

  // Scroll to mix: three projects along the track.
  const p = clamp01(window.scrollY / scrollMax())
  mixTarget = mapScroll(p)
  mix += (mixTarget - mix) * Math.min(1, 0.06 * s)
  if (Math.abs(mixTarget - mix) < 1e-4) mix = mixTarget
  const side = dotIdx(mix)
  if (side !== lastSide) {
    lastSide = side
    addRipple({ x: 0, y: 0, z: 0 }, t) // shockwave from the centre on every switch
  }
  const w = applyCopy(mix)
  if (SOLO_COLONY) { wS = wT = wL = wF = wR = wM = wN = wG = wB = wK = 0; wC = 1 }
  else { wS = w[0]; wT = w[1]; wL = w[2]; wF = w[3]; wR = w[4]; wM = w[5]; wN = w[6]; wG = w[7]; wB = w[8]; wK = w[9]; wC = 0 }
  updateHud(t)

  // Spin, pointer tilts the whole field.
  // Creatures swim in the xy plane, so the field stops turning as the colony takes over.
  const still3d = Math.max(0, 1 - wC - wL - wF - wR - wM - wN - wG - wB - wK)
  tiltTarget.set(-pointer.y * 0.15 * wS, pointer.x * 0.15 * wS)
  // Rotation follows the weights directly (no lagged lerp), so leaving the sphere or torus never winds back.
  tiltCur.lerp(tiltTarget, 0.05)
  spinAng += dt * fx.spin * wS
  shape.rotation.y = wS * spinAng + tiltCur.y
  shape.rotation.x = tiltCur.x

  if (hasPointer && toPlane()) {
    cursor.copy(hit)
    field.worldToLocal(cursor)
  } else {
    cursor.set(1e6, 1e6, 1e6)
  }

  for (let r = ripples.length - 1; r >= 0; r--) {
    if ((t - ripples[r].t) * fx.rippleSpeed > ripples[r].reach) ripples.splice(r, 1)
  }

  // Colony runs only while on screen: three world steps per frame, so it moves briskly.
  if (wC > 0.001) {
    for (let n = 0; n < 3; n++) stepWorld(world, dt)
    genLife += dt
    if (world.generation !== genSeen) { genSeen = world.generation; genLife = 0 }
  }
  updateCreatures()
  blendHome(t)
  updateNet()
  updateRings()
  updateFood()
  updateLife(dt)
  updateFlock(dt)
  updateCorners(dt)
  updateRD(dt)
  updateMaze(dt)
  updateNono(dt)
  updateFourier(dt)
  if (projUI) projUI.sync(performance.now())
  updateTB(dt)
  updateKube(dt)
  // Hidden projects must not draw: a zero point size can still rasterise as a 1 px dot on some GPUs.
  points.visible = wS + wT + wC > 0.001 // sphere, torus and colony bodies share this cloud
  lifePoints.visible = wL > 0.001
  lifeLines.visible = wL > 0.001
  flockMesh.visible = wF > 0.001
  rdPoints.visible = wR > 0.001
  mazeWalls.visible = wM > 0.001
  mazeCells.visible = wM > 0.001
  // Maze is fixed in world units; on narrow screens fit it to the visible width, leaving 8px per side.
  // Stays centred under the open sheet, like the other projects.
  const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const sheetEl2 = document.querySelector('.info-panel')
  const sheetOpen = isPhone() && sheetEl2.classList.contains('is-open')
  const sheetW = sheetOpen ? sheetEl2.getBoundingClientRect().height * (visH / window.innerHeight) : 0
  const availHalf = (visH - sheetW) / 2 - 8 * (visH / window.innerHeight)
  const yOff = 0
  const mzFit = Math.min(1, (2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) * ((window.innerWidth - 16) / window.innerWidth) / (MZ_N * MZ_CELL))
  mazeWalls.scale.setScalar(mzFit); mazeWalls.position.y = yOff
  mazeCells.scale.setScalar(mzFit); mazeCells.position.y = yOff
  // Nonogram: grid plus row clues, centred and fitted to the visible width on narrow screens (desktop stays 1).
  const visW = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect
  // Farthest clue sits 8px from its screen edge (left on phone, right on desktop).
  const ngSpanL = ngClueXMin - 0.05, ngSpanR = ngClueXMax + 0.05
  const ngPx = visW / window.innerWidth                 // world units per screen px
  const ngSpanB = ngClueYMin - 0.05, ngSpanT = ngClueYMax + 0.05
  const ngFit = Math.min(1, (visW - 16 * ngPx) / (ngSpanR - ngSpanL), (2 * availHalf) / (ngSpanT - ngSpanB))
  const ngYOff = sheetOpen ? yOff - ((ngSpanB + ngSpanT) / 2) * ngFit : 0
  // Phone: leftmost clue 8px from the left edge. Desktop: rightmost clue 8px from the right edge.
  const ngOff = ngRowLeft ? -visW / 2 + 8 * ngPx - ngFit * ngSpanL : visW / 2 - 8 * ngPx - ngFit * ngSpanR
  for (const o of [nonoPoints, nonoLines, nonoClues, nonoActive]) { o.scale.setScalar(ngFit); o.position.x = ngFit < 1 ? ngOff : 0; o.position.y = ngYOff }
  // Fourier: drawing fitted so its widest point stays 8px inside each side on narrow screens (desktop stays 1).
  const foFit = Math.min(1, (visW / 2 - 8 * visW / window.innerWidth) / foReach)
  for (const o of [foLines, foRings, foJoints, foTrace, foGhost]) o.scale.setScalar(foFit)
  // Rubik: smaller on phone so the cube and its stats fit the sheet layout.
  const kbFit = isPhone() ? 0.8 : 1
  for (const o of [kbPoints, kbLines, kbFill]) o.scale.setScalar(kbFit)
  nonoPoints.visible = wN > 0.001
  nonoLines.visible = wN > 0.001
  nonoClues.visible = wN > 0.001
  // Lines fade by opacity, not by popping on: their colour is fixed, so scale the material.
  nonoLines.material.opacity = 0.12 * wN
  nonoActive.material.opacity = 0.6 * wN
  foLines.material.opacity = 0.55 * wG
  foLines.visible = wG > 0.001
  foJoints.visible = wG > 0.001
  foRings.visible = wG > 0.001
  foGhost.visible = wG > 0.001
  foTrace.visible = wG > 0.001
  tbBodies.visible = wB > 0.001
  tbTrails.visible = wB > 0.001
  kbPoints.visible = wK > 0.001
  kbFill.visible = wK > 0.001
  kbLines.visible = wK > 0.001
  nonoActive.visible = wN > 0.001 && ngPhase === "solve" && nonoActive.visible
  updateCells(t)
  updateWin(t)
  pointGeo.attributes.aColor.needsUpdate = true
  pointGeo.attributes.aSize.needsUpdate = true

  // Sphere and creatures pull the cursor in; the torus pushes it away.
  const pull = fx.pull * (wS + wC - wT)

  for (let k = 0; k < COUNT * 3; k += 3) {
    const i = k / 3
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2]
    let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2]

    // Breathing home shape, offset per point.
    const br = 1 + fx.breath * Math.sin(t * 1.3 + i * 0.07)
    vx += (home[k] * br - px) * fx.spring * s
    vy += (home[k + 1] * br - py) * fx.spring * s
    vz += (home[k + 2] * br - pz) * fx.spring * s

    // Cursor: pull (or push) plus vortex swirl.
    const dx = cursor.x - px
    const dy = cursor.y - py
    const dz = cursor.z - pz
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 < R2) {
      const f = (1 - d2 / R2) ** 2
      vx += (dx * pull - dy * fx.swirl) * f * s
      vy += (dy * pull + dx * fx.swirl) * f * s
      vz += dz * pull * f * s
    }

    vx *= damp; vy *= damp; vz *= damp
    pos[k] = px + vx * s
    pos[k + 1] = py + vy * s
    pos[k + 2] = pz + vz * s
    vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz

    // Height field: each shell adds a cosine bump at its front, decaying with distance.
    // Shells add linearly (superposition), so overlapping fronts sum.
    let H = 0
    for (const rp of ripples) {
      const rx = pos[k] - rp.x
      const ry = pos[k + 1] - rp.y
      const rz = pos[k + 2] - rp.z
      const dist = Math.sqrt(rx * rx + ry * ry + rz * rz)
      const front = (t - rp.t) * fx.rippleSpeed
      const diff = (dist - front) / RIPPLE_WIDTH
      if (Math.abs(diff) < 1) H += (Math.cos(diff * Math.PI * 0.5) * fx.kick) / Math.sqrt(1 + dist)
    }
    rend[k] = pos[k] + nrm[k] * H
    rend[k + 1] = pos[k + 1] + nrm[k + 1] * H
    rend[k + 2] = pos[k + 2] + nrm[k + 2] * H
  }
  pointGeo.attributes.position.needsUpdate = true

  // Links fade out as the torus turns into life (gone by wL = 1/3).
  lineMat.opacity = fx.linkOpacity * Math.max(0, 1 - 3 * wL)
  lines.visible = fx.links
  if (fx.links) {
    // Rebuild link segments. No wrap-around: links across the index seam would cut through the shape.
    let o = 0
    for (let i = 0; i < COUNT; i++) {
      for (const step of LINKS) {
        const j = i + step
        if (j >= COUNT) continue
        if (wC > 0.5 || wL > 0.5 || wF > 0.5 || wR > 0.5 || wM > 0.5 || wN > 0.5 || wG > 0.5 || wB > 0.5 || wK > 0.5) continue // creatures and life draw their own points, no body links
        const a = i * 3
        const b = j * 3
        // Long links jump across the shape (torus, mid-morph). Collapse them to a point.
        const lx = rend[b] - rend[a]
        const ly = rend[b + 1] - rend[a + 1]
        const lz = rend[b + 2] - rend[a + 2]
        const far = lx * lx + ly * ly + lz * lz > LINK_MAX * LINK_MAX
        const ex = far ? rend[a] : rend[b]
        const ey = far ? rend[a + 1] : rend[b + 1]
        const ez = far ? rend[a + 2] : rend[b + 2]
        linePos[o++] = rend[a]; linePos[o++] = rend[a + 1]; linePos[o++] = rend[a + 2]
        linePos[o++] = ex; linePos[o++] = ey; linePos[o++] = ez
      }
    }
    lineGeo.setDrawRange(0, o / 3)
    linePosAttr.needsUpdate = true
  }

  soundT += dt
  if (soundT > 0.15) {
    soundT = 0
    soundFrame(clamp01(wS * fx.spin * 0.5 + wT * 0.4 + wL * 0.25 + wF * 0.35 * flockSpeed + wB * 0.6 + wK * (kbAnim ? 0.9 : 0.25) + wR * 0.2 + wM * 0.2 + wN * 0.15 + wG * 0.3))
  }
  renderer.render(scene, camera)
  requestAnimationFrame(tick)
}
tick()

// Re-colour the field when the theme changes.
const recolour = () => {
  readPalette()
  renderer.setClearColor(palette.bg)
  lineMat.color.set(palette.link)
  for (let i = 0; i < COUNT; i++) {
    colourA(i)
    colourB(i)
  }
}
window.addEventListener('themechange', recolour)

// ---------- Effects panel ----------
const CONTROLS = [
  { key: 'pull', label: 'fx.pull', min: 0, max: 0.06, step: 0.001 },
  { key: 'swirl', label: 'fx.swirl', min: 0, max: 0.06, step: 0.001 },
  { key: 'reach', label: 'fx.reach', min: 0.5, max: 3, step: 0.05 },
  { key: 'spring', label: 'fx.spring', min: 0.005, max: 0.2, step: 0.001 },
  { key: 'damping', label: 'fx.damping', min: 0.6, max: 0.99, step: 0.001 },
  { key: 'breath', label: 'fx.breath', min: 0, max: 0.1, step: 0.001 },
  { key: 'kick', label: 'fx.kick', min: 0, max: 0.4, step: 0.005 },
  { key: 'rippleSpeed', label: 'fx.ripple', min: 1, max: 10, step: 0.1 },
  { key: 'linkOpacity', label: 'fx.linkop', min: 0, max: 0.4, step: 0.005 },
  { key: 'size', label: 'fx.size', min: 0.4, max: 2.5, step: 0.05 },
  { key: 'spin', label: 'fx.spin', min: 0, max: 0.3, step: 0.005 },
  { key: 'stepDeg', label: 'fx.step', min: 90, max: 180, step: 0.001 },
]

const panel = document.querySelector('#fx-body')
const inputs = {}
const outputs = {}

const addRow = (c) => {
  const row = document.createElement('label')
  row.className = 'fx-row'
  const name = document.createElement('span')
  name.dataset.i18n = c.label
  const out = document.createElement('output')
  const input = document.createElement('input')
  input.type = 'range'
  input.min = c.min
  input.max = c.max
  input.step = c.step
  row.append(name, out, input)
  panel.append(row)
  inputs[c.key] = input
  outputs[c.key] = out
  input.addEventListener('input', () => {
    fx[c.key] = parseFloat(input.value)
    showValue(c.key)
    if (c.key === 'stepDeg') fillHome()
    if (c.key === 'size') pointMat.uniforms.uSize.value = fx.size
  })
}

const showValue = (key) => {
  const v = fx[key]
  outputs[key].textContent = key === 'stepDeg' ? `${v.toFixed(2)}°` : Number(v).toPrecision(3)
}

const addSelect = (labelKey, name, options, onChange) => {
  const row = document.createElement('label')
  row.className = 'fx-row fx-row-wide'
  const span = document.createElement('span')
  span.dataset.i18n = labelKey
  const sel = document.createElement('select')
  sel.className = 'select select-sm w-full'
  sel.name = name
  for (const [value, key] of options) {
    const op = document.createElement('option')
    op.value = value
    if (key.startsWith('fx.')) {
      op.dataset.i18n = key
      op.textContent = i18n.t(key)
    } else {
      op.textContent = key
    }
    sel.append(op)
  }
  row.append(span, sel)
  panel.append(row)
  sel.addEventListener('change', () => onChange(sel.value))
  return sel
}

const addCheck = (labelKey, key) => {
  const row = document.createElement('label')
  row.className = 'fx-row fx-row-wide fx-check'
  const span = document.createElement('span')
  span.dataset.i18n = labelKey
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.addEventListener('change', () => { fx[key] = box.checked })
  row.append(span, box)
  panel.append(row)
  return box
}

const shapeSel = addSelect('fx.shape', 'shape', [
  ['sphere', 'fx.shape.sphere'],
  ['spiral', 'fx.shape.spiral'],
  ['random', 'fx.shape.random'],
], (v) => { fx.shape = v; fillHome() })
shapeSel.value = fx.shape

const countSel = addSelect('fx.count', 'count', [233, 377, 610, 987, 1597].map((n) => [String(n), String(n)]), (v) => {
  fx.count = parseInt(v, 10)
  buildGeometry()
  pointGeo.attributes.aColor.needsUpdate = true
})
countSel.value = String(fx.count)

const linksBox = addCheck('fx.linksOn', 'links')
linksBox.checked = fx.links

CONTROLS.forEach(addRow)
CONTROLS.forEach((c) => { inputs[c.key].value = fx[c.key]; showValue(c.key) })

const resetBtn = document.createElement('button')
resetBtn.type = 'button'
resetBtn.className = 'btn fx-reset'
resetBtn.dataset.i18n = 'fx.reset'
resetBtn.addEventListener('click', () => {
  Object.assign(fx, DEFAULTS)
  CONTROLS.forEach((c) => { inputs[c.key].value = fx[c.key]; showValue(c.key) })
  shapeSel.value = fx.shape
  countSel.value = String(fx.count)
  linksBox.checked = fx.links
  pointMat.uniforms.uSize.value = fx.size
  buildGeometry()
})
panel.append(resetBtn)

// Panel toggle.
const fxToggle = document.querySelector('#fx-toggle')
// Phone: Effects opens the bottom project sheet in effects mode (same sheet, effects instead of project info).
const sheetEl = document.querySelector('.info-panel')
const infoBtnEl = document.getElementById('info-toggle')
const phoneMq = window.matchMedia(PHONE_Q)
// Phone effects carousel: the open controls are grouped into cards of up to CARD controls, with prev/next and dots.
const CARD = 3
let fxCar = null
const buildCarousel = () => {
  if (fxCar) return
  const active = fxPanelMode === 'kb' ? document.getElementById('kb-ui') : fxPanelMode === 'tb' ? document.getElementById('tb-ui') : (fxPanelMode === 'fx' || fxPanelMode === 'torus') ? panel : document.getElementById('ps-' + fxPanelMode)
  const items = [...active.children].filter((el) => !el.classList.contains('fx-head') && el.id !== 'kb-ui' && el.id !== 'tb-ui' && !el.hidden)
  if (!items.length) return
  const wrap = document.createElement('div')
  wrap.className = 'fx-carousel'
  active.insertBefore(wrap, items[0])
  const track = document.createElement('div')
  track.className = 'fx-track'
  const nav = document.createElement('div')
  nav.className = 'fx-nav'
  const prev = document.createElement('button')
  const next = document.createElement('button')
  const dots = document.createElement('div')
  dots.className = 'fx-dots'
  for (const [b, key, glyph] of [[prev, 'fx.prev', '‹'], [next, 'fx.next', '›']]) {
    b.type = 'button'
    b.className = 'fx-arrow'
    b.dataset.i18nAria = key
    b.textContent = glyph
  }
  const per = fxPanelMode === 'kb' ? 1 : CARD   // Rubik: one page per card
  const cardCount = Math.ceil(items.length / per)
  for (let i = 0; i < items.length; i += per) {
    const card = document.createElement('div')
    card.className = 'fx-card'
    items.slice(i, i + per).forEach((el) => card.append(el))
    track.append(card)
    const dot = document.createElement('button')
    dot.type = 'button'
    dot.addEventListener('click', () => track.scrollTo({ left: (dots.children.length ? [...dots.children].indexOf(dot) : 0) * track.clientWidth, behavior: 'smooth' }))
    dots.append(dot)
  }
  const current = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth))
  const go = (i) => track.scrollTo({ left: Math.max(0, Math.min(cardCount - 1, i)) * track.clientWidth, behavior: 'smooth' })
  const syncDots = () => {
    const c = current()
    ;[...dots.children].forEach((d, i) => d.classList.toggle('is-on', i === c))
    prev.disabled = c <= 0
    next.disabled = c >= cardCount - 1
  }
  prev.addEventListener('click', () => go(current() - 1))
  next.addEventListener('click', () => go(current() + 1))
  track.addEventListener('scroll', syncDots, { passive: true })
  nav.append(prev, dots, next)
  wrap.append(track, nav)
  i18n.apply()
  syncDots()
  fxCar = { active, items, wrap }
}
const teardownCarousel = () => {
  if (!fxCar) return
  const { active, items, wrap } = fxCar
  for (const el of items) active.insertBefore(el, wrap)
  wrap.remove()
  fxCar = null
}
// Which controls belong to the project on screen.
function fxModeNow() { return wB > 0.5 ? 'tb' : wK > 0.5 ? 'kb' : wF > 0.5 ? 'flock' : wR > 0.5 ? 'rd' : wM > 0.5 ? 'mz' : wN > 0.5 ? 'ng' : wG > 0.5 ? 'fo' : wL > 0.5 ? 'life' : wT > 0.5 ? 'torus' : 'fx' }
const syncSheet = () => {
  const fxOpen = !panel.hidden && phoneMq.matches
  if (fxOpen) { syncFxPanel(fxModeNow()); teardownCarousel() }
  sheetEl.classList.toggle('fx-mode', fxOpen)
  if (fxOpen) sheetEl.classList.add('is-open')
  else sheetEl.classList.remove('is-open')
  infoBtnEl.setAttribute('aria-expanded', String(sheetEl.classList.contains('is-open')))
  if (fxOpen) buildCarousel()
  else teardownCarousel()
}
// Effects belong to their project: moving to another project closes them.
window.addEventListener('project-change', () => { if (!panel.hidden) fxClose() })
fxToggle.addEventListener('click', () => {
  panel.hidden = !panel.hidden
  fxToggle.setAttribute('aria-expanded', String(!panel.hidden))
  syncSheet()
})
const fxClose = () => {
  panel.hidden = true
  fxToggle.setAttribute('aria-expanded', 'false')
  syncSheet()
}
phoneMq.addEventListener('change', syncSheet)
document.querySelector('#fx-close').addEventListener('click', fxClose)
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) fxClose() })

enhanceSelects(panel)
i18n.apply()

// Controls button: on phone it sits in the open project sheet (under the copy); on desktop it returns to its fixed corner.
{
  const fx = document.getElementById('fx')
  const fxHome = fx.parentNode
  const fxNext = fx.nextSibling
  const fxSlot = document.getElementById('info-body')
  const fxMq = window.matchMedia(PHONE_Q)
  const placeFx = () => {
    if (fxMq.matches) fxSlot.append(fx)
    else fxHome.insertBefore(fx, fxNext)
  }
  placeFx()
  fxMq.addEventListener('change', placeFx)
}

// Mobile: project info sits in a bottom sheet, opened and closed by this button.
{
  const sheet = document.querySelector('.info-panel')
  const infoBtn = document.getElementById('info-toggle')
  infoBtn?.addEventListener('click', () => {
    const open = sheet.classList.toggle('is-open')
    infoBtn.setAttribute('aria-expanded', String(open))
  })
}

// Drawer sections fold: heading becomes a button with a chevron; the body starts collapsed.
const foldSections = () => {
  const drawer = document.getElementById('menu-drawer')
  for (const h of [...drawer.querySelectorAll('p.menu-sec')]) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'menu-sec menu-fold'
    btn.setAttribute('aria-expanded', 'false')
    const label = document.createElement('span')
    if (h.dataset.i18n) label.dataset.i18n = h.dataset.i18n
    label.textContent = h.textContent
    const chev = document.createElement('span')
    chev.className = 'menu-chev'
    chev.setAttribute('aria-hidden', 'true')
    btn.append(label, chev)
    const body = document.createElement('div')
    body.className = 'menu-body'
    body.hidden = true
    // The body is everything up to the next heading or the archive link.
    let n = h.nextElementSibling
    while (n && !n.matches('p.menu-sec, a.menu-link')) { const next = n.nextElementSibling; body.append(n); n = next }
    h.replaceWith(btn, body)
    btn.addEventListener('click', () => {
      body.hidden = !body.hidden
      btn.setAttribute('aria-expanded', String(!body.hidden))
      btn.classList.toggle('is-open', !body.hidden)
    })
  }
}

// Phone menu: left button opens a drawer with theme, colour vision, projects and archive.
// On phone the theme/colour selects move into the drawer; on desktop they go back to the header.
{
  const drawer = document.getElementById('menu-drawer')
  const backdrop = document.getElementById('menu-backdrop')
  const openBtn = document.getElementById('menu-toggle')
  const closeBtn = document.getElementById('menu-close')
  const sels = document.querySelector('.header-selects')
  const slot = document.querySelector('.menu-selects')
  const headerRight = document.querySelector('main > header > div:last-child')
  const lang = document.getElementById('lang-toggle')
  const mq = window.matchMedia(PHONE_Q)
  const placeSelects = () => {
    if (mq.matches) slot.append(sels)
    else headerRight.insertBefore(sels, lang)
  }
  placeSelects()
  mq.addEventListener('change', placeSelects)

  const setOpen = (open) => {
    drawer.classList.toggle('is-open', open)
    backdrop.classList.toggle('is-open', open)
    openBtn.setAttribute('aria-expanded', String(open))
  }
  openBtn.addEventListener('click', () => setOpen(true))
  closeBtn.addEventListener('click', () => setOpen(false))
  backdrop.addEventListener('click', () => setOpen(false))
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false) })

  // Project list reuses the side dots: clicking an entry clicks its dot, then closes the menu.
  const list = drawer.querySelector('.menu-projects')
  document.querySelectorAll('#dots button').forEach((dot) => {
    const li = document.createElement('li')
    const b = document.createElement('button')
    b.type = 'button'
    b.innerHTML = dot.querySelector('span').outerHTML
    b.addEventListener('click', () => { dot.click(); setOpen(false) })
    li.append(b)
    list.append(li)
  })
  initSound()
  foldSections()
  i18n.apply()
}

// ---------- Project panel: numbering, shared actions, stats, play settings ----------
// Numbers come from one place: the order of the dots, which is the order of the projects.
const pad2 = (n) => String(n).padStart(2, '0')
const stripNum = (s) => s.replace(/^\s*\d{1,2}\s*[·.]?\s*/, '')
const DOCS_PAGE = ['docs.html', 'docs-torus.html', 'docs-life.html', 'docs-flock.html', 'docs-rd.html', 'docs-maze.html', 'docs-nono.html', 'docs-fourier.html', 'docs-threebody.html', 'docs-rubik.html']
let projUIReady = false
const numberAll = () => {
  if (!projUIReady) return
  dots.forEach((b, i) => {
    const sp = b.querySelector('span')
    if (!sp) return
    sp.textContent = pad2(i + 1) + ' ' + stripNum(sp.textContent)
    b.setAttribute('aria-label', sp.textContent)
  })
  copies.forEach((c, i) => {
    const k = c && c.querySelector('.copy-kicker')
    if (k) k.textContent = pad2(i + 1) + ' · ' + stripNum(k.textContent)
  })
  if (titleEl && titleIdx >= 0) titleEl.textContent = pad2(titleIdx + 1) + ' · ' + stripNum(titleEl.textContent)
}
// Every i18n.apply re-writes the labels, so renumber right after.
const i18nApply = i18n.apply.bind(i18n)
i18n.apply = () => { i18nApply(); numberAll() }

// Shared actions and stats, one copy for every project.
const infoBodyEl = document.getElementById('info-body')
document.querySelectorAll('#info-body [id^="copy-"] a').forEach((a) => a.remove())
const projActions = document.createElement('div')
projActions.id = 'proj-actions'
projActions.className = 'proj-actions'
const docsLink = document.createElement('a')
docsLink.id = 'proj-docs'
docsLink.className = 'proj-link'
docsLink.href = 'docs.html'
const ICON_BOOK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5.5C4.5 4.5 7.5 4.5 12 7c4.5-2.5 7.5-2.5 10-1.5V19c-2.5-1-5.5-1-10 1.5C7.5 18 4.5 18 2 19z"/><path d="M12 7v12.5"/></svg>'
const ICON_GEAR = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
docsLink.innerHTML = `${ICON_BOOK}<span data-i18n="proj.docs">How it's built</span>`
const playBtn = document.createElement('button')
playBtn.id = 'proj-play'
playBtn.type = 'button'
playBtn.className = 'proj-play'
playBtn.innerHTML = `${ICON_GEAR}<span data-i18n="play.btn">Playground</span>`
projActions.append(docsLink, playBtn)
const projStats = document.createElement('div')
projStats.id = 'proj-stats'
projStats.className = 'proj-stats-slot'
infoBodyEl.append(projStats, projActions)
playBtn.addEventListener('click', () => fxToggle && fxToggle.click())
// Playground lives in the project info on phone; on larger screens it sits on the footer line, bottom right.
const footerEl = document.querySelector('main > footer')
const desktopMq = window.matchMedia(DESK_Q)
const placePlay = () => { if (desktopMq.matches && footerEl) footerEl.append(playBtn); else projActions.append(playBtn) }
desktopMq.addEventListener('change', placePlay)
placePlay()

// Settings groups, one per project that had none. Each group is a carousel card set (max 3 per card).
const psGroups = {
  life: [
    ['ps.gen', 0.05, 0.6, 0.01, 0.15, (v) => { LIFE_STEP = v }],
    ['ps.dens', 0.05, 0.6, 0.01, 0.3, (v) => { LIFE_DENS = v }],
  ],
  flock: [
    ['ps.speed', 0.2, 3, 0.05, 1, (v) => { flockSpeed = v }],
    ['ps.size', 0.5, 2, 0.05, 1, (v) => { FLOCK_L = flockBaseL * v; FLOCK_W = flockBaseW * v }],
    ['ps.align', 0, 2.5, 0.05, 1.2, (v) => { FLOCK_ALIGN = v }],
    ['ps.coh', 0, 1.5, 0.05, 0.6, (v) => { FLOCK_COH = v }],
    ['ps.sep', 0, 4, 0.05, 1.6, (v) => { FLOCK_SEP = v }],
    ['ps.radius', 0.3, 1.6, 0.05, 0.9, (v) => { FLOCK_R = v }],
  ],
  rd: [
    ['ps.steps', 1, 8, 1, 4, (v) => { RD_STEPS = v }],
    ['ps.kill', 0.04, 0.07, 0.001, 0.06, (v) => { RD_K = v }],
    ['ps.feed', 0.02, 0.06, 0.001, 0.037, (v) => { RD_FEED = v }],
    ['ps.du', 0.05, 0.3, 0.005, 0.16, (v) => { RD_DU = v }],
    ['ps.dv', 0.02, 0.2, 0.005, 0.08, (v) => { RD_DV = v }],
  ],
  mz: [
    ['ps.build', 1, 30, 1, 5, (v) => { MZ_EDGES_PER_FRAME = v }],
    ['ps.solve', 4, 60, 1, 22, (v) => { MZ_PATH_SPEED = v }],
    ['ps.loop', 0, 0.2, 0.01, 0.03, (v) => { MZ_LOOP_P = v }],
  ],
  torus: [
    ['ps.flow', 0, 1, 0.01, 0.25, (v) => { TORUS_FLOW = v }],
    ['ps.tube', 0.4, 1.2, 0.01, 0.85, (v) => { TORUS_r = v }],
  ],
  ng: [
    ['ps.line', 0.1, 1, 0.05, 0.4, (v) => { NG_LINE_TIME = v }],
  ],
  fo: [
    ['ps.speed', 0.1, 2, 0.05, 0.5, (v) => { foSpeed = v }],
    ['ps.count', 3, FO_MAX, 1, 36, (v) => { foM = Math.round(v); foComputeReach() }],
    ['ps.outline', 0, 0.5, 0.01, 0.18, (v) => { foRingAlpha = v }],
    ['ps.imgop', 0, 1, 0.01, 0.25, (v) => { foImgAlpha = v }],
  ],
}
const makeRange = ([labelKey, min, max, step, val, set]) => {
  const row = document.createElement('label')
  row.className = 'fx-row'
  const name = document.createElement('span')
  name.dataset.i18n = labelKey
  const out = document.createElement('output')
  const input = document.createElement('input')
  input.type = 'range'
  input.min = min; input.max = max; input.step = step; input.value = val
  const show = () => { out.textContent = Number(input.value).toFixed(step < 0.01 ? 3 : step < 1 ? 2 : 0) }
  input.addEventListener('input', () => { set(parseFloat(input.value)); show() })
  set(val); show()
  row.append(name, out, input)
  return row
}
// Torus shares the base panel with the sphere: its own rows are tagged and shown only for the torus.
for (const r of psGroups.torus) { const row = makeRange(r); row.dataset.only = 'torus'; fxBodyEl.append(row) }
delete psGroups.torus
for (const [key, rows] of Object.entries(psGroups)) {
  const g = document.createElement('div')
  g.id = 'ps-' + key
  g.hidden = true
  for (const r of rows) g.append(makeRange(r))
  fxBodyEl.append(g)
}

// Pattern cards: one figure per card. Click a card, then click the field.
const LIFE_FIGURES = ['glider', 'lwss', 'rpent', 'gun', 'block', 'beehive', 'loaf', 'blinker', 'toad', 'beacon', 'pulsar', 'penta']
const lifeCardMq = window.matchMedia('(min-width: 640px)')
const lifeInk = () => getComputedStyle(document.documentElement).getPropertyValue('--accent2').trim() || '#f5d0a9'
const drawLifeCard = (cv, keys) => {
  const ctx = cv.getContext('2d')
  const W = cv.width, H = cv.height
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = lifeInk()
  const boxes = keys.map((k) => ({ k, ...lifeBox(k) }))
  const total = boxes.reduce((a, b) => a + b.w, 0) + 3 * (boxes.length - 1)
  const maxH = Math.max(...boxes.map((b) => b.h))
  const sc = Math.max(1, Math.floor(Math.min((W - 24) / total, (H - 24) / maxH)))
  const cell = Math.max(1, sc - 1)
  let x0 = Math.floor((W - total * sc) / 2)
  const y0 = Math.floor((H - maxH * sc) / 2)
  for (const b of boxes) {
    const yb = y0 + ((maxH - b.h) * sc >> 1)
    for (const [x, y] of LIFE_CELLS[b.k]) ctx.fillRect(x0 + x * sc, yb + (b.h - 1 - y) * sc, cell, cell)
    x0 += (b.w + 3) * sc
  }
}
const buildLifeCards = () => {
  const host = document.getElementById('life-cards')
  if (!host) return
  const per = 1                          // one figure per card
  host.replaceChildren()
  const groups = []
  for (let i = 0; i < LIFE_FIGURES.length; i += per) groups.push(LIFE_FIGURES.slice(i, i + per))
  for (const g of groups) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'life-card'
    const cv = document.createElement('canvas')
    cv.width = 240; cv.height = 120
    drawLifeCard(cv, g)
    const cap = document.createElement('span')
    cap.className = 'life-cap'
    {
      g.forEach((k, i) => {
        const sp = document.createElement('span')
        sp.dataset.i18n = 'life.p.' + k
        sp.textContent = i18n.t('life.p.' + k)
        if (i) cap.append(' · ')
        cap.append(sp)
      })
    }
    b.append(cv, cap)
    b.addEventListener('click', () => {
      lifePattern = g
      for (const c of host.children) c.classList.toggle('is-on', c === b)
    })
    if (g === lifePattern) b.classList.add('is-on')
    host.append(b)
  }
}
{
  const host = document.createElement('div')
  host.id = 'life-cards'
  host.className = 'life-cards'
  document.getElementById('ps-life').prepend(host)
  buildLifeCards()
  lifeCardMq.addEventListener('change', buildLifeCards)
}

{
  const g = document.getElementById('ps-fo')
  const row = document.createElement('label')
  row.className = 'fx-row fx-row-wide'
  const span = document.createElement('span')
  span.dataset.i18n = 'fo.shape'
  const sel = document.createElement('select')
  sel.className = 'select select-sm w-full'
  for (const k of ['heart', 'rose', 'infinity', 'astroid']) {
    const op = document.createElement('option')
    op.value = k
    op.dataset.i18n = 'fo.s.' + k
    op.textContent = i18n.t(op.dataset.i18n)
    sel.append(op)
  }
  sel.addEventListener('change', () => {
    foApplyShape(foSampleShape(FO_SHAPES[sel.value]))
  })
  row.append(span, sel)
  g.prepend(row)
}

// Phone: stats of the current project are mirrored into the shared slot (the source panels stay hidden).
const statSource = [null, null, null, null, null, mzHud, ngHud, null, tbHud, null]   // Rubik moves live on its playground page
let projShownKey = null
let projLastT = 0
const syncProjUI = (now) => {
  if (!projUIReady || titleIdx < 0) return
  if (now - projLastT < 200) return
  projLastT = now
  docsLink.href = DOCS_PAGE[titleIdx] || 'docs.html'
  const src = statSource[titleIdx]
  const html = src ? src.innerHTML : ''
  const key = titleIdx + '|' + html
  if (key === projShownKey) return
  projShownKey = key
  const oldTrack = projStats.querySelector('.proj-track')
  const sl = oldTrack ? oldTrack.scrollLeft : 0          // keep the card the user is on while values update
  projStats.innerHTML = html
  const nt = projStats.querySelector('.proj-track')
  if (nt && sl) nt.scrollLeft = sl
  projStats.className = html ? 'proj-stats-slot' : 'proj-stats-slot is-empty'
}
projUI = { sync: syncProjUI, number: numberAll }
// Stats carousel: dots jump to a card, scrolling moves the dot.
projStats.addEventListener('click', (e) => {
  const d = e.target.closest && e.target.closest('.proj-dots i')
  if (!d) return
  const t = projStats.querySelector('.proj-track')
  if (t) t.scrollTo({ left: [...d.parentNode.children].indexOf(d) * t.clientWidth, behavior: 'smooth' })
})
projStats.addEventListener('scroll', (e) => {
  const t = e.target
  if (!t.classList || !t.classList.contains('proj-track')) return
  const dots = projStats.querySelectorAll('.proj-dots i')
  const c = Math.round(t.scrollLeft / Math.max(1, t.clientWidth))
  dots.forEach((d, i) => d.classList.toggle('on', i === c))
}, true)
projUIReady = true
numberAll()
