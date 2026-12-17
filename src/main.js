import './style.css'
import * as THREE from 'three'
import { i18n } from './i18n.js'
import './theme.js'
import { enhanceSelects } from './dropdown.js'

// Golden ratio, golden angle (rad) and golden conjugate.
const PHI = (1 + Math.sqrt(5)) / 2
const GOLDEN_ANGLE = 2 * Math.PI * (1 - 1 / PHI)
const GOLDEN_CONJ = 1 / PHI

const RADIUS = 3
const LINKS = [8, 13]              // Fibonacci offsets for neighbour links
const RIPPLE_WIDTH = 0.6

// User-tunable effects. Every value is read live by the animation loop.
const DEFAULTS = {
  shape: 'sphere',                 // sphere | spiral | random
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

// Field state. Rebuilt when count changes; home shape can change any time.
let COUNT = 0
let home = new Float32Array(0)
let pos = new Float32Array(0)
let rend = new Float32Array(0)   // rendered positions: physics state plus ripple height
let nrm = new Float32Array(0)    // displacement direction per point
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

const colourOf = (i) => {
  tmp.setHSL(((palette.hueBase + palette.hueSpan * ((i * GOLDEN_CONJ) % 1)) / 360) % 1, palette.sat, 0.62)
  aColor[i * 3] = tmp.r
  aColor[i * 3 + 1] = tmp.g
  aColor[i * 3 + 2] = tmp.b
}

// Target positions for the current shape.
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
    home[i * 3] = x
    home[i * 3 + 1] = y
    home[i * 3 + 2] = z
    // Ripple displacement direction: out of the sheet for the flat spiral, radial for the sphere and random shapes.
    if (fx.shape === 'spiral') {
      nrm[i * 3] = 0
      nrm[i * 3 + 1] = 0
      nrm[i * 3 + 2] = 1
    } else {
      const len = Math.hypot(x, y, z) || 1
      nrm[i * 3] = x / len
      nrm[i * 3 + 1] = y / len
      nrm[i * 3 + 2] = z / len
    }
  }
}

const buildGeometry = () => {
  COUNT = fx.count
  home = new Float32Array(COUNT * 3)
  pos = new Float32Array(COUNT * 3)
  vel = new Float32Array(COUNT * 3)
  aColor = new Float32Array(COUNT * 3)
  aSize = new Float32Array(COUNT)
  randDirs = new Float32Array(COUNT * 3)
  nrm = new Float32Array(COUNT * 3)
  rend = new Float32Array(COUNT * 3)
  for (let i = 0; i < COUNT; i++) {
    const u = Math.random() * 2 - 1
    const th = Math.random() * Math.PI * 2
    const r = Math.sqrt(1 - u * u)
    randDirs[i * 3] = Math.cos(th) * r
    randDirs[i * 3 + 1] = u
    randDirs[i * 3 + 2] = Math.sin(th) * r
    aSize[i] = 0.6 + 0.8 * ((i * PHI) % 1)
    colourOf(i)
  }
  fillHome()
  pos.set(home)
  rend.set(pos)

  if (points) field.remove(points)
  if (lines) field.remove(lines)
  pointGeo = new THREE.BufferGeometry()
  pointGeo.setAttribute('position', new THREE.BufferAttribute(rend, 3).setUsage(THREE.DynamicDrawUsage))
  pointGeo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3))
  pointGeo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1))
  points = new THREE.Points(pointGeo, pointMat)
  field.add(points)

  linePos = new Float32Array(COUNT * LINKS.length * 6)
  lineGeo = new THREE.BufferGeometry()
  linePosAttr = new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage)
  lineGeo.setAttribute('position', linePosAttr)
  lines = new THREE.LineSegments(lineGeo, lineMat)
  field.add(lines)
}
buildGeometry()

// Pointer state. Cursor is projected to the z=0 plane (field equator).
const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
const hit = new THREE.Vector3()
const cursor = new THREE.Vector3(1e6, 1e6, 1e6)
const ripples = [] // {x, y, z, t}: one shell per click, all live at once
let hasPointer = false

