// Five Blender primitives, four verbs (sweep, lump, card, paint), and every living thing is a recipe over them.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise, sat, mix } from './noise.js'
import { body } from './anatomy.js'
import { species } from './species.js'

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
export { species }

// The same primitives with fewer sides. Far trees and shadows are grown from these: same branches, same leaves, a third of the triangles.
const rings = (sides, at) => {
  const g = new THREE.PlaneGeometry(1, 1, sides, at.length - 1), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv
  each(p, i => { const k = i % (sides + 1) / sides, t = at[at.length - 1 - (i / (sides + 1) | 0)]; p.setXYZ(i, Math.sin(k * 6.28318), t, Math.cos(k * 6.28318)); n.setXYZ(i, p.getX(i), 0, p.getZ(i)); u.setXY(i, k, t) })
  return g
}
let spare
export function grown(P, sp, rnd) { // both grains from one run of luck
  const luck = [], full = tree(P, sp, () => { const r = rnd(); luck.push(r); return r })
  spare ??= { ...P, tube: rings(9, [0, .003, .012, .03, .07, .16, .34, .6, .85, .999, 1]), twig: rings(3, [0, .5, 1]), card: new THREE.PlaneGeometry(1, 1, 1, 2).translate(0, .5, 0) }
  let i = 0
  return Object.assign(full, { lite: tree(spare, sp, () => luck[i++]).geometry })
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
// The skeleton and flesh are in anatomy.js. leg: height at the withers. room: how wide a berth it needs to turn round in.
export function beast(K) {
  const { geometry, rig } = body(K)
  return { geometry, mats: ['fur'], leg: rig.h, room: .53 * (rig.nose[2] - rig.tail[0][2]), rig }
}
