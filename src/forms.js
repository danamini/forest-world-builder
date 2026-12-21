// Five Blender primitives, four verbs (sweep, lump, card, paint), and every living thing is a recipe over them.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise, sat, mix } from './noise.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const UP = V(0, 1, 0), a = V(), b = V(), q = new THREE.Quaternion()
const each = (attr, f) => { for (let i = 0; i < attr.count; i++) f(i) }
const MOSS = [.16, .26, .05]

export async function primitives() {
  const P = {}
  ;(await new GLTFLoader().loadAsync('primitives.glb')).scene.traverse(o => o.isMesh && (P[o.name] = o.geometry))
  return P
}

// ---------------------------------------------------------------- the verbs
// paint: vertex colour from a constant or a rule of (position, normal). Carries tint, moss and baked occlusion.
function paint(g, f) {
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3)
  each(p, i => c.set(typeof f == 'function' ? f(a.fromBufferAttribute(p, i), b.fromBufferAttribute(n, i)) : f, i * 3))
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3))
}

// sweep: thread a tube along path(t) with radius(t, angle). Trunks, limbs, roots, logs, legs, stalks.
export function sweep(prim, path, radius, tint, uv = [1, 1]) {
  const g = prim.clone(), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv
  each(P, i => {
    const t = P.getY(i), x = P.getX(i), z = P.getZ(i), c = path(t)
    q.setFromUnitVectors(UP, a.copy(path(t + .01)).sub(path(t - .01)).normalize())
    a.set(x, 0, z).applyQuaternion(q)
    N.setXYZ(i, a.x, a.y, a.z)
    c.addScaledVector(a, radius(t, Math.atan2(z, x)))
    P.setXYZ(i, c.x, c.y, c.z)
    U.setXY(i, U.getX(i) * uv[0], U.getY(i) * uv[1])
  })
  return paint(g, tint)
}

// lump: swell a sphere with noise, then slice it with planes. Rocks, caps, bodies, heads.
export function lump(prim, rnd, size, rough, tint, cuts = 4) {
  const g = prim.clone(), P = g.attributes.position, o = rnd() * 99, uv = new Float32Array(P.count * 2)
  const planes = Array.isArray(cuts) ? cuts : Array.from({ length: cuts }, () => [V(rnd() - .5, rnd() - .5, rnd() - .5).normalize(), .55 + rnd() * .35])
  each(P, i => {
    a.fromBufferAttribute(P, i)
    a.multiplyScalar(1 + rough * (noise(a.x * 1.7 + o, a.y * 1.7 + a.z) + noise(a.y * 3.1 + o, a.z * 3.1 - a.x) * .5 - .75))
    for (const [n, h] of planes) a.addScaledVector(n, -Math.max(0, a.dot(n) - h))
    P.setXYZ(i, a.x * size[0], a.y * size[1], a.z * size[2])
    uv.set([a.x + a.y * .6 + o, a.z + a.y * .6 + o * .7], i * 2)
  })
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return paint(g, tint)
}

// card: a strip placed by matrix M, drooped and cupped. cell picks a sprig from the atlas.
export function card(prim, M, cell, tint, droop = 0, cup = 0) {
  const g = prim.clone(), P = g.attributes.position, U = g.attributes.uv
  each(P, i => {
    const x = P.getX(i), y = P.getY(i)
    P.setZ(i, -droop * y * y + cup * Math.abs(x))
    U.setXY(i, (x + .5 + cell % 2) / 2, (y + (cell >> 1)) / 2)
  })
  g.computeVertexNormals()
  return paint(g.applyMatrix4(M), tint)
}

const frame = (p, dir, hint, s) => {
  const y = dir.clone().normalize(), x = y.clone().cross(hint)
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0)
  const z = x.normalize().clone().cross(y)
  return new THREE.Matrix4().makeBasis(x.multiplyScalar(s), y.multiplyScalar(s), z.multiplyScalar(s)).setPosition(p)
}

const form = parts => {
  const mats = Object.keys(parts).filter(k => parts[k].length)
  return { geometry: mergeGeometries(mats.map(k => mergeGeometries(parts[k])), true), mats }
}

