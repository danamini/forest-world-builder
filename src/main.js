// Boot, walk, loop. A day lasts six minutes and starts in the morning, or keeps your own clock (T, or ?hour=now); showers pass now and then (?hour=22&rain=1 pins both). Drift along the footpath until the walker takes over; mouse, keys or touch.
import { brook, watersheds, shore, valley } from './brook.js'
import { historyFor } from './history.js'
import { fieldGuide } from './guide.js'
import { weatherSystem } from './weather.js'
import { forestSound } from './sound.js'
import { controls } from './controls.js'
import * as THREE from 'three'
import { setSeed, mulberry, sat } from './noise.js'
import { primitives } from './forms.js'
import { populate, walkHeight as height, baseHeight, trail, fields } from './world.js'
import { materials, light, motes, post } from './look.js'

const ask = new URLSearchParams(location.search), seed = +(ask.get('seed') ?? 3), touch = matchMedia('(pointer: coarse)').matches
setSeed(seed)

const balanced = ask.get('quality') === 'balanced'
const minRatio = balanced ? .9 : .6

const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' }), el = renderer.domElement
// Limit the cost of multisampled HDR and full-screen passes on Retina displays.
const pixelLimit = () => Math.max(minRatio, Math.min(devicePixelRatio, touch ? 1.25 : 1.5,
  Math.sqrt((balanced ? 1850000 : 2700000) / (innerWidth * innerHeight))))
let ceiling = pixelLimit()
let ratio = ceiling, fastSeconds = 0, slowSeconds = 0
renderer.setPixelRatio(ratio)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.debug.checkShaderErrors = import.meta.env.DEV // asking makes the page wait for the compiler
renderer.toneMapping = THREE.AgXToneMapping
renderer.toneMappingExposure = .85
document.body.append(el)

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, .15, 3000)
let z0 = 0
while (z0 > -1500 && fields(trail(z0), z0).glade < .9) z0 -= 5 // set out a minute's walk short of the first meadow the path crosses
z0 = z0 > -1500 ? Math.min(0, z0 + 70) : 0
watersheds(z0, baseHeight, trail)
const pos = camera.position.set(trail(z0), 0, z0), look = new THREE.Vector3()
const state = historyFor(seed, ask)
state.start = z0
state.balanced = balanced
const surfaces = materials(renderer, balanced)
const river = brook(scene,renderer,camera,surfaces.rock)
const sky = light(scene, renderer, balanced)
const world = populate(scene, await primitives(), surfaces, mulberry(seed), state)
motes(scene)
const lens = post(renderer, scene, camera, sky.sun, world, balanced)
const resize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); lens.resize(innerWidth, innerHeight) }
onresize = () => {
  const limit = pixelLimit()
  ratio = Math.min(limit, ratio * limit / ceiling)
  ceiling = limit
  fastSeconds = slowSeconds = 0
  renderer.setPixelRatio(ratio)
  resize()
}

// ---------------------------------------------------------------- the walker
const welcome = document.getElementById('welcome')
// Let the dialog handle keyboard navigation before game shortcuts take over. It offers full screen and the guided walk itself.
window.addEventListener('keydown', e => {
  if (welcome.open && !['KeyF','KeyV'].includes(e.code)) e.stopPropagation()
}, true)
const sound = forestSound(seed)
const ui = controls(ask, seed, touch), keys = {}, stick = { x: 0, y: 0 }, fingers = {}, aim = new THREE.Euler(0, 0, 0, 'YXZ')
const weather = weatherSystem(ui, state)
const guide = fieldGuide({ state, camera, canvas: el, seed, ask, ui, resumeLook: () => requestLook('walk'), releaseLook, moveTo(place) {
  state.quiet = 0
  pos.set(place.x, height(place.x, place.z) + 1.7, place.z)
  aim.set(place.pitch, place.yaw, 0, 'YXZ')
  camera.quaternion.setFromEuler(aim)
  look.set(0,0,0)
  world.refresh()
} })
const turn = (dx, dy, k) => { aim.y -= dx * k; aim.x = Math.max(-1.4, Math.min(1.4, aim.x - dy * k)) }
function take() {
  if (guide.manual) return
  aim.setFromQuaternion(camera.quaternion, 'YXZ')
  guide.manual = true
}
const locked = () => document.pointerLockElement === el
const inLens = () => guide.camera || guide.zoom

