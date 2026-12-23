import { animalIdentity } from './sightings.js'
// Where things live. Three fields (path, glade, wet) plus height are the whole ecology:
// every layer, plant or animal, is one rule over those fields, scattered on a hashed grid around the walker.
import * as THREE from 'three'
import { hash, noise, fbm, sat, mix } from './noise.js'
import { carve, shore, valley } from './brook.js'
import { trail, fields, baseHeight, treeRule } from './fields.js'
import { ecosystem } from './ecology.js'
import { traces } from './traces.js'
import * as F from './forms.js'
import { anatomy } from './anatomy.js'
import { gait, pose, bones, ROW, HERD } from './gait.js'
import { bird, glide } from './birds.js'

export { trail, fields, baseHeight }
export const walkHeight = (x, z) => carve(x, z, baseHeight(x, z))
export function height(x, z) {
  const edge = sat((Math.abs(x - trail(z)) - .45) * 1.1)
  const hummock = noise(x * .63, z * .63, 42) - .5
  const clods = noise(x * 2.1, z * 2.1, 43) - .5
  return walkHeight(x, z) + sat((shore(x,z)?.bank ?? 2) + .12) * ((.24 + .76 * edge) * (.39 * hummock + .095 * clods) + .09 * edge)
}

// Small details need to sit on the two triangles of the near grid, even on steep banks.
function surface(x, z) {
  const ix = Math.floor(x * 4) / 4, iz = Math.floor(z * 4) / 4
  const u = (x - ix) * 4, v = (z - iz) * 4
  const east = height(ix + .25, iz), south = height(ix, iz + .25)
  if (u + v <= 1) return height(ix, iz) * (1 - u - v) + east * u + south * v
  return height(ix + .25, iz + .25) * (u + v - 1) + east * (1 - v) + south * (1 - u)
}

const many = (n, f) => Array.from({ length: n }, f)
const pick = (r, n, first = 0) => first + (r() * n | 0)
const fly = (R, H, v, flutter = 0) => (d, o, t, dt, wx, wz, solid) => { // wander a looping orbit around home, nose along the path of travel, bobbing as it goes, round any trunk in the way
  const at = k => { const a = (t + k) * v / R * (o.h > .5 ? 1 : -1) + o.h * 99
    d.position.set(o.x + Math.cos(a) * R * (.5 + o.h), o.y + H * (.6 + .4 * o.h) + Math.sin(a * 2.3 + o.h * 9) * H * .1, o.z + Math.sin(a * 1.3) * R); solid?.(d.position, .3, 1); return d.position }
  const next = at(.2).clone()
  at(0); d.lookAt(next)
  d.position.y += Math.sin(t * 8 + o.h * 70) * flutter // the flutter lifts the body without nodding it
}
// A beast's whole mind: graze, look up, amble, and bolt when the walker comes close. The young keep to their mother.
// It goes round whatever is solid and whoever is in its way, and after dark it hears the walker from further off: first its eyes, then nothing.
// K = how near before it stares and before it bolts, walking and running speed, how far it strays, how low it grazes, how high it bounds.
const GRAZE = 0, AMBLE = 1, BOLT = 2, STARE = 3, at = { x: 0, z: 0 }
// Keep homes and returning animals on dry land, including saves from before
// frozen ponds had banks. The shoreline is measured along Z at each X.
function onBank(p, margin) {
  const w = shore(p.x,p.z)
  if (!w || w.bank >= margin) return false
  const side = p.z < w.z ? -1 : 1
  p.z = w.z + side * (w.width + margin + .001)
  return side
}