// ---------------------------------------------------------------- growth
// One recursion grows every woody thing. A species is only numbers:
//   n[level] children, pitch[level] angle off the parent, lift[level] bend against gravity,
//   spread and shape(f) for the crown outline, leafAt the level that carries foliage.
export const species = {
  spruce: { h: 27, girth: .013, taper: .9, crown: .3, n: [34], pitch: [1.8], spread: .2, shape: f => 1.05 - f, lift: [0, .14], wander: .03, lean: .06,
    leafAt: 1, cards: 5, flat: 1, size: 2.1, cells: [1], droop: .25, bark: [.62, .46, .38], leaf: [.8, .8, .5], moss: .9 },
  beech: { h: 22, girth: .017, taper: .7, crown: .34, n: [9, 3, 2], pitch: [.95, .8, .7], spread: .34, shape: f => .65 + .35 * Math.sin(f * 3.1), reach: .62, lift: [0, .3, .2, .1], wander: .12, lean: .15,
    leafAt: 2, cards: 3, size: 2.7, cells: [3, 0, 3], droop: .15, bark: [.72, .72, .66], leaf: [.6, .72, .42], moss: 1 },
  birch: { h: 18, girth: .009, taper: .8, crown: .4, n: [15, 3], pitch: [.75, .9], spread: .2, shape: f => .6 + .4 * Math.sin(f * 3.1), reach: .6, lift: [0, .12, -.5], wander: .1, lean: .25,
    leafAt: 1, cards: 4, size: 1.5, cells: [0, 3], droop: .5, bark: [1.5, 1.46, 1.38], leaf: [.8, .85, .32], moss: .3 },
  snag: { h: 14, girth: .02, taper: .5, crown: .4, n: [7, 2], pitch: [1.1, .8], spread: .2, shape: () => 1, reach: .5, lift: [0, -.1, -.2], wander: .1, lean: .3,
    leafAt: 9, cards: 0, bark: [.8, .78, .74], moss: .7 },
  bush: { h: 2.4, girth: .012, taper: 1, crown: .12, n: [8, 2], pitch: [.8, .7], spread: .5, shape: () => 1, reach: .6, lift: [0, .2, .1], wander: .2, lean: .5,
    leafAt: 1, cards: 3, size: .9, cells: [0, 3], droop: .1, bark: [.5, .42, .36], leaf: [.6, .75, .38], moss: 0 },
  branch: { h: 3.5, girth: .012, taper: .8, crown: .3, n: [4, 2], pitch: [.7, .7], spread: .3, shape: () => 1, reach: .5, lift: [0, 0, 0], wander: .15, lean: 0, leafAt: 9, cards: 0, bark: [.6, .52, .45], moss: .5 },
  log: { h: 6, girth: .045, taper: .2, n: [], lift: [], wander: .04, lean: 0, leafAt: 9, bark: [.55, .45, .38], moss: 3 },
  pine: { h: 30, girth: .012, taper: .6, crown: .58, n: [16, 3], pitch: [1.35, .7], spread: .2, shape: f => .5 + .5 * Math.sin(f * 3.1), reach: .5, lift: [0, .1, .15], wander: .08, lean: .12,
    leafAt: 1, cards: 4, flat: 1, size: 2.2, cells: [1], droop: .1, bark: [.85, .52, .38], leaf: [.75, .85, .5], moss: .3 },
  oak: { h: 17, girth: .028, taper: .6, crown: .25, n: [7, 4, 2], pitch: [1.15, .85, .7], spread: .55, shape: f => .7 + .3 * Math.sin(f * 3.1), reach: .6, lift: [0, .15, .2, .1], wander: .2, lean: .2,
    leafAt: 2, cards: 3, size: 2.6, cells: [3, 3, 0], droop: .1, bark: [.5, .46, .4], leaf: [.5, .62, .3], moss: 1.4 },
  fir: { h: 6, girth: .016, taper: 1, crown: .1, n: [26], pitch: [1.7], spread: .28, shape: f => 1.05 - f, lift: [0, .1], wander: .03, lean: .05,
    leafAt: 1, cards: 4, flat: 1, size: 1.1, cells: [1], droop: .2, bark: [.5, .4, .33], leaf: [.7, .9, .55], moss: 0 },
  bramble: { h: 1.3, girth: .012, taper: 1, crown: .1, n: [9, 3], pitch: [1.2, .8], spread: 1.1, shape: () => 1, reach: .6, lift: [0, -.3, -.2], wander: .3, lean: .6,
    leafAt: 1, cards: 4, size: .7, cells: [0], droop: .3, bark: [.35, .3, .22], leaf: [.45, .6, .3], moss: 0 },
  sapling: { h: 3.4, girth: .007, taper: .9, crown: .3, n: [8, 2], pitch: [.8, .8], spread: .3, shape: f => 1.1 - .6 * f, reach: .6, lift: [0, .2, .1], wander: .12, lean: .3,
    leafAt: 1, cards: 3, size: .8, cells: [0, 3], droop: .2, bark: [.6, .55, .48], leaf: [.75, .95, .4], moss: 0 },
  whort: { h: .45, girth: .02, taper: 1, crown: .1, n: [9, 2], pitch: [1, .8], spread: 1, shape: () => 1, reach: .6, lift: [0, .15, .1], wander: .3, lean: .5,
    leafAt: 1, cards: 3, size: .34, cells: [3], droop: .1, bark: [.3, .28, .2], leaf: [.6, .95, .45], moss: 0 },
  stump: { h: .7, girth: .4, taper: .1, n: [], lift: [], wander: .03, lean: .15, leafAt: 9, bark: [.55, .47, .4], moss: 2.6 },
}

