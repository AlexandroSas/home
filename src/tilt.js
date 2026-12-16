// 3D hover tilt for docs panels. Off by default.
// Enable on request:  tilt.attach()          (or window.tilt.attach() in the console)
// Disable again:      tilt.detach()

const DEFAULT_SELECTOR = '.card, .demo, .tex'
const EASE = 0.12

const attached = new Map() // element -> { cleanup }

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function bind(el, deg) {
  let rect = null
  let hovering = false
  let raf = 0
  const target = { x: 0, y: 0 }
  const cur = { x: 0, y: 0 }

  const step = () => {
    cur.x += (target.x - cur.x) * EASE
    cur.y += (target.y - cur.y) * EASE
    const settled = Math.abs(target.x - cur.x) < 0.01 && Math.abs(target.y - cur.y) < 0.01
    if (settled && !hovering) {
      el.style.transform = ''
      raf = 0
      return
    }
    el.style.transform = `perspective(900px) rotateX(${cur.x.toFixed(3)}deg) rotateY(${cur.y.toFixed(3)}deg)`
    raf = requestAnimationFrame(step)
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(step) }

  // Bounds are read once on enter so the tilt cannot feed back into the maths.
  const onEnter = () => {
    rect = el.getBoundingClientRect()
    hovering = true
    el.classList.add('is-hover')
    kick()
  }
  const onMove = (e) => {
    if (!rect) return
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    target.x = (py - 0.5) * 2 * deg
    target.y = (0.5 - px) * 2 * deg
    el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`)
    el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`)
    kick()
  }
  const onLeave = () => {
    hovering = false
    rect = null
    target.x = 0
    target.y = 0
    el.classList.remove('is-hover')
    kick()
  }

  el.addEventListener('pointerenter', onEnter)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerleave', onLeave)

  return () => {
    el.removeEventListener('pointerenter', onEnter)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerleave', onLeave)
    cancelAnimationFrame(raf)
    el.classList.remove('tilt', 'is-hover')
    el.style.transform = ''
    el.style.removeProperty('--gx')
    el.style.removeProperty('--gy')
  }
}

export const tilt = {
  deg: 4,
  selector: DEFAULT_SELECTOR,

  // Attach to every matching element under root. Safe to call twice.
  attach(root = document, { selector = this.selector, deg = this.deg } = {}) {
    if (reduced()) return 0
    let count = 0
    root.querySelectorAll(selector).forEach((el) => {
      if (attached.has(el)) return
      el.classList.add('tilt')
      attached.set(el, { cleanup: bind(el, deg) })
      count++
    })
    return count
  },

  // Remove tilt from everything it touched.
  detach() {
    for (const [el, state] of attached) state.cleanup()
    attached.clear()
  },

  get active() {
    return attached.size
  },
}
