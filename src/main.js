import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

// Palette: accent from the old site (#5e4b71) plus neutrals.
const ACCENT = 0x5e4b71
const SKIN = 0xe8c4a0
const DARK = 0x1f2937

const canvas = document.querySelector('#scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setClearColor(0x111827)

const scene = new THREE.Scene()
scene.fog = new THREE.Fog(0x111827, 8, 18)

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
camera.position.set(0, 1.4, 6)

const controls = new OrbitControls(camera, canvas)
controls.target.set(0, 1.1, 0)
controls.enableDamping = true
controls.enablePan = false
controls.minDistance = 3
controls.maxDistance = 9

scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.2))
const key = new THREE.DirectionalLight(0xffffff, 2.2)
key.position.set(3, 5, 4)
scene.add(key)
const rim = new THREE.DirectionalLight(ACCENT, 1.5)
rim.position.set(-4, 3, -3)
scene.add(rim)

// Ground disc
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(4, 64),
  new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 })
)
ground.rotation.x = -Math.PI / 2
scene.add(ground)

// Stylised figure built from primitives. Swap parts for your own models later.
const mat = (color, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness })
const figure = new THREE.Group()
scene.add(figure)

const add = (geo, material, pos, parent = figure) => {
  const m = new THREE.Mesh(geo, material)
  m.position.set(...pos)
  parent.add(m)
  return m
}

const head = add(new THREE.SphereGeometry(0.42, 48, 32), mat(SKIN, 0.5), [0, 2.05, 0])
add(new THREE.SphereGeometry(0.44, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(DARK, 0.8), [0, 2.1, -0.02], head)
add(new THREE.CapsuleGeometry(0.42, 0.9, 12, 24), mat(ACCENT), [0, 1.0, 0])
add(new THREE.CapsuleGeometry(0.13, 0.75, 8, 16), mat(ACCENT), [-0.6, 1.05, 0]).rotation.z = 0.15
add(new THREE.CapsuleGeometry(0.13, 0.75, 8, 16), mat(ACCENT), [0.6, 1.05, 0]).rotation.z = -0.15
add(new THREE.CapsuleGeometry(0.15, 0.85, 8, 16), mat(DARK), [-0.2, -0.05, 0])
add(new THREE.CapsuleGeometry(0.15, 0.85, 8, 16), mat(DARK), [0.2, -0.05, 0])

// Idle motion + pointer-free sizing
const clock = new THREE.Clock()
const resize = () => {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

const tick = () => {
  const t = clock.getElapsedTime()
  figure.position.y = Math.sin(t * 1.4) * 0.04
  head.rotation.y = Math.sin(t * 0.6) * 0.15
  controls.update()
  renderer.render(scene, camera)
  requestAnimationFrame(tick)
}
tick()