export function tree(P, sp, rnd) {
  sp = { ...sp, spread: sp.spread * (.75 + .5 * rnd()), crown: Math.min(.8, sp.crown * (.7 + .6 * rnd())), size: sp.size * (.85 + .3 * rnd()) } // no two alike
  const bark = [], leaf = [], H = sp.h * (.75 + rnd() * .5), R = H * sp.girth, ph = rnd() * 6
  const tint = p => mix(sp.bark, MOSS, sat(sp.moss * (1.2 - p.y / 2.5) * noise(p.x * 3 + ph, p.y * 2 + p.z * 3) * 1.6)).map(c => c * (.5 + .5 * sat(p.y / 1.2)))
  const grow = (base, dir, len, r, lvl) => {
    const bend = V(rnd() - .5, 0, rnd() - .5).multiplyScalar(len * sp.wander).addScaledVector(UP, len * (sp.lift[lvl] || 0))
    const path = t => base.clone().addScaledVector(dir, len * t).addScaledVector(bend, t * t)
    const rad = lvl ? t => r * (1 - .85 * t) + .004
      : (t, ang) => t <= 0 || t >= 1 ? 0 : r * ((1 - t) ** sp.taper + .04 + .9 * Math.exp(-t * H / R / 2.5) * (.6 + .4 * Math.cos(ang * 5 + ph))) // buttressed foot
    bark.push(sweep(lvl ? P.twig : P.tube, path, rad, tint, lvl ? [1, len / 3] : [Math.max(1, Math.round(r * 5)), H / 3]))
    for (let i = 0, n = sp.n[lvl] || 0; i < n; i++) {
      const f = (i + rnd()) / n, t = lvl ? .25 + .75 * f : sp.crown + (1 - sp.crown) * f * .97, az = i * 2.4 + rnd()
      const side = V(Math.cos(az), 0, Math.sin(az))
      side.addScaledVector(dir, -side.dot(dir)).normalize()
      const pitch = sp.pitch[lvl] * (.8 + .4 * rnd())
      const d = dir.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(side, Math.sin(pitch))
      grow(path(t), d, (lvl ? len * sp.reach : H * sp.spread * sp.shape(f)) * (.7 + .6 * rnd()), Math.max(rad(t, 0) * .45, .01), lvl + 1)
    }
    if (lvl >= sp.leafAt) for (let j = 0; j < sp.cards; j++) {
      const t = .25 + .75 * (j + rnd()) / sp.cards, p = path(t), tan = path(t + .05).sub(p).normalize()
      const out = sp.flat ? V().crossVectors(tan, UP).multiplyScalar(j % 2 ? 1 : -1).addScaledVector(tan, .7) // needles lie in flat sprays either side
        : V(rnd() - .5, rnd() - .3, rnd() - .5).addScaledVector(tan, .8)
      const hint = sp.flat ? V(rnd() * .4 - .2, 1, rnd() * .4 - .2) : V(rnd() - .5, rnd() - .5, rnd() - .5)
      leaf.push(card(P.card, frame(p, out, hint, sp.size * (.7 + .6 * rnd())), sp.cells[j % sp.cells.length], sp.leaf.map(c => c * (.8 + .4 * rnd())), sp.droop, .1))
    }
  }
  grow(V(), V((rnd() - .5) * sp.lean, 1, (rnd() - .5) * sp.lean).normalize(), H, R, 0)
  // The trunk sinks 30 cm into the ground. Sweep fluted roots down through that plane.
  if (sp.h >= 14) {
    for (let i = 0; i < 7; i++) {
      const angle = ph + i * 2.4
      const length = R * (3.8 + 1.5 * Math.sin(angle * 3))
      const root = t => {
        const yaw = angle + .24 * Math.sin(5 * t + i)
        const distance = R * .52 + t * length
        return V(Math.cos(yaw) * distance, .29 + R * 1.6 * (1 - t) ** 5 - .45 * t ** 3, Math.sin(yaw) * distance)
      }
      bark.push(sweep(P.twig, root, t => R * .59 * (1 - t) ** 2 + .013, tint))
    }
  }
  if (!leaf.length) return Object.assign(form({ bark }), { radius: R, tall: H })
  // foliage reads as a volume: normals swell outward from the stem, and the interior is darker
  const g = mergeGeometries(leaf), Q = g.attributes.position, N = g.attributes.normal, C = g.attributes.color
  let far = 0
  each(Q, i => (far = Math.max(far, Math.hypot(Q.getX(i), Q.getZ(i)))))
  each(Q, i => {
    const x = Q.getX(i), z = Q.getZ(i), r = Math.hypot(x, z), ao = .25 + .75 * (r / far) ** 1.3
    b.fromBufferAttribute(N, i).lerp(a.set(x, r * .7, z).normalize(), .7).normalize()
    N.setXYZ(i, b.x, b.y, b.z)
    const sunward = sat(Q.getY(i) / H) * .5 + .5 * noise(x * .65 + ph, z * .65)
    C.setXYZ(i, C.getX(i) * ao * (.68 + .85 * sunward), C.getY(i) * ao * (.84 + .42 * sunward), C.getZ(i) * ao * (1.2 - .55 * sunward))
  })
  return Object.assign(form({ bark, leaf: [g] }), { radius: R, tall: H, crown: far })
}

// ---------------------------------------------------------------- flora
// herb: a rosette of fronds or sprays. Fern, bracken, nettle and ground cover differ only in cell, tint and stance.
export function herb(P, rnd, cell = 2, tint = [.55, .75, .4], lean = .5, size = .9) {
  const leaf = [], n = 5 + rnd() * 6 | 0
  for (let i = 0; i < n; i++) {
    const az = i / n * 6.283 + rnd(), l = lean * (.8 + rnd()), k = .7 + rnd() * .5
    leaf.push(card(P.blade, frame(V(), V(Math.cos(az) * l, 1, Math.sin(az) * l), UP, size * (.8 + rnd() * .6)), cell, tint.map(c => c * k), .75, .12))
  }
  return form({ leaf })
}

// tuft: blades from one root. Lawn, seeding grass and sedge by height, spread and tip colour.
export function tuft(P, rnd, height = .35, spread = .42, tip = [.14, .2, .04], n = 24) {
  const blade = []
  for (let i = 0; i < n; i++) {
    const g = P.blade.clone(), Q = g.attributes.position, N = g.attributes.normal, h = height * (.6 + rnd() * 1.3), lean = rnd() * .6, r = rnd() * spread, az = rnd() * 6.283, c = tip.map(v => v * (.8 + rnd() * .5))
    each(Q, j => { const y = Q.getY(j); Q.setXYZ(j, Q.getX(j) * .02 * (1.05 - y * y), y * h, -lean * h * y * y); N.setXYZ(j, 0, 1, .35) })
    g.rotateY(az).translate(Math.cos(az * 7) * r, 0, Math.sin(az * 7) * r)
    blade.push(paint(g, p => mix([.015, .035, .008], c, sat(p.y / h))))
  }
  return form({ blade })
}

// flower: a few stalks, each a whorl of petal cards. Colour is the species.
export function flower(P, rnd, hue) {
  const blade = []
  for (let i = 0, n = 2 + rnd() * 5 | 0; i < n; i++) {
    const h = .15 + rnd() * .35, x = rnd() * .5 - .25, z = rnd() * .5 - .25, top = V(x + (rnd() - .5) * .1, h, z)
    blade.push(sweep(P.twig, t => V(x, 0, z).lerp(top, t), () => .004, [.1, .2, .04]))
    for (let j = 0; j < 5; j++) {
      const angle = j * 1.257 + rnd() * .2
      const petal = P.blade.clone(), points = petal.attributes.position
      each(points, k => {
        const t = points.getY(k)
        points.setX(k, points.getX(k) * (.16 + .68 * Math.sin(t * 2.85)))
      })
      const direction = V(Math.cos(angle), .25 + rnd() * .6, Math.sin(angle))
      blade.push(card(petal, frame(top, direction, UP, .027 + rnd() * .026), 0, hue.map(c => c * (.38 + .26 * rnd())), .36, .16))
    }
    blade.push(lump(P.blob, rnd, [.011, .008, .011], .1, [.48, .23, .025], 0).translate(top.x, top.y + .006, top.z))
  }
  return form({ blade })
}