// Only reserve positions already committed this frame. Later animals yield
// without moving a neighbour whose transform has already gone to the GPU.
function spaceFor(o, p, placed, solid, margin) {
  const x = p.x, z = p.z
  let best = -Infinity, bx = x, bz = z
  for (let attempt = 0; attempt < 40; attempt++) {
    let nearest, clearance = Infinity, gap
    for (const q of placed) {
      const dx = p.x - q.px, dz = p.z - q.pz
      // A hunting fox needs to get within its .54 m catch distance.
      const reach = o.kind === 'Fox' && q.kind === 'Rabbit' ? .49 : o.room + q.room
      if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue
      const distance = Math.sqrt(dx*dx + dz*dz)
      if (distance - reach < clearance) {
        clearance = distance - reach
        nearest = q
        gap = reach
      }
    }
    if (!nearest || clearance >= 0) return
    if (clearance > best) { best = clearance; bx = p.x; bz = p.z }
    // Push directly out first. For coincident centres use a stable direction.
    // If a trunk or another animal blocks that route, try nearby clear spots.
    if (attempt === 3 && (x !== o.px || z !== o.pz)) {
      p.x = o.px
      p.z = o.pz
      solid(p,o.room)
      onBank(p,margin)
      continue
    }
    const direct = attempt < 3
    const angle = direct && clearance + gap > .001
      ? Math.atan2(p.z - nearest.pz, p.x - nearest.px)
      : o.h * Math.PI * 2 + attempt * 2.4
    const radius = direct ? gap + .015 : Math.sqrt(attempt - 2) * Math.max(.34,o.room)
    p.x = (direct ? nearest.px : x) + Math.cos(angle) * radius
    p.z = (direct ? nearest.pz : z) + Math.sin(angle) * radius
    solid(p,o.room)
    onBank(p,margin)
  }
  p.x = bx
  p.z = bz
}
const ease = (rate, dt) => -Math.expm1(-rate * dt)
const limit = (value, max) => Math.max(-max, Math.min(max, value))
const roam = K => (d, o, t, dt, wx, wz, solid, placed, day, state) => {
  if (o.px == null) Object.assign(o, { px: o.last?.x ?? o.x, pz: o.last?.z ?? o.z, yaw: o.last?.yaw ?? o.h * 6.283, aim: o.last?.yaw ?? o.h * 6.283, v: 0, go: GRAZE, until: t + o.h * 6, spin: 0, creep: 0, nibble: t + o.h * 3, glance: 0, gait: gait(o.rig, o.h) })
  const margin = o.room * (state.winter ? .9 : .48)
  const lead = o.lead?.px != null && !o.lead.dead && o.lead, hx = lead ? lead.px : o.x, hz = lead ? lead.pz : o.z, away = Math.hypot(o.px - hx, o.pz - hz), near = Math.hypot(o.px - wx, o.pz - wz)
  const to = (x, z) => Math.atan2(x - o.px, z - o.pz)
  const scent = sat(((o.px - wx) * Math.sin(state.wind) + (o.pz - wz) * Math.cos(state.wind)) / Math.max(1, near))
  // A quiet observer can wait out a wary animal across the pond.
  const calm = sat(((state.quiet || 0)-3)/12)
  const alert = (.74 + .42 * scent + .12 * Math.min(5, state.speed || 0)) * (1-.63*calm)
  const water = shore(o.px, o.pz)
  const hunt = o.kind === 'Fox'
  const rabbit = o.kind === 'Rabbit'
  let target, range = hunt ? 29 : 12
  if ((hunt && !(o.fedUntil>t)) || rabbit) for (const a of (hunt ? state.rabbits : state.foxes)) {
    const delta = Math.hypot(a.px - o.px, a.pz - o.pz)
    if (!a.dead && delta < range && !(a.hidden > t)) { range = delta; target = a }
  }
  o.thirst = Math.min(1,(o.thirst ?? o.h)+dt*(.007+.003*o.v))
  if (o.thirst>.55) o.seekingWater=true
  if (o.thirst<.15) o.seekingWater=false
  o.drinking = false
  const wary = K.wary * alert * (1.5 - .5 * day)
  // A patient photographer can still wait for deer to come closer.
  const flight = K.bolt * Math.max(K.minAlert ?? .43, alert)
  const limitAtPace = (K.maxFlight ?? Infinity) + 1.5 * Math.max(0, (state.speed || 0) - 1.6)
  const bolt = Math.min(flight, limitAtPace) * (1.6 - .6 * day)
  if (near < bolt || (lead && lead.go == BOLT && o.go != BOLT)) { if (o.go != BOLT) o.aim = lead?.go == BOLT ? lead.aim + o.h - .5 : to(wx, wz) + 3.1416 + (o.h - .5); o.go = BOLT; o.until = t + 2.5 + o.h * 2 }
  else if (rabbit && target) {
    const den = o.family.home
    o.aim = to(den.x,den.z)
    o.go = BOLT
    o.until = t + .5
    if (Math.hypot(den.x-o.px,den.z-o.pz)<.64) o.hidden = t + 6
  } else if (hunt && target && near > wary && away < K.stray) {
    const intercept = Math.min(.85,range/K.run)
    o.aim = to(target.px+Math.sin(target.yaw)*target.v*intercept,target.pz+Math.cos(target.yaw)*target.v*intercept)
    if (range < .54 && state.catchPrey(o,target)) {
      o.go = GRAZE
      o.fedUntil = t+75
      o.until = t+8
    } else {
      o.go = range < 12 ? BOLT : AMBLE
      o.until = t + .4
    }
  } else if (o.go != BOLT && near < wary) { o.go = STARE; o.until = t + 1.5; o.aim = to(wx, wz) }
  else if (rabbit && o.verge && near>wary && o.go!==BOLT && !state.winter && !state.storm &&
           (t+o.h*24)%62 < 35 && !(o.hidden>t)) {
    // A brief excursion to short grass, with the warren still the refuge.
    const gap=Math.hypot(o.verge.x-o.px,o.verge.z-o.pz)
    o.go=gap>.55 ? AMBLE : GRAZE
    if (o.go===AMBLE && t>=(o.retarget || 0)) {
      o.aim=to(o.verge.x,o.verge.z)
      o.retarget=t+1.2
    }
    o.until=t+.35
  }
  else if (o.kind === 'Fox cub' && lead && near > wary && t>o.until) {
    o.go = AMBLE
    o.aim = to(hx+Math.sin(t*1.6)*2,hz+Math.cos(t*1.6)*2)
    o.until = t + .62
  }
  else if (water && !state.winter && water.bank < 12 && !rabbit && o.seekingWater && near > wary && o.go !== BOLT) {
    o.aim = to(o.px, water.z)
    o.go = water.bank > (hunt ? .48 : .93)*o.s ? AMBLE : GRAZE
    o.drinking = o.go === GRAZE
    if (o.drinking) {
      o.thirst -= dt*.057
      if (near<30 && t>(o.sip || 0)) {
        o.sip=t+1.45
        state.ripple = {x:o.px, z:water.z+Math.sign(o.pz-water.z)*(water.width-.09), t}
      }
    }
    o.until = t + .5
  }
  else if (o.go === BOLT && t > o.until && near < wary * 2.2 && !rabbit) { o.go = STARE; o.until = t + 2 + o.h * 3; o.aim = to(wx, wz) } // stop and look back
  else if (t > o.until) {
    if (away > K.stray || Math.random() < .4) { o.go = AMBLE; o.until = t + 2 + Math.random() * 5; o.aim = away > K.stray * .5 ? to(hx, hz) + Math.random() - .5 : Math.random() * 6.283 }
    else { o.go = Math.random() < .75 ? GRAZE : STARE; o.until = t + 3 + Math.random() * 9; if (o.go == STARE) o.aim = o.yaw + Math.random() - .5 }
  }
  const fleeing = o.go === BOLT, watching = o.go === STARE, feeding = o.go === GRAZE
  // A rabbit running for its life jinks. A grazing deer works forward a step or two at a time.
  if (rabbit && fleeing && t > (o.jink || 0)) { o.jink = t + .35 + Math.random() * .6; o.swerve = (Math.random() - .5) * 1.5 }
  if (feeding && !o.drinking && t > o.nibble) { o.creep = t + (hunt ? 1.4 : .7) + Math.random(); o.nibble = o.creep + 2 + Math.random() * 5; o.amble = o.yaw + (Math.random() - .5) * 1.1 }
  const creeping = feeding && t < o.creep
  if (creeping) o.aim = o.amble
  const want = fleeing ? K.run * (.88 + .12 * o.h) : o.go == AMBLE ? K.walk * (.8 + .35 * noise(t * .21, o.h * 90, 620)) * (lead && away > K.stray * 2 ? 2.4 : 1) : creeping ? K.walk * .34 : 0
  // Lead with the head, then plant and turn before accelerating into an escape.
  const angle = o.aim + (fleeing && rabbit ? o.swerve || 0 : 0) + (o.go === AMBLE ? (noise(t * .3, o.h * 50, 621) - .5) * .9 : 0) - o.yaw
  let turn = Math.atan2(Math.sin(angle), Math.cos(angle))
  // A target moving behind the animal can cross the wrap point every frame.
  if (Math.abs(turn) > 2.9 && Math.abs(o.spin) > .2) turn = Math.sign(o.spin) * Math.abs(turn)
  const glance = watching ? limit(turn, 1.25) : limit(turn * .6, .7)
  // It turns only as far as its neck will not reach.
  const error = watching ? turn - glance : turn
  const maxSpin = K.turn * (fleeing ? 2 : 1) * (creeping ? .4 : 1)
  o.spin += (limit(error * (fleeing ? 6 : 2.4), maxSpin) - o.spin) * ease(fleeing ? 13 : 6, dt)
  const pivot = o.spin * dt
  o.yaw += pivot
  const speed = want * sat((Math.cos(turn - pivot) + .15) / 1.15) * (fleeing ? 1 - .35 * sat(Math.abs(o.spin) / maxSpin) : 1)
  o.v += limit((speed - o.v) * ease(speed < o.v ? 5 : fleeing ? 6 : 2.5, dt), (speed < o.v ? K.brake : K.spring) * dt)
  const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw)
  // A hop carries it forward while it is off the ground, and it all but stops where it lands.
  const surge = K.hop ? 1 - .75 * Math.cos((o.gait.phase - .08) * 6.2832) * sat(1.6 - o.v / 3.2) : 1
  at.x = o.px + fx * o.v * surge * dt; at.z = o.pz + fz * o.v * surge * dt
  const ax = at.x, az = at.z
  if (solid(at, o.room) && o.v > .05) { // turn along whatever it met, whichever way is nearer its heading
    const nx = at.x - ax, nz = at.z - az, side = -nz * fx + nx * fz, way = Math.abs(side) > .05 * Math.hypot(nx, nz) ? Math.sign(side) : o.h > .5 ? 1 : -1
    if (nx || nz) o.aim = Math.atan2(-nz * way, nx * way) }
  // Check the proposed step, including sideways travel around a widening pool.
  const bankSide = onBank(at, margin)
  if (bankSide) {
    const along = Math.abs(fx) > .1 ? Math.sign(fx) : o.h > .5 ? 1 : -1
    o.aim = Math.atan2(along, bankSide * .45)
    solid(at,o.room)
    onBank(at,margin)
  }
  if (o.hidden > t) { d.scale.setScalar(0); at.x = o.family.home.x; at.z = o.family.home.z }
  else {
    spaceFor(o, at, placed, solid, margin)
    placed.push(o)
  }
  if (o.go===GRAZE && !hunt && !o.drinking && !(o.hidden>t)) {
    const patch = o.family.home
    patch.grazed = sat(patch.grazed + dt*(rabbit ? .001 : .004))
    if (near<35 && t>(o.bite||0)) {
      state.browse?.(o.px+fx*o.leg,o.pz+fz*o.leg)
      o.bite=t+3
    }
  }
  if (near < 30 && o.v > .3 && t > (o.print || 0) && !rabbit) {
    state.mark?.(o.px,o.pz,o.yaw,o.kind)
    o.print = t + .85 / o.v
  }
  // What the body is told: where it really went after every collision, and its mood.
  const travelX = at.x - o.px, travelZ = at.z - o.pz, far = Math.hypot(travelX, travelZ) > 1.5
  o.px = at.x; o.pz = at.z
  if (o.hidden > t) return
  // Eyes hold a direction, then move on to the next. Nobody turns their head like a lighthouse.
  if (t > (o.nextGlance || 0)) {
    o.nextGlance = t + .7 + Math.random() * (watching ? 2.6 : 4)
    o.glance = watching ? (Math.random() - .5) * .22 : (Math.random() - .5) * (feeding ? .5 : .7)
    o.tilt = watching && Math.random() < .4 ? (Math.random() - .5) * .3 : 0
    o.listen = Math.random()
  }
  const munch = t * 9.5 + o.h * 62, bout = Math.sin(t * .9 + o.h * 40), tearing = feeding && !o.drinking && !creeping
  Object.assign(act, {
    vx: far || !dt ? 0 : travelX / dt, vz: far || !dt ? 0 : travelZ / dt, spin: dt ? pivot / dt : 0,
    mood: fleeing ? 'run' : watching ? 'alert' : o.go === AMBLE ? 'walk' : 'ease',
    feeding: feeding ? 1 : 0, bound: K.bound, look: glance + (fleeing ? 0 : o.glance), tilt: o.tilt || 0,
    tug: tearing ? Math.max(0, Math.sin(munch * .37)) ** 6 * sat(bout * 3 + 1) : 0, // the jerk that tears a mouthful free
    jaw: o.drinking ? .25 + .25 * Math.sin(munch) : tearing || (!fleeing && !watching && o.h > .3) ? .5 + .5 * Math.sin(munch) : 0, chew: Math.sin(munch * .5),
    rear: rabbit && watching && o.v < .1 ? .55 + .45 * o.h : 0,
  })
  const level = pose(o, o.rig, dt, t, height, bones.image.data, o.row, act)
  d.position.set(o.px, level, o.pz)
  d.rotation.set(0, o.yaw, 0, 'YXZ')
  return true
}
const act = {}

