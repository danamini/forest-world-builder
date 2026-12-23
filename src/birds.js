// Birds. A body skinned like the beasts, with every flight feather its own blade, so a wing spreads, beats, bends at the
// wrist and folds away along the flank. Measures are shares of body length, bill along +z; the finished bird spans one metre.
import * as THREE from 'three'
import { sat, mix, noise } from './noise.js'
import { compile, skin } from './anatomy.js'

const { sin, cos, atan2, sqrt, hypot, abs, max, min, PI } = Math
const smooth = (a, b, x) => (x = sat((x - a) / (b - a))) * x * (3 - 2 * x)

// span: wing tip to tip against body length. size: metres of span against the layer's own scale. perch: how upright it sits.
// beat: strokes a second. style: how it travels between strokes. plumage(p, n): colour of the body; wing(s, c, under): along and across a wing.
const plain = (back, belly) => (p, n) => mix(back, belly, sat(.35 - n.y * 1.4))
export const birds = {
  Blackbird: { span: 1.42, size: 1.12, perch: .5, leg: .16, head: .078, bill: [.1, .017, [.75, .33, .03]], tail: [.4, .055], beat: 9, ring: [.7, .32, .04],
    body: () => [.014, .013, .014], wing: () => [.017, .015, .015], legs: [.1, .055, .03] },
  Thrush: { span: 1.45, size: 1.05, perch: .62, leg: .17, head: .08, bill: [.09, .016, [.16, .11, .07]], tail: [.34, .055], beat: 9.5,
    body: (p, n) => {
      const c = mix([.17, .105, .05], [.68, .58, .4], smooth(.15, -.25, n.y + .12 * sat(p.z * 4)))
      const spot = noise(p.x * 64 + p.y * 9, p.z * 40 + p.y * 34, 71)
      return mix(c, [.075, .045, .022], smooth(.66, .74, spot) * smooth(.1, -.2, n.y) * smooth(-.25, .02, p.z))
    }, wing: (s, c, under) => under ? [.5, .36, .19] : mix([.15, .092, .045], [.09, .055, .03], s), legs: [.42, .25, .16] },
  Tit: { span: 1.5, size: .66, perch: .55, leg: .16, head: .102, bill: [.05, .017, [.03, .03, .035]], tail: [.36, .05], beat: 14,
    body: (p, n) => {
      const head = smooth(.19, .23, p.z), belly = smooth(.2, -.2, n.y)
      let c = mix([.17, .25, .1], [.75, .6, .09], belly) // olive back, yellow below
      c = mix(c, [.025, .03, .055], belly * smooth(.03, .012, abs(p.x)) * (1 - head)) // the dark stripe down the breast
      const cap = smooth(.118, .135, p.y), cheek = [.82, .82, .78]
      c = mix(c, mix(cheek, [.06, .16, .42], cap), head)
      return mix(c, [.02, .025, .05], head * max(smooth(.016, .008, abs(p.y - .098)) * smooth(.2, .25, p.z), smooth(.045, .02, p.y)))
    }, wing: (s, c, under) => under ? [.4, .42, .42] : abs(s - .3) < .035 && c < .5 ? [.75, .78, .75] : mix([.07, .16, .34], [.05, .08, .14], s), legs: [.08, .1, .14] },
  Finch: { span: 1.62, size: .84, perch: .58, leg: .14, head: .09, bill: [.075, .024, [.2, .2, .24]], tail: [.4, .05], beat: 13,
    body: (p, n) => {
      const head = smooth(.19, .24, p.z), belly = smooth(.25, -.1, n.y + .15 * head)
      return mix(mix([.17, .1, .055], [.2, .24, .31], smooth(.17, .23, p.z)), [.5, .25, .17], belly)
    }, wing: (s, c, under) => under ? [.45, .42, .4] : (abs(s - .2) < .05 || abs(s - .36) < .03) && c < .6 ? [.82, .8, .74] : [.045, .036, .032], legs: [.25, .15, .11] },
  Crow: { span: 2, size: 1.05, perch: .4, leg: .19, head: .083, bill: [.13, .03, [.013, .013, .015]], tail: [.32, .065], beat: 4.2, slots: 1,
    body: () => [.012, .012, .016], wing: () => [.014, .014, .018], legs: [.015, .015, .015] },
  'Wood pigeon': { span: 1.85, size: .88, perch: .35, leg: .12, head: .066, plump: 1.18, bill: [.06, .015, [.6, .3, .12]], tail: [.34, .065], beat: 6.5,
    body: (p, n) => {
      const c = mix([.2, .225, .275], [.42, .27, .29], smooth(.2, -.4, n.y) * smooth(-.2, .1, p.z))
      return mix(c, [.75, .77, .76], smooth(.03, .018, abs(p.z - .185)) * smooth(.045, .02, abs(p.y - .05)) * smooth(.03, .06, abs(p.x)))
    }, wing: (s, c, under) => !under && s > .3 && s < .52 && c < .55 ? [.78, .8, .8] : s > .55 ? [.055, .055, .065] : under ? [.36, .4, .46] : [.19, .21, .25], legs: [.5, .16, .17], band: 1 },
  Buzzard: { span: 2.35, size: 1, perch: .85, leg: .13, head: .085, plump: 1.05, bill: [.07, .026, [.05, .05, .05]], tail: [.33, .09], beat: 2.6, slots: 1, broad: 1.35,
    body: (p, n) => mix([.13, .078, .042], [.42, .31, .2], smooth(.1, -.4, n.y) * (.35 + .65 * noise(p.x * 30, p.z * 34, 77))),
    wing: (s, c, under) => under ? mix(mix([.62, .54, .43], [.2, .13, .08], smooth(.62, .9, c)), [.05, .04, .035], smooth(.8, .93, s)) : mix([.15, .09, .05], [.075, .05, .034], s), legs: [.6, .42, .07], band: 2 },
}

