import './style.css'
import * as THREE from 'three'
import GUI from 'lil-gui'

// Debug
const gui = new GUI()
const debugObject = {}

// Objects
debugObject.color = '#5e4b71'

// Canvas
const canvas = document.querySelector('canvas.webgl')

// Scene
const scene = new THREE.Scene()

// Object
const geometry = new THREE.BoxGeometry(1, 1, 1)
const material = new THREE.MeshBasicMaterial({ color: debugObject.color, wireframe: false })
const mesh = new THREE.Mesh(geometry, material)
scene.add(mesh)

// Debug
gui.add(material, 'wireframe').name('Wireframe')
gui.add(mesh, 'visible').name('Visible')
gui.addColor(debugObject, 'color').name('Color').onChange(() => { material.color.set(debugObject.color) })

// Sizes
const sizes = {
  w: window.innerWidth,
  h: window.innerHeight
}

// Camera
const camera = new THREE.PerspectiveCamera(75, sizes.w / sizes.h, 0.1, 100)
camera.position.z = 3
scene.add(camera)

// Renderer
const renderer = new THREE.WebGLRenderer({ 
  canvas: canvas 
})
renderer.setSize(sizes.w, sizes.h)
renderer.render(scene, camera)

// Clock
const clock = new THREE.Clock()

// Animations
const tick = () => {

  const elapsedTime = clock.getElapsedTime()

  // Update objects
  mesh.position.x = Math.cos(elapsedTime)
  mesh.position.z = Math.sin(elapsedTime)
  mesh.rotation.y = elapsedTime * 0.5

  // Render
  renderer.render(scene, camera)
  window.requestAnimationFrame(tick)
}
tick()