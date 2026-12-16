import './style.css'
import * as THREE from 'three'

// Golden ratio and golden angle (about 137.508 deg, in radians).
const PHI = (1 + Math.sqrt(5)) / 2
const GOLDEN_ANGLE = 2 * Math.PI * (1 - 1 / PHI)

const COUNT = 2584 // Fibonacci number
const RADIUS = 3
const REACH = 1.6    // cursor influence radius, world units
const PUSH = 0.12    // repulsion strength (per frame at 60 fps)
const SPRING = 0.04  // pull back to home position (per frame)
const DAMPING = 0.9  // velocity kept per frame

const canvas = document.querySelector('#scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setClearColor(0x0b0f1a)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
camera.position.z = 9

// Fibonacci sphere: each point sits one golden angle after the previous one.
const home = new Float32Array(COUNT * 3)
const pos = new Float32Array(COUNT * 3)
const vel = new Float32Array(COUNT * 3)
const colors = new Float32Array(COUNT * 3)
const cA = new THREE.Color(0x5e4b71)
const cB = new THREE.Color(0xf5d0a9)
const tmp = new THREE.Color()

for (let i = 0; i < COUNT; i++) {
  const y = 1 - (2 * i + 1) / COUNT
  const r = Math.sqrt(1 - y * y)
  const a = GOLDEN_ANGLE * i
  home[i * 3] = Math.cos(a) * r * RADIUS
  home[i * 3 + 1] = y * RADIUS
  home[i * 3 + 2] = Math.sin(a) * r * RADIUS
  tmp.copy(cA).lerp(cB, i / COUNT)
  colors[i * 3] = tmp.r
  colors[i * 3 + 1] = tmp.g
  colors[i * 3 + 2] = tmp.b
}
pos.set(home)

const geometry = new THREE.BufferGeometry()
const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)
geometry.setAttribute('position', posAttr)
geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

const material = new THREE.PointsMaterial({
  size: 0.07,
  vertexColors: true,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
})
const points = new THREE.Points(geometry, material)
scene.add(points)

// Cursor -> point on the z=0 plane (the field's equator), in points' local space.
const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
const hit = new THREE.Vector3()
const cursor = new THREE.Vector3()
let hasPointer = false

window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1)
  hasPointer = true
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
const tick = () => {
  const dt = Math.min(clock.getDelta(), 0.05)
  const s = dt * 60 // frame-rate independent step
  const t = clock.elapsedTime

  points.rotation.y = t * 0.08
  points.rotation.x = Math.sin(t * 0.05) * 0.2

  if (hasPointer) {
    raycaster.setFromCamera(pointer, camera)
    if (raycaster.ray.intersectPlane(plane, hit)) cursor.copy(hit)
    points.worldToLocal(cursor)
  } else {
    cursor.set(1e6, 1e6, 1e6) // no cursor yet: no push
  }

  const R2 = REACH * REACH
  const damp = Math.pow(DAMPING, s)
  for (let k = 0; k < COUNT * 3; k += 3) {
    let px = pos[k], py = pos[k + 1], pz = pos[k + 2]
    let vx = vel[k], vy = vel[k + 1], vz = vel[k + 2]

    // spring home
    vx += (home[k] - px) * SPRING * s
    vy += (home[k + 1] - py) * SPRING * s
    vz += (home[k + 2] - pz) * SPRING * s

    // cursor repulsion with smooth falloff
    const dx = px - cursor.x
    const dy = py - cursor.y
    const dz = pz - cursor.z
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 < R2) {
      const f = (1 - d2 / R2) ** 2 * PUSH * s
      vx += dx * f
      vy += dy * f
      vz += dz * f
    }

    vx *= damp; vy *= damp; vz *= damp
    pos[k] = px + vx * s
    pos[k + 1] = py + vy * s
    pos[k + 2] = pz + vz * s
    vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz
  }
  posAttr.needsUpdate = true

  renderer.render(scene, camera)
  requestAnimationFrame(tick)
}
tick()