export function bird(name) {
  const K = birds[name], B = K.span / 2, plump = K.plump || 1, H = K.head
  const position = [], normal = [], color = [], folded = [], part = [], index = []
  const hip = [0, -.03, -.06], pitch = K.perch, a = cos(pitch), b = sin(pitch), neck = [0, .055, .19]
  // How the same point sits when the bird is down: the body tips up about the hips and the head stays level on it.
  const tip = (p, head) => {
    let [x, y, z] = p
    if (head) { const dy = y - neck[1], dz = z - neck[2], e = pitch * .94 * head, c = cos(e), s = sin(e); y = neck[1] + dy * c - dz * s; z = neck[2] + dy * s + dz * c }
    const dy = y - hip[1], dz = z - hip[2]
    return [x, hip[1] + dy * a + dz * b, hip[2] + dz * a - dy * b]
  }
  const vertex = (p, n, c, rest, span = 0, head = 0, turn = pitch) => { position.push(...p); normal.push(...n); color.push(...c); folded.push(...rest); part.push(span, head, turn); return position.length / 3 - 1 }

  // ---------------- body
  const flesh = [
    [[0], [0, 0, -.03], [.103 * plump, .106 * plump, .235], .06, .05], [[0], [0, -.016, .085], [.105 * plump, .104 * plump, .135], .2, .05],
    [[0], [0, .008, -.17], .066, [0, .02, -.33], .024, .05, 1.25], [[0], [0, .022, .13], .085 * plump, [0, .078, .245], H * .93, .05, 1],
    [[0], [0, .088, .272], [H * .94, H, H * 1.08], 0, .03], [[0], [0, .082, .27 + H * .7], H * .42, [0, .078, .27 + H * 1.15], .02, .03, 1],
  ]
  const prims = compile({ flesh }), out = { position: [], normal: [], index: [] }
  skin(prims, [-.144, -.16, -.37, .144, .24, .46], name === 'Thrush' ? .0165 : .022, out)
  const at = out.position.length / 3
  for (let i = 0; i < at; i++) {
    const p = out.position.slice(i * 3, i * 3 + 3), n = out.normal.slice(i * 3, i * 3 + 3), v = { x: p[0], y: p[1], z: p[2] }, m = { x: n[0], y: n[1], z: n[2] }
    const head = smooth(.14, .235, p[2] + p[1] * .3), shade = .86 + .28 * noise(p[0] * 40 + p[1] * 22, p[2] * 30, 13)
    let c = K.body(v, m).map(q => q * shade)
    if (K.ring) c = mix(c, K.ring, smooth(H * .27, H * .2, hypot(abs(p[0]) - H * .82, p[1] - .098, p[2] - .3)))
    vertex(p, n, c, tip(p, head), 0, head, pitch * (1 - head * .94))
  }
  index.push(...out.index)

  // ---------------- blades: one tapered vane from root along a direction, bent a little, two-sided
  const blade = (root, dir, across, length, width, paint, place, rows = 5, point = .5) => {
    const base = position.length / 3
    for (let r = 0; r <= rows; r++) for (let k = 0; k <= 2; k++) {
      const t = r / rows, w = width * (.55 + .45 * smooth(0, .3, t)) * sqrt(max(0, 1 - max(0, (t - point) / (1.001 - point)) ** 2.4)), side = k - 1
      const p = root.map((v, i) => v + dir[i] * length * t + across[i] * w * side + (i === 1 ? -.02 * length * t * t + .1 * w * (1 - side * side) : 0))
      place(p, t, side, paint(t, side))
    }
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) { const q = base + r * 3 + k; index.push(q, q + 1, q + 3, q + 1, q + 4, q + 3) }
  }
  const breadth = z => max(.03, .108 * plump * sqrt(max(0, 1 - ((z + .02) / .3) ** 2)))
  for (const side of [1, -1]) {
    const shoulder = [.075, .045, .1], wrist = [shoulder[0] + .4 * (B - .075), .05, .145], chord = .235 * B * (K.broad || 1) + .06
    const place = (stack, layer) => (p, t, k, c) => {
      const s = sat((p[0] - shoulder[0]) / (B - shoulder[0]))
      // Folded, the primaries stack into a point over the tail and the secondaries lie along the back.
      const z = .1 - .5 * stack * t - .07 * stack - .1 * (1 - stack), y = -.035 + .1 * layer * (1 - t * .55) + .028 * k * (1 - t * .6) + .03 * t
      const x = breadth(z) * sqrt(max(.1, 1 - (y / (.12 * plump)) ** 2)) + .006 + .004 * layer
      vertex([side * p[0], p[1], p[2]], [0, 1, 0], c, tip([side * x, y, z], 0), side * max(.02, s), 0, 0)
    }
    const N = 9
    for (let i = 0; i < N; i++) { // primaries fan out from the hand
      const f = i / (N - 1), turn = .1 + f * 1.28, len = (B - wrist[0]) * (.98 - .36 * f ** 1.4) * (K.slots ? 1 : 1 - .1 * (i === 0)), root = [wrist[0] - .06 * f * B, wrist[1] - .002 * i, wrist[2] - .02 - .035 * f]
      const dir = [cos(turn), 0, -sin(turn)], across = [sin(turn), 0, cos(turn)]
      blade(root, dir, across, len, (K.slots ? .042 : .052) * B * (1 + .35 * f), (t, k) => K.wing(sat((root[0] + dir[0] * len * t) / B), .55 + .45 * t, 0).map(v => v * (.62 + .5 * abs(k) + .1 * (i % 2))), place(1 - f * .14, .1 + f * .3), 6, K.slots ? .72 : .5)
    }
    for (let i = 0; i < 8; i++) { // secondaries hang back from the forearm
      const f = i / 7, root = [wrist[0] - .06 * B - f * (wrist[0] - .06 * B - shoulder[0] * .8), .047, .115 - .012 * f]
      blade(root, [.1 - .16 * f, 0, -1], [1, 0, .1], chord * (1.02 - .1 * f), .05 * B + .02, (t, k) => K.wing(root[0] / B, t, 0).map(v => v * (.62 + .5 * abs(k) + .1 * (i % 2))), place(.72 - f * .22, .45 + f * .5), 4, .75)
    }
    for (let i = 0; i < 5; i++) { // coverts shingle over their roots, and carry the leading edge
      const f = i / 4, root = [shoulder[0] * .7 + f * (wrist[0] + .05 * B - shoulder[0] * .7), .058, .15 + .012 * sin(f * 3)]
      blade(root, [.12 + .2 * f * f, 0, -1], [1, 0, .12], chord * .56, .085 * B, (t) => K.wing(root[0] / B, t * .5, 0).map(v => v * (1.12 - .3 * t)), place(.42 - .2 * f, .55 + .25 * f), 3, .7)
    }
  }
  for (let i = 0; i < 9; i++) { // the tail fans in flight and closes at rest
    const f = i / 4 - 1, spread = f * .42, root = [f * .02, .022 - .004 * abs(f), -.27], len = K.tail[0] * (1 - .08 * f * f)
    blade(root, [sin(spread), .02, -cos(spread)], [cos(spread), 0, sin(spread)], len, K.tail[1] * .62, (t, k) => {
      let c = K.body({ x: 0, y: .1, z: -.3 }, { x: 0, y: 1, z: 0 }).map(v => v * (.7 + .3 * abs(k)))
      if (K.band === 1) c = mix(c, [.03, .03, .035], smooth(.6, .72, t))
      if (K.band === 2) c = mix(c, [.4, .3, .2], .6 * smooth(.1, .5, sin(t * 34)))
      if (name === 'Finch' && abs(f) > .9) c = [.75, .73, .68]
      return c
    }, (p, t, k, c) => vertex(p, [0, 1, 0], c, tip([p[0] * .32 + k * .004, p[1] + .003 * (1 - abs(f)), p[2]], 0), 0, 0, pitch), 4, .8)
  }

  // ---------------- bill, eyes and legs
  const solid = (g, paint, head, move) => {
    const base = position.length / 3, P = g.attributes.position, N = g.attributes.normal
    for (let i = 0; i < P.count; i++) { const p = [P.getX(i), P.getY(i), P.getZ(i)]; vertex(move ? move.flight : p, [N.getX(i), N.getY(i), N.getZ(i)], paint, move ? p : tip(p, head), 0, head, head ? pitch * .06 : 0) }
    for (const i of g.index.array) index.push(base + i)
  }
  const [bl, br, bc] = K.bill, hooked = name === 'Buzzard'
  const cone = new THREE.ConeGeometry(br, bl, 7, 3).rotateX(PI / 2).translate(0, .078, .27 + H * .98 + bl * .32), C = cone.attributes.position
  if (hooked) for (let i = 0; i < C.count; i++) C.setY(i, C.getY(i) - .5 * max(0, C.getZ(i) - .27 - H * 1.1) ** 1.5 * 6)
  solid(cone, bc, 1)
  for (const side of [1, -1]) {
    solid(new THREE.SphereGeometry(H * .15, 8, 6).translate(side * H * .82, .098, .3), [.006, .005, .005], 1)
    const foot = [side * .05, hip[1] - K.leg, hip[2] + .02], knee = [side * .048, hip[1] - K.leg * .42, hip[2] - .035], tuck = { flight: [side * .03, -.05, -.12] }
    const bone = (from, to, r) => { const d = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)), g = new THREE.CylinderGeometry(r, r, d.length(), 5, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2) }
    solid(bone([side * .045, hip[1] - .03, hip[2] + .01], knee, .014), K.legs, 0, tuck)
    solid(bone(knee, foot, .0075), K.legs, 0, tuck)
    for (const toe of [-.5, 0, .5, PI]) solid(bone(foot, [foot[0] + sin(toe) * .05, foot[1] - .004, foot[2] + cos(toe) * (toe > 1 ? .035 : .06)], .006), K.legs, 0, tuck)
  }
  const g = new THREE.BufferGeometry(), scale = K.size / K.span, set = (key, data, n) => g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(data), n))
  set('position', position.map(v => v * scale), 3); set('normal', normal, 3); set('color', color, 3); set('folded', folded.map(v => v * scale), 3); set('part', part, 3)
  g.setIndex(index).addGroup(0, index.length, 0)
  return { geometry: g, mats: ['feather'], stand: (K.leg - hip[1] + .004) * scale, wings: { beat: K.beat, small: K.span < 1.7, soar: name === 'Buzzard', reach: K.size / 2 } }
}