// A handful of small flints on the worn edge of the trail.
export function gravel(P, rnd) {
  const plain = []
  for (let i = 0; i < 6; i++) {
    const r = .012 + .05 * rnd() ** 2
    const shade = mix([.085, .06, .04], [.46, .38, .28], rnd())
    const stone = lump(P.blob, rnd, [r, r * .46, r * .74], .4, shade, 3)
    plain.push(stone.rotateY(rnd() * 6.28).translate((rnd() - .5) * .48, .012, (rnd() - .5) * .48))
  }
  return form({ plain })
}

// rock: a cut boulder with moss on its shoulders, or with moss = 1 a smooth green cushion.
export const rock = (P, rnd, moss = 0) => {
  const o = rnd() * 9
  return form({ rock: [lump(P.blob, rnd, [1, (moss ? .3 : .4) + rnd() * .7, .6 + rnd() * .6], moss ? .15 : .5,
    (p, n) => mix([1.1, 1.1, 1.08], [.3, .5, .1], Math.max(moss, sat((n.y - .3) * 3) * sat(noise(p.x * 2 + o, p.z * 2) * 2.6 - .8))), moss ? 0 : 2 + rnd() * 5 | 0)] })
}

export function mushroom(P, rnd) {
  const plain = [], cap = [[.24, .065, .023], [.2, .112, .05], [.31, .226, .14], [.26, .135, .038]][rnd() * 4 | 0]
  for (let i = 0, n = 2 + rnd() * 4 | 0; i < n; i++) {
    const h = .035 + rnd() ** 2 * .095, w = h * (.43 + rnd() * .37)
    const angle = i * 2.4, x = Math.sin(angle) * .072 * Math.sqrt(i), z = Math.cos(angle) * .072 * Math.sqrt(i)
    const lean = (rnd() - .5) * .5
    plain.push(sweep(P.twig, t => V(x + lean * h * t * t, t * (h + .045) - .045, z),
      t => h * (.18 - .085 * t), p => mix([.045, .024, .012], [.29, .22, .14], sat(p.y / h))))
    const crown = lump(P.blob, rnd, [w, w * (.4 + rnd() * .38), w * .92], .19,
      (p, n) => mix([.093, .058, .029], cap, sat(n.y * 1.7) * (.68 + .32 * noise(p.x * 67, p.z * 67))), [[V(0, -1, 0), .12]])
    plain.push(crown.rotateZ(-lean).translate(x + lean * h, h, z))
  }
  return form({ fungus: plain })
}

// Curled leaves and snapped twigs accumulate together in pockets along the verge.
export function debris(P, rnd) {
  const blade = []
  const blank = new THREE.PlaneGeometry(1, 1, 4, 8).translate(0, .5, 0)
  for (let i = 0, count = 3 + rnd() * 6; i < count; i++) {
    const leaf = blank.clone(), points = leaf.attributes.position
    const length = .055 + rnd() * .117, curl = rnd() * .24, twist = rnd() - .5
    const tone = mix([.045, .021, .009], [.36, .158, .034], rnd() ** 1.6)
    each(points, j => {
      const t = points.getY(j), side = points.getX(j)
      const width = (.43 + .075 * Math.sin(t * 29 + i)) * Math.sin(Math.PI * t) + .014
      const rise = curl * (t - .45) ** 2 + side * twist * (t - .5) * .32 + Math.abs(side) * width * .28
      points.setXYZ(j, side * width * length, rise * length, (.5 - t) * length)
    })
    leaf.computeVertexNormals()
    paint(leaf, p => {
      const vein = Math.abs(p.x) < .001 ? .23 : 0
      const fleck = noise(p.x * 95 + i, p.z * 90, 61)
      return tone.map(c => c * (.24 + .65 * fleck + vein))
    })
    leaf.rotateY(rnd() * 6.28).translate((rnd() - .5) * .34, .009 + rnd() * .014, (rnd() - .5) * .34)
    blade.push(leaf)
  }
  if (rnd() < .6) {
    const length = .22 + rnd() * .35
    const stick = t => V((t - .5) * length, .018 + .03 * t * t, .025 * Math.sin(5 * t))
    blade.push(sweep(P.twig, stick, t => .011 - .007 * t, [.076, .042, .021]))
    blade.push(sweep(P.twig, t => stick(.58).add(V(.11 * t, .04 * t, .085 * t)), t => .005 - .003 * t, [.105, .058, .025]))
  }
  return form({ blade })
}

export const litter = (P, rnd) => form({ leaf: [card(P.card, new THREE.Matrix4().makeRotationX(-1.5).scale(V(.35, .35, .35)).setPosition(0, .03, 0), rnd() * 2 | 0 ? 0 : 3, [1.3 + rnd() * .5, .7, .25], .2, .2)] })