const toPlane = () => {
  raycaster.setFromCamera(pointer, camera)
  return raycaster.ray.intersectPlane(plane, hit)
}

window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  hasPointer = true
})

window.addEventListener('pointerdown', (e) => {
  if (e.target.closest && e.target.closest('#fx')) return // panel clicks do not ripple
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  if (toPlane()) {
    const p = field.worldToLocal(hit.clone())
    // Reach: farthest visible point from the click. Ring dies once its front passes it.
    const halfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const halfW = halfH * camera.aspect
    const reach = Math.hypot(halfW, halfH) + Math.hypot(p.x, p.y)
    ripples.push({ x: p.x, y: p.y, z: p.z, t: clock.elapsedTime, reach })
    if (ripples.length > 10) ripples.shift()
  }
})

const resize = () => {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

const clock = new THREE.Clock()
const tiltTarget = new THREE.Vector2()

const tick = () => {
  const dt = Math.min(clock.getDelta(), 0.05)
  const s = dt * 60 // frame-rate independent step
  const t = clock.elapsedTime
  const damp = Math.pow(fx.damping, s)
  const R2 = fx.reach * fx.reach

  // Spin, pointer tilts the whole field.
  tiltTarget.set(-pointer.y * 0.15, pointer.x * 0.15)
  field.rotation.y += (t * fx.spin + tiltTarget.y - field.rotation.y) * 0.05
  field.rotation.x += (tiltTarget.x - field.rotation.x) * 0.05

  if (hasPointer && toPlane()) {
    cursor.copy(hit)
    field.worldToLocal(cursor)
  } else {
    cursor.set(1e6, 1e6, 1e6)
  }

  for (let r = ripples.length - 1; r >= 0; r--) {
    if ((t - ripples[r].t) * fx.rippleSpeed > ripples[r].reach) ripples.splice(r, 1)
  }

  for (let k = 0; k < COUNT * 3; k += 3) {
    const i = k / 3
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2]
    let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2]

    // Breathing home shape, offset per point.
    const br = 1 + fx.breath * Math.sin(t * 1.3 + i * 0.07)
    vx += (home[k] * br - px) * fx.spring * s
    vy += (home[k + 1] * br - py) * fx.spring * s
    vz += (home[k + 2] * br - pz) * fx.spring * s

    // Cursor: pull plus vortex swirl.
    const dx = cursor.x - px
    const dy = cursor.y - py
    const dz = cursor.z - pz
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 < R2) {
      const f = (1 - d2 / R2) ** 2
      vx += (dx * fx.pull - dy * fx.swirl) * f * s
      vy += (dy * fx.pull + dx * fx.swirl) * f * s
      vz += dz * fx.pull * f * s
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

  lineMat.opacity = fx.linkOpacity
  lines.visible = fx.links
  if (fx.links) {
    // Rebuild link segments. No wrap-around: links across the index seam would cut through the shape.
    let o = 0
    for (let i = 0; i < COUNT; i++) {
      for (const step of LINKS) {
        const j = i + step
        if (j >= COUNT) continue
        const a = i * 3
        const b = j * 3
        linePos[o++] = rend[a]; linePos[o++] = rend[a + 1]; linePos[o++] = rend[a + 2]
        linePos[o++] = rend[b]; linePos[o++] = rend[b + 1]; linePos[o++] = rend[b + 2]
      }
    }
    lineGeo.setDrawRange(0, o / 3)
    linePosAttr.needsUpdate = true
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
  for (let i = 0; i < COUNT; i++) colourOf(i)
  pointGeo.attributes.aColor.needsUpdate = true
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
fxToggle.addEventListener('click', () => {
  panel.hidden = !panel.hidden
  fxToggle.setAttribute('aria-expanded', String(!panel.hidden))
})

enhanceSelects(panel)
i18n.apply()
