// Site appearance: colour theme and colour-vision mode.
// Sets <html data-theme="..."> and <html data-cvd="...">. Saved in localStorage.
// Dispatches 'themechange' on any change so canvases and dropdown labels refresh.
import './dropdown.js'

const root = document.documentElement

const SETTINGS = {
  theme: { attr: 'theme', key: 'site-theme', list: ['violet', 'ocean', 'forest', 'contrast', 'crimson', 'indigo'], def: 'violet' },
  cvd: { attr: 'cvd', key: 'site-cvd', list: ['none', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'], def: 'none' },
}

// Restore saved choices before first paint.
for (const [name, s] of Object.entries(SETTINGS)) {
  const saved = localStorage.getItem(s.key)
  root.dataset[s.attr] = s.list.includes(saved) ? saved : s.def
  void name
}

export const settings = {
  get(name) {
    return root.dataset[SETTINGS[name].attr] || SETTINGS[name].def
  },
  set(name, value) {
    const s = SETTINGS[name]
    if (!s || !s.list.includes(value)) return
    root.dataset[s.attr] = value
    localStorage.setItem(s.key, value)
    document.querySelectorAll(`select[data-setting="${name}"]`).forEach((sel) => { sel.value = value })
    window.dispatchEvent(new Event('themechange'))
  },
  list(name) {
    return SETTINGS[name].list
  },
}
export const theme = settings

document.querySelectorAll('select[data-setting]').forEach((sel) => {
  const name = sel.dataset.setting
  sel.value = settings.get(name)
  sel.addEventListener('change', (e) => settings.set(name, e.target.value))
})

// Tell listeners (dropdown labels, canvases) the saved settings are in place.
window.dispatchEvent(new Event('themechange'))