// ---------------------------------------------------------------- flight
// Wander a loop round home, nose along the path, banked into the turn. Heading and bank come from the curve itself,
// so only birds among the trunks need ask where the trunks are, and only once.
export const glide = (R, H, v, low) => (d, o, t, dt, wx, wz, solid) => {
  const w = v / R * (o.h > .5 ? 1 : -1), a = t * w + o.h * 99, wide = R * (.5 + o.h), W = o.wings
  d.position.set(o.x + cos(a) * wide, o.y + H * (.6 + .4 * o.h) + sin(a * 2.3 + o.h * 9) * H * .1, o.z + sin(a * 1.3) * R)
  const vx = -sin(a) * wide * w, vy = cos(a * 2.3 + o.h * 9) * .23 * H * w, vz = cos(a * 1.3) * 1.3 * R * w
  const ax = -cos(a) * wide * w * w, az = -sin(a * 1.3) * 1.69 * R * w * w, flat = vx * vx + vz * vz + .01
  const bank = Math.atan((ax * vz - vx * az) / sqrt(flat) / 9.8 * 1.6)
  // Small birds flap in bursts and shoot forward with wings shut, sinking a little each time. Big ones row, then glide.
  let drive, shut = 0, dip = 0
  if (W.small) {
    const cycle = (t * .95 + o.h * 17) % 1
    drive = smooth(0, .08, cycle) * smooth(.66, .58, cycle); shut = smooth(.62, .7, cycle) * smooth(1, .93, cycle) * .8
    dip = sin((cycle - .33) * 2 * PI) * .16
  } else drive = W.soar ? smooth(.86, .93, sin(t * .21 + o.h * 40)) * .8 : smooth(-.55, -.1, sin(t * .55 + o.h * 40))
  o.beat = (o.beat ?? o.h * 9) + W.beat * 2 * PI * dt * (.9 + .2 * o.h)
  o.drive = drive; o.shut = shut
  d.position.y += dip - sin(o.beat) * drive * .035 * o.s
  if (low) solid?.(d.position, .3, 1)
  d.rotation.set(-atan2(vy, sqrt(flat)) - (W.small ? cos((((t * .95 + o.h * 17) % 1) - .33) * 2 * PI) * .16 : 0), atan2(vx, vz), -bank, 'YXZ')
}
