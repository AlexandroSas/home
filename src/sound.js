// Sound: a generated soundtrack and short effects, all made with Web Audio. No audio files.
// The music follows the screen: each project has its own key, tempo and timbre, and the
// visual energy (spin, flock speed, Rubik turns...) drives density and brightness.
// Audio starts on the first interaction (browsers block sound before a gesture).
import { i18n } from './i18n.js'

const KEY = 'coolstuff.sound'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
const st = { master: 0.7, music: 0.45, sfx: 0.6, seen: false, ...load() }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)) } catch { /* private mode: keep in memory */ } }

let ctx = null, master, musicBus, musicIn, sfxBus, verb
let unlocked = false, timer = 0, nextBar = 0, bar = 0
let ducked = false                      // music drops under the effects (maze solve)
const copies = []                       // every mounted slider set (banner, drawer), kept in sync

// One mood per project, in project order. root is a MIDI note; chords are semitones above root.
const MOODS = [
  { root: 50, bpm: 60, scale: [0, 2, 4, 6, 7, 9, 11], chords: [[0, 4, 7, 11], [2, 6, 9, 13], [7, 11, 14, 18], [0, 4, 7, 11]], cut: 1100, padVol: 0.05, arp: 0.35, bell: false, drum: false },        // sphere: lydian, airy
  { root: 45, bpm: 56, scale: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 7, 12], [-2, 5, 10], [-5, 2, 7], [0, 7, 12]], cut: 700, padVol: 0.06, arp: 0.15, bell: false, drum: false },            // torus: dorian drone
  { root: 57, bpm: 88, scale: [0, 3, 5, 7, 10], chords: [[0, 7, 12], [0, 7, 12], [-5, 2, 7], [-5, 2, 7]], cut: 900, padVol: 0.04, arp: 0.1, bell: true, drum: false },                   // life: sparse, plucks on generations
  { root: 52, bpm: 80, scale: [0, 1, 3, 5, 7, 8, 10], chords: [[0, 7, 12, 15], [-4, 3, 8, 11], [-8, -1, 4, 7], [-5, 2, 7, 10]], cut: 1400, padVol: 0.04, arp: 0.6, bell: false, drum: false }, // flock: phrygian shimmer
  { root: 41, bpm: 50, scale: [0, 2, 3, 5, 7, 8, 10], chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 1, 5, 8], [-5, -2, 2, 5]], cut: 500, padVol: 0.07, arp: 0.1, bell: false, drum: false }, // reaction: dark, low
  { root: 48, bpm: 104, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7, 12], [5, 9, 12, 16], [7, 11, 14, 19], [0, 4, 7, 12]], cut: 1600, padVol: 0.04, arp: 0.7, bell: false, drum: true },  // maze: busy plucks
  { root: 55, bpm: 72, scale: [0, 2, 4, 5, 7, 9, 11], chords: [[0, 4, 7, 11], [5, 9, 12, 16], [2, 6, 9, 12], [7, 11, 14, 18]], cut: 1200, padVol: 0.04, arp: 0.4, bell: false, drum: false }, // nonogram: clean, major
  { root: 49, bpm: 66, scale: [0, 2, 4, 6, 7, 9, 11], chords: [[0, 4, 7, 11], [2, 6, 9, 13], [7, 11, 14, 18], [0, 4, 7, 11]], cut: 1000, padVol: 0.04, arp: 0.5, bell: true, drum: false },   // fourier: bells
  { root: 50, bpm: 90, scale: [0, 2, 4, 6, 8, 10], chords: [[0, 4, 8], [2, 6, 10], [4, 8, 12], [0, 4, 8]], cut: 1300, padVol: 0.04, arp: 0.5, bell: true, drum: false },           // three-body: whole tone, unstable
  { root: 52, bpm: 100, scale: [0, 3, 5, 7, 10], chords: [[0, 7, 12], [0, 7, 12], [-5, 2, 7], [-2, 5, 10]], cut: 1500, padVol: 0.04, arp: 0.5, bell: false, drum: true },   // rubik: tight, percussive
]
let mood = MOODS[0], pendingMood = null, energy = 0.3

const mf = (midi) => 440 * Math.pow(2, (midi - 69) / 12)

const impulse = (secs) => {
  const n = Math.floor(ctx.sampleRate * secs)
  const buf = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3)
  }
  return buf
}

const pad = (f, t, dur, vol, cut) => {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + 1.2)
  g.gain.setValueAtTime(vol, t + dur - 1.5)
  g.gain.linearRampToValueAtTime(0, t + dur)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.4
  lp.connect(g); g.connect(musicIn)
  for (const det of [-6, 6]) {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det
    o.connect(lp); o.start(t); o.stop(t + dur + 0.1)
  }
}