// ---------------------------------------------------------------- fauna
// Two wings and a body, unit span. chord and taper shape the wing, body = [girth, half length, how far it trails], beat = [swing, rate]:
// together they decide butterfly, dragonfly or moth. The beat rides in uv, where the wing material reads it.
export function flyer(P, rnd, chord, tint, taper, body = [.05, .3, 0], beat = [.8, 19]) {
  // Two pairs of wings. Dragonflies have narrow blades, butterflies broader hindwings.
  const parts = [], narrow = taper > 0
  for (const side of [-1,1]) for (const front of [true,false]) {
    const wing = P.blade.clone(), Q = wing.attributes.position
    const span = front || narrow ? .5 : .36
    each(Q, i => {
      const s = Q.getY(i), edge = Q.getX(i)
      const fan = narrow ? .1 : front ? .32 : .44
      const width = chord * (narrow ? .56 : .79) * (.16 + Math.sin(Math.PI*s**1.42)**.62)
      Q.setXYZ(i, side*s*span, .04*Math.sin(s*3.14), (front ? 1 : -1)*fan*(.02+s*.65) + width*edge)
    })
    wing.computeVertexNormals()
    parts.push(paint(wing, p => tint.map(c => c * (.44 + Math.abs(p.x)) * (Math.abs(p.x) > span * .9 ? .42 : 1))))
    each(wing.attributes.uv, i => wing.attributes.uv.setXY(i, beat[0], beat[1]))
  }
  const abdomen = lump(P.blob, rnd, [body[0],body[0],body[1]], 0, tint.map(c=>c*.3), 0).translate(0,0,-body[2])
  const head = sweep(P.twig, t => V(0, .01, body[1]-body[2] + .09*t - .06),
    t => (narrow ? .061 : .052)*Math.sin(Math.PI*t)**.55, tint.map(c=>c*.45))
  const fixed = [abdomen, head]
  if (!narrow) for (const side of [-1,1]) {
    fixed.push(sweep(P.twig, t => V(side*.13*t, .02+.08*t, body[1]+.19*t), t => .009-.004*t, [.035,.02,.015]))
  }
  for (const part of fixed) part.attributes.uv.array.fill(0)
  return form({ wing: [mergeGeometries([...parts,...fixed])] })
}

// ---------------------------------------------------------------- tall flowers
// spire: stalks hung with bells up their top half, over a rosette. Foxglove and willowherb by hue and height.
export function spire(P, rnd, hue, h = 1.1) {
  const blade = []
  for (let i = 0, n = 1 + rnd() * 3 | 0; i < n; i++) {
    const x = rnd() * .4 - .2, z = rnd() * .4 - .2, H = h * (.6 + rnd() * .5), lean = V(rnd() - .5, 0, rnd() - .5).multiplyScalar(.25 * H), at = t => V(x, 0, z).addScaledVector(UP, H * t).addScaledVector(lean, t * t)
    blade.push(sweep(P.twig, at, t => .009 * (1.2 - t), [.12, .22, .05]))
    for (let j = 0; j < 5; j++) blade.push(card(P.card, frame(V(x, 0, z), V(Math.cos(j * 1.3 + i), .5, Math.sin(j * 1.3 + i)), UP, .2 + rnd() * .12), 0, [.1, .2 + rnd() * .08, .04], .9, .15))
    for (let j = 0; j < 14; j++) { const t = .45 + .55 * j / 14, az = j * 2.4
      blade.push(card(P.card, frame(at(t), V(Math.cos(az), -.5, Math.sin(az)), UP, .075 * (1.3 - t) * (.8 + rnd() * .4)), 0, hue.map(c => c * (.7 + .5 * rnd())), .3, .5)) }
  }
  return form({ blade })
}

// umbel: a stalk that forks into rays, each carrying a flat pale head. Cow parsley, hogweed.
export function umbel(P, rnd, hue = [.85, .85, .78], h = .9) {
  const blade = []
  for (let i = 0, n = 1 + rnd() * 3 | 0; i < n; i++) {
    const x = rnd() * .5 - .25, z = rnd() * .5 - .25, H = h * (.6 + rnd() * .6), top = V(x + (rnd() - .5) * .2, H, z + (rnd() - .5) * .2)
    blade.push(sweep(P.twig, t => V(x, 0, z).lerp(top, t), () => .007, [.14, .24, .06]))
    for (let j = 0; j < 4; j++) blade.push(card(P.card, frame(V(x, H * (.1 + .2 * j * rnd()), z), V(Math.cos(j * 1.7 + i), .8, Math.sin(j * 1.7 + i)), UP, .22), 0, [.1, .22, .05], .7, .1))
    for (let j = 0; j < 7; j++) { const az = j * .9, r = j ? .11 : 0, tip = top.clone().add(V(Math.cos(az) * r, .1 - r * .3, Math.sin(az) * r))
      blade.push(sweep(P.twig, t => top.clone().lerp(tip, t), () => .003, [.14, .24, .06]))
      for (let k = 0; k < 3; k++) blade.push(card(P.card, frame(tip, V(Math.cos(k * 2.1 + j), .15, Math.sin(k * 2.1 + j)), UP, .05), 0, hue.map(c => c * (.8 + .3 * rnd())), .2, .1)) }
  }
  return form({ blade })
}

// ---------------------------------------------------------------- beasts
// One quadruped grows every four-legged thing, nose along +z, feet on y = 0. A kind is only numbers, as a species is:
//   len, h, girth of the barrel; neck [length, rise]; head [length, skull radius], snout the muzzle's share of the skull;
//   ear [length, splay]; tail [length, radius, angle up from straight back]; leg radius; haunch swells the thigh; shine the colour its eyes throw back at night.
// Each vertex carries limb: for a leg [weight, phase, pivot y, pivot z]; for the neck and what rides on it [-(how far along), rise, root y, root z], with the neck's length in uv.y. The fur material reads it.
const DEER = { deer: true, len: .95, h: .88, girth: .185, neck: [.42, .9], head: [.3, .085], snout: .42, ear: [.18, .85], tail: [.145, .032, -1.34], leg: .027, haunch: 1,
  coat: [.16, .078, .03], pale: [.4, .32, .22], rump: [.58, .46, .32], sock: [.2, .13, .08], shine: [.2, 1, .35] }
