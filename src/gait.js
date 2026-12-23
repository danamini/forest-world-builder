// How a beast carries itself. The mind in world.js decides where to go; this decides which foot goes there.
// A hoof that is down stays exactly where it landed until its turn to lift, so nothing slides, on a slope or in a turn.
// Everything is worked out in the animal's own frame (x right, y up, z ahead), then written as one matrix per bone.
import * as THREE from 'three'
import { sat } from './noise.js'
import { PELVIS, CHEST, NECK, NAPE, HEAD, JAW, EAR, TAIL, LEG, BONES } from './anatomy.js'

const { sin, cos, atan2, sqrt, hypot, abs, min, max, floor, PI, acos, exp } = Math, TAU = PI * 2
const lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => (x = sat((x - a) / (b - a))) * x * (3 - 2 * x), clamp = (v, m) => max(-m, min(m, v))
export const ROW = BONES * 3, HERD = 384 // texels a skeleton takes, three to a bone, and how many skeletons fit
export const bones = new THREE.DataTexture(new Float32Array(ROW * 4 * HERD), ROW, HERD, THREE.RGBAFormat, THREE.FloatType)

// When each foot comes down, as a share of the stride: front +x, front -x, hind +x, hind -x.
const WALK = [.75, .25, .5, 0], TROT = [0, .5, .5, 0], GALLOP = [.47, .59, .1, 0], HOP = [.5, .6, .03, 0]

// A critically damped spring: stable at any frame rate, and it never overshoots into a jerk.
function spring(s, i, target, rate, dt) {
  const d = s[i] - target, e = exp(-rate * dt), k = (s[i + 1] + rate * d) * dt
  s[i] = target + (d + k) * e
  s[i + 1] = (s[i + 1] - rate * k) * e
  return s[i]
}
// Names for the sprung values; each takes two slots, value and speed.
const names = ['neck', 'nape', 'head', 'look', 'tilt', 'feed', 'graze', 'earL', 'earR', 'foldL', 'foldR', 'tail', 'swish', 'whip', 'rear', 'lean', 'bend', 'trot', 'gallop', 'pitch', 'duty', 'crouch', 'p0', 'p1', 'p2', 'p3', 'run']
const S = Object.fromEntries(names.map((n, i) => [n, i * 2]))

const R = Array.from({ length: BONES }, () => new Float64Array(9)), P = Array.from({ length: BONES }, () => new Float64Array(3)) // posed turn and pivot of each bone
const wrap = v => v - floor(v), afoot = pace => pace > .07

// Turn = yaw, then pitch (nose up), then roll.
function turn(m, yaw, pitch, roll = 0) {
  const a = sin(yaw), b = cos(yaw), c = sin(pitch), d = cos(pitch), e = sin(roll), f = cos(roll)
  m[0] = b * f - a * c * e; m[1] = -b * e - a * c * f; m[2] = a * d
  m[3] = d * e; m[4] = d * f; m[5] = c
  m[6] = -a * f - b * c * e; m[7] = a * e - b * c * f; m[8] = b * d
}
function times(out, a, b) {
  for (let i = 0; i < 9; i += 3) for (let j = 0; j < 3; j++) T[i + j] = a[i] * b[j] + a[i + 1] * b[j + 3] + a[i + 2] * b[j + 6]
  out.set(T)
}
const T = new Float64Array(9), Q = new Float64Array(9), v = new Float64Array(3)
// Where a rest point goes when bone b carries it.
function carry(out, b, pivot, p) {
  const m = R[b], o = P[b], x = p[0] - pivot[0], y = p[1] - pivot[1], z = p[2] - pivot[2]
  out[0] = o[0] + m[0] * x + m[1] * y + m[2] * z; out[1] = o[1] + m[3] * x + m[4] * y + m[5] * z; out[2] = o[2] + m[6] * x + m[7] * y + m[8] * z
  return out
}
function write(data, row, b, pivot, scale = 1) {
  const m = R[b], o = P[b], at = (row * ROW + b * 3) * 4
  for (let i = 0; i < 3; i++) {
    const j = i * 3, k = at + i * 4
    data[k] = m[j] * scale; data[k + 1] = m[j + 1]; data[k + 2] = m[j + 2]
    data[k + 3] = o[i] - (m[j] * scale * pivot[0] + m[j + 1] * pivot[1] + m[j + 2] * pivot[2])
  }
}
// The turn that swings a bone from its rest direction to its posed one.
function swing(m, ux, uy, uz, wx, wy, wz) {
  const a = 1 / (hypot(ux, uy, uz) || 1), b = 1 / (hypot(wx, wy, wz) || 1)
  ux *= a; uy *= a; uz *= a; wx *= b; wy *= b; wz *= b
  const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, c = ux * wx + uy * wy + uz * wz, k = 1 / max(.02, 1 + c)
  m[0] = c + x * x * k; m[1] = x * y * k - z; m[2] = x * z * k + y
  m[3] = x * y * k + z; m[4] = c + y * y * k; m[5] = y * z * k - x
  m[6] = x * z * k - y; m[7] = y * z * k + x; m[8] = c + z * z * k
}

