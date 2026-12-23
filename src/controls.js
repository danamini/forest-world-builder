import { woodlandDay } from './calendar.js'
import { sunAt, sunTimes } from './daylight.js'
const byId = id => document.getElementById(id)
const pad = n => String(n).padStart(2, '0')
const format = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60)

export function controls(ask, seed, touch) {
  const dial = byId('clock'), panel = byId('conditions'), slider = byId('hour')
  const hint = byId('hint'), weather = byId('weather')
  const date = byId('woodDate')
  let lastDay, lastYear, shownLength
  const root = document.documentElement.style
  const motion = {}
  for (const [id,output,unit] of [['sensitivity','lookValue','%'],['pace','paceValue',' m/s']]) {
    const input = byId(id)
    try { input.value = localStorage.getItem('wood.' + id) ?? input.defaultValue } catch {}
    const update = () => {
      motion[id] = input.valueAsNumber
      byId(output).textContent = input.value + unit
    }
    input.oninput = update
    input.onchange = () => { try { localStorage.setItem('wood.' + id,input.value) } catch {} }
    update()
  }
  const requested = ask.get('hour')
  let local = requested === 'now'
  try { if (requested === null) local = localStorage.wood === 'real' } catch {}
  let fixed = requested != null && Number.isFinite(+requested) ? ((+requested % 24) + 24) % 24 : null
  let start = 7.8, elapsed = 0, current = start, lastMinute = -1, hintTimer
  const requestedRain = ask.get('rain')
  weather.value = requestedRain ?? ''
  if (requestedRain && weather.selectedIndex < 0 && Number.isFinite(+requestedRain)) {
    const intensity = Math.max(0, Math.min(1, +requestedRain))
    weather.add(new Option('Rain ' + Math.round(intensity * 100) + '%', String(intensity)))
    weather.value = String(intensity)
  }

  const conditions = Array.from(weather.options, option => ({
    option, rain: option.text, snow: option.dataset.snow ?? option.text.replace('Rain ', 'Snow ')
  }))

  // The horizon under the sun is a line of trees: spruce, birch and gaps between them.
  let trees = 'M0 80V38'
  for (let x = 0, i = 0; x < 236; i++) {
    const roll = Math.abs(Math.sin(i * 12.9898 + 4) * 43758.5453) % 1, w = 3 + roll * 4, h = 4 + 11 * roll * (.55 + .45 * Math.sin(i * .7)), y = 39 + Math.sin(x * .05)
    if (i % 4 === 3) trees += `H${x + w * .8}V${y - h * .5}q${-w * .7} ${-h * .55} ${w * .5} ${-h * .6}q${w} ${h * .1} ${w * .5} ${h * .6}V${y}`, x += w * 1.6
    else {
      trees += `L${x} ${y}`
      for (const [side, at] of [[-1,.12],[-.55,.38],[-.75,.36],[-.35,.64],[-.5,.62],[0,1],[.5,.62],[.35,.64],[.75,.36],[.55,.38],[1,.12]]) trees += `L${(x + w / 2 + side * w * .5).toFixed(1)} ${(y - h * at).toFixed(1)}`
      trees += `L${x + w} ${y}`
      x += w * (i % 5 === 2 ? 1.5 : .8)
    }
  }
  document.querySelector('.dayline .ground').setAttribute('d', trees + 'L240 39V80z')

  function hideOverlays(hidden) {
    document.body.classList.toggle('unobstructed', hidden)
    if (hidden) hint.style.opacity = 0
  }
  for (const button of document.querySelectorAll('.hideUI')) button.onclick = () => hideOverlays(true)
  document.addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || e.altKey || e.ctrlKey || e.target.matches('input:not([type=range]),textarea')) return
    const hidden = document.body.classList.contains('unobstructed')
    if (e.code === 'KeyH') hideOverlays(!hidden)
    else if (hidden && ['Escape','KeyG','KeyB','KeyC','KeyJ'].includes(e.code)) hideOverlays(false)
  }, true)

  function showHint(fallback = false) {
    hint.innerHTML = touch
      ? '<span>Drag on the left to walk, on the right to look</span>'
      : fallback ? '<span>Drag to look</span><span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> walk</span><span><kbd>V</kbd> follow the trail</span>'
      : document.pointerLockElement
        ? '<span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> walk</span><span><kbd>Shift</kbd> run</span><span><kbd>V</kbd> follow the trail</span><span><kbd>Tab</kbd> free the pointer</span>'
        : '<span>Click the forest to look around</span><span><kbd>V</kbd> follow the trail</span><span><kbd>G</kbd> journal</span>'
    hint.style.opacity = 1
    clearTimeout(hintTimer)
    hintTimer = setTimeout(() => hint.style.opacity = 0, 7500)
  }
  function open(value) {
    panel.hidden = !value
    dial.setAttribute('aria-expanded', String(value))
    if (value) hint.style.opacity = 0
  }
  function showMode() {
    byId('held').hidden = local || fixed == null
    lastMinute = -1
    byId('local').setAttribute('aria-pressed', String(local))
    byId('cycle').setAttribute('aria-pressed', String(!local && fixed == null))
  }
  function mode(real) {
    local = real
    try { localStorage.wood = real ? 'real' : '' } catch {}
    showMode()
  }
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.()
  }
  const reseed = () => {
    const params = new URLSearchParams(ask)
    for (const key of ['x','z','yaw','pitch','year','view']) params.delete(key)
    params.set('seed', Math.floor(Math.random() * 1e5))
    if (fixed != null && !local) params.set('hour', fixed)
    else if (local) params.set('hour', 'now')
    else params.delete('hour')
    if (weather.value) params.set('rain', weather.value)
    else params.delete('rain')
    location.search = params
  }
  byId('reseed').title = 'You are in wood ' + seed + '. Grow a different one (R)'
  byId('reseed').onclick = reseed
  byId('help').onclick = () => { open(false); showHint() }
  for (const id of ['full','startFull']) {
    byId(id).hidden = !document.fullscreenEnabled
    byId(id).onclick = fullscreen
  }
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement
    byId('startFull').querySelector('strong').textContent = on ? 'Leave full screen' : 'Full screen'
    byId('startFull').querySelector('span span').textContent = on ? 'Back to the browser window' : 'Just the forest, no browser'
  })
  byId('closeClock').onclick = () => open(false)
  dial.onclick = () => open(panel.hidden)
  slider.oninput = () => {
    fixed = +slider.value / 60
    if (local) mode(false)
    else showMode()
  }
  byId('cycle').onclick = () => { start = current - elapsed / 15; fixed = null; mode(false) }
  byId('local').onclick = () => mode(true)
  document.addEventListener('pointerdown', e => {
    if (!panel.contains(e.target) && !byId('tools').contains(e.target)) open(false)
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') open(false)
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input,select,textarea')) return
    if (e.code === 'KeyR' && !api.lens()) reseed() // through a lens, R records
    if (e.code === 'KeyT') mode(!local)
    if (e.code === 'KeyF') fullscreen()
  })
  showMode()
  const api = {
    motion, showHint, lens: () => false,
    reseed,
    season(name) { // the plants round the panels turn with the wood
      if (name === document.body.dataset.season) return
      document.body.dataset.season = name
      for (const piece of ['top','foot']) new Image().src = '/plants/' + piece + '-' + name.toLowerCase() + '.webp'
    },
    weatherSeason(winter) {
      for (const {option, rain, snow} of conditions) option.text = winter ? snow : rain
    },
    rain: () => weather.value === '' ? null : weather.value === 'storm' ? 1 : +weather.value,
    local: () => mode(true),
    close: () => open(false),
    hour(t, years, length = 12) {
      if (Math.abs(length - (shownLength ?? 0)) > .02) {
        // A six-minute day opens a little after sunrise, whenever that is.
        if (shownLength == null && fixed == null) start = sunTimes(length).rise + 1.8
        shownLength = length
        lastMinute = -1
        const { rise, set } = sunTimes(length), at = hour => format(Math.round(hour * 60))
        byId('sunTimes').textContent = 'Sunrise ' + at(rise) + ', sunset ' + at(set)
        root.setProperty('--rise', rise / 24)
        root.setProperty('--set', set / 24)
        const line = 'M' + Array.from({ length: 97 }, (_, i) => (i * 2.5).toFixed(1) + ' ' + (40 - 36 * sunAt(i / 4, length).up).toFixed(1)).join('L')
        for (const path of document.querySelectorAll('.dayline .sunpath')) path.setAttribute('d', line)
      }
      elapsed = t
      if (local) {
        const date = new Date()
        current = date.getHours() + date.getMinutes() / 60 + (date.getSeconds() + date.getMilliseconds() / 1000) / 3600
      } else current = fixed ?? ((start + t / 15) % 24 + 24) % 24
      const minute = Math.floor(current * 60 + 1e-7) % 1440
      const year = Math.floor(years), day = woodlandDay(years)
      if (year !== lastYear || day !== lastDay) {
        date.textContent = 'Day ' + day + ', year ' + year
        lastYear = year
        lastDay = day
        lastMinute = -1
      }
      if (minute !== lastMinute) {
        byId('time').textContent = byId('readout').textContent = format(minute)
        dial.setAttribute('aria-label', 'Time, weather, sound and movement, ' + date.textContent + ', ' + format(minute) + (byId('held').hidden ? '' : ', paused'))
        slider.value = minute
        slider.setAttribute('aria-valuetext', format(minute))
        root.setProperty('--sun-x', minute / 1440)
        root.setProperty('--sun-y', .5 - .45 * sunAt(current, length).up)
        document.body.classList.toggle('night', !sunAt(current, length).day)
        lastMinute = minute
      }
      return current
    },
  }
  return api
}
