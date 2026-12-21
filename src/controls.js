import { woodlandDay } from './calendar.js'
const byId = id => document.getElementById(id)
const pad = n => String(n).padStart(2, '0')
const format = minutes => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60)

export function controls(ask, seed, touch) {
  const dial = byId('clock'), panel = byId('conditions'), slider = byId('hour')
  const hint = byId('hint'), weather = byId('weather')
  const date = byId('woodDate')
  let lastDay, lastYear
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
      ? 'Drag left to walk and right to look. Tap the clock for weather and time.'
      : fallback ? 'Mouse capture unavailable · Drag to look · WASD to walk · V for auto-walk'
      : document.pointerLockElement
        ? 'Mouse to look · WASD to walk · Shift to run · Tab for controls · V for auto-walk'
        : 'Click the forest for mouse look · V for auto-walk · G for guide'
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
  byId('reseed').textContent = 'New wood · ' + seed
  byId('reseed').onclick = reseed
  byId('help').onclick = () => { open(false); showHint() }
  byId('full').hidden = !document.fullscreenEnabled
  byId('full').onclick = fullscreen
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
    if (e.code === 'KeyR') reseed()
    if (e.code === 'KeyT') mode(!local)
    if (e.code === 'KeyF') fullscreen()
  })
  showMode()
  return {
    motion, showHint,
    reseed,
    weatherSeason(winter) {
      for (const {option, rain, snow} of conditions) option.text = winter ? snow : rain
    },
    rain: () => weather.value === '' ? null : weather.value === 'storm' ? 1 : +weather.value,
    local: () => mode(true),
    close: () => open(false),
    hour(t, years) {
      elapsed = t
      if (local) {
        const date = new Date()
        current = date.getHours() + date.getMinutes() / 60 + (date.getSeconds() + date.getMilliseconds() / 1000) / 3600
      } else current = fixed ?? ((start + t / 15) % 24 + 24) % 24
      const minute = Math.floor(current * 60 + 1e-7) % 1440
      const year = Math.floor(years), day = woodlandDay(years)
      if (year !== lastYear || day !== lastDay) {
        date.textContent = 'Day ' + day + ' · Year ' + year
        lastYear = year
        lastDay = day
        lastMinute = -1
      }
      if (minute !== lastMinute) {
        byId('time').textContent = byId('readout').textContent = format(minute)
        dial.setAttribute('aria-label', 'Time, weather, sound and movement, ' + date.textContent + ', ' + format(minute) + (byId('held').hidden ? '' : ', paused'))
        dial.style.setProperty('--hours', minute / 2 + 'deg')
        dial.style.setProperty('--minutes', minute * 6 + 'deg')
        slider.value = minute
        const daylight = current >= 6 && current < 18
        byId('sun').style.display = daylight ? '' : 'none'
        byId('moon').style.display = daylight ? 'none' : ''
        lastMinute = minute
      }
      return current
    },
  }
}