// A tap brings the controls back. Dragging to walk or aim keeps the view clear.
let restoreTap, restoredAt = -Infinity
el.addEventListener('pointerdown', e => {
  if (document.body.classList.contains('unobstructed') && !document.pointerLockElement && e.isPrimary)
    restoreTap = { id:e.pointerId, x:e.clientX, y:e.clientY }
})
el.addEventListener('pointermove', e => {
  if (restoreTap?.id === e.pointerId && Math.hypot(e.clientX-restoreTap.x,e.clientY-restoreTap.y)>8) restoreTap = null
})
el.addEventListener('pointerup', e => {
  if (restoreTap?.id !== e.pointerId) return
  restoreTap = null
  document.body.classList.remove('unobstructed')
  // Suppress the pointer lock request from the click following this tap.
  restoredAt = e.timeStamp
})
// Keep free look through lens changes. Tab hands the cursor back to the dials.
let drag = null, pending = null, edgeX = 0, edgeY = 0
function fallbackLook() {
  pending = null
  if (!inLens()) ui.showHint(true)
}
function requestLook(mode) {
  if (touch || locked() || pending) return
  if (!el.requestPointerLock) return fallbackLook()
  pending = mode
  try { el.requestPointerLock()?.catch(fallbackLook) } catch { fallbackLook() }
}
function releaseLook() {
  drag = null
  edgeX = edgeY = 0
  el.style.cursor = ''
  if (pending) pending = 'cancel'
  if (locked()) document.exitPointerLock()
}
el.onclick = e => {
  if (touch || inLens() || e.timeStamp - restoredAt <= 250) return
  requestLook('walk')
}
// Right-click records. Browsers may leave out contextmenu while the pointer is locked, so act on the press; control-click and a long press send only contextmenu.
let pressed = false
el.addEventListener('pointerdown', e => {
  pressed = e.button === 2 && inLens()
  if (pressed) guide.log()
})
el.addEventListener('contextmenu', e => {
  if (!inLens()) return
  e.preventDefault()
  if (drag) drag.click = false
  if (!pressed) guide.log()
  pressed = false
})
el.addEventListener('wheel', () => { if (drag) drag.click = false }, { passive:true })
el.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch' || e.button !== 0 || (!inLens() && locked())) return
  if (inLens()) take()
  drag = { persistent:locked(), click:!restoreTap && !e.ctrlKey, start:e.timeStamp, travel:0 }
  if (!drag.persistent) {
    el.style.cursor = 'none'
    el.setPointerCapture(e.pointerId)
  }
})
window.addEventListener('mouseup', e => {
  if (e.button === 2 && e.target === el && inLens()) requestLook('lens')
  if (!drag || e.button !== 0) return
  const { persistent, click, start, travel } = drag
  drag = null
  if (!persistent && inLens()) { // letting go keeps the view in hand, as a click does on the trail
    edgeX = edgeY = 0
    el.style.cursor = ''
    requestLook('lens')
  } else if (!persistent) releaseLook()
  if (travel >= 5) restoredAt = e.timeStamp
  if (click && travel < 5 && e.timeStamp - start < 300 && inLens()) guide.trigger()
})
document.onpointerlockerror = fallbackLook
document.onpointerlockchange = () => {
  const mode = pending
  pending = null
  edgeX = edgeY = 0
  document.body.classList.toggle('looking',locked())
  if (locked()) {
    if (mode === 'cancel') return releaseLook()
    take()
    if (!inLens() && !guide.hold()) ui.showHint()
  } else {
    drag = null
    el.style.cursor = ''
    clearKeys()
    if (!guide.hold() && guide.manual) ui.showHint()
  }
}
document.addEventListener('mousemove', e => {
  if (!drag && !locked()) return
  // Some browsers send a screen-sized delta as they recenter the pointer.
  if (Math.abs(e.movementX) > Math.max(400,innerWidth / 2) ||
      Math.abs(e.movementY) > Math.max(300,innerHeight / 2)) return
  if (drag) {
    take()
    drag.travel += Math.hypot(e.movementX,e.movementY)
    // A shutter click needs no cursor capture or release.
    if (!drag.persistent && drag.travel >= 5 && !drag.requested) {
      drag.requested = true
      requestLook('drag')
    }
  }
  if (drag && !locked()) {
    edgeX = e.clientX < 8 ? -1 : e.clientX >= innerWidth - 8 ? 1 : 0
    edgeY = e.clientY < 8 ? -1 : e.clientY >= innerHeight - 8 ? 1 : 0
  }
  turn(e.movementX, e.movementY, .0022 * ui.motion.sensitivity / 100 / guide.power)
})
function clearKeys() { for (const code in keys) keys[code] = 0 }
window.addEventListener('keydown', e => {
  if (drag) drag.click = false
  if (e.code === 'Tab' && (locked() || drag || pending)) {
    e.preventDefault()
    releaseLook()
  }
  if (e.code === 'Escape' && (locked() || drag)) {
    e.stopPropagation()
    releaseLook()
  }
}, true)
onkeydown = e => {
  if (e.target.matches('input:not([type=range]),select,textarea') || e.metaKey || e.ctrlKey) return
  keys[e.code] = 1
  if (/^Key[WASD]$/.test(e.code)) take()
}
onblur = () => { clearKeys(); releaseLook() }
onkeyup = e => (keys[e.code] = 0)
el.addEventListener('touchstart', e => {
  e.preventDefault()
  if (e.touches.length == 3) return ui.reseed()
  take()
  for (const t of e.changedTouches) fingers[t.identifier] = { x: t.clientX, y: t.clientY, walk: !guide.camera && !guide.zoom && t.clientX < innerWidth / 2 }
}, { passive: false })
el.addEventListener('touchmove', e => {
  e.preventDefault()
  for (const t of e.changedTouches) {
    const f = fingers[t.identifier]
    if (!f) continue
    if (f.walk) { guide.resume(); stick.x = Math.max(-1, Math.min(1, (t.clientX - f.x) / 60)); stick.y = Math.max(-1, Math.min(1, (t.clientY - f.y) / 60)) }
    else { turn(t.clientX - f.x, t.clientY - f.y, .005 * ui.motion.sensitivity / 100 / guide.power); f.x = t.clientX; f.y = t.clientY }
  }
}, { passive: false })
const lift = e => { for (const t of e.changedTouches) { if (fingers[t.identifier]?.walk) stick.x = stick.y = 0; delete fingers[t.identifier] } }
el.addEventListener('touchend', lift)
el.addEventListener('touchcancel', lift)

