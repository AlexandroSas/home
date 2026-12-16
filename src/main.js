import './style.css'
import * as THREE from 'three'
import { i18n } from './i18n.js'
import { theme } from './theme.js'

// Golden ratio, golden angle (rad) and golden conjugate.
const PHI = (1 + Math.sqrt(5)) / 2
const GOLDEN_ANGLE = 2 * Math.PI * (1 - 1 / PHI)
const GOLDEN_CONJ = 1 / PHI

const COUNT = 1597                 // Fibonacci number
const RADIUS = 3
const LINKS = [8, 13]              // Fibonacci offsets for neighbour links
const REACH = 1.4                  // cursor influence radius
const PULL = 0.02                  // pull toward cursor
const SWIRL = 0.02                 // vortex around cursor
const SPRING = 0.05                // return to home shape
const DAMPING = 0.85
const RIPPLE_SPEED = 4
const RIPPLE_WIDTH = 0.6
const RIPPLE_KICK = 0.12
const RIPPLE_LIFE = 3.5            // seconds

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

// Home positions: Fibonacci sphere, one golden angle per step.
const home = new Float32Array(COUNT * 3)
const pos = new Float32Array(COUNT * 3)
const vel = new Float32Array(COUNT * 3)
const aColor = new Float32Array(COUNT * 3)
const aSize = new Float32Array(COUNT)
const tmp = new THREE.Color()

for (let i = 0; i < COUNT; i++) {
  const y = 1 - (2 * i + 1) / COUNT
  const r = Math.sqrt(1 - y * y)
  const a = GOLDEN_ANGLE * i
  home[i * 3] = Math.cos(a) * r * RADIUS
  home[i * 3 + 1] = y * RADIUS
  home[i * 3 + 2] = Math.sin(a) * r * RADIUS
  tmp.setHSL(((palette.hueBase + palette.hueSpan * ((i * GOLDEN_CONJ) % 1)) / 360) % 1, palette.sat, 0.62)
  aColor[i * 3] = tmp.r
  aColor[i * 3 + 1] = tmp.g
  aColor[i * 3 + 2] = tmp.b
  aSize[i] = 0.6 + 0.8 * ((i * PHI) % 1)
}
pos.set(home)

// Glowing points: soft radial falloff, additive blending, size by depth.
const pointMat = new THREE.ShaderMaterial({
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
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(vColor * (0.6 + a), a * a);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
})

const pointGeo = new THREE.BufferGeometry()
const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)
pointGeo.setAttribute('position', posAttr)
pointGeo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3))
pointGeo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1))
field.add(new THREE.Points(pointGeo, pointMat))

// Network: each point linked to Fibonacci-offset neighbours.
const linkCount = COUNT * LINKS.length
const linePos = new Float32Array(linkCount * 6)
const lineGeo = new THREE.BufferGeometry()
const linePosAttr = new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage)
lineGeo.setAttribute('position', linePosAttr)
const lineMat = new THREE.LineBasicMaterial({
  color: palette.link,
  transparent: true,
  opacity: 0.07,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
})
field.add(new THREE.LineSegments(lineGeo, lineMat))

// Pointer state. Cursor is projected to the z=0 plane (field equator).
const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
const hit = new THREE.Vector3()
const cursor = new THREE.Vector3(1e6, 1e6, 1e6)
const ripple = new THREE.Vector3()
let hasPointer = false
let rippleT = -1e3

const toPlane = () => {
  raycaster.setFromCamera(pointer, camera)
  return raycaster.ray.intersectPlane(plane, hit)
}

window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  hasPointer = true
})

window.addEventListener('pointerdown', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  if (toPlane()) {
    ripple.copy(hit)
    field.worldToLocal(ripple)
    rippleT = clock.elapsedTime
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
const R2 = REACH * REACH
const tiltTarget = new THREE.Vector2()

const tick = () => {
  const dt = Math.min(clock.getDelta(), 0.05)
  const s = dt * 60 // frame-rate independent step
  const t = clock.elapsedTime
  const damp = Math.pow(DAMPING, s)

  // Slow spin, pointer tilts the whole field.
  tiltTarget.set(-pointer.y * 0.15, pointer.x * 0.15)
  field.rotation.y += (t * 0.05 + tiltTarget.y - field.rotation.y) * 0.05
  field.rotation.x += (tiltTarget.x - field.rotation.x) * 0.05

  if (hasPointer && toPlane()) {
    cursor.copy(hit)
    field.worldToLocal(cursor)
  } else {
    cursor.set(1e6, 1e6, 1e6)
  }

  const rippleR = (t - rippleT) * RIPPLE_SPEED
  const rippleOn = t - rippleT < RIPPLE_LIFE

  for (let k = 0; k < COUNT * 3; k += 3) {
    const i = k / 3
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2]
    let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2]

    // Breathing home shape, offset per point.
    const br = 1 + 0.02 * Math.sin(t * 1.3 + i * 0.07)
    vx += (home[k] * br - px) * SPRING * s
    vy += (home[k + 1] * br - py) * SPRING * s
    vz += (home[k + 2] * br - pz) * SPRING * s

    // Cursor: pull plus vortex swirl.
    const dx = cursor.x - px
    const dy = cursor.y - py
    const dz = cursor.z - pz
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 < R2) {
      const f = (1 - d2 / R2) ** 2
      vx += (dx * PULL - dy * SWIRL) * f * s
      vy += (dy * PULL + dx * SWIRL) * f * s
      vz += dz * PULL * f * s
    }

    // Click ripple: travelling shell pushes points outward.
    if (rippleOn) {
      const rx = px - ripple.x
      const ry = py - ripple.y
      const rz = pz - ripple.z
      const dist = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-6
      const diff = (dist - rippleR) / RIPPLE_WIDTH
      if (Math.abs(diff) < 1) {
        const w = Math.cos(diff * Math.PI * 0.5) * RIPPLE_KICK * s / dist
        vx += rx * w
        vy += ry * w
        vz += rz * w
      }
    }

    vx *= damp; vy *= damp; vz *= damp
    pos[k] = px + vx * s
    pos[k + 1] = py + vy * s
    pos[k + 2] = pz + vz * s
    vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz
  }
  posAttr.needsUpdate = true

  // Rebuild link segments from current positions.
  // No wrap-around: links across the index seam would cut through the sphere.
  let o = 0
  for (let i = 0; i < COUNT; i++) {
    for (const step of LINKS) {
      const j = i + step
      if (j >= COUNT) continue
      const a = i * 3
      const b = j * 3
      linePos[o++] = pos[a]; linePos[o++] = pos[a + 1]; linePos[o++] = pos[a + 2]
      linePos[o++] = pos[b]; linePos[o++] = pos[b + 1]; linePos[o++] = pos[b + 2]
    }
  }
  lineGeo.setDrawRange(0, o / 3)
  linePosAttr.needsUpdate = true

  renderer.render(scene, camera)
  requestAnimationFrame(tick)
}
tick()

// Re-colour the field when the theme changes.
window.addEventListener('themechange', () => {
  readPalette()
  renderer.setClearColor(palette.bg)
  lineMat.color.set(palette.link)
  for (let i = 0; i < COUNT; i++) {
    tmp.setHSL(((palette.hueBase + palette.hueSpan * ((i * GOLDEN_CONJ) % 1)) / 360) % 1, palette.sat, 0.62)
    aColor[i * 3] = tmp.r
    aColor[i * 3 + 1] = tmp.g
    aColor[i * 3 + 2] = tmp.b
  }
  pointGeo.attributes.aColor.needsUpdate = true
})
