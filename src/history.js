import { upgradeSightings } from './sightings.js'
import { hash, sat } from './noise.js'
import { lengthToday, seasonLength } from './daylight.js'

export const seasons = ['Spring', 'Summer', 'Autumn', 'Winter']

export function historyFor(seed, ask) {
  const key = 'wood.history.1.' + seed
  let saved
  try { saved = JSON.parse(localStorage.getItem(key)) } catch {}
  const now = Date.now()
  const state = {
    years: 0, touched: now, season: 'Summer', tracks: [], route: [], fallen: {},
    animalCount: 0, animals: {}, wear: {}, places: [], sightings: {}, photos: [], ...saved,
  }
  upgradeSightings(state)
  // One real day advances one woodland year. An explicit shared date is a preview.
  state.years += Math.max(0, now - state.touched) / 86400000
  const preview = ask.has('year') && Number.isFinite(+ask.get('year'))
  if (preview) state.years = Math.max(0, Math.min(10000, +ask.get('year')))
  if (seasons.includes(ask.get('season'))) state.season = ask.get('season')
  if (preview) {
    state.homes = {}
    state.animals = {}
    state.fallen = {}
    state.tracks = []
    state.wear = {}
  }
  let lastSave = 0, distance = 0, side = 1, lastPoint
  const durable = ['years','touched','season','tracks','route','fallen','homes','animals','wear','places','sightings','photos','animalCount','nextGeneration','marks']
  const cell = (x,z) => Math.round(x) + ',' + Math.round(z)
  function traffic(x,z) {
    const value = state.wear[cell(x,z)]
    return value ? sat(value[0] - Math.max(0,state.years-value[1])*.12) : 0
  }
  // On a short return, find the herd near its last spot. Over a day away
  // each animal drifts back towards its territory, even while the tab is closed.
  function remember() {
    const entries = Object.entries(state.animals)
    for (const group of state.herds || []) for (const o of group) {
      if (o.dead || !Number.isFinite(o.px) || !Number.isFinite(o.pz)) continue
      entries.push([o.id,[o.px,o.pz,o.yaw,state.years]])
    }
    state.animals = Object.fromEntries(entries.slice(-360))
  }
  function recall(id,x,z) {
    const last = state.animals[id]
    if (!last) return
    const weight = sat(1 - Math.abs(state.years - last[3]))
    return {x:x+(last[0]-x)*weight,z:z+(last[1]-z)*weight,yaw:last[2]}
  }
  function browse(x,z) {
    const key=cell(x,z)
    const worn=traffic(x,z)
    if (worn<.54) {
      state.wear[key]=[worn+.09,state.years]
      state.nibbled=true
    }
  }
  function save() {
    if (preview) return
    remember()
    const cells=Object.keys(state.wear)
    if (cells.length>5000) for (const key of cells.slice(0,-5000)) delete state.wear[key]
    state.touched = Date.now()
    try {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(durable.map(k => [k,state[k]]))))
      state.storageError = false
    } catch { state.storageError = true }
    lastSave = performance.now()
  }
  addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', () => { if (document.hidden) save() })
  function tick(dt, pos, moved, yaw, wet) {
    if (state.lapse) {
      state.years = Math.min(state.until, state.years + dt * 2)
      if (state.years >= state.until) state.lapse = false
    } else if (!preview) state.years += dt / 86400
    const season = state.lapse ? seasons[Math.floor(state.years / 6) % 4] : state.season
    state.current = season === 'Calendar' ? seasons[Math.floor(((new Date().getMonth() + 10) % 12) / 3)] : season
    state.winter = Number(state.current === 'Winter')
    // The days draw in or out as the season turns. Following the calendar uses today's date.
    const length = season === 'Calendar' ? lengthToday() : seasonLength(state.current)
    state.daylight = state.daylight ? state.daylight + (length - state.daylight) * (1 - Math.exp(-dt * (state.lapse ? 2.2 : 1.45))) : length
    state.cover ??= {}
    for (const name of seasons) {
      const target=Number(state.current===name)
      const before=state.cover[name] ?? target
      state.cover[name]=before+(target-before)*(1-Math.exp(-dt*(state.lapse?2.2:1.45)))
      if (Math.abs(target-state.cover[name])<.005) state.cover[name]=target
    }
    state.damp = Math.max(wet, (state.damp || 0) - dt / 95)
    state.wind = Math.sin(state.years * 9 + performance.now() * .00013) * 1.8
    state.quiet = moved>.001 || state.flash>.2 ? 0 : (state.quiet || 0)+dt
    distance += moved
    if (distance > .73) {
      distance = 0
      side *= -1
      const key = cell(pos.x,pos.z)
      state.wear[key] = [sat(traffic(pos.x,pos.z)+.17),state.years]
      mark(pos.x + .105 * side * Math.cos(yaw), pos.z - .105 * side * Math.sin(yaw), yaw, 'boot')
    }
    if (!lastPoint || Math.hypot(pos.x - lastPoint[0], pos.z - lastPoint[1]) > 2) {
      lastPoint = [+pos.x.toFixed(1), +pos.z.toFixed(1)]
      state.route.push(lastPoint)
      if (state.route.length > 2400) state.route.shift()
    }
    if (performance.now() - lastSave > 8000) save()
  }
  function mark(x, z, yaw, kind) {
    state.tracks.push([x, z, yaw, kind, Date.now()])
    if (state.tracks.length > 420) state.tracks.shift()
  }
  function tree(x, z, gap) {
    const birth = hash(Math.round(x * 4), Math.round(z * 4), 610)
    const age = (birth * 135 + state.years) % 145
    const growth = .18 + .82 * sat(age / (26 + gap * 32))
    return { age, growth, dead: age > 135 }
  }
  // Do not resume accelerated time after the page closes.
  state.lapse = false
  return Object.assign(state, { save, tick, mark, tree, traffic, browse, recall, remember, preview })
}