export const kin = {
  doe: DEER,
  stag: { ...DEER, len: 1.2, h: 1.08, girth: .215, neck: [.5, .78], head: [.34, .1], leg: .034, mane: 1.45, antler: .62, coat: [.2, .12, .06] },
  fawn: { ...DEER, len: .55, h: .52, girth: .095, neck: [.22, 1.1], head: [.19, .064], snout: .5, ear: [.12, .6], tail: [.08, .019, -1.34], leg: .017, spots: 1, coat: [.3, .17, .07] },
  rabbit: { len: .27, h: .135, girth: .068, neck: [.027, .77], head: [.1, .05], snout: .6, ear: [.12, .29], tail: [.051, .028, .67], leg: .012, haunch: 1.1, arch: .45, pear: .7, mane: .5, stance: .42,
    coat: [.23, .15, .075], pale: [.48, .44, .36], tip: [.9, .9, .85], sock: [.23, .17, .1], shine: [1, .3, .15] },
  fox: { len: .62, h: .4, girth: .104, neck: [.1, .56], head: [.2, .06], snout: .26, ear: [.11, .4], tail: [.42, .07, -.45], leg: .016, haunch: 1,
    coat: [.34, .1, .015], pale: [.62, .58, .5], tip: [.85, .83, .78], sock: [.03, .025, .025], shine: [1, .7, .15] },
}