// ---------------------------------------------------------------- the loop
const ray = new THREE.Vector3()
let started, last = 0, frames = 0, since = 0, wet = 0, warm = false
renderer.setAnimationLoop(now => {
  started ??= now
  const t = (now - started) / 1000, dt = Math.min(t - last, .1)
  const oldX = pos.x, oldZ = pos.z
  last = t
  if (drag && (edgeX || edgeY) && !locked()) {
    turn(edgeX, edgeY, dt * 1.5 / guide.power)
  }
  if (guide.manual || guide.hold()) {
    const f = (keys.KeyW || 0) - (keys.KeyS || 0) - stick.y
    const r = (keys.KeyD || 0) - (keys.KeyA || 0) + stick.x
    const v = ui.motion.pace * (keys.ShiftLeft || keys.ShiftRight ? 2.75 : 1) * dt / Math.max(1, Math.hypot(f, r))
    if (guide.manual) camera.quaternion.setFromEuler(aim)
    look.set(0, 0, -12).applyQuaternion(camera.quaternion).add(pos)
    pos.x += (-Math.sin(aim.y) * f + Math.cos(aim.y) * r) * v
    pos.z += (-Math.cos(aim.y) * f - Math.sin(aim.y) * r) * v
    if (r || f || !guide.hold()) world.collide(pos)
  } else {
    if (!welcome.open) pos.z -= .9 * dt
    if (!welcome.open) pos.x += (trail(pos.z) - pos.x) * Math.min(1, dt)
    world.collide(pos)
    pos.y = height(pos.x, pos.z) + 1.7
    const z = pos.z - 12, x = trail(z) + Math.sin(t * .13) * 3, to = new THREE.Vector3(x, height(x, z) + 1.45 + Math.sin(t * .21) * .95, z)
    // now and then the drift turns its head part of the way toward the light, when there are beams to see: sun or moon slanting low through trunks, canopy overhead, no rain
    ray.subVectors(sky.sun.position, sky.sun.target.position).normalize()
    const lit = sky.sun.color, side = ray.x * (to.x - pos.x) + ray.z * (to.z - pos.z), flat = Math.hypot(ray.x, ray.z) * Math.hypot(to.x - pos.x, to.z - pos.z) || 1
    const beams = sat((lit.r + lit.g + lit.b) * 3) * sat(ray.y * 8) * sat((.62 - ray.y) * 5) * sat(side / flat * 2.5 + 1.5) * (1 - fields(pos.x, pos.z).glade) * (1 - wet) * sat(Math.sin(t * .11) * 3 - 1)
    to.lerp(ray.multiplyScalar(12).add(pos), .4 * beams)
    camera.lookAt(look.lerp(to, look.lengthSq() ? dt * .6 : 1))
  }
  const ground = height(pos.x, pos.z)
  const h = ui.hour(t, state.years, state.daylight)
  wet = weather(t,dt)
  const environment = fields(pos.x, pos.z)
  const distance = Math.hypot(pos.x - oldX, pos.z - oldZ)
  const speed = dt ? distance / dt : 0
  camera.updateMatrixWorld()
  const yaw = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10])
  state.tick(dt, pos, distance, yaw, wet)
  state.speed = speed
  state.yaw = yaw
  state.z = pos.z
  state.fall = valley(pos.z).fall
  state.water = shore(pos.x, pos.z)
  pos.y = ground + 1.7 + (state.water?.bank < 0 ? (state.water.y-ground)*state.cover.Winter : 0)
  const day = sky(h, wet, pos.x, ground, pos.z, state, guide, environment, dt)
  world(pos.x, pos.z, t, day)
  guide.frame(t, h, wet)
  sound(day, wet, environment, distance, speed, state)
  // Ignore brief hitches. Reduce resolution after two slow seconds and restore it slowly.
  // Resizing wipes the canvas, so it happens before the frame is drawn, never after.
  if (++frames, t - since > 1) {
    const fps = frames / (t - since)
    fastSeconds = fps>(balanced ? 39 : 56) ? fastSeconds+1 : 0
    slowSeconds = fps<(balanced ? 28 : 54) && t>2 ? slowSeconds+1 : 0
    const next = Math.min(ceiling,Math.max(minRatio,ratio+(slowSeconds>=2 ? -.15 : fastSeconds>=9 ? .075 : 0)))
    if (Math.abs(next-ratio)>.001) {
      renderer.setPixelRatio(ratio=next)
      resize()
      fastSeconds=slowSeconds=0
    }
    frames = 0; since = t
  }
  world.cull(camera)
  river(pos, t, state.cover.Winter, wet, state.ripple, state.cover.Autumn)
  // Draw everything once behind the title, streams and ice included, so no shader is left to compile mid-walk.
  const asleep = []
  if (!warm) scene.traverse(o => { if (!o.visible) { asleep.push(o); o.visible = true } })
  lens.render(t, ground, environment.glade, guide.focus)
  for (const o of asleep) o.visible = false
  warm = true
  guide.afterRender(t, lens.sight)
})