export function populate(scene, P, mats, rnd, state = {years:0,wind:0,fallen:{}}) {
  const population = ecosystem(state)
  state.catchPrey = population.catchPrey
  const S = F.species, grow = (sp, n = 4) => many(n, () => F.grown(P, sp, rnd))
  const fallen = (sp, n) => grow(sp, n).map(f => { for (const g of [f.geometry, f.lite]) g.rotateZ(Math.PI / 2).translate(0, f.radius * .7, 0); return f })
  const layers = [
    { cell: 5, radius: 175, sink: .3, forms: [S.spruce, S.beech, S.birch, S.snag, S.pine, S.oak].flatMap(sp => grow(sp)), rule: treeRule, hard: f => f.radius * 1.4 },
    { cell: 4.3, radius: 115, forms: [S.bush, S.fir, S.bramble].flatMap(sp => grow(sp, 3)), rule: (e, r) => e.path > 4 && r() < .36 - .3 * e.glade && [pick(r, 3, r() < .3 ? 6 : e.wet > .5 ? 3 : 0), .5 + r() * .7], hard: f => f.crown * .3 },
    { cell: 1.4, radius: 58, shadow: false, rule: (e, r) => e.path > 1 && r() < (.28 + .42 * sat(e.wet * 5 - 2.1) + .28 * sat(3 - e.path)) * (1 - .8 * e.glade) && [pick(r, 5, e.wet > .47 || e.path < 2.8 ? 0 : 5), .7 + r() * .7],
      forms: [...many(3, () => F.herb(P, rnd)), ...many(2, () => F.herb(P, rnd, 2, [1.1, .75, .3], .6, 1.2)),            // fern, bracken
        ...many(3, () => F.herb(P, rnd, 0, [.4, .6, .3], .35, .5)), ...many(2, () => F.herb(P, rnd, 3, [.5, .7, .35], 1.2, .45))] }, // nettle, ground cover
    { cell: .8, radius: 38, shadow: false, rule: (e, r) => e.path > .45 + .8 * noise(e.x, e.z, 45) && r() < .29 + .65 * e.glade + .36 * sat(2.3 - e.path) && [e.glade > .3 ? pick(r, 5) : pick(r, 4, 3), .7 + r()],
      forms: [...many(3, () => F.tuft(P, rnd)), ...many(2, () => F.tuft(P, rnd, .55, .25, [.4, .36, .14])), ...many(2, () => F.tuft(P, rnd, .5, .15, [.06, .14, .05], 30))] }, // lawn, seeding, sedge
    { cell: 1.1, radius: 30, shadow: false, forms: [[.2, .22, .85], [.85, .85, .8], [.9, .72, .06], [.8, .2, .42], [.42, .18, .72]].map(c => F.flower(P, rnd, c)), // each drift is one species
      rule: (e, r) => e.path > 1.05 && r() < .7 * sat(noise(e.x * .07, e.z * .07, 11) * 5 - 3) + .2 * e.glade && [r() < .15 ? pick(r, 5) : noise(e.x * .02, e.z * .02, 12) * 15 % 5 | 0, .7 + r() * .8] },
    { cell: 6, radius: 80, sink: .25, tilt: .6, forms: [...many(5, () => F.rock(P, rnd)), ...many(3, () => F.rock(P, rnd, 1))], rule: (e, r) => e.path > 1.5 && r() < .28 && [e.wet > .5 && r() < .5 ? pick(r, 3, 5) : pick(r, 5), .2 + 1.8 * r() ** 3], hard: (f, s) => s > .45 && .8 },
    { cell: 13, radius: 80, tilt: .15, forms: fallen(S.log, 3), rule: (e, r) => e.path > 4 && r() < .35 && [pick(r, 3), .8 + r() * .5], hard: f => f.radius * 1.15, long: 1 },
    { cell: 7, radius: 50, forms: fallen(S.branch, 3), rule: (e, r) => r() < .3 * (1 - e.glade) && [pick(r, 3), .5 + r() * .7] },
    { cell: 2.5, radius: 28, conform: true, forms: many(4, () => F.mushroom(P, rnd)), rule: (e, r) => e.path > 1.18 && r() < .36 * sat(e.wet * 4 - 1.5) * (1 - .85 * e.glade) && [pick(r, 4), .65 + .55 * r()] },
    { cell: .42, radius: 16, shadow: false, forms: many(7, () => F.debris(P, rnd)), conform: true,
      rule: (e, r) => {
        const drift = noise(e.x * .5, e.z * .5, 47)
        const cover = (.14 + .8 * sat(drift * 2.6 - .65)) * (1 - .7 * e.glade)
        return r() < cover * (.3 + .7 * sat(e.path)) && [pick(r, 7), .56 + .78 * r()]
      } },
    { cell: 6, radius: 36, shadow: false, forms: [[.65, .22, .05], [.6, .6, .5], [.14, .28, .7], [.7, .6, .1], [.25, .15, .07]].map(c => F.flyer(P, rnd, .5, c, -1.2)), move: fly(1.8, 1.3, .9, .1), sleeps: 1, // butterflies
      rule: (e, r) => r() < .12 + .6 * e.glade && [pick(r, 5), .06 + r() * .05] },
    { cell: 7, radius: 40, shadow: false, forms: [[.1, .35, .6], [.15, .5, .3], [.6, .15, .1]].map(c => F.flyer(P, rnd, .16, c, .5, [.03, .4, .22], [.22, 55])), move: fly(5, 1.4, 4), sleeps: 1, // dragonflies hawk over damp ground
      rule: (e, r) => r() < sat(e.wet * 5 - 2.1) && [pick(r, 3), .09 + r() * .04] },
    { cell: 5, radius: 30, shadow: false, forms: [[.5, .48, .4], [.3, .26, .2]].map(c => F.flyer(P, rnd, .6, c, .3, [.07, .26, 0], [.7, 26])), move: fly(1.2, 1.8, .7, .15), sleeps: -1, // moths come out when the butterflies go in
      rule: (e, r) => r() < .5 && [pick(r, 2), .04 + r() * .03] },
    { cell: 5, radius: 30, shadow: false, forms: [F.litter(P, rnd)], rule: (e, r) => r() < .5 * (1 - e.glade) && [0, .4 + r() * .4],
      move: (d, o, t) => { const k = (t * .7 + o.h * 40) % 14
        d.position.set(o.x + Math.sin(t + o.h * 9) * .7, o.y + 14 - k, o.z + Math.cos(t * .7 + o.h * 5) * .7)
        d.rotation.set(t * 1.3 + o.h * 6, t * .9, o.h * 6) } },
    // the understorey between herb and tree: saplings racing for a gap, whortleberry on dry ground, the stumps of what fell
    { cell: 3.4, radius: 75, forms: [...grow(S.sapling, 3), ...grow(S.whort, 3), ...grow(S.stump, 2)], rule: (e, r) => {
      const k = r(), edge = e.glade * (1 - e.glade) * 4
      return e.path > 1.6 && (k < .05 ? [pick(r, 2, 6), .6 + r() * .9] : k < .05 + .3 * (1 - e.gap) * (1 - .8 * e.glade) + .3 * edge ? [pick(r, 3), .5 + r() * .8] : k < .5 && e.wet < .5 && e.glade < .3 && [pick(r, 3, 3), .7 + r() * .8]) }, hard: (f, s, i) => i > 5 ? f.radius * 1.3 : i < 3 && .15 },
    { cell: 1.5, radius: 34, shadow: false, rule: (e, r) => e.path > .8 && (r() < .4 * e.glade * sat(noise(e.x * .09, e.z * .09, 15) * 3 - .8) ? [pick(r, 2), .7 + r() * .7] : e.wet > .58 && r() < .3 && [2, .7 + r() * .6]), // meadow grass stands tall in swathes; rushes mark the wettest ground
      forms: [...many(2, () => F.tuft(P, rnd, .85, .3, [.42, .4, .17], 30)), F.tuft(P, rnd, 1, .12, [.1, .2, .06], 22)] },
    { cell: 2.1, radius: 42, shadow: false, forms: [F.spire(P, rnd, [.75, .18, .5]), F.spire(P, rnd, [.7, .12, .55], 1.4), F.spire(P, rnd, [.9, .85, .8]), F.umbel(P, rnd), F.umbel(P, rnd, [.9, .88, .7], 1.3)], // foxglove and willowherb crowd the edges of a clearing, cow parsley the sunny gaps
      rule: (e, r) => e.path > .9 && r() < .45 * e.glade * (1 - e.glade) * 4 + .22 * (1 - e.gap) * sat(noise(e.x * .06, e.z * .06, 16) * 4 - 1.6) && [r() < .5 ? pick(r, 2, 3) : noise(e.x * .03, e.z * .03, 17) * 9 % 3 | 0, .7 + r() * .6] },
    // birds: small ones through the trunks, pigeons and crows over the canopy, a buzzard circling above it all
    { cell: 16, radius: 110, shadow: false, forms: ['Blackbird', 'Thrush', 'Tit', 'Finch'].map(bird), move: glide(18, 9, 5.5, true), sleeps: 1, rule: (e, r) => r() < .4 && [pick(r, 4), .22 + r() * .14] },
    { cell: 30, radius: 170, shadow: false, forms: ['Crow', 'Wood pigeon'].map(bird), move: glide(55, 36, 9), sleeps: 1, rule: (e, r) => r() < .6 && [pick(r, 2), .65 + r() * .25] },
    { cell: 110, radius: 330, shadow: false, forms: [bird('Buzzard')], move: glide(70, 85, 8), sleeps: 1, rule: (e, r) => r() < .6 && [0, 1.2 + r() * .2] },
    // beasts: a hind with her calves and now and then a stag, rabbits out on the grass, a fox passing through
    { cell: 45, radius: 125, herd: 5, species: "deer", trailDeer: true, forms: ['doe', 'stag', 'fawn'].map(k => F.beast(anatomy[k])), move: roam({ wary: 26, bolt: 13, minAlert: .6, maxFlight: 15.5, walk: .95, run: 9.5, stray: 12, bound: .2, turn: 1.9, spring: 11, brake: 7 }),
      rule: (e, r) => e.path > 5 && r() < .08 + .35 * e.glade && [r() < .3 ? 1 : 0, .92 + r() * .16, many(r() * 3.4 | 0, () => r() < .55 ? [2, .9 + r() * .3] : [0, .88 + r() * .14])] },
    { cell: 10, radius: 55, herd: 6, species: "rabbit", forms: [F.beast(anatomy.rabbit)], move: roam({ wary: 11, bolt: 5.5, walk: .8, run: 7, stray: 5, bound: .5, turn: 3.4, spring: 14, brake: 12, hop: 1 }),
      rule: (e, r) => e.path > 2 && r() < .02 + .12 * e.glade && [0, .85 + r() * .3, many(r() * 2.5 | 0, () => [0, .5 + r() * .5])] },
    { cell: 75, radius: 120, herd: 4, species: "fox", forms: [F.beast(anatomy.fox), F.beast(anatomy.cub)], move: roam({ wary: 34, bolt: 15, walk: 1.55, run: 8, stray: 45, bound: .2, turn: 2.4, spring: 10, brake: 8 }), rule: (e, r) => r() < .45 && [0, .9 + r() * .2, state.current === 'Spring' && r() < .55 ? [[0,.5],[0,.56]] : []] },
    { cell: .62, radius: 18, shadow: false, conform: true, forms: many(4, () => F.gravel(P, rnd)),
      rule: (e, r) => e.path < 1.55 && r() < .12 + .55 * sat(e.path) && [pick(r, 4), .55 + r() * .7] },
  ]

  const names = { 10:['Butterfly'], 11:['Dragonfly'], 12:['Moth'], 17:['Blackbird','Thrush','Tit','Finch'], 18:['Crow','Wood pigeon'], 19:['Buzzard'], 20:['Doe','Stag','Fawn'], 21:['Rabbit'], 22:['Fox'] }
  const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3()
  const d = new THREE.Object3D(), perch = new THREE.Object3D(), tint = new THREE.Color()
  // Shorten the draw distance for static scenery only. Keep the same animals
  // and territories, including the ones seen through binoculars.
  if (state.balanced) {
    const ranges = {0:105, 1:70, 2:42, 3:28, 4:22, 8:19, 9:10, 14:54, 23:12}
    for (const [index, radius] of Object.entries(ranges)) layers[index].radius = radius
  }
  // An instance's attributes start small and double when a form turns out to be common here.
  const roomy = (a, n) => {
    const b = new THREE.InstancedBufferAttribute(new Float32Array(n * a.itemSize), a.itemSize).setUsage(THREE.DynamicDrawUsage)
    if (a.steady) b.array.fill(b.steady = a.steady)
    else b.array.set(a.array)
    return b
  }
  const widen = (m, n) => {
    if (m.instanceMatrix.count < n) {
      m.instanceMatrix = roomy(m.instanceMatrix, n)
      if (m.instanceColor) m.instanceColor = roomy(m.instanceColor, n)
    }
    for (const [name, a] of Object.entries(m.geometry.attributes)) if (a.isInstancedBufferAttribute && a.count < n) m.geometry.setAttribute(name, roomy(a, n))
  }
  // Send only the slots in use. A whole reserved buffer is megabytes, and stalls the frame that sends it.
  const send = (a, n) => { if (!a) return; a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * a.itemSize); a.needsUpdate = true }
  const instanced = (geometry, f) => {
    const m = new THREE.InstancedMesh(geometry, f.mats.map(k => mats[k]), 48)
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.count = 0; m.frustumCulled = false; m.receiveShadow = true
    scene.add(m)
    return m
  }
  let culling = false
  layers.forEach((L, li) => {
    L.step = Math.max(2, L.radius * .06) // how far the walker goes before this layer is scattered afresh
    L.meshes = L.forms.map(f => {
      const per = (g, name, size, steady) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(48 * size), size); if (steady) a.array.fill(a.steady = steady); g.setAttribute(name, a) }
      for (const g of f.lite ? [f.geometry, f.lite] : [f.geometry]) per(g, 'reach', 1, L.radius - L.step)
      if (f.wings) per(f.geometry, 'flight', 4)
      if (names[li]) per(f.geometry, 'animal', 1)
      if (f.rig) per(f.geometry, 'skeleton', 1)
      const m = instanced(f.lite || f.geometry, f), mirrored = [0,1,5,6,20].includes(li)
      if (mirrored) m.layers.enable(1)
      // What stands still is drawn from a second mesh holding only the instances in view. This one keeps the whole layer, for shadows and the mirror.
      if (!L.move) {
        m.view = [instanced(f.geometry, f)]
        if (f.lite) m.view.push(instanced(f.lite, f))
        f.geometry.computeBoundingSphere()
        m.ball = f.geometry.boundingSphere
      }
      m.onBeforeRender = (renderer, scene, camera) => {
        m.whole = m.count
        // The reflection is small and heavily rippled, so the nearest will do.
        if (camera.userData.mirror) m.count = m.reflected
        else if (culling && m.view) m.count = 0
      }
      m.onAfterRender = () => { m.count = m.whole }
      m.customDepthMaterial = mats[f.mats[0]].shade
      m.castShadow = L.shadow !== false
      m.onBeforeShadow = () => { m.all = m.count; m.count = m.near }
      m.onAfterShadow = () => (m.count = m.all)
      return m
    })
    // Dense understory layers keep exactly one moving square of cells.
    // Store empty cells too. Animal, tree and seasonal rules remain live.
    const cacheGround = [2,3,9,15,23].includes(li)
    const trampled = [2,3,4,15,16].includes(li)
    const gridSize = 2*Math.ceil(L.radius/L.cell)+1
    const cells = cacheGround && new Array(gridSize*gridSize)
    L.at = (ix, iz) => { // what grows in this cell: the same answer every time it is asked
      let k = li * 64
      const r = () => hash(ix, iz, k++), x = (ix + r()) * L.cell, z = (iz + r()) * L.cell, water = shore(x,z)
      if (water && water.bank < .35 && [0,1,14].includes(li)) return
      const shallows = water && water.bank>-.32 && water.bank<.85
      if (water && water.bank<0 && li!==5 && !(shallows && [3,15,23].includes(li)) && !L.move) return
      const e = fields(x,z)
      if (water) e.wet = Math.max(e.wet, sat(1 - water.bank / 5))
      let hit = L.rule({ x, z, ...e }, r)
      if (shallows && (li===15 || li===3) && valley(z).rocks.some(rock=>
        (x-rock.x)**2+(z-rock.z)**2 < (rock.radius+.11)**2)) return
      if (shallows && e.path>1.4) {
        const patch=noise(x*.84,z*.84,910)
        if (li===23 && r()>.32*patch) hit=[pick(r,4),1.2+r()*2.1]
        if (li===15 && patch>.52) hit=[2,.42+r()*.68]
        if (li===3 && water.bank<.22) hit=patch>.48 && [pick(r,2,5),.46+r()*.68]
      }
      if (!hit) return
      let [form, s, more] = hit
      if (state.winter && [4,10,11,12,13,16].includes(li)) return
      if (li === 0 && state.tree) {
        const life = state.tree(x,z,e.gap)
        s *= life.growth
        if (life.dead) form = 12 + form % 4
      }
      if (li === 6) s *= 1 - .75 * ((state.years + hash(ix,iz,501) * 28) % 28) / 28
      if (li === 8 && state.current === 'Autumn') s *= 1.3
      if (li === 13 && state.current !== 'Autumn' && r() < .75) return

      const candidate = { x, z, r, form, s, more, key: ix + ',' + iz }
      if (li === 0 && state.fallen[candidate.key] != null) {
        const age = state.years - state.fallen[candidate.key]
        if (age >= 30) {
          candidate.s *= .2+.8*sat((age-30)/32)
        } else if (age >= 0) {
          candidate.down = true
          if (age > 1) candidate.form = 12 + form%4
          candidate.s *= 1 - age / 35
        }
      }
      if (L.long) {
        // Test the whole log against the winding trail, including the walker's clearance.
        const f = L.forms[form]
        const length = f.tall * s * (.82 + hash(ix, iz, k + 3) * .36)
        const yaw = hash(ix, iz, k + 1) * 6.283
        const side = Math.sign(x - trail(z))
        const clearance = 1.45 + L.hard(f, s, form) * s
        const steps = Math.ceil(length / .4)
        const clear = angle => {
          for (let i = 1; i <= steps; i++) {
            const along = length * i / steps
            const offset = x - Math.cos(angle) * along - trail(z + Math.sin(angle) * along)
            if (side * offset < clearance) return false
          }
          return true
        }
        candidate.yaw = yaw
        if (!clear(yaw)) {
          candidate.yaw += Math.PI
          if (!clear(candidate.yaw)) return
        }
        candidate.length = length
      }
      return candidate
    }
    L.seen = new Map()
    L.block = (ix, iz) => { // what stands in this cell that cannot be walked through: a disc, or for a log the length of it
      const key = ix * 1e5 + iz
      let o = L.seen.get(key)
      if (o === undefined) {
        const c = L.at(ix, iz), f = c && L.forms[c.form], rad = c && !c.down ? (L.hard(f, c.s, c.form) || 0) * c.s : 0
        const yaw = c?.yaw ?? 0, len = c?.length ?? 0
        if (L.seen.size > 5e4) L.seen.clear()
        L.seen.set(key, o = rad ? { x: c.x, z: c.z, r: rad, dx: -Math.cos(yaw) * len, dz: Math.sin(yaw) * len } : null)
      }
      return o
    }
    L.fill = (cx, cz) => {
      L.meshes.forEach(m => (m.count = 0)); L.live = []
      if (L.trailDeer && L.crossing == null) {
        // A grazing stag along the first stretch of trail, using the same rig and senses as the herd.
        const z = (state.start ?? cz) - 16 - hash(0, 0, 93) * 2
        L.crossing = { x: trail(z) + (hash(0, 0, 94) < .5 ? -1 : 1) * 1.05, z }
      }
      const was = L.memo; L.memo = new Map() // whatever moves keeps its place and its mind when the layer is scattered afresh
      const n = Math.ceil(L.radius / L.cell), ox = Math.round(cx / L.cell), oz = Math.round(cz / L.cell)
      const hits = []
      for (let ix = ox - n; ix <= ox + n; ix++) for (let iz = oz - n; iz <= oz + n; iz++) {
        let c
        if (cells) {
          const slot = ((ix%gridSize+gridSize)%gridSize)*gridSize+(iz%gridSize+gridSize)%gridSize
          const old=cells[slot]
          if (old && old.ix===ix && old.iz===iz) c=old.item
          else {
            c=L.at(ix,iz)
            cells[slot]={ix,iz,item:c}
          }
        } else c=L.at(ix,iz)
        if (c && (c.far = Math.hypot(c.x - cx, c.z - cz) / L.radius) <= 1) hits.push(c)
      }
      if (li === 8 && !state.winter) for (const log of [...state.rot,...state.windfall]) {
        const far = Math.hypot(log.x-cx,log.z-cz)/L.radius
        if (far < 1) for (let j=0;j<3;j++) {
          let k = j * 10
          const r = () => hash(Math.floor(log.x),Math.floor(log.z),k++)
          hits.push({x:log.x + r()-.5,z:log.z + r()-.5,far,form:j,s:.5+log.decay,r})
        }
      }
      if (L.crossing) {
        const { x, z } = L.crossing, far = Math.hypot(cx - x, cz - z) / L.radius
        let k = 500
        if (far < 1) hits.push({ x, z, far, r: () => hash(0, 0, k++), key: 'crossing', form: 1, s: 1.08 })
        // Some pools support a resident doe. Find room for her on the bank
        // using the same clearance checks as a walking animal.
        const v = valley(cz)
        if (v && hash(v.index,0,962)<.42) {
          for (const offset of [-3.1,-4.2,-1.6,2.8,4.2,1.6]) {
            const w=v.section(v.x0+v.direction*v.pool+offset)
            const site={x:w.x,z:w.z-w.width-1.35}
            const distance=Math.hypot(cx-site.x,cz-site.z)/L.radius
            if (distance>=1 || solid({...site},1) || solid({x:site.x,z:site.z+.8},.58)) continue
            hits.push({...site,far:distance,r:()=>hash(v.index,1,k++),key:'pool'+v.index,form:0,s:1})
            break
          }
        }
      }
      L.meshes.forEach(m => (m.reflected = m.near = 0))
      if (li === 6) state.rot = []
      if (li === 0) { state.trees = []; state.windfall = [] }
      const put = (c, form, s, key, lead) => {
        const { x, z, r, far } = c, m = L.meshes[form], t = L.tilt || 0
        if (m.count >= m.instanceMatrix.count) widen(m, m.count * 2)
        if (c.matrix) {
          m.setMatrixAt(m.count,c.matrix)
          m.setColorAt(m.count++,c.tint)
          m.near++
          return
        }
        const y = (L.conform ? surface(x, z) : height(x, z)) - (L.sink || 0) * s
        d.position.set(x, y, z); d.rotation.set((r() - .5) * t, r() * 6.283, (r() - .5) * t, "XYZ")
        if (c.down) d.rotation.set(0, x > trail(z) ? Math.PI : 0, Math.PI / 2, 'YXZ')
        if (L.long) d.rotation.y = c.yaw
        if (L.conform) {
          const dx = height(x + .12, z) - height(x - .12, z)
          const dz = height(x, z + .12) - height(x, z - .12)
          const yaw = d.rotation.y
          d.quaternion.setFromUnitVectors(up, normal.set(-dx, .24, -dz).normalize())
          d.rotateY(yaw)
        }
        d.scale.set(s * (c.w = .82 + r() * .36), s * (2 - c.w), s * c.w); d.updateMatrix() // every one its own build
        if (c.down && far*L.radius<36) state.windfall.push({x,z,decay:.65})
        if (li === 0 && far * L.radius < 34 && !c.down) state.trees.push({x,y,z,key,m,i:m.count,form,s,radius:L.forms[form].radius*s, matrix:d.matrix.clone()})
        const h = L.move && r(), o = L.move && Object.assign(was?.get(key) || { x, y, z, s, h, leg: L.forms[form].leg, rig: L.forms[form].rig, wings: L.forms[form].wings, stand: L.forms[form].stand, room: L.forms[form].room * s }, { m, i: m.count, lead, s, kind: lead && li === 22 ? 'Fox cub' : names[li]?.[form] || names[li]?.[0] })
        if (o && L.herd && !o.id) {
          o.id = li + ':' + key
          o.last = state.recall?.(o.id,x,z)
          if (o.last) onBank(o.last, o.room)
        }
        if (o) { L.live.push(o); L.memo.set(key, o) }
        m.setMatrixAt(m.count, d.matrix)
        const warm = r() < .1 ? .4 : 0 // one in ten is turning
        if (far * L.radius < 58 + L.step) m.reflected++
        if (far * L.radius < 125 + L.step) m.near++ // beyond this the sun's shadow map does not reach
        tint.setRGB(.8 + r() * .4 + warm, .8 + r() * .4, .75 + r() * .4 - warm)
        if (L.herd || o?.wings) tint.setRGB(.86 + .28 * h, .87 + .25 * h, .88 + .22 * h) // coats differ in depth, not in hue
        m.setColorAt(m.count++, tint)
        if (cacheGround) {
          c.matrix=d.matrix.clone()
          c.tint=tint.clone()
          c.r=null
        }
        return o
      }
      for (const c of hits.sort((a, b) => a.far - b.far)) { // nearest first, so the shadow pass can stop early
        if (L.herd) {
          onBank(c, L.species === 'rabbit' ? .35 : 1.1)
          const family = population.family(L.species,c,fields(c.x,c.z).glade)
          if (family.length) onBank(family[0].home, L.species === 'rabbit' ? .35 : 1.1)
          let parent
          for (const [index,a] of family.entries()) {
            if (L.species === 'fox') a.form = a.young ? 1 : 0
            const spread = index ? (L.species === 'rabbit' ? 1.1 : 2.4) : 0
            const home = { ...c, x:c.x+spread*Math.cos(index*2.4), z:c.z+spread*Math.sin(index*2.4) }
            onBank(home, L.forms[a.form].room * a.scale)
            const o = put(home,a.form,a.scale,a.id,parent)
            o.family = a
            if (L.species==='rabbit' && o.verge===undefined) {
              o.verge=null
              const side=Math.sign(c.x-trail(c.z))
              const z=home.z+o.h*3-1.5, x=trail(z)+side*(1.3+o.h*1.35)
              const range=Math.hypot(x-c.x,z-c.z)
              if (range<21 && range>2 && (shore(x,z)?.bank ?? 2)>1 && !solid({x,z},.22)) {
                const dry=[.2,.4,.6,.8].every(f=>(shore(c.x+(x-c.x)*f,c.z+(z-c.z)*f)?.bank ?? 1)>.15)
                if (dry) o.verge={x,z}
              }
            }
            if (c.key.startsWith('pool') && !o.last && o.px==null) {
              o.thirst=.92
              o.last={x:o.x,z:o.z,yaw:0}
            }
            o.leg = L.forms[a.form].leg
            if (o.rig !== L.forms[a.form].rig) { o.rig = L.forms[a.form].rig; if (o.gait) o.gait = gait(o.rig, o.h) } // a fawn has grown up
            o.room = L.forms[a.form].room*a.scale
            if (L.species==='fox') o.kind = a.young ? 'Fox cub' : 'Fox'
            parent ??= o
          }
          continue
        }
        if (li === 17) onBank(c,.25) // songbirds land here between flights
        put(c, c.form, c.s, c.key)
        if (trampled) {
          const wear=state.traffic?.(c.x,c.z)
          if (wear) {
            const m=L.meshes[c.form], a=m.instanceMatrix.array, base=(m.count-1)*16
            for(let j=base;j<base+12;j++) a[j]*=1-.87*wear
          }
        }
        if (li === 6) {
          const decay = 1 - c.s / 1.3
          if (decay > .34) state.rot.push({x:c.x,z:c.z,decay})
        }
      }
      L.fresh = true
      L.meshes.forEach(m => { send(m.instanceMatrix, m.count); send(m.instanceColor, m.count) })
    }
  })

  // ground: one sheet that follows the walker, coloured by the same fields
  // Quarter-metre spacing near the walker, then 1 m and 2 m on the way to the horizon.
  const axis = [0]
  for (let x = 0; x < 190;) {
    x += x < 16 ? .25 : x < 72 ? 1 : 2
    axis.push(x)
    axis.unshift(-x)
  }
  const N = axis.length - 1, g = new THREE.PlaneGeometry(380, 380, N, N).rotateX(-Math.PI / 2)
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((N + 1) ** 2 * 3), 3))
  // Interpolate signed distance across the centre line, even when the grid straddles the path.
  const trailOffset = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)
  g.setAttribute('trailOffset', trailOffset)
  // The mist samples the metre grid out to 65 m, with room for the walker to move between refills.
  const heights = new Uint16Array(145 * 145)
  const terrain = new THREE.DataTexture(heights, 145, 145, THREE.RedFormat, THREE.HalfFloatType)
  terrain.minFilter = terrain.magFilter = THREE.LinearFilter
  const terrainGrid = new THREE.Vector3(0, 0, 145)
  const worn = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count),1)
  g.setAttribute('traffic',worn)
  // On a refill most vertices have only moved to a different index in the same grid.
  const index = new Map(axis.map((offset, i) => [offset, i]))
  // Assemble a new grid off screen. Only publish it once the geometry, the
  // lighting normals and the heights used by the mist describe the same patch.
  // The spare sheet draws nothing while its buffers fill, a slice a frame, then the two trade places.
  let front = g, spare = new THREE.BufferGeometry().setIndex(g.index)
  for (const [name, a] of Object.entries(g.attributes)) spare.setAttribute(name, a.clone())
  spare.setDrawRange(0, 0)
  for (const sheet of [front, spare]) {
    const ground = new THREE.Mesh(sheet, mats.ground)
    ground.receiveShadow = true; ground.frustumCulled = false
    scene.add(ground)
  }
  const nextHeights = new Uint16Array(heights.length)
  let hasTerrain = false, pending
  function* buildGround(cx,cz) {
    const {position:Q,color:C,uv:U,normal:normalGrid,traffic,trailOffset:offset}=spare.attributes
    const ox = Math.round(cx / 2) * 2, oz = Math.round(cz / 2) * 2
    const columns = axis.map(dx => index.get(dx + ox - terrainGrid.x))
    const rows = axis.map(dz => index.get(dz + oz - terrainGrid.y))
    for (let row=0;row<=N;row++) {
      if (row%4===0) yield
      const dz=axis[row], z=dz+oz, pathX=trail(z)
      for (let col=0;col<=N;col++) {
        const i=row*(N+1)+col, dx=axis[col], x=dx+ox
        if (hasTerrain && columns[col] != null && rows[row] != null) {
          const old = rows[row] * axis.length + columns[col]
          Q.copyAt(i, front.attributes.position, old)
          C.copyAt(i, front.attributes.color, old)
        } else {
          const e = fields(x, z), k = .75 + .5 * noise(x * .3, z * .3, 9)
          let c = mix([.36, .29, .21], [.26, .42, .1], sat(e.wet * 6 - 2.6) * sat(noise(x * .11, z * .11, 8) * 2.2 - .4))
          c = mix(c, [.45, .26, .1], .6 * sat(noise(x * .05, z * .05, 14) * 3 - 1.5) * (1 - e.gap))                       // drifts of last year's leaves under the thickest canopy
          c = mix(c, [.16, .13, .1], .7 * sat(noise(x * .08, z * .08, 18) * 4 - 2.7))                                    // bare dark earth
          c = mix(mix(c, mix([.2, .42, .07], [.38, .4, .13], sat(noise(x * .09, z * .09, 15) * 3 - .8)), e.glade), [.5, .43, .33], sat(1.7 - e.path / 1.1)) // meadow, paling where the grass stands tall
          const bank=shore(x,z)?.bank
          if (bank<1.6) {
            const gravel=noise(x*1.8,z*1.8,914)
            c=mix(c,[.115+gravel*.14,.087+gravel*.115,.043+gravel*.094],sat(1-bank*.84+.42*(gravel-.5)))
          }
          Q.setXYZ(i, x, height(x, z), z)
          C.setXYZ(i, c[0] * k, c[1] * k, c[2] * k)
        }
        const wear = Math.abs(dx)<32 && Math.abs(dz)<32 && state.traffic?.(x,z)
        traffic.setX(i,wear || 0)
        offset.setX(i, x - pathX)
        U.setXY(i, x * .3, z * .3)
        if (Number.isInteger(dx) && Number.isInteger(dz) && Math.abs(dx) <= 72 && Math.abs(dz) <= 72) {
          nextHeights[(dz + 72) * 145 + dx + 72] = THREE.DataUtils.toHalfFloat(Q.getY(i))
        }
      }
    }
    // The grid is regular within each band. Derive slopes using actual
    // neighbour spacing so normals stay continuous across changes in density.
    for(let row=0;row<=N;row++) {
      if (row%16===0) yield
      const north=Math.max(0,row-1), south=Math.min(N,row+1)
      const dz=axis[south]-axis[north]
      for(let col=0;col<=N;col++) {
        const west=Math.max(0,col-1), east=Math.min(N,col+1)
        const base=row*(N+1)
        const nx=(Q.getY(base+west)-Q.getY(base+east))/(axis[east]-axis[west])
        const nz=(Q.getY(north*(N+1)+col)-Q.getY(south*(N+1)+col))/dz
        const unit=1/Math.sqrt(nx*nx+1+nz*nz)
        normalGrid.setXYZ(base+col,nx*unit,unit,nz*unit)
      }
    }
    const slice = 180000 // floats a frame
    for (const attribute of Object.values(spare.attributes)) for (let at = 0; at < attribute.array.length; at += slice) {
      attribute.addUpdateRange(at, Math.min(slice, attribute.array.length - at))
      attribute.needsUpdate = true
      yield 'sent'
    }
    ;[front, spare] = [spare, front]
    front.setDrawRange(0, Infinity)
    spare.setDrawRange(0, 0)
    heights.set(nextHeights)
    hasTerrain=true
    terrainGrid.set(ox,oz,145)
    terrain.needsUpdate=true
  }
  function updateGround(x,z,immediate) {
    const distance=Math.hypot(x-terrainGrid.x,z-terrainGrid.y)
    if (immediate || (!pending && distance>=4.5)) pending=buildGround(x,z)
    if (!pending) return
    const deadline=performance.now()+1.6
    do {
      const step = pending.next()
      if (step.done) { pending=null; break }
      if (step.value && !immediate) break
    } while (immediate || distance>9 || performance.now()<deadline)
  }

  const jobs = layers
  const placed = []
  let grown, then = 0, nextBrowse = 0
  const hard = layers.filter(L => L.hard), trunks = hard.slice(0, 1)
  const solid = (p, room = .35, tall) => { // push p out of whatever is solid nearby: ask each rule what stands in the neighbouring cells. tall: only trunks, for what flies
    let hit = 0
    for (const L of tall ? trunks : hard) {
      const ox = Math.round(p.x / L.cell), oz = Math.round(p.z / L.cell)
      for (let ix = ox - 2; ix <= ox + 1; ix++) for (let iz = oz - 2; iz <= oz + 1; iz++) {
        const c = L.block(ix, iz)
        if (!c) continue
        const k = c.dx || c.dz ? sat(((p.x - c.x) * c.dx + (p.z - c.z) * c.dz) / (c.dx * c.dx + c.dz * c.dz)) : 0, qx = c.x + c.dx * k, qz = c.z + c.dz * k
        const far = Math.hypot(p.x - qx, p.z - qz), gap = c.r + room
        if (far < gap && far > 1e-4) { p.x = qx + (p.x - qx) / far * gap; p.z = qz + (p.z - qz) / far * gap; hit = 1 }
      }
    }
    if (!tall) {
      const v=valley(p.z)
      if (v && Math.abs(p.z-v.centre)<16 && Math.abs(p.x-v.x0)<58) {
        for (const rock of v.rocks) {
          if (rock.radius<.38 || Math.abs(rock.x-p.x)>2.5) continue
          const dx=p.x-rock.x,dz=p.z-rock.z,gap=room+.88*rock.radius
          const dist=Math.hypot(dx,dz)
          if (dist<gap && dist>.0001) {
            p.x=rock.x+dx*gap/dist
            p.z=rock.z+dz*gap/dist
            hit=1
          }
        }
      }
    }
    return hit
  }
  const details = state.mark ? traces(scene,state,surface) : () => {}
  const wildlife = [], point = new THREE.Vector3(), matrix = new THREE.Matrix4()
  function identify(camera, o) {
    if (!o || o.dead) return
    o.m.getMatrixAt(o.i, matrix)
    point.setFromMatrixPosition(matrix)
    point.y += (o.leg || 0) * o.s
    return {
      name:o.kind, range:point.distanceTo(camera.position), ...animalIdentity(state,o.family),
      at:[point.x,point.z].map(v => +v.toFixed(1)),
    }
  }
  let season, year, strike, falling, leafStage
  function refresh() {
    state.remember?.()
    grown = false
    for (const job of jobs) job.fx = NaN
  }
  // Keep the scenery the camera can see, with a margin, so a slow turn or a few steps need no fresh list.
  const seen = { at: new THREE.Vector3(1e9), facing: new THREE.Vector3(), fov: 0 }, facing = new THREE.Vector3(), frustum = new THREE.Frustum(), project = new THREE.Matrix4()
  function cull(camera) {
    camera.getWorldDirection(facing)
    const moved = seen.at.distanceToSquared(camera.position) > .3 || seen.facing.dot(facing) < .9994 || seen.fov !== camera.fov + camera.aspect
    if (moved) { seen.at.copy(camera.position); seen.facing.copy(facing); seen.fov = camera.fov + camera.aspect }
    frustum.setFromProjectionMatrix(project.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()))
    const planes = frustum.planes, { x, y, z } = camera.position, coarse = (state.balanced ? 32 : 52) * Math.tan(27 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360)
    culling = true
    for (const L of layers) if (!L.move && (moved || L.fresh)) {
      L.fresh = false
      for (const m of L.meshes) {
        const A = m.instanceMatrix.array, C = m.instanceColor?.array, { center, radius } = m.ball, [near, far] = m.view
        for (const v of m.view) {
          if (v.instanceMatrix.count < m.count || (C && !v.instanceColor)) {
            v.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(144), 3).setUsage(THREE.DynamicDrawUsage)
            widen(v, Math.max(48, m.instanceMatrix.count))
          }
          v.count = 0
        }
        for (let i = 0, k = 0; i < m.count; i++, k += 16) {
          const px = A[k] * center.x + A[k + 4] * center.y + A[k + 8] * center.z + A[k + 12], py = A[k + 1] * center.x + A[k + 5] * center.y + A[k + 9] * center.z + A[k + 13], pz = A[k + 2] * center.x + A[k + 6] * center.y + A[k + 10] * center.z + A[k + 14]
          const away = Math.hypot(px - x, py - y, pz - z), r = radius * 1.12 * Math.sqrt(Math.max(A[k] ** 2 + A[k + 1] ** 2 + A[k + 2] ** 2, A[k + 4] ** 2 + A[k + 5] ** 2 + A[k + 6] ** 2)) + .7 + away * .04
          let out = false
          for (let p = 0; p < 4 && !out; p++) { const { normal: n, constant } = planes[p]; out = n.x * px + n.y * py + n.z * pz + constant < -r }
          if (out) continue
          const v = far && Math.hypot(A[k + 12] - x, A[k + 14] - z) > coarse ? far : near, to = v.count++, M = v.instanceMatrix.array, D = v.instanceColor.array
          for (let q = 0; q < 16; q++) M[to * 16 + q] = A[k + q]
          D[to * 3] = C[i * 3]; D[to * 3 + 1] = C[i * 3 + 1]; D[to * 3 + 2] = C[i * 3 + 2]
        }
        for (const v of m.view) if (v.count) { send(v.instanceMatrix, v.count); send(v.instanceColor, v.count) }
      }
    }
  }
  return Object.assign((x, z, t, day) => {
    const stage=Math.round((state.cover?.Winter || 0)*12)
    if (leafStage!==stage) {
      leafStage=stage
      layers[0].meshes.forEach((m,i) => {
        if ([0,4].includes(Math.floor(i/4))) return
        const { mats, geometry, lite } = layers[0].forms[i], leaf = mats.indexOf('leaf')
        for (const g of [geometry, lite]) {
          const group = g.groups.find(g=>g.materialIndex===leaf)
          if (!group) continue
          group.full ??= group.count
          group.count = stage > (i%4)*3+Math.floor(i/8) ? 0 : group.full
        }
      })
    }
    if (season !== state.current || year !== Math.floor(state.years)) {
      if (year !== Math.floor(state.years)) population.tick()
      if (grown) for (const i of season !== state.current ? [0,4,6,8,10,11,12,13,16,20,21,22] : [0,6,8,20,21,22]) {
        layers[i].fx = NaN
        layers[i].seen.clear()
      }
      season = state.current
      year = Math.floor(state.years)
    }
    const dt = Math.min(t - then, .1); then = t // day: 0 at night; sleeps says who keeps which hours
    if (state.nibbled && t>=nextBrowse && !state.lapse) {
      layers[3].fx=NaN
      state.nibbled=false
      nextBrowse=t+9
    }
    updateGround(x,z,!grown)
    for (const j of jobs) if (!(Math.hypot(x - j.fx, z - j.fz) < j.step)) { // one refill a frame once grown, so no frame carries them all
      j.fill(j.fx = x, j.fz = z)
      if (grown) break
    }
    grown = 1
    if (strike !== state.strike) {
      strike = state.strike
      const tree = state.trees.find(a => Math.abs(a.x-trail(a.z)) > 7 && a.s > .7)
      if (tree && hash(Math.floor(tree.x),Math.floor(tree.z),Math.floor(strike)+818)<.27) falling = {...tree,start:t}
    }
    if (falling) {
      const a = falling, progress = sat((t-a.start)/3)
      a.matrix.decompose(d.position,d.quaternion,d.scale)
      d.rotation.set(0, a.x > trail(a.z) ? Math.PI : 0, progress**2 * Math.PI / 2,'YXZ')
      d.updateMatrix()
      if (state.trees.some(b=>b.key===a.key && b.i===a.i && b.m===a.m)) {
        a.m.setMatrixAt(a.i,d.matrix)
        send(a.m.instanceMatrix, a.m.count)
        layers[0].fresh = true
      }
      if (progress === 1) {
        state.fallen[a.key] = state.years
        layers[0].seen.clear()
        layers[0].fx = NaN
        falling = null
      }
    }
    placed.length = 0
    state.herds = [layers[20].live,layers[21].live,layers[22].live]
    state.rabbits = layers[21].live
    state.foxes = layers[22].live
    state.nests = layers[17].live
    state.bird = null
    wildlife.length = 1 // zero is the scenery
    let herd = 0
    for (const L of layers) if (L.move) {
      for (const o of L.live) { d.rotation.set(0, 0, 0, 'XYZ'); d.scale.setScalar(L.sleeps ? o.s * sat(.5 + L.sleeps * (day * 3 - 1)) : o.s)
        // A year can end before the next scheduled herd refresh.
        if (o.family && !o.family.home.members.includes(o.family.member)) o.dead = true
        if (o.dead) {
          d.scale.setScalar(0)
          d.updateMatrix()
          o.m.setMatrixAt(o.i,d.matrix)
          continue
        }
        if (o.kind) {
          o.m.geometry.attributes.animal.setX(o.i, wildlife.length)
          wildlife.push(o)
        }
        if (o.rig) o.row = Math.min(HERD - 1, herd++)
        const posed = L.move(d, o, t, dt, x, z, solid, placed, day, state)
        if (L === layers[17]) {
          if (o.nest && !state.trees.some(a=>a.key===o.treeKey)) o.nest=null
          const near = Math.hypot((o.nest?.x ?? o.x)-x,(o.nest?.z ?? o.z)-z)
          const foxNear = near<30 && state.foxes.some(a=>Math.hypot(a.px-o.x,a.pz-o.z)<5)
          if ((near<5+state.speed || foxNear || state.flash>.2) && !o.scatter) o.scatter = t
          if (o.scatter && t-o.scatter>4 && near>8 && !foxNear) o.scatter = 0
          const lift = o.scatter ? sat((t-o.scatter)*1.7) : 0
          const approach = sat((Math.sin(t*.18 + o.h*76) - .4)*3) * (1-lift)
          o.visit ??= approach
          o.visit += (approach - o.visit) * ease(o.scatter ? 6 : 2.2, dt)
          const visit = o.visit * o.visit * (3 - 2 * o.visit)
          if (o.h < .45 && !o.nest) {
            const tree = state.trees.find(a=>a.s>.6 && Math.hypot(a.x-o.x,a.z-o.z)<6)
            if (tree) {
              o.treeKey=tree.key
              o.nest = new THREE.Vector3(tree.x+tree.radius, tree.y+3.6, tree.z)
            }
          }
          const down = o.stand * o.s
          // Pick one landing spot per visit so the bird cannot jump between nest and ground.
          if (visit < .01 || !o.landing) {
            o.forage = o.nest && !state.winter && Math.sin(t*.09+o.h*23)<0
            o.sits = !o.forage && o.nest
            o.landing = (o.sits && o.nest.clone().setY(o.nest.y - .1 + down)) || (o.ground ??= new THREE.Vector3(o.x,height(o.x,o.z)+down,o.z))
          }
          perch.rotation.set(0,o.h*6.28,0)
          let settle = visit, hop = 0
          if (!o.sits) { // on the ground: two quick hops, a look round, a peck or two, and off again
            const beat = t * .62 + o.h * 31, n = Math.floor(beat), k = beat - n, to = i => [o.ground.x + .34 * Math.sin(i * 2.4 + o.h * 9) * (1 + i % 3 * .5), o.ground.z + .34 * Math.cos(i * 1.7 + o.h * 5) * (1 + i % 2)]
            const [ax, az] = to(n), [bx, bz] = to(n + 1), go = sat(k / .3), step = go < .5 ? 2 * go * go : 1 - 2 * (1 - go) ** 2
            perch.position.set(ax + (bx - ax) * step, 0, az + (bz - az) * step)
            perch.position.y = height(perch.position.x, perch.position.z) + down + Math.abs(Math.sin(go * Math.PI * 2)) * .05 * (go < 1)
            const peck = k > .42 && hash(n, 7, 33) < .7 ? Math.max(0, Math.sin((k - .42) * 21)) ** 2 : 0
            hop = go < 1 ? Math.sin(go * Math.PI * 4) * .1 : 0
            perch.rotation.set(peck * 1.05 + hop, Math.atan2(bx - ax, bz - az) + (k > .42 ? Math.sin(n * 5) * .6 * sat((k - .42) * 8) : 0), 0, 'YXZ')
            d.position.lerp(perch.position, settle)
          } else d.position.lerp(o.landing, settle)
          d.quaternion.slerp(perch.quaternion, visit)
          // It brakes with wings wide before it touches down, and springs up beating hard.
          const flare = sat(visit * 3) * sat((1 - visit) * 12)
          o.drive = Math.max(o.drive, flare); o.shut *= 1 - sat(visit * 4)
          o.down = THREE.MathUtils.smoothstep(visit, .93, 1)
          d.rotateX(-flare * .5)
          // Carry the previous orientation across abrupt changes in the flight path.
          o.facing ??= d.quaternion.clone()
          o.facing.rotateTowards(d.quaternion, dt * (o.down > .9 ? 14 : 5))
          d.quaternion.copy(o.facing)
          if (o.scatter) d.position.y += 2*Math.sin(Math.PI*lift)
          d.position.y = Math.max(height(d.position.x,d.position.z)+down,d.position.y)
          const dx=d.position.x-x, dz=d.position.z-z, range=Math.hypot(dx,dz)
          if (!state.bird || range < state.bird.range) state.bird = {range,pan:(dx*Math.cos(state.yaw)-dz*Math.sin(state.yaw))/Math.max(1,range)}
        }
        d.updateMatrix(); o.m.setMatrixAt(o.i, d.matrix)
        if (o.wings) o.m.geometry.attributes.flight.setXYZW(o.i, o.beat % 6.2832, o.drive, o.shut, o.down || 0)
        if (posed) o.m.geometry.attributes.skeleton.setX(o.i, o.row + Math.min(.9, o.leg / 2)) // the fraction carries its size, for the grain of its coat
      }
      for (const m of L.meshes) {
        if (!m.count) continue
        const { skeleton, animal, flight } = m.geometry.attributes
        for (const a of [m.instanceMatrix, skeleton, animal, flight]) send(a, m.count)
      }
    }
    bones.clearUpdateRanges()
    for (let row = 0; row < Math.min(HERD, herd); row++) bones.addUpdateRange(row * ROW * 4, ROW * 4) // an upload covers one row at most
    if (herd) bones.needsUpdate = true
    // A fox can catch its prey after the rabbit layer has already updated.
    for (const animal of state.rabbits) if (animal.dead) {
      matrix.makeScale(0,0,0)
      animal.m.setMatrixAt(animal.i,matrix)
    }
    details(x,z,t,day)
  }, { refresh, identify, wildlife, cull, collide: solid, terrain, terrainGrid })
}