const pipe = (rings, sides) => new THREE.CylinderGeometry(1, 1, 1, sides, rings, true).translate(0, .5, 0), FAT = pipe(28, 20), THIN = pipe(18, 10) // finer tubes than the Blender one, for what is seen from a pace away
export function beast(P, rnd, K) {
  const { len, h, girth: G } = K, [nl, na] = K.neck, [hl, hr] = K.head, zf = len * .43, zh = -len * .38, mid = h - G, fur = [] // h is the height of the back; the spine runs a girth below it
  const oval = (ang, w, d) => 1 / Math.hypot(Math.cos(ang) / w, Math.sin(ang) / d), bump = (t, at, w) => Math.exp(-(((t - at) / w) ** 2)), ease = t => (t = sat(t)) * t * (3 - 2 * t)
  const part = (g, limb = () => [0, 0, 0, 0], spot = 0, hinge = 0) => { // every part must carry the same attributes to merge
    const Q = g.attributes.position, N = g.attributes.normal, L = new Float32Array(Q.count * 4), U = new Float32Array(Q.count * 2)
    each(Q, i => { L.set(limb(a.fromBufferAttribute(Q, i), i), i * 4); U[i * 2] = spot < 0 ? spot : spot * sat(N.getY(i) * 2 + .7); U[i * 2 + 1] = hinge })
    g.setAttribute('limb', new THREE.BufferAttribute(L, 4)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2))
    fur.push(g)
  }
  const coat = (p, n) => {
    let c = mix(K.coat.map(v => v * (1 - .3 * sat(n.y * 2 - 1))), K.pale, sat(.25 - n.y) ** 1.5 * .9)                       // dark along the back, pale underneath
    if (K.rump) c = mix(c, K.rump, sat((zh - G * .7 - p.z) / G * 3) * sat((p.y - mid) / G * 2 + .6) * sat(1.6 - n.y * 2)) // a deer's white stern
    return c
  }
  // barrel: deep through the chest, tucked at the flank
  const spine = t => V(0, mid + G * ((K.arch || 0) - .06) * Math.sin(t * 3.1), (t - .5) * len * 1.14)
  if (K.deer) {
    // A sloping croup over the pelvis, with the belly tucked up between the thighs.
    const barrel = sweep(FAT, spine, (t, angle) => {
      if (t <= 0 || t >= 1) return 0
      const ends = Math.sqrt(1 - (1 - sat(Math.min(t, 1 - t) * 5)) ** 2)
      const hip = bump(t, .15, .16), shoulder = bump(t, .8, .17)
      const width = .69 + .11 * hip + .17 * shoulder
      const depth = Math.sin(angle) > 0
        ? .92 + .41 * shoulder + .13 * hip - .19 * bump(t, .36, .15)
        : .92 + .11 * hip + .23 * shoulder
      return G * ends * oval(angle, width, depth)
    }, coat)
    const positions = barrel.attributes.position
    each(positions, i => {
      const z = positions.getZ(i), y = positions.getY(i) - mid
      const rear = ease((-z / len - .18) / .36)
      const under = sat(-y / G)
      positions.setY(i, mid + y + rear * (.52 * under * G - .17 * Math.max(0, y)))
      positions.setZ(i, z + rear * G * (.15 + .51 * under))
    })
    barrel.computeVertexNormals()
    part(paint(barrel, coat), undefined, K.spots || 0)
  } else {
    // A fox tapers sharply behind the ribs. A rabbit carries more weight over its hocks.
    const barrel = sweep(FAT, spine, (t, ang) => {
      if (t <= 0 || t >= 1) return 0
      const rear = bump(t, .21, .18), chest = bump(t, .76, .2)
      const width = .68 + (K.pear || .12) * .42 * rear + .13 * chest
      const depth = Math.sin(ang) > 0 ? .69 + .57 * chest - .18 * rear : .98 + .08 * rear
      return G * Math.sin(Math.PI*t) ** .31 * oval(ang, width, depth)
    }, coat)
    barrel.computeVertexNormals()
    part(paint(barrel, coat))
  }
  // neck, rooted inside the chest so no rim shows, then everything that rides on it
  const nb = V(0, mid + G * .12, zf - G * .05), nd = V(0, Math.sin(na), Math.cos(na)), neck = t => nb.clone().addScaledVector(nd, (nl + G * .8) * t).add(V(0, 0, -nl * .1 * Math.sin(t * 3.1)))
  const NL = nl + G * .8, ne = neck(1), bend = p => [-sat(b.copy(p).sub(nb).dot(nd) / NL), na, nb.y, nb.z], rides = () => [-2, na, nb.y, nb.z] // how far along the neck each vertex sits; the fur material bends it from the root
  part(sweep(FAT, neck, (t, ang) => t <= 0 || t >= 1 ? 0 : (G * (K.deer ? .85 : .62) * (1 - ease(t * 1.2)) + hr * .95 * ease(t * 1.2)) * (1 + ((K.mane || 1) - 1) * bump(t, .45, .3)) * oval(ang, .78, 1), (p, n) => coat(p, n.setY(n.y + .45))), bend, 0, NL) // only the throat is pale
  const hd = V(0, -.38, 1).normalize(), hs = ne.clone().addScaledVector(hd, -hl * .22).add(V(0, hr * .25, 0)), skull = t => hs.clone().addScaledVector(hd, hl * t), nose = skull(1)
  part(sweep(FAT, skull, (t, ang) => t <= 0 || t >= 1 ? 0 : hr * (t < .3 ? Math.sin(t / .3 * 1.571) ** .6 : 1 + (K.snout - 1) * ease((t - .3) / .55)) * (t > .88 ? Math.sqrt(1 - ((t - .88) / .12) ** 2) : 1) * oval(ang, .86, 1),
    (p, n) => mix(mix(coat(p, n.setY(n.y + .45)), K.pale, .6 * sat(1.5 - p.distanceTo(nose) / hr / 1.4)), [.03, .02, .02], sat(2.2 - p.distanceTo(nose) / hr / .32))), rides, 0, NL)
  // The lower jaw moves separately while nibbling or lapping.
  const jaw = t => skull(.29+.64*t).add(V(0,-hr*(.82-.45*t),0))
  part(sweep(THIN,jaw,(t,a)=>hr*(.36-.13*t)*Math.sin(Math.PI*t)**.42*oval(a,1.22,.72),
    mix(K.coat,K.pale,.6)),()=>[-4,na,nb.y,nb.z],0,NL)
  const muzzle = hr * K.snout
  part(lump(P.blob, rnd, [muzzle * .77, muzzle * .48, muzzle * .44], 0, [.025, .016, .013], 0)
    .translate(0, nose.y + muzzle * .3, nose.z - muzzle * .1), rides, 0, NL)
  for (const side of [-1, 1]) {
    const [el, splay] = K.ear, ear = lump(P.blob, rnd, [el * .36, el * .5, el * .17], 0, K.coat.map(v => v * .8), 0).translate(0, el * .5, 0), E = ear.attributes.position
    each(E, i => E.setX(i, E.getX(i) * (1.25 - E.getY(i) / el)))
    paint(ear, (p, n) => {
      const inside = sat(n.z * 3 - 1.5) * sat(1 - Math.abs(p.x) / (el * .24))
      const edge = mix(K.coat, [.028, .016, .012], sat(p.y / el * 5 - 3.7))
      return mix(edge, [.42, .21, .14], inside)
    })
    // Weigh along the ear before splaying it. The buried base rides rigidly with the skull.
    const root = skull(.23).add(V(side * hr * .34, hr * .27, 0))
    const flick = new Float32Array(E.count)
    each(E, i => { flick[i] = ease((E.getY(i) / el - .34) / .66) })
    ear.computeVertexNormals()
    ear.rotateX(-.25).rotateZ(-side * splay).translate(root.x, root.y, root.z)
    part(ear, (_, i) => [-2 - flick[i], na, nb.y, nb.z], 0, NL)
    part(lump(P.blob, rnd, [hr * .17, hr * .17, hr * .17], 0, K.shine, 0).translate(side * hr * .74, skull(.42).y + hr * .28, skull(.42).z), rides, -1 - hr, NL) // a spot below -1 marks an eye, and carries the skull's radius: dark by day, and its colour is what it throws back at night
    if (K.antler) {
      const A = K.antler, root = skull(.25).add(V(side * hr * .49, hr * .68, 0))
      const beam = t => root.clone().add(V(side * A * (.28 * t + .18 * Math.sin(t * 2.6)),
        A * (.74 * t + .13 * t ** 3), A * (-.56 * t + .32 * t ** 3)))
      const bone = (p, n) => mix([.17, .105, .058], [.65, .51, .32], sat((p.y - root.y) / A + .1 * n.y))
      part(sweep(THIN, beam, t => .026 * (1 - t ** 2) + .001, bone), rides, 0, NL)
      for (const [start, rise, reach] of [[.1, .2, .34], [.35, .31, .28], [.59, .3, .17], [.77, .23, -.16]]) {
        const tine = t => beam(start).add(V(side * A * .09 * t, A * rise * t ** 2, A * reach * t))
        part(sweep(P.twig, tine, t => .016 * (1.04 - t), bone), rides, 0, NL)
      }
    }
    // legs: front nearly straight, hind folded at stifle and hock
    ;[[zf, 1.8, .5, t => .03 * Math.sin(t * 3.1), 1.571], [zh, 3 * K.haunch, .62, t => .07 * Math.sin(6.283 * sat(t) ** .8) - .04 * t, 0]].forEach(([z0, thigh, joint, crook, lag]) => {
      const hind = z0 === zh
      const hy = mid + G * .15, x = side * G * (K.stance || .5)
      const path = t => {
        const hip = hind ? 1 - ease(t / .45) : 0
        return V(x * (1 - .15*t - .08*hip), hy * (1-t) + G*.42*hip, z0 + h*crook(t) - G*.17*hip)
      }
      const legPose = p => [sat((hy - p.y) / hy), lag + (side > 0 ? Math.PI : 0), hy, z0]
      if (hind || K.deer) {
        // Horizontal sections keep the thigh continuous across the bend at the stifle.
        const leg = THIN.clone(), ring = THIN.attributes.position, vertices = leg.attributes.position
        each(ring, i => {
          const t = ring.getY(i), p = path(t)
          const muscle = hind ? ease(t / .14) * (1 - ease((t - .14) / (K.deer ? .34 : .48))) :
            ease(t / .09) * (1 - ease(t / .43))
          const bone = K.leg * (.72 + .37*bump(t,joint,.063) + .28*bump(t,.9,.045))
          const r = t > 0 && t < 1 ? bone : 0
          const width = hind ? G * .29 : K.leg * 1.53
          const depth = hind ? G * (K.deer ? .64 : .49) : K.leg * 2.44
          // Rings run down the leg, so reverse Z to keep the surface facing out.
          vertices.setXYZ(i, p.x + ring.getX(i) * (r + width*muscle),
            p.y, p.z - ring.getZ(i) * (r + depth*muscle) - (hind ? G*.34*muscle : 0))
        })
        leg.computeVertexNormals()
        part(paint(leg, (p, n) => mix(coat(p, n), K.sock, sat(1.35 - p.y / (h * .48)))), legPose)
      }
      if (K.deer) {
        const foot = path(1)
        const hoof = t => foot.clone().add(V(0, K.leg * (.24 + 1.55 * t), K.leg * (.85 - .74 * t)))
        part(sweep(THIN, hoof, (t, angle) => t <= 0 || t >= 1 ? 0 :
          K.leg * (1.14 - .42 * t) * oval(angle, .83, 1.36), [.034, .022, .014]), legPose)
        return
      }
      const foot = path(1), length = K.leg * (K === kin.rabbit && hind ? 5.7 : 3.3)
      const paw = t => foot.clone().add(V(0, K.leg * (1.04 - .36*t), t*length - K.leg))
      part(sweep(P.twig, paw, (t, angle) => K.leg * Math.sin(Math.PI*t)**.5 * oval(angle, 1.15, .8), K.sock), legPose)
      if (!hind) part(sweep(THIN, path, t => t <= 0 || t >= 1 ? 0 : Math.min(1, Math.sqrt(t * 14)) * K.leg * (1 + thigh * (1 - ease(t / .48)) + .3 * bump(t, joint, .06) + .45 * bump(t, 1, .04)),
        (p, n) => mix(mix(coat(p, n), K.sock, sat(1.4 - p.y / (h * .4))), [.04, .03, .03], sat(2 - p.y / (h * .035)))), legPose)
    })
  }
  const [tl, tr, ta] = K.tail
  const tb = V(0, mid + G * .45, -len * .49)
  const tail = t => {
    const curve = K.deer ? .37 * Math.sin(Math.PI * t) : 0
    return tb.clone().add(V(0, tl * (t * Math.sin(ta) - (K === kin.fox ? .16 * Math.sin(t * Math.PI) : 0)), -tl * (t * Math.cos(ta) + curve)))
  }
  // Store the tail weight along the centre line, not the distance to the outer coat.
  const brush = sweep(THIN, tail, t => t <= 0 || t >= 1 ? 0 : tr * Math.sin(Math.PI * t ** .7) ** .6,
    (p, n) => K.tip ? mix(K.coat, K.tip, sat(p.distanceTo(tb) / tl * 4 - 2.6)) : mix(K.coat, K.rump, sat(n.z - n.y)))
  const weights = brush.attributes.uv
  part(brush, (_, i) => [0, weights.getY(i), -tl, K.deer ? .045 : .27])
  return Object.assign(form({ fur }), { leg: h, room: len * .5 + nl * .6 + hl * .5 }) // room: how wide a berth it needs to turn round in
}

