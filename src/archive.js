// Archive: the L-system plant, moved off the homepage. Same rule and turtle as project 09.
import './style.css'
import * as THREE from 'three'
import { i18n } from './i18n.js'

const host = document.getElementById('arc-plant')
if (host) {
  const LS_RULE = 'F[+F]F[-F]F'
  const LS_ITER = 3                    // 5^3 = 125 segments; the main axis is 27 steps tall
  const LS_MAX = 125
  const LS_GROW = 14                   // seconds to grow
  const LS_HOLD = 5                    // seconds held before the next plant
  const LS_BASE = -3.6                 // ground level
  const lsString = (n) => {
    let s = 'F'
    for (let k = 0; k < n; k++) s = s.replace(/F/g, LS_RULE)
    return s
  }

  // Turtle: F draws forward, + and - turn, [ pushes the state, ] pops it. Each push shrinks the step.
  const lsBuild = () => {
    const ang = (22 + Math.random() * 8) * Math.PI / 180
    let x = 0, y = LS_BASE, a = Math.PI / 2, len = 0.2, depth = 0
    const st = []
    const raw = []
    for (const ch of lsString(LS_ITER)) {
      if (ch === 'F') {
        const nx = x + Math.cos(a) * len
        const ny = y + Math.sin(a) * len
        raw.push([x, y, nx, ny, depth])
        x = nx
        y = ny
      } else if (ch === '+') a += ang
      else if (ch === '-') a -= ang
      else if (ch === '[') { st.push([x, y, a, len, depth]); depth++; len *= 0.8 }
      else if (ch === ']') { [x, y, a, len, depth] = st.pop() }
    }
    raw.sort((p, q) => p[4] - q[4])    // trunk first, then branches by depth
    return raw
  }

  // Scene: same camera as the homepage so the plant keeps its scale.
  const width = host.clientWidth || 800
  const height = 560
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(width, height)
  host.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100)
  camera.position.z = 9

  const lsPos = new Float32Array(LS_MAX * 6)
  const lsCol = new Float32Array(LS_MAX * 6)
  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lsPos, 3).setUsage(THREE.DynamicDrawUsage))
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lsCol, 3).setUsage(THREE.DynamicDrawUsage))
  scene.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })))

  const leafPos = new Float32Array(LS_MAX * 3)
  const leafGeo = new THREE.BufferGeometry()
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPos, 3).setUsage(THREE.DynamicDrawUsage))
  const leafMat = new THREE.PointsMaterial({ color: new THREE.Color().setHSL(0.3, 0.6, 0.68), size: 0.14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  scene.add(new THREE.Points(leafGeo, leafMat))

  const hud = document.getElementById('arc-hud')
  let segs = []
  let leafSeg = []
  let t = 0
  const plant = () => {
    segs = lsBuild()
    leafSeg = []
    for (let k = 0; k < segs.length; k++) if (segs[k][4] >= 3) leafSeg.push(k)
  }
  plant()

  const sway = (y, time) => Math.sin(time * 0.9 + y * 0.6) * 0.06 * (y - LS_BASE)
  const colour = new THREE.Color()

  const update = (dt, time) => {
    t += dt
    if (t > LS_GROW + LS_HOLD) { plant(); t = 0 }
    const g = Math.min(1, t / LS_GROW)
    const ge = g * g * (3 - 2 * g)
    const vis = Math.floor(ge * segs.length)
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]
      const v = i * 6
      const sw0 = sway(s[1], time)
      const sw1 = sway(s[3], time)
      lsPos[v] = s[0] + sw0; lsPos[v + 1] = s[1]; lsPos[v + 2] = 0
      lsPos[v + 3] = s[2] + sw1; lsPos[v + 4] = s[3]; lsPos[v + 5] = 0
      colour.setHSL(0.22 + 0.05 * s[4], 0.6, 0.62)
      const k = i < vis ? 1 : 0
      lsCol[v] = lsCol[v + 3] = colour.r * k
      lsCol[v + 1] = lsCol[v + 4] = colour.g * k
      lsCol[v + 2] = lsCol[v + 5] = colour.b * k
    }
    lineGeo.setDrawRange(0, vis * 2)
    lineGeo.attributes.position.needsUpdate = true
    lineGeo.attributes.color.needsUpdate = true

    let shown = 0
    for (let j = 0; j < leafSeg.length; j++) {
      const k = leafSeg[j]
      if (k >= vis) break
      const s = segs[k]
      leafPos[shown * 3] = s[2] + sway(s[3], time)
      leafPos[shown * 3 + 1] = s[3]
      leafPos[shown * 3 + 2] = 0.02
      shown++
    }
    leafGeo.setDrawRange(0, shown)
    leafGeo.attributes.position.needsUpdate = true
    if (hud) hud.textContent = 'segments ' + vis + '/' + segs.length + ' · leaves ' + shown + ' · ' + (t > LS_GROW ? 'holding' : 'growing')
  }

  let last = performance.now()
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    update(dt, now / 1000)
    renderer.render(scene, camera)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
