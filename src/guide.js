import { seasons } from './history.js'
import { fieldwork } from './fieldwork.js'
import { logSighting, profileName, recognition, ageLabel, growthLabel, lifeRecords } from './sightings.js'
import './field.css'
import * as THREE from 'three'
import { valley } from './brook.js'
import { fields, trail } from './world.js'
import { hash } from './noise.js'

const $ = id => document.getElementById(id)
const make = (tag, text) => {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
function map(pos, state, yaw) {
  const canvas = $('map'), pen = canvas.getContext('2d'), night = document.body.classList.contains('night')
  const colour = night
    ? { unknown:'#24352c', wood:'#2f4a3a', glade:'#5d6f49', tree:'#7fa287', water:'#4f8ea3', trail:'#d9d2b4', ink:'#e8efe6', you:'#ff9ac6' }
    : { unknown:'#d5ddd2', wood:'#b4ccb2', glade:'#dfe3ad', tree:'#4f7a5b', water:'#5b9db4', trail:'#fffdf2', ink:'#17251e', you:'#b4236f' }
  const X = x => 400 + 4 * (x - pos.x), Z = z => 300 + 4 * (z - pos.z)
  pen.fillStyle = colour.unknown
  pen.fillRect(0, 0, 800, 600)
  pen.save()
  pen.beginPath()
  for (const [x, z] of state.route) {
    if (Math.abs(x - pos.x) > 130 || Math.abs(z - pos.z) > 105) continue
    pen.moveTo(X(x) + 104, Z(z))
    pen.arc(X(x), Z(z), 104, 0, Math.PI * 2)
  }
  pen.clip()
  pen.fillStyle = colour.wood
  pen.fillRect(0, 0, 800, 600)
  // Clearings first, then crowns, so an edge tree stands over the grass.
  const cells = []
  for (let z = Math.floor((pos.z - 75) / 3) * 3; z < pos.z + 78; z += 3)
    for (let x = Math.floor((pos.x - 100) / 3) * 3; x < pos.x + 103; x += 3) cells.push([x, z, fields(x, z)])
  pen.fillStyle = colour.glade
  pen.beginPath()
  for (const [x, z, e] of cells) if (e.glade > .5) { pen.moveTo(X(x) + 11, Z(z)); pen.arc(X(x), Z(z), 11, 0, 7) }
  pen.fill()
  pen.fillStyle = colour.tree
  pen.beginPath()
  for (const [x, z, e] of cells) if (e.glade <= .5 && e.gap > .62) {
    const tx = X(x + hash(x, z, 5) * 3 - 1.5), tz = Z(z + hash(x, z, 6) * 3 - 1.5), r = 3 + hash(x, z, 7) * 2.6 // a crown off the grid, the same one each time
    pen.moveTo(tx + r, tz)
    pen.arc(tx, tz, r, 0, 7)
  }
  pen.fill()
  pen.fillStyle = colour.water
  const v = valley(pos.z)
  for (let x = v.x0 - 65; x < v.x0 + 65; x += .3) {
    const w = v.section(x)
    pen.fillRect(X(x), Z(w.z - w.width), 2.5, 8 * w.width)
  }
  pen.beginPath()
  for (let z = pos.z - 75; z <= pos.z + 75; z++) pen.lineTo(X(trail(z)), Z(z))
  pen.strokeStyle = colour.trail
  pen.lineWidth = 6
  pen.lineJoin = 'round'
  pen.stroke()
  pen.restore()
  pen.fillStyle = colour.you
  pen.beginPath()
  for (const [x,z] of state.route) { pen.moveTo(X(x) + 2.4, Z(z)); pen.arc(X(x), Z(z), 2.4, 0, 7) }
  pen.fill()
  pen.font = '600 24px "National Park",sans-serif'
  pen.lineWidth = 6
  pen.strokeStyle = colour.unknown
  pen.fillStyle = colour.ink
  const label = (text, x, y) => { pen.strokeText(text, x, y); pen.fillText(text, x, y) }
  for (const place of state.places) {
    pen.beginPath()
    pen.arc(X(place.x), Z(place.z), 7, 0, 7)
    pen.fill()
    label(place.name, X(place.x) + 14, Z(place.z) + 8)
  }
  label('N', 24, 40)
  pen.save()
  pen.translate(400,300)
  pen.rotate(-yaw)
  pen.beginPath()
  pen.moveTo(0,-24)
  pen.lineTo(-15,17)
  pen.lineTo(0,9)
  pen.lineTo(15,17)
  pen.closePath()
  pen.strokeStyle = '#fff'
  pen.stroke()
  pen.fillStyle = colour.you
  pen.fill()
  pen.restore()
}

export function fieldGuide({ state, camera, canvas, seed, ask, ui, moveTo, resumeLook, releaseLook }) {
  const pos = camera.position, angles = new THREE.Euler(0,0,0,'YXZ')
  const book = $('book')
  let page = 'notes', noticeTimer, capture = false, nextMap = 0
  const guide = { manual: false, still: false, zoom: false, power: 1, exposure: 0, focus: 0 }
  const magnify = $('magnify')
  const powers = { walk: 1, camera: 1, binoculars: 4 }
  const mode = () => guide.zoom ? 'binoculars' : guide.camera ? 'camera' : 'walk'
  let wheelDelta = 0, lensOrigin = null
  function syncLens() {
    const next = mode()
    if (next === 'walk') lensOrigin = null
    else if (!lensOrigin) lensOrigin = { locked: document.pointerLockElement === canvas }
    wheelDelta = 0
    setPower(powers[next])
    guide.exposure = guide.camera ? $('exposure').valueAsNumber : 0
    guide.focus = guide.camera ? $('focus').valueAsNumber : 0
  }
  function leaveLens() {
    const origin = lensOrigin
    if (guide.zoom) zoom(false)
    else open(false)
    if (!origin?.locked) releaseLook()
    if (origin?.page) {
      page = origin.page
      open(true)
    } else if (origin?.locked && !document.pointerLockElement) resumeLook()
  }
  function setPower(value) {
    magnify.value = value
    powers[mode()] = guide.power = magnify.valueAsNumber
    $('binMinus').disabled = guide.power <= +magnify.min
    $('binPlus').disabled = guide.power >= +magnify.max
    $('power').textContent = $('binPower').textContent = guide.power + '×'
  }
  function wheelZoom(e) {
    if (e.ctrlKey || e.metaKey || !e.deltaY) return
    e.preventDefault()
    const pixels = e.deltaY * (e.deltaMode===1 ? 16 : e.deltaMode===2 ? 120 : 1)
    if (pixels*wheelDelta<0) wheelDelta=0
    wheelDelta += Math.max(-180,Math.min(180,pixels))
    const steps = Math.trunc(wheelDelta/20)
    if (!steps) return
    wheelDelta -= 20*steps
    setPower(guide.power-steps*.1)
    if (!guide.zoom && book.hidden) {
      $('hint').style.opacity = 0
      notify(guide.power + '×',850)
    }
  }
  canvas.addEventListener('wheel',wheelZoom,{passive:false})
  magnify.addEventListener('wheel',wheelZoom,{passive:false})
  function notify(message, duration=3200) {
    $('notice').textContent = message
    $('notice').hidden = false
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => $('notice').hidden = true, duration)
  }
  function coordinates() {
    angles.setFromQuaternion(camera.quaternion)
    return { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), yaw: +angles.y.toFixed(4), pitch: +angles.x.toFixed(4) }
  }
  function stay(value) {
    guide.still = value
    $('still').textContent = value ? 'Resume walk' : 'Stay here'
    $('station').hidden = !value && !state.lapse
  }
  function visit(place) {
    state.lapse = false
    moveTo(place)
    stay(true)
    open(false)
  }
  function census() {
    const totals={deer:0,rabbit:0,fox:0}
    let young=0
    for (const home of Object.values(state.homes || {})) {
      totals[home.species]+=home.members.length
      for (const a of home.members) if (a.born===Math.floor(state.years)) young++
    }
    const label=totals.deer+' deer, '+totals.rabbit+' '+(totals.rabbit===1?'rabbit':'rabbits')+' and '+totals.fox+' '+(totals.fox===1?'fox':'foxes')
    $('census').textContent='In the parts you have explored: '+label+'. '+young+' born this year.'
  }
  const familyPages = new Map()
  function refreshFamilies() {
    const records = lifeRecords(state)
    for (const [profile,record] of records) {
      const nodes = familyPages.get(profile)
      if (!nodes) continue
      const { born,age,limit,line,status,died,children,parent } = record
      const life = nodes.life
      const known = status === 'living' || died != null
      const ageText = ageLabel(age)
      const result = status === 'living' ? ageText : status === 'unknown' ? 'Whereabouts unknown' :
        died == null ? 'Life ended, date unknown' : 'Died in year ' + died + ', ' + (age ? 'age ' + age : 'under a year old')
      nodes.summary.textContent = [line && 'Generation ' + line,result].filter(Boolean).join(', ')
      life.replaceChildren()
      const birth = born < 0 ? 'Born ' + -born + (born === -1 ? ' year' : ' years') + ' before year 0' : 'Born in year ' + born
      life.append(make('strong',birth))
      if (limit) {
        const bar = make('meter','')
        bar.max = limit
        bar.value = age
        bar.setAttribute('aria-label',known ? 'Age in woodland years' : 'Age at last sighting')
        life.append(bar,make('small',(known ? ageText : ageText + ' at last sighting') + '. Longest possible life: ' + limit + ' years'))
      }
      const growth = growthLabel(profile,age)
      if (growth) life.append(make('small',growth))
      if (line === 1) life.append(make('small','First known generation in this maternal line.'))
      function link(relative, relation) {
        const button = make('button',relation + ': ' + profileName(relative))
        button.onclick = () => {
          const target = familyPages.get(relative).page
          target.open = true
          target.scrollIntoView({block:'start'})
          target.querySelector('summary').focus({preventScroll:true})
        }
        life.append(button)
      }
      if (parent) link(parent,'Mother')
      else if (record.mother) life.append(make('small','Mother not yet in your journal.'))
      if (record.offspring) life.append(make('small',record.offspring + ' offspring recorded, ' + children.length + ' in your journal'))
      for (const child of children) link(child,'Offspring')
    }
  }
  function library() {
    census()
    $('bookmarks').replaceChildren()
    for (const place of state.places) {
      const row = make('div','')
      row.className = 'bookrow entry'
      const go = make('button',place.name)
      go.onclick = () => visit(place)
      const remove = make('button','Remove')
      remove.onclick = () => {
        state.places = state.places.filter(p => p !== place)
        state.save()
        library()
      }
      row.append(go,remove)
      $('bookmarks').append(row)
    }
    if (page !== 'notes') return
    $('journalTitle').textContent = 'Seen in wood ' + seed
    $('species').replaceChildren()
    familyPages.clear()
    const profiles = Object.values(state.sightings).sort((a,b) => b.events[0].date - a.events[0].date)
    for (const profile of profiles) {
      const page = make('details','')
      page.className = 'sighting'
      const title = make('summary','')
      const heading = make('strong',profileName(profile))
      const latest = profile.events[0]
      const description = make('span','')
      description.append(heading,make('small',profile.count + (profile.count === 1 ? ' sighting' : ' sightings') + ', last in ' + latest.season.toLowerCase() + (latest.year == null ? '' : ' of year ' + latest.year)))
      const summary = make('small','')
      if (profile.individual) description.append(summary)
      if (profile.image) {
        const portrait = make('img','')
        portrait.src = profile.image
        portrait.alt = 'Last photograph'
        title.append(portrait)
      }
      title.append(description)
      page.append(title)
      if (profile.individual) {
        const life = make('div','')
        life.className = 'lifeRecord'
        familyPages.set(profile,{page,life,summary})
        page.append(life)
        const form = make('form','')
        form.className = 'bookrow'
        const name = make('input','')
        name.type = 'text'
        name.maxLength = 24
        name.placeholder = 'Give this animal a name'
        name.setAttribute('aria-label','Nickname for ' + heading.textContent)
        name.value = profile.nickname || ''
        form.append(name,make('button','Save name'))
        form.onsubmit = e => {
          e.preventDefault()
          profile.nickname = name.value.trim()
          heading.textContent = profileName(profile)
          refreshFamilies()
          state.save()
          notify(state.preview || state.storageError ? 'Name in this session only' : 'Journal updated')
        }
        page.append(form)
      } else page.append(make('small','Birds and insects are grouped by kind.'))
      for (const [i,event] of profile.events.entries()) {
        const line = make('div','')
        line.className = 'encounter'
        const when = [event.year == null ? null : 'Year ' + event.year,event.day ? 'day ' + event.day : null,event.season,event.time].filter(Boolean)
        const what = [event.method,event.name,ageLabel(event.age),event.range == null ? null : event.range + ' m'].filter(Boolean)
        const view = make('button','Revisit')
        view.title = 'Return to the spot where you stood'
        view.onclick = () => visit(event)
        if (profile.count > profile.events.length && i === profile.events.length-1) page.append(make('small','First sighting'))
        line.append(view,make('span',when.join(', ')),make('small',what.join(', ')))
        if (event.offset != null) line.append(make('small',event.offset ? event.offset + ' m from previous sighting' : 'Same spot as before'))
        page.append(line)
      }
      $('species').append(page)
    }
    refreshFamilies()
    if (!profiles.length) $('species').append(make('p','Centre an animal in the binoculars and choose Record, or photograph it with the camera. Open a sighting here to name a deer, fox or rabbit and follow it through the years.'))
    $('album').replaceChildren()
    for (const shot of state.photos) {
      const frame = make('figure',''), link = make('a',''), image = make('img','')
      image.src = shot.image
      image.alt = shot.name
      link.href = shot.image
      link.download = 'wood-' + seed + '-' + shot.date + '.jpg'
      link.append(image)
      frame.append(link,make('span',shot.name + ', ' + shot.season.toLowerCase() + ' ' + shot.time))
      $('album').append(frame)
    }
    $('album').append(make('small',state.photos.length ? 'Your last eight photographs stay in this browser. Choose one to download it.' : 'Press P to take a photograph. Your last eight stay here.'))
  }
  function select(name) {
    if (name === 'observe' && page !== 'observe') lensOrigin = { page }
    page = name
    book.dataset.mode = name
    book.setAttribute('aria-label', name === 'observe' ? 'Camera' : 'Journal and map')
    $('observe').hidden = name !== 'observe'
    for (const button of book.querySelectorAll('[data-page]')) {
      const selected = button.dataset.page === page
      button.setAttribute('aria-pressed',String(selected))
      $(button.dataset.page).hidden = !selected
    }
    syncLens()
    if (page === 'observe') resumeLook()
    if (page !== 'observe') $(page).scrollTop = 0
    nextMap = 0
    if (page === 'places' || page === 'notes') library()
  }
  function open(value) {
    book.hidden = !value
    $('guide').setAttribute('aria-expanded', String(value))
    if (value) {
      if (guide.zoom) zoom(false)
      if (page !== 'observe') releaseLook()
      $('hint').style.opacity = 0
      ui.close()
      select(page)
    } else syncLens()
  }
  function zoom(value) {
    guide.zoom = value
    syncLens()
        $('reticle').hidden = $('finder').hidden = !value
    $('zoom').setAttribute('aria-pressed',String(value))
    $('hint').style.opacity = 0
    if (value) { ui.close(); open(false); resumeLook() }
  }
  function journal() {
    page = 'notes'
    $('goals').open = true
    open(true)
  }
  const celebrate = fieldwork(state, ask, ui, journal, resumeLook)
  function observation(name) {
    return { ...coordinates(), name, season: state.current, date: Date.now(), time: $('time').textContent, dark: document.body.classList.contains('night') }
  }
  let logging = false
  guide.log = $('logAnimal').onclick = () => {
    if (guide.zoom || guide.camera) logging = true
  }
  function logAnimal(subject) {
    if (!guide.zoom && !guide.camera) return
    if (!subject) return notify('Centre an animal to record it', 1500)
    const profile = logSighting(state, subject, observation(subject.name), guide.zoom ? 'Binoculars' : 'Camera')
    celebrate(profile)
  }
  function photograph() {
    if (guide.zoom) return notify('Binoculars are for recording. Press C for the camera.', 2400)
    capture = true
    if (!guide.camera) open(false)
  }
  function record(subject) {
    if (guide.camera && !matchMedia('(prefers-reduced-motion: reduce)').matches) $('observe').animate([{ backgroundColor: '#000a' }, { backgroundColor: 'transparent' }], 180)
    const thumbnail = document.createElement('canvas')
    const image = width => {
      thumbnail.width = Math.min(canvas.width,width)
      thumbnail.height = Math.round(thumbnail.width * canvas.height / canvas.width)
      thumbnail.getContext('2d').drawImage(canvas,0,0,thumbnail.width,thumbnail.height)
      return thumbnail.toDataURL('image/jpeg',.82)
    }
    const name = subject?.name || 'Woodland'
    const view = observation(name)
    const shot = { ...view, image: image(960) }
    const profile = subject && logSighting(state, subject, view, 'Photo', image(180))
    state.photos.unshift(shot)
    state.photos.length = Math.min(8,state.photos.length)
    celebrate(profile, shot)
    capture = false
  }
  Object.defineProperty(guide, 'camera', { get: () => !book.hidden && page === 'observe' })
  $('guide').onclick = () => {
    if (page === 'observe') { page = 'notes'; open(true) }
    else open(book.hidden)
  }
  $('cameraTool').onclick = () => {
    if (guide.camera) return leaveLens()
    if (!book.hidden) lensOrigin = { page }
    page = 'observe'
    open(true)
  }
  $('leaveCamera').onclick = leaveLens
  $('closeBook').onclick = () => open(false)
  $('clock').addEventListener('click', () => open(false))
  canvas.addEventListener('pointerdown', () => { if (!guide.camera) open(false) })
  for (const button of book.querySelectorAll('[data-page]')) button.onclick = () => select(button.dataset.page)
  const seasonButtons = $('seasonDial').querySelectorAll('button')
  function chooseSeason(value) {
    state.lapse = false
    state.season = value
    state.save()
  }
  for (const button of seasonButtons) button.onclick = () => chooseSeason(button.dataset.season)
  $('calendarSeason').onchange = e => chooseSeason(e.target.checked ? 'Calendar' : state.current)
  $('season').onchange = e => chooseSeason(e.target.value)
  function followTrail() {
    $('welcome').close()
    releaseLook()
    if (guide.zoom) zoom(false)
    guide.resume()
    guide.manual = false
    ui.close()
    $('hint').style.opacity = 0
    notify('Following the trail. Click the forest to take over.', 2400)
  }
  $('autoWalk').onclick = $('guided').onclick = followTrail
  $('still').onclick = () => {
    if (guide.still) followTrail()
    else { stay(true); open(false) }
  }
  $('window').onclick = () => {
    ui.local()
    chooseSeason('Calendar')
    stay(true)
    open(false)
  }
  $('lapse').onclick = () => {
    state.lapse = !state.lapse
    if (state.lapse) {
      state.until = state.years + 100
      stay(true)
      open(false)
    }
    state.save()
  }
  $('zoom').onclick = () => zoom(!guide.zoom)
  $('binocularTool').onclick = () => zoom(true)
  $('binMinus').onclick = () => setPower(guide.power - .5)
  $('binPlus').onclick = () => setPower(guide.power + .5)
  $('binPower').parentElement.addEventListener('wheel',wheelZoom,{passive:false})
  $('exitZoom').onclick = leaveLens
  $('photo').onclick = photograph
  // What a click or Space does: the camera photographs, binoculars record.
  guide.trigger = () => guide.zoom ? guide.log() : photograph()
  ui.lens = () => guide.zoom || guide.camera
  magnify.oninput = () => setPower(magnify.valueAsNumber)
  $('exposure').oninput = () => {
    guide.exposure = $('exposure').valueAsNumber
    $('evVal').textContent = (guide.exposure>0 ? '+' : '') + guide.exposure + ' EV'
  }
  $('focus').oninput = () => {
    guide.focus = +$('focus').value
    $('focusVal').textContent = guide.focus ? guide.focus + ' m' : 'Auto'
  }
  $('resetLens').onclick = () => {
    powers.camera=1
    powers.binoculars=4
    for (const id of ['focus','exposure']) {
      $(id).value = $(id).defaultValue
      $(id).oninput()
    }
    zoom(false)
  }
  $('savePlace').onclick = () => {
    const name = $('name').value.trim() || 'View ' + (state.places.length + 1)
    state.places.push({ name, ...coordinates() })
    $('name').value = ''
    state.save()
    library()
    notify(state.storageError || state.preview ? 'Bookmark in this session only' : 'View bookmarked')
  }
  $('copy').onclick = async () => {
    const params = new URLSearchParams({ seed, ...coordinates(), hour: guide.hour, rain: state.storm ? 'storm' : guide.wet,
      season: state.current, year: state.years.toFixed(4) })
    const link = location.origin + location.pathname + '?' + params
    try { await navigator.clipboard.writeText(link); notify('View link copied') }
    catch { window.prompt('Copy this view link',link) }
  }
  function pool() {
    const v = valley(pos.z), w = v.section(v.x0 + v.direction * v.pool)
    visit({ x:w.x, z:w.z + w.width - .62, yaw:.15, pitch:-.095 })
  }
  function falls() {
    const v = valley(pos.z), w = v.section(v.x0 + v.direction * (v.fall+5))
    const drop = v.section(v.x0 + v.direction * v.fall)
    visit({x:w.x, z:w.z + w.width + .1, yaw:Math.atan2(w.x-drop.x,w.z+w.width-drop.z), pitch:-.14})
  }
  $('toFalls').onclick = falls
  $('toWater').onclick = pool
  if (ask.get('view') === 'pool') pool()
  else if (ask.get('view') === 'falls') falls()
  else if (ask.has('x') && ask.has('z')) {
    const place = Object.fromEntries(['x','z','yaw','pitch'].map(k => [k,Number(ask.get(k))]))
    if (Object.values(place).every(Number.isFinite) && Math.max(Math.abs(place.x),Math.abs(place.z)) < 1e6) visit(place)
  }
  guide.resume = () => {
    if (guide.still || state.lapse) {
      state.lapse = false
      stay(false)
    }
    if (!book.hidden) open(false)
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { open(false); zoom(false) }
    if (e.repeat || e.metaKey || e.altKey || e.ctrlKey || e.target.matches('input:not([type=range]),select,textarea')) return
    if (e.code === 'KeyN') {
      const next = seasons[(seasons.indexOf(state.current) + 1) % seasons.length]
      chooseSeason(next)
      if (document.activeElement.closest('#seasonDial')) document.activeElement.blur()
      notify(next, 1400)
    }
    if (e.code === 'KeyV') followTrail()
    if (e.code === 'KeyJ') journal()
    if (e.code === 'KeyG') $('guide').click()
    if (e.code === 'KeyC') $('cameraTool').click()
    if (e.code === 'KeyB') guide.zoom ? leaveLens() : zoom(true)
    if (e.code === 'KeyR' || e.code === 'KeyL') guide.log()
    if (e.code === 'Space' && (guide.camera || guide.zoom)) {
      e.preventDefault()
      guide.trigger()
    }
    if (e.code === 'KeyP') photograph()
    if (/^Key[WASD]$/.test(e.code)) guide.resume()
  })
  guide.frame = (t, hour, wet) => {
    guide.hour = hour
    guide.wet = wet
    const fov = guide.power === 1 ? 54 : 2 * Math.atan(Math.tan(27 * Math.PI / 180) / guide.power) * 180 / Math.PI
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix() }
    const status = [Math.floor(state.years),state.lapse,state.current,state.season].join()
    if (guide.status !== status) {
      guide.status = status
      ui.weatherSeason(state.winter)
      ui.season(state.current)
      $('season').value = state.lapse ? state.current : state.season
      $('calendarSeason').checked = !state.lapse && state.season === 'Calendar'
      for (const button of seasonButtons) button.setAttribute('aria-pressed',String(button.dataset.season === state.current))
      $('age').textContent = 'Year ' + Math.floor(state.years)
      $('ageInfo').textContent = state.preview ? 'Shared view. Changes last for this session.' : 'One real day advances the wood by a year. Time-lapse advances two years a second.'
      $('lapse').textContent = state.lapse ? 'Stop time-lapse' : 'Watch 100 years'
      $('station').textContent = (state.lapse ? 'Time-lapse: ' : 'Staying here: ') + state.current.toLowerCase() + ', year ' + Math.floor(state.years)
    }
    if (!book.hidden && page === 'notes' && t>=nextMap) {
      census()
      if (guide.familyYear !== Math.floor(state.years) || guide.loss !== state.lastLoss) {
        guide.familyYear = Math.floor(state.years)
        guide.loss = state.lastLoss
        refreshFamilies()
      }
      nextMap=t+.75
    }
    if (!book.hidden && page === 'places' && t >= nextMap) {
      const c = coordinates()
      map(pos,state,c.yaw)
      $('coords').textContent = 'Wood ' + seed + '. You are at ' + Math.round(c.x) + ', ' + Math.round(c.z) + ' metres. The map is 200 m across.'
      nextMap = t + .4
    }
  }
  let nextSight = 0
  guide.afterRender = (t, sight) => {
    if (!capture && !guide.zoom && !guide.camera) { logging = false; nextSight = 0; return }
    if (!capture && !logging && t < nextSight) return
    nextSight = t + .075
    const immediate = capture || logging
    sight(subject => {
      // An older label request may finish between the shutter press and the next frame.
      if (!immediate && (capture || logging || (!guide.zoom && !guide.camera))) return
      const label = subject ? recognition(state, subject) : ''
      if ($('idLabel').textContent !== label) $('cameraAnimal').textContent = $('idLabel').textContent = label
      if ($('logAnimal').disabled !== !subject) $('logAnimal').disabled = !subject
      if (logging) { logging = false; logAnimal(subject) }
      if (capture) record(subject)
    }, immediate)
  }
  guide.hold = () => !book.hidden || guide.still || guide.zoom || state.lapse
  return guide
}