// bird: a blade for each wing, so the span has a wrist and a tip; a fanned tail, body, head and bill. Unit span, bill along +z.
// beat = [swing, rate] as for a flyer; a negative swing flaps in bursts and glides between.
export function bird(P, rnd, tint, { chord = .2, body = .06, tail = .2, long = .17, beat = [-.45, 15], rake = .08 } = {}) {
  const parts = [], dark = tint.map(c => c * .55)
  for (const side of [-1, 1]) {
    const g = P.blade.clone(), Q = g.attributes.position, N = g.attributes.normal
    each(Q, i => { const s = Q.getY(i), e = Q.getX(i) + .5, lead = chord * .45 + .05 * Math.sin(s * 3.1) - rake * s * s
      Q.setXYZ(i, side * (body * .4 + s * (.5 - body * .4)), body * (.15 + .32*Math.sin(s*Math.PI)), lead - (1 - e) * chord * (1 - .85 * s ** 2.4)); N.setXYZ(i, 0, 1, 0) })
    each(g.attributes.uv, i => g.attributes.uv.setXY(i, ...beat))
    parts.push(paint(g, p => mix(tint, dark, sat(Math.abs(p.x) * 2.6 - .4))))
  }
  const fan = P.card.clone(), T = fan.attributes.position
  each(T, i => { const x = T.getX(i), y = T.getY(i); T.setXYZ(i, x * body * (1 + 1.65 * y), body * .18 * y, -long * .52 - y * tail * (1 - .36*x*x)); fan.attributes.normal.setXYZ(i, 0, 1, 0) })
  parts.push(paint(fan, dark))
  parts.push(lump(P.blob, rnd, [body * .68, body * .67, long], 0, (p, n) => mix(tint, tint.map(c => c * 1.5 + .08), sat(-n.y)), 0))
  parts.push(lump(P.blob, rnd, [body * .54, body * .57, body * .61], 0, tint, 0).translate(0, body * .49, long * .88))
  parts.push(sweep(P.twig, t => V(0, body * .45, long * .88 + body * (.38 + t * .82)), t => body * .17 * (1 - t), [.5, .4, .12]))
  for (const side of [-1, 1]) {
    const eye = t => V(side * body * (.43+.15*t), body*.59, long*.88 + body*.18)
    parts.push(sweep(P.twig, eye, t => body*.103*Math.sin(Math.PI*t), [.007,.005,.003]))
  }
  // Only the two wing panels carry a beat. Keep head, bill and tail steady.
  for (const part of parts.slice(2)) part.attributes.uv.array.fill(0)
  const g = mergeGeometries(parts)
  return form({ wing: [g] })
}
