// Custom dropdown that replaces native <select class="select"> elements.
// The native select stays in the DOM (hidden) and keeps the value and 'change' event,
// so existing listeners (theme, language) keep working.

const CHEVRON =
  '<svg class="dd-chev" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

function enhance(native) {
  native.classList.add('dd-native')

  const wrap = document.createElement('div')
  wrap.className = 'dd'
  if (native.classList.contains('select-sm')) wrap.classList.add('dd-sm')
  if (native.classList.contains('w-full')) wrap.classList.add('dd-full')
  if (native.classList.contains('pointer-events-auto')) wrap.classList.add('pointer-events-auto')

  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'dd-btn'
  btn.setAttribute('aria-haspopup', 'listbox')
  btn.setAttribute('aria-expanded', 'false')
  const label = document.createElement('span')
  label.className = 'dd-label'
  btn.append(label)
  btn.insertAdjacentHTML('beforeend', CHEVRON)

  const menu = document.createElement('ul')
  menu.className = 'dd-menu'
  menu.setAttribute('role', 'listbox')

  native.before(wrap)
  wrap.append(btn, menu, native)

  let active = -1
  const isOpen = () => wrap.classList.contains('dd-open')

  const highlight = () => {
    ;[...menu.children].forEach((li, i) => li.classList.toggle('is-active', i === active))
  }

  // Rebuild label and list from the native options (so translated text stays current).
  const sync = () => {
    const current = native.options[native.selectedIndex]
    label.textContent = current ? current.textContent : ''
    menu.textContent = ''
    ;[...native.options].forEach((op, i) => {
      const li = document.createElement('li')
      li.className = 'dd-opt'
      li.setAttribute('role', 'option')
      li.dataset.index = String(i)
      li.setAttribute('aria-selected', String(op.selected))
      li.textContent = op.textContent
      menu.append(li)
    })
  }

  const open = (on) => {
    wrap.classList.toggle('dd-open', on)
    btn.setAttribute('aria-expanded', String(on))
    if (on) {
      sync()
      active = native.selectedIndex
      highlight()
    }
  }

  const choose = (i) => {
    open(false)
    if (native.selectedIndex === i) return
    native.selectedIndex = i
    native.dispatchEvent(new Event('change', { bubbles: true }))
    sync()
  }

  btn.addEventListener('click', () => open(!isOpen()))

  menu.addEventListener('click', (e) => {
    const li = e.target.closest('.dd-opt')
    if (li) choose(Number(li.dataset.index))
  })

  menu.addEventListener('pointermove', (e) => {
    const li = e.target.closest('.dd-opt')
    if (!li) return
    active = Number(li.dataset.index)
    highlight()
  })

  btn.addEventListener('keydown', (e) => {
    const count = native.options.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!isOpen()) return open(true)
      const step = e.key === 'ArrowDown' ? 1 : -1
      active = (active + step + count) % count
      highlight()
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (isOpen() && active >= 0) choose(active)
      else open(!isOpen())
    } else if (e.key === 'Escape') {
      open(false)
    }
  })

  document.addEventListener('pointerdown', (e) => {
    if (isOpen() && !wrap.contains(e.target)) open(false)
  })

  native.addEventListener('change', sync)
  window.addEventListener('langchange', sync)
  window.addEventListener('themechange', sync)
  sync()
}

export function enhanceSelects(root = document) {
  root.querySelectorAll('select.select:not(.dd-native)').forEach(enhance)
}

enhanceSelects()