const bass = (f, t, dur) => {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(0.16, t + 0.3)
  g.gain.linearRampToValueAtTime(0, t + dur)
  const o = ctx.createOscillator()
  o.type = 'sine'; o.frequency.value = f
  o.connect(g); g.connect(musicIn)
  o.start(t); o.stop(t + dur + 0.05)
}

const pluckAt = (f, t, bell, vol) => {
  const g = ctx.createGain()
  const dec = bell ? 2.2 : 1.1
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.03)
  g.gain.exponentialRampToValueAtTime(0.0008, t + dec)
  const o = ctx.createOscillator()
  o.type = bell ? 'sine' : 'triangle'; o.frequency.value = f
  o.connect(g); g.connect(musicIn)
  o.start(t); o.stop(t + dec + 0.1)
}

// Random scale note in the mid register of the current mood.
const scaleNote = () => {
  const s = mood.scale[Math.floor(Math.random() * mood.scale.length)]
  return mf(mood.root + 12 + s + (Math.random() < 0.4 ? 12 : 0))
}

const schedule = () => {
  while (nextBar < ctx.currentTime + 0.3) {
    const M = mood
    const beat = 60 / M.bpm
    const len = beat * 4
    const ch = M.chords[bar % M.chords.length]
    const padVol = M.padVol * (0.7 + 0.6 * energy)
    const cut = M.cut * (0.6 + energy)
    ch.forEach((s) => pad(mf(M.root + s), nextBar, len, padVol, cut))
    bass(mf(M.root + ch[0] - 12), nextBar, beat * 2)
    bass(mf(M.root + ch[0] - 12), nextBar + beat * 2, beat * 2)
    const chance = Math.min(0.95, M.arp * (0.5 + energy))
    for (let b = 0; b < 4; b++) {
      if (Math.random() < chance) pluckAt(scaleNote(), nextBar + b * beat + Math.random() * 0.04, M.bell, 0.05)
      if (M.drum) tone(3200, 0.02, 'square', 0.012, 0, b * beat)
    }
    nextBar += len
    bar++
    if (pendingMood !== null) { mood = MOODS[pendingMood]; pendingMood = null; bar = 0 }   // change key on a bar line
  }
}

// Gains: sliders are 0..1; each bus gets its own base level so the mix sits right at the top.
const setGains = () => {
  if (!ctx) return
  const now = ctx.currentTime
  master.gain.setTargetAtTime(st.master, now, 0.02)
  musicBus.gain.setTargetAtTime(st.music * 0.5 * (ducked ? 0.25 : 1), now, 0.3)
  sfxBus.gain.setTargetAtTime(st.sfx * 0.8, now, 0.02)
}

const build = () => {
  ctx = new (window.AudioContext || window.webkitAudioContext)()
  master = ctx.createGain(); master.connect(ctx.destination)
  musicBus = ctx.createGain(); musicBus.connect(master)
  sfxBus = ctx.createGain(); sfxBus.connect(master)
  musicIn = ctx.createGain(); musicIn.connect(musicBus)
  verb = ctx.createConvolver(); verb.buffer = impulse(3)
  const wet = ctx.createGain(); wet.gain.value = 0.6
  musicIn.connect(verb); verb.connect(wet); wet.connect(musicBus)
  setGains()
}

