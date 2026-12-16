import './dropdown.js'
// Site theme: switches CSS variables on <html data-theme="...">.
// Choice saved in localStorage. Dispatches 'themechange' so canvases can re-colour.

const KEY = 'site-theme'
const NAMES = ['violet', 'slate']
const root = document.documentElement

const saved = localStorage.getItem(KEY)
if (NAMES.includes(saved)) root.dataset.theme = saved

export const theme = {
  names: NAMES,
  get name() {
    return root.dataset.theme || 'violet'
  },
  set(name) {
    if (!NAMES.includes(name)) return
    root.dataset.theme = name
    localStorage.setItem(KEY, name)
    document.querySelectorAll('#theme-select').forEach((s) => { s.value = name })
    window.dispatchEvent(new Event('themechange'))
  },
}

document.querySelectorAll('#theme-select').forEach((s) => {
  s.value = theme.name
  s.addEventListener('change', (e) => theme.set(e.target.value))
})

// Tell listeners (dropdown labels, canvases) the saved theme is in place.
window.dispatchEvent(new Event('themechange'))
