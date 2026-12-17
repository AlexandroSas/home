// Interactive Gray-Scott for the project 06 build log. Same equation as the homepage, 2D, with
// sliders for the feed rate F and kill rate k, a reset, and paint on drag.

const cv = document.getElementById('rd-demo')
if (cv) {
  const N = 120
  const DU = 0.16
  const DV = 0.08
  const STEPS = 6
  const ctx = cv.getContext('2d')
  ctx.imageSmoothingEnabled = false
  cv.width = N
  cv.height = N
  cv.style.width = '100%'
  cv.style.height = 'auto'
  cv.style.aspectRatio = '1 / 1'

  let U = new Float32Array(N * N)
  let V = new Float32Array(N * N)
  let U2 = new Float32Array(N * N)
  let V2 = new Float32Array(N * N)
  const img = ctx.createImageData(N, N)

  const sF = document.getElementById('rd-F')
  const sK = document.getElementById('rd-k')
  const ro = document.getElementById('rd-readout')
  const reset = document.getElementById('rd-reset')

  const seed = () => {
    U.fill(1)
    V.fill(0)
    for (let b = 0; b < 10; b++) {
      const cx = (Math.random() * N) | 0
      const cy = (Math.random() * N) | 0
      const r = 2 + ((Math.random() * 4) | 0)
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r) continue
          const i = ((cy + dy + N * 4) % N) * N + ((cx + dx + N * 4) % N)
          U[i] = 0.5
          V[i] = 1
        }
      }
    }
  }
  seed()
  reset?.addEventListener('click', seed)

  // Paint: seed V in a disc under the pointer while the button is held.
  let down = false
  const paintAt = (e) => {
    const r = cv.getBoundingClientRect()
    const gx = Math.floor(((e.clientX - r.left) / r.width) * N)
    const gy = Math.floor(((e.clientY - r.top) / r.height) * N)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy > 4) continue
        const i = ((gy + dy + N * 4) % N) * N + ((gx + dx + N * 4) % N)
        U[i] = 0.5
        V[i] = 1
      }
    }
  }
  cv.addEventListener('pointerdown', (e) => { down = true; paintAt(e) })
  cv.addEventListener('pointermove', (e) => { if (down) paintAt(e) })
  window.addEventListener('pointerup', () => { down = false })

  const step = () => {
    const F = parseFloat(sF.value)
    const K = parseFloat(sK.value)
    for (let y = 0; y < N; y++) {
      const ym = ((y - 1 + N) % N) * N
      const yp = ((y + 1) % N) * N
      const yc = y * N
      for (let x = 0; x < N; x++) {
        const xm = (x - 1 + N) % N
        const xp = (x + 1) % N
        const i = yc + x
        const u = U[i]
        const v = V[i]
        const lu = 0.2 * (U[ym + x] + U[yp + x] + U[yc + xm] + U[yc + xp]) + 0.05 * (U[ym + xm] + U[ym + xp] + U[yp + xm] + U[yp + xp]) - u
        const lv = 0.2 * (V[ym + x] + V[yp + x] + V[yc + xm] + V[yc + xp]) + 0.05 * (V[ym + xm] + V[ym + xp] + V[yp + xm] + V[yp + xp]) - v
        const uvv = u * v * v
        U2[i] = Math.min(1, Math.max(0, u + DU * lu - uvv + F * (1 - u)))
        V2[i] = Math.min(1, Math.max(0, v + DV * lv + uvv - (F + K) * v))
      }
    }
    const tu = U; U = U2; U2 = tu
    const tv = V; V = V2; V2 = tv
  }

  const draw = () => {
    let sum = 0
    for (let i = 0; i < N * N; i++) {
      const v = Math.min(1, V[i] * 2.2) // stretch: V sits mostly below 0.5
      sum += V[i]
      const o = i * 4
      img.data[o] = Math.round(40 + 200 * v)         // red
      img.data[o + 1] = Math.round(20 + 120 * v * v) // green
      img.data[o + 2] = Math.round(80 + 170 * v)     // blue
      img.data[o + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    if (ro) ro.textContent = `F ${parseFloat(sF.value).toFixed(3)}  ·  k ${parseFloat(sK.value).toFixed(3)}  ·  mean V ${(sum / (N * N)).toFixed(3)}`
    return sum / (N * N)
  }

  let frames = 0
  const frame = () => {
    for (let s = 0; s < STEPS; s++) step()
    const mean = draw()
    if (mean < 0.004) seed() // died out: seed again
    frames++
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