// Short effects. Only plays once the context exists (after the first interaction).
const tone = (f, dur, type, vol, slide = 0, delay = 0) => {
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + dur)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  o.connect(g); g.connect(sfxBus)
  o.start(t); o.stop(t + dur + 0.02)
}
const last = {}
const throttle = (name, gap) => {
  const now = performance.now()
  if (now - (last[name] || 0) < gap) return false
  last[name] = now
  return true
}
// Shared white-noise buffer for the noise-based effects.
let noiseBuf = null
const noiseSrc = (t, dur) => {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const s = ctx.createBufferSource()
  s.buffer = noiseBuf
  s.start(t, Math.random() * 0.2, dur)
  return s
}
// Frequency of scale degree deg in the current key, oct octaves up.
const keyF = (deg, oct = 0) => {
  const n = mood.scale.length
  return mf(mood.root + 12 + 12 * (Math.floor(deg / n) + oct) + mood.scale[deg % n])
}
// Project swap: a band-pass sweep that lands on the key's tonic, with a short run of key notes riding it.
const swish = () => {
  const t = ctx.currentTime, dur = 0.5
  const src = noiseSrc(t, dur)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'; bp.Q.value = 3
  const tonic = mf(mood.root + 24)
  bp.frequency.setValueAtTime(400, t)
  bp.frequency.exponentialRampToValueAtTime(tonic, t + dur * 0.6)
  bp.frequency.exponentialRampToValueAtTime(tonic * 0.9, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.22, t + 0.15)
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  src.connect(bp); bp.connect(g); g.connect(sfxBus)
  // Key notes riding the sweep, landing on the tonic.
  ;[2, 4, 7].forEach((deg, i) => tone(keyF(deg), 0.25, 'sine', 0.05, 0, 0.05 + i * 0.1))
  tone(tonic, 0.45, 'sine', 0.06, 0, 0.35)
}
// Flock click: a soft drop like a bird lifting, with a key bell on top. Pleasant, not a crack.
const shot = () => {
  const t = ctx.currentTime
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.type = 'sine'
  o.frequency.setValueAtTime(720, t)
  o.frequency.exponentialRampToValueAtTime(300, t + 0.14)
  g.gain.setValueAtTime(0.22, t)
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16)
  o.connect(g); g.connect(sfxBus)
  o.start(t); o.stop(t + 0.2)
  tone(keyF(4), 0.7, 'sine', 0.09, 0, 0.03)
  tone(keyF(0, 1), 0.5, 'sine', 0.05, 0, 0.05)
}
// Each Rubik face has its own pitch, so a turn sounds like the face it moves.
const FACE_SEMI = { U: 0, D: -7, L: -3, R: 2, F: 4, B: -5 }
const climb = (r) => {
  const n = mood.scale.length
  const idx = Math.min(2 * n - 1, Math.floor(r * 2 * n))
  tone(mf(mood.root + 24 + 12 * Math.floor(idx / n) + mood.scale[idx % n]), 0.09, 'triangle', 0.09)
}
const SFX = {
  click: () => tone(1400, 0.03, 'square', 0.03),
  tile: () => tone(1800, 0.04, 'triangle', 0.05),
  scramble: () => {
    const t = ctx.currentTime, src = noiseSrc(t, 0.3)
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.3)
    src.connect(bp); bp.connect(g); g.connect(sfxBus)
  },
  solve: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.12, 'triangle', 0.09, 0, i * 0.07)),
  card: () => tone(660, 0.12, 'triangle', 0.08),
  drawer: () => {
    const t = ctx.currentTime, src = noiseSrc(t, 0.22)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(200, t + 0.2)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22)
    src.connect(lp); lp.connect(g); g.connect(sfxBus)
  },
  panel: () => { tone(900, 0.06, 'sine', 0.07); tone(1350, 0.08, 'sine', 0.05, 0, 0.04) },
  page: () => tone(1200, 0.025, 'sine', 0.04),
  select: () => tone(keyF(2), 0.05, 'triangle', 0.04),
  swish,
  shot,
  turn: (face) => tone(220 * Math.pow(2, (FACE_SEMI[face] || 0) / 12), 0.12, 'sine', 0.22, 1.4),
  stamp: () => { tone(520, 0.09, 'sine', 0.2); tone(780, 0.12, 'sine', 0.14, 1, 0.07) },
  // Life generation: a pluck from the current key, so the creatures are heard as they move.
  life: () => { if (throttle('life', 120)) pluckAt(scaleNote(), ctx.currentTime, true, 0.07) },
  paint: () => { if (throttle('paint', 90)) pluckAt(scaleNote(), ctx.currentTime, false, 0.05) },
  drawerOpen: () => { tone(keyF(0), 0.2, 'triangle', 0.06, 1.6); tone(keyF(2), 0.25, 'triangle', 0.05, 1.5, 0.05) },   // rising: menu opens
  close: () => tone(keyF(4), 0.18, 'triangle', 0.06, 0.6),                                                              // falling: something closes
  lang: () => { tone(keyF(0), 0.12, 'sine', 0.06); tone(keyF(3), 0.14, 'sine', 0.06, 0, 0.07) },                       // two notes up: language change
  info: () => { tone(keyF(0), 0.8, 'sine', 0.07); tone(keyF(4), 0.8, 'sine', 0.04, 0, 0.01) },                          // soft bell: about
  pause: () => { tone(keyF(4), 0.12, 'sine', 0.07); tone(keyF(2), 0.16, 'sine', 0.06, 0, 0.08) },                       // two notes down: pause
  newEp: () => [0, 2, 4, 5].forEach((d, i) => tone(keyF(d), 0.16, 'triangle', 0.07, 0, i * 0.06)),                      // arpeggio: new episode
  toggle: () => tone(880, 0.05, 'sine', 0.05),                                                                         // soft blip: switch
  panelOpen: () => { tone(keyF(0), 0.06, 'sine', 0.05); tone(keyF(2), 0.08, 'sine', 0.05, 0, 0.04) },                  // small rise: panel opens
  // Maze solve and nonogram solve: each step climbs the current key, two octaves over the whole run.
  mzstep: (r) => climb(r),
  ngstep: (r) => { if (throttle('ngstep', 45)) climb(r) },
}
export const sfx = (name, arg) => {
  if (ctx && ctx.state === 'running' && SFX[name]) SFX[name](arg)
}
// Which sound a click makes, from what the button does.
const clickKind = (el) => {
  if (el.closest('[data-kb-face]')) return null                 // the turn sound comes from the move itself
  if (el.closest('#dots button, .menu-projects button')) return null   // project change plays the swish
  if (el.closest('.dd-opt')) return null                        // dropdown choice: the select change plays
  if (el.closest('[data-kb-view]')) return 'tile'
  if (el.closest('#kb-scramble')) return 'scramble'
  if (el.closest('#kb-solve')) return 'solve'
  if (el.closest('.life-card')) return 'card'
  if (el.closest('#menu-toggle')) return 'drawerOpen'
  if (el.closest('#menu-close, #menu-backdrop, #fx-close, #win-close, .sound-close')) return 'close'
  if (el.closest('#lang-toggle')) return 'lang'
  if (el.closest('#info-toggle')) return 'info'
  if (el.closest('#fx-toggle, #proj-play, #cells-toggle')) return 'panelOpen'
  if (el.closest('.fx-arrow, .fx-dots button')) return 'page'
  if (el.closest('#tb-pause')) return 'pause'
  if (el.closest('#tb-new')) return 'newEp'
  return 'toggle'
}