export function gait(rig, h) {
  const s = new Float64Array(names.length * 2)
  for (const [k, value] of [['neck', rig.ease[0]], ['nape', rig.ease[1]], ['head', rig.ease[2]], ['duty', .65]]) s[S[k]] = value
  WALK.forEach((p, i) => (s[S['p' + i]] = p))
  return { s, phase: h * 7.3, seed: h * 61, active: 0, sat: 0, feet: null, vx: 0, vz: 0, spin: 0, flick: [0, 0], muzzle: [0, 0], shade: 1 }
}

const hand = new Float64Array(3), root = new Float64Array(3), hips = new Float64Array(12), support = new Float64Array(2), soil = new Float64Array(4)

// o: the animal, with px, pz, yaw, s; now what it is doing. ground(x, z): height of the soil.
export function pose(o, rig, dt, t, ground, data, row, act) {
  const g = o.gait, s = g.s, k = 1 / o.s, L = rig.hip * o.s, fx = sin(o.yaw), fz = cos(o.yaw)
  const spring_ = (name, target, rate) => spring(s, S[name], target, rate, dt)
  // ---------------- pace: the same rule of thumb biologists use, stride length from speed and leg length
  const ease = 1 - exp(-10 * dt)
  g.vx += (act.vx - g.vx) * ease; g.vz += (act.vz - g.vz) * ease; g.spin += (act.spin - g.spin) * ease
  const speed = hypot(g.vx, g.vz), arc = abs(g.spin) * rig.length * o.s * .55, pace = max(speed, arc), froude = pace * pace / (9.8 * L)
  const gallop = rig.hop ? 1 : spring_('gallop', smooth(2.1, 3.3, froude), 7), trot = rig.hop ? 0 : spring_('trot', smooth(.42, .72, froude), 6)
  const run = spring_('run', smooth(1.5, 9, froude), 6)
  g.pace = !afoot(pace) ? 'standing' : rig.hop ? (run > .3 ? 'bounding' : 'hopping') : gallop > .5 ? 'gallop' : trot > .5 ? 'trot' : 'walk'
  const duty = spring_('duty', rig.hop ? lerp(.44, .19, smooth(.5, 14, froude)) : lerp(lerp(.66, .46, trot), .27, gallop), 9)
  for (let i = 0; i < 4; i++) {
    if (rig.hop) { s[S.p0 + i * 2] = HOP[i]; continue }
    // Slide each footfall toward the new gait the short way round the circle.
    const want = gallop > .5 ? GALLOP[i] : trot > .5 ? TROT[i] : WALK[i], now = s[S.p0 + i * 2]
    spring(s, S.p0 + i * 2, now + wrap(want - now + .5) - .5, 5, dt)
  }
  const stride = max(rig.hop ? 2.4 * L : .5 * L, (rig.hop ? 5.2 : 2.35) * L * max(.02, froude) ** (rig.hop ? .3 : .34))
  // ---------------- feet
  const place = (i, ahead, out) => { // where foot i belongs under a body moved on by this many seconds
    const leg = rig.legs[i], toe = leg.joints[4], yaw = o.yaw + g.spin * ahead, a = sin(yaw), b = cos(yaw)
    const x = toe[0] * o.s * (1 - .42 * max(run, .55 * trot)), z = (toe[2] + (leg.hind ? 1 : -1) * .06 * rig.h * run - (rig.hop && leg.hind ? .24 * rig.h * s[S.crouch] : 0) - (rig.hop && !leg.hind ? .2 * rig.h * (1 - s[S.crouch]) : 0)) * o.s // a resting rabbit draws itself together
    out[0] = o.px + g.vx * ahead + x * b + z * a; out[2] = o.pz + g.vz * ahead - x * a + z * b
    return out
  }
  if (!g.feet || hypot(g.feet[0].x - o.px, g.feet[0].z - o.pz) > rig.h * o.s * 3.4) {
    g.feet = rig.legs.map((_, i) => { place(i, 0, hand); const jx = (sin(g.seed * (i + 2) * 3.1)) * .07 * L
      return { x: hand[0] + jx * fx, z: hand[2] + jx * fz, y: ground(hand[0] + jx * fx, hand[2] + jx * fz), u: 1, fromX: 0, fromZ: 0, fromY: 0, turns: floor(g.phase - s[S.p0 + i * 2] + 1 - duty) } })
    g.front = g.back = null
  }
  const rear = spring_('rear', act.rear || 0, act.rear ? 5 : 7)
  let astray = 0, air = 0
  for (let i = 0; i < 4; i++) {
    const f = g.feet[i]
    if (f.u < 1) { air++; continue }
    place(i, 0, hand)
    astray = max(astray, hypot(hand[0] - f.x, hand[2] - f.z))
  }
  const moving = afoot(pace)
  if (moving || astray > .2 * L) g.active = 1
  else if (!air && astray < .11 * L) g.active = 0
  const rate = g.active ? max(rig.hop ? 1.7 : .62 / sqrt(L), pace / stride) : 0, period = 1 / max(.05, rate)
  g.phase += rate * dt
  const aloft = (1 - duty) * (g.active ? period : .5) // seconds a foot spends in the air
  for (let i = 0; i < 4; i++) {
    const f = g.feet[i], leg = rig.legs[i], turns = floor(g.phase - s[S.p0 + i * 2] + 1 - duty)
    if (f.u >= 1) { place(i, 0, hand); f.astray = hypot(hand[0] - f.x, hand[2] - f.z) }
    // Once it has stopped, only a foot left behind has a step to finish.
    if (g.active && turns > f.turns && f.u >= .85 && (moving || f.astray > .07 * L)) { f.u = 0; f.fromX = f.x; f.fromZ = f.z; f.fromY = f.y; f.lift = act.wade ? 1.4 : 1 }
    f.turns = turns
    // A foot dragged past its reach steps out of turn.
    if (f.u >= 1 && f.astray > .95 * (leg.upper + leg.lower + leg.cannon) * o.s) { f.u = 0; f.fromX = f.x; f.fromZ = f.z; f.fromY = f.y; f.lift = 1 }
    if (f.u < 1) {
      f.u = min(1, f.u + dt / max(.09, aloft))
      const left = (1 - f.u) * aloft + (moving ? min(duty * period * .5, .52 * (leg.upper + leg.lower + leg.cannon) * o.s / max(.05, speed)) : 0)
      place(i, left, hand)
      const u = f.u, along = lerp(u, u * u * (3 - 2 * u), .75)
      f.x = lerp(f.fromX, hand[0], along); f.z = lerp(f.fromZ, hand[2], along)
      const floor_ = ground(f.x, f.z), high = L * lerp(lerp(.12, .17, trot), .27, gallop * max(run, .5)) * sat(.45 + pace / (.6 * sqrt(L)))* f.lift
      const base = lerp(f.fromY, floor_, along)
      f.y = max(floor_, base + high * sin(PI * u ** (leg.hind ? .85 : .78)) ** 1.15)
      if (u >= 1) f.y = floor_
    }
  }
  // ---------------- the trunk rides on the soil under each pair of feet
  for (let i = 0; i < 4; i++) { place(i, 0, hand); soil[i] = g.feet[i].u >= 1 ? g.feet[i].y : ground(hand[0], hand[2]) }
  const follow = 1 - exp(-(9 + speed * 2.5) * dt), fore = (soil[0] + soil[1]) / 2, aft = (soil[2] + soil[3]) / 2
  g.front = g.front == null ? fore : g.front + (fore - g.front) * follow
  g.back = g.back == null ? aft : g.back + (aft - g.back) * follow
  const level = (g.front + g.back) / 2, up = (g.front - level) * k, down = (g.back - level) * k, slope = atan2(up - down, rig.length)
  // Legs are struts in a walk and springs in a run, so the body is highest over a walking foot and lowest over a running one.
  const heave = [0, 0], sway = [0, 0], bound = (act.bound ?? .1) * lerp(.55, 1, run) * gallop
  for (let i = 0; i < 4; i++) {
    const w = TAU * (g.phase - s[S.p0 + i * 2] - duty / 2), end = rig.legs[i].hind
    heave[end] += cos(w * 2) * .5 * lerp(.011, -.022, trot) * (1 - gallop) - cos(w) * .5 * gallop * bound * .32
    sway[end] += cos(w) * .5 * rig.legs[i].side * (1 - gallop)
  }
  const live = spring_('crouch', g.active ? sat(pace / (.5 * sqrt(L))) : 0, 7), H = rig.h
  const beat = TAU * (g.phase - .07), arch = gallop * live * (rig.hop ? .2 : rig.deer ? .13 : .22) * lerp(.6, 1, run) * cos(beat)
  const rock = gallop * live * lerp(.07, .13, run) * sin(beat - .3)
  const breath = sin(t * (rig.hop ? 5.2 : 2.1) * (1 + run) + g.seed), idle = 1 - live
  const shift = idle * sin(t * .37 + g.seed) * sin(t * .23 + g.seed * 2) * .012 * H
  const lean = spring_('lean', clamp(speed * g.spin / 9.8 * .7, .32), 6), bend = spring_('bend', clamp(g.spin * .14, .22), 6)
  const duck = act.feeding * (rig.hop ? .02 : .025) * H
  const lift = gallop * live * bound * H * .7 * (rig.hop ? .5 - .5 * cos(TAU * (g.phase - .1)) : .5 - .5 * cos(TAU * 2 * (g.phase - .16)) * .8)
  turn(R[PELVIS], -bend * .8 + sway[1] * .035 * live, slope * .8 + rock + arch + rear * .3, -lean - sway[1] * .05 * live)
  turn(R[CHEST], bend * .8 - sway[0] * .02 * live, slope * .8 + rock - arch * .8 + rear * .78 - act.feeding * .03, -lean - sway[0] * .035 * live)
  const hunch = rig.hop ? idle * (1 - rear) * (1 - act.feeding * .4) : 0
  const crouch = (gallop * .035 + trot * .015) * live * H
  P[PELVIS][0] = sway[1] * -.014 * H * live + shift; P[PELVIS][1] = rig.pelvis[1] + down + heave[1] * H * live + lift - crouch - rear * .06 * H + rock * (rig.pelvis[2])
  P[PELVIS][2] = rig.pelvis[2] + arch * .16 * H
  P[CHEST][0] = sway[0] * -.012 * H * live + shift; P[CHEST][2] = rig.chest[2] - arch * .12 * H - hunch * .17 * H - rear * .3 * H * (rig.hop ? 1 : .5)
  P[CHEST][1] = rig.chest[1] + up + heave[0] * H * live + lift - crouch - duck + hunch * .07 * H + rear * .42 * H + rock * (rig.chest[2]) + breath * .0014 * H * idle
  // Let the trunk sink where a planted foot would otherwise be pulled off the ground.
  const local = (f, out) => { const dx = (f.x - o.px) * k, dz = (f.z - o.pz) * k; out[0] = dx * fz - dz * fx; out[1] = (f.y - level) * k; out[2] = dx * fx + dz * fz; return out }
  support[0] = support[1] = 0
  for (let i = 0; i < 4; i++) {
    const leg = rig.legs[i], f = g.feet[i], b = leg.hind ? PELVIS : CHEST
    carry(root, b, leg.hind ? rig.pelvis : rig.chest, leg.joints[0])
    if (!leg.hind) { // the shoulder blade glides over the ribs, which is where a foreleg finds half its reach
      local(f, hand)
      root[2] += clamp((hand[2] - leg.joints[4][2]) * .42, .13 * H)
    }
    hips.set(root, i * 3)
    if (f.u < 1 || (rear > .1 && !leg.hind)) continue
    local(f, hand)
    const reach = (leg.upper + leg.lower + leg.cannon) * .975, rise = leg.joints[3][1], dz = hand[2] + (leg.joints[3][2] - leg.joints[4][2]) - root[2]
    const sink = hand[1] + rise + sqrt(max(0, reach * reach - dz * dz)) - root[1]
    // Pushed off to the end of its reach, a foot leaves the ground.
    if (dz < 0 && sink < -.045 * H * (1 + run)) { f.u = 0; f.fromX = f.x; f.fromZ = f.z; f.fromY = f.y; f.lift = 1; continue }
    support[leg.hind] = min(support[leg.hind], sink)
  }
  for (const e of [0, 1]) support[e] = max((rig.hop ? -.08 : -.16) * H, support[e])
  P[CHEST][1] += support[0]; P[PELVIS][1] += support[1]
  for (let i = 0; i < 4; i++) hips[i * 3 + 1] += support[rig.legs[i].hind]
  write(data, row, PELVIS, rig.pelvis); write(data, row, CHEST, rig.chest, 1 + .012 * breath)

  // ---------------- neck and head: aimed in the world, so they stay level while the shoulders work beneath them
  const base = carry(P[NECK], CHEST, rig.chest, rig.neck), mood = act.mood
  const nod = live * (1 - gallop) * .045 * sin(TAU * 2 * (g.phase + .06)) + gallop * live * .07 * sin(beat + .8)
  const want = mood === 'alert' ? rig.alert : mood === 'run' ? rig.gallop : mood === 'walk' ? rig.stride : rig.ease
  const quick = mood === 'alert' ? 9 : mood === 'run' ? 8 : 4.2
  let a = spring_('neck', want[0] + rear * .25, quick) + nod + slope * .35, b = spring_('nape', want[1] + rear * .1, quick * 1.1) + nod * .6 + slope * .2, c = spring_('head', want[2], quick * 1.15) - nod * .35
  const feed = spring_('feed', act.feeding, act.feeding ? 3.1 : 5.5)
  const look = spring_('look', act.look, mood === 'alert' ? 8.5 : 5)
  if (feed > .002) { // lower the muzzle until it meets the ground beneath it, wherever that is
    const u = s[S.graze], A = lerp(rig.restNeck, rig.hop ? -.35 : -.98, u), B = lerp(rig.restNape, rig.hop ? -.6 : -1.22, u), C = lerp(rig.restHead, rig.hop ? -.75 : -1.12, u)
    a = lerp(a, A, feed); b = lerp(b, B, feed); c = lerp(c, C + act.tug * .16, feed)
  }
  const waist = bend * .8
  turn(Q, waist + look * .34, a - rig.restNeck, 0); R[NECK].set(Q)
  write(data, row, NECK, rig.neck)
  carry(P[NAPE], NECK, rig.neck, rig.nape)
  turn(R[NAPE], waist + look * .72, b - rig.restNape, look * .06)
  write(data, row, NAPE, rig.nape)
  carry(P[HEAD], NAPE, rig.nape, rig.head)
  turn(R[HEAD], waist + look, c - rig.restHead, spring_('tilt', act.tilt || 0, 7) + look * .05)
  write(data, row, HEAD, rig.head)
  carry(hand, HEAD, rig.head, rig.nose)
  g.muzzle[0] = o.px + (hand[0] * fz + hand[2] * fx) * o.s; g.muzzle[1] = o.pz + (-hand[0] * fx + hand[2] * fz) * o.s
  g.muzzleY = level + hand[1] * o.s
  if (feed > .15) {
    const gap = (g.muzzleY - ground(g.muzzle[0], g.muzzle[1])) * k - (rig.hop ? .1 : .03) * H + act.tug * .02 * H
    s[S.graze] = max(.2, min(1.18, s[S.graze] + clamp(gap / H * 1.4, .6) * (1 - exp(-7 * dt))))
  } else s[S.graze] = max(.75, s[S.graze])
  carry(P[JAW], HEAD, rig.head, rig.jaw)
  turn(Q, act.chew * .05, -max(0, act.jaw) * .17); times(R[JAW], R[HEAD], Q); write(data, row, JAW, rig.jaw)
  // Ears turn on their own: one can listen behind while the other listens ahead.
  for (const i of [0, 1]) {
    const side = i ? -1 : 1, name = i ? 'earR' : 'earL', fold = i ? 'foldR' : 'foldL'
    if (t > g.flick[i]) { g.flick[i] = t + 1.2 + 5 * wrap(sin(t * 12.7 + i * 5 + g.seed) * 43.7); g['turn' + i] = wrap(sin(t * 3.7 + i + g.seed) * 91.3); g['snap' + i] = g['turn' + i] > .62 ? t : -9 }
    const snap = t - (g['snap' + i] ?? -9), shake = snap < .28 ? sin(snap * 45) * (1 - snap / .28) : 0, r = g['turn' + i] ?? .3
    const face = mood === 'alert' ? -.35 + r * .3 : mood === 'run' ? .5 : r * 1.15 - .2, back = mood === 'run' ? .85 : mood === 'alert' ? -.08 : .1 + r * .28 + feed * .12
    turn(Q, side * (spring_(name, face, 11) + shake * .5), -spring_(fold, back, 10) * (rig.hop ? 1.15 : .7) - shake * .15, 0)
    times(R[EAR + i], R[HEAD], Q)
    v[0] = rig.ear[0] * side; v[1] = rig.ear[1]; v[2] = rig.ear[2]
    carry(P[EAR + i], HEAD, rig.head, v); write(data, row, EAR + i, v)
  }
  // ---------------- tail: each joint chases the one before
  const flag = rig.deer ? (mood === 'run' ? 2.2 : mood === 'alert' ? .3 : 0) : rig.hop ? 0 : mood === 'run' ? .5 : live * .28
  const flip = rig.deer && wrap(t * .21 + g.seed) < .07 ? sin(t * 26) * .55 * (1 - run) : 0
  const wag = rig.deer ? flip : rig.hop ? 0 : (.1 + .1 * live) * sin(TAU * g.phase + 1) * live + .12 * idle * sin(t * .8 + g.seed) - bend * 1.6
  const raise = spring_('tail', flag, 7), swish = spring_('swish', wag, rig.deer ? 26 : 7), whip = spring_('whip', s[S.swish], rig.deer ? 22 : 4.5)
  let above = PELVIS, joint = rig.pelvis
  for (let i = 0; i < 3; i++) {
    const bob = rig.deer || rig.hop ? 0 : .05 * live * sin(TAU * 2 * g.phase - i * 1.1)
    turn(Q, lerp(swish, whip, i / 2) * (.6 + .3 * i), -raise * [.62, .3, .08][i] + bob)
    times(R[TAIL + i], R[above], Q)
    carry(P[TAIL + i], above, joint, rig.tail[i]); write(data, row, TAIL + i, rig.tail[i])
    above = TAIL + i; joint = rig.tail[i]
  }

  // ---------------- legs: put the foot where it is, then fold everything above it to fit
  for (let i = 0; i < 4; i++) {
    const leg = rig.legs[i], f = g.feet[i], b = LEG + i * 4, J = leg.joints, hx = hips[i * 3], top = hips[i * 3 + 1], tz = hips[i * 3 + 2]
    local(f, hand)
    let x = hand[0], y = hand[1], z = hand[2], u = f.u
    if (!leg.hind && rear > .02) { // forepaws hang against the chest when it sits up
      carry(v, CHEST, rig.chest, J[4]); const w = smooth(.05, .5, rear)
      x = lerp(x, v[0] * .8, w); y = lerp(y, v[1] + .12 * H, w); z = lerp(z, v[2] - .16 * H, w); u = lerp(u, .5, w)
    }
    const fold = u < 1 ? sin(PI * u ** .8) : 0, busy = lerp(lerp(.55, .8, trot), 1.15, gallop) * sat(.35 + pace / sqrt(L))
    let toe = leg.toe - fold * (leg.hind ? .75 : 1.25) * busy
    // The heel comes up last: near the end of its stance the foot rolls forward over the toe.
    const trail = atan2(z - (J[4][2] - J[3][2]) - tz, top - y - J[3][1]) - leg.line
    if (u >= 1) toe += min(0, trail + .24) * (rig.hop && leg.hind ? 1.6 : 1.1)
    let kz = z - sin(toe) * leg.foot, ky = y + cos(toe) * leg.foot
    const line = atan2(kz - tz, top - ky) - leg.line
    // The cannon swings with the leg. Knees fold forward and hocks fold back.
    const squash = sat(1 - hypot(kz - tz, top - ky) / ((leg.upper + leg.lower + leg.cannon) * .97))
    const restSquash = leg.squash ??= sat(1 - hypot(J[3][2] - J[0][2], J[0][1] - J[3][1]) / ((leg.upper + leg.lower + leg.cannon) * .97))
    const give = max(-restSquash, squash - restSquash)
    let shank = leg.shank - line * (leg.hind ? .62 : .95) + (leg.hind ? -1 : 1) * (fold * (leg.hind ? .22 : .8) * busy + give * (leg.hind ? 1.5 : 1.1))
    if (rig.hop && leg.hind) shank = leg.shank + live * (fold * -.15 + sat(-line) * 1.25) // the long foot peels off the ground from the heel
    let cz = kz + sin(shank) * leg.cannon, cy = ky + cos(shank) * leg.cannon
    // Two bones, one triangle: hip or shoulder, stifle or elbow, hock or knee.
    let dz = cz - tz, dy = cy - top, d = hypot(dz, dy)
    const most = (leg.upper + leg.lower) * .998, least = abs(leg.upper - leg.lower) * 1.04
    // Out of reach, the cannon straightens toward the hip. Too close, it leans further over. The foot gives way last.
    for (let n = 0; n < 5 && (d > most || d < least); n++) {
      const straight = atan2(tz - kz, top - ky)
      shank += d > most ? (straight - shank) * .6 : (shank > straight ? .3 : -.3)
      cz = kz + sin(shank) * leg.cannon; cy = ky + cos(shank) * leg.cannon; dz = cz - tz; dy = cy - top; d = hypot(dz, dy)
    }
    if (d > most || d < least) {
      const to = d > most ? most : least, q = to / (d || 1), ez = tz + dz * q, ey = top + dy * q
      kz += ez - cz; ky += ey - cy; z += ez - cz; y += ey - cy; cz = ez; cy = ey; dz = cz - tz; dy = cy - top; d = to
    }
    const inner = acos(max(-1, min(1, (leg.upper ** 2 + d * d - leg.lower ** 2) / (2 * leg.upper * d)))), aim = atan2(dz, -dy) + (leg.hind ? inner : -inner)
    const ez = tz + sin(aim) * leg.upper, ey = top - cos(aim) * leg.upper
    const off = x - J[4][0], hang = hx - J[0][0], side = j => J[j][0] + lerp(hang, off, sat((top - [top, ey, cy, ky, y][j]) / max(.01, top - y)))
    const X1 = side(1), X2 = side(2), X3 = side(3)
    const segments = [[0, 1, hx, top, tz, X1, ey, ez], [1, 2, X1, ey, ez, X2, cy, cz], [2, 3, X2, cy, cz, X3, ky, kz], [3, 4, X3, ky, kz, x, y, z]]
    for (const [from, to, px, py, pz, qx, qy, qz] of segments) {
      swing(R[b + from], J[to][0] - J[from][0], J[to][1] - J[from][1], J[to][2] - J[from][2], qx - px, qy - py, qz - pz)
      P[b + from][0] = px; P[b + from][1] = py; P[b + from][2] = pz
      write(data, row, b + from, J[from])
    }
  }
  return level
}