// Called when the project changes: the new key starts on the next bar.
export const soundMood = (idx) => {
  if (idx < 0 || idx >= MOODS.length) return
  if (!ctx) { mood = MOODS[idx]; return }
  pendingMood = idx
}
// Music ducks under the effects; setGains applies it.
export const soundDuck = (on) => { ducked = on; setGains() }
// Called a few times a second with the visual energy, 0..1.
export const soundFrame = (e) => { energy += (Math.max(0, Math.min(1, e)) - energy) * 0.3 }

// Volume controls: one builder, mounted in the banner and in the drawer panel.
const ROWS = [['master', 'sound.master'], ['music', 'sound.music'], ['sfx', 'sound.sfx']]
const syncAll = () => {
  for (const root of copies) {
    for (const [k] of ROWS) {
      const input = root.querySelector(`input[name="${k}"]`)
      const out = root.querySelector(`output[data-k="${k}"]`)
      if (input) input.value = st[k]
      if (out) out.textContent = Math.round(st[k] * 100) + '%'
    }
  }
}
const mount = (root) => {
  for (const [k, key] of ROWS) {
    const row = document.createElement('label')
    row.className = 'sound-row'
    const name = document.createElement('span')
    name.dataset.i18n = key
    const out = document.createElement('output')
    out.dataset.k = k
    const input = document.createElement('input')
    input.type = 'range'; input.min = '0'; input.max = '1'; input.step = '0.01'
    input.name = k
    input.addEventListener('input', () => {
      st[k] = parseFloat(input.value)
      setGains(); save(); syncAll()
    })
    input.addEventListener('change', () => { if (k === 'sfx') sfx('swish') })
    row.append(name, out, input)
    root.append(row)
  }
  copies.push(root)
  syncAll()
  i18n.apply()
}

const unlock = () => {
  if (unlocked) return
  unlocked = true
  build()
  if (ctx.state !== 'running') ctx.resume()
  nextBar = ctx.currentTime + 0.2
  schedule()
  timer = setInterval(schedule, 100)
  if (!st.seen) showBanner()
}

const showBanner = () => {
  const b = document.createElement('section')
  b.className = 'sound-banner'
  b.innerHTML = '<div class="sound-head"><span class="sound-title" data-i18n="sound.title">Sound</span>' +
    '<button type="button" class="sound-close" data-i18n-aria="sound.close" aria-label="Close">×</button></div>' +
    '<p class="sound-note" data-i18n="sound.banner"></p>'
  const body = document.createElement('div')
  b.append(body)
  b.querySelector('.sound-close').addEventListener('click', () => {
    st.seen = true; save()
    copies.splice(copies.indexOf(body), 1)
    b.remove()
  })
  document.body.append(b)
  mount(body)
}

export const initSound = () => {
  // First interaction starts the audio and shows the banner once.
  window.addEventListener('pointerdown', unlock, { capture: true })
  window.addEventListener('keydown', unlock, { capture: true })
  // Button clicks get a soft tick.
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.('button, .btn')
    if (!b) return
    const k = clickKind(b)
    if (k) sfx(k)
  }, true)
  document.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') sfx('select') })
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) ctx.suspend(); else ctx.resume()
  })
  // Phone drawer: an always-open Sound section right under Look, in the same style as its heading.
  const drawer = document.getElementById('menu-drawer')
  if (!drawer) return
  const head = document.createElement('p')
  head.className = 'menu-sec'
  head.dataset.i18n = 'sound.button'
  const panel = document.createElement('div')
  panel.className = 'sound-panel'
  drawer.querySelector('.menu-selects').after(head, panel)
  mount(panel)
  i18n.apply()
}
