// Bodies. A beast is a skeleton with flesh hung on it: rounded cones and ellipsoids that melt into each other,
// skinned once at boot with a single continuous surface. Every measure is a fraction of the height at the withers,
// nose along +z, feet on y = 0. Flesh sits on the +x side and is mirrored.
import * as THREE from 'three'
import { noise, sat, mix } from './noise.js'

export const PELVIS = 0, CHEST = 1, NECK = 2, NAPE = 3, HEAD = 4, JAW = 5, EAR = 6, TAIL = 8, LEG = 11, BONES = 27
// Legs run front +x, front -x, hind +x, hind -x. Each has four bones: upper, lower, cannon, foot.
export const legBone = (leg, part) => LEG + leg * 4 + part
const smooth = (a, b, x) => (x = sat((x - a) / (b - a))) * x * (3 - 2 * x)

// ---------------------------------------------------------------- species
// joints: where each bone turns. fore and hind run pivot, elbow or stifle, knee or hock, fetlock, toe.
// flesh: [bones, from, radius, to, radius, blend, flatten] for a cone; [bones, centre, radii, pitch, blend] for an ellipsoid.
// A pair of bones shares a piece from one end to the other; F and H stand for the front and hind leg on either side.
const DEER = {
  joints: {
    pelvis: [0, .84, -.38], chest: [0, .8, .25],
    neck: [0, .83, .33], nape: [0, 1.03, .53], head: [0, 1.225, .665], jaw: [0, 1.205, .745], nose: [0, 1.135, .985],
    ear: [.05, 1.292, .69], eye: [.0505, 1.262, .793],
    tail: [[0, .925, -.545], [0, .845, -.6], [0, .77, -.622], [0, .705, -.62]],
    fore: [[.06, .83, .29], [.098, .575, .262], [.084, .315, .3], [.08, .083, .3], [.08, 0, .335]],
    hind: [[.082, .8, -.4], [.112, .585, -.292], [.086, .318, -.535], [.08, .085, -.5], [.08, 0, -.462]],
  },
  flesh: [
    [[CHEST], [0, .775, .265], [.121, .213, .215], 0, .05],
    [[PELVIS, CHEST], [0, .782, .02], [.141, .196, .31], .02, .06],
    [[PELVIS, CHEST], [0, .84, -.22], [.106, .138, .27], -.03, .06],
    [[PELVIS], [0, .842, -.4], [.112, .138, .185], .2, .05],
    [[CHEST], [0, .962, .27], .032, [0, .948, 0], .034, .05, 1],
    [[CHEST], [0, .665, .39], [.07, .083, .105], .5, .06],
    [[CHEST, 'F0'], [.064, .89, .26], .062, [.098, .69, .385], .062, .035, .8],
    [['F0'], [.098, .69, .38], .062, [.1, .57, .28], .048, .03, .85],
    [['F1'], [.099, .585, .278], .05, [.088, .42, .294], .029, .02, .85],
    [['F1'], [.088, .42, .294], .029, [.084, .315, .301], .0265, .014, .92],
    [['F2'], [.084, .315, .301], .0255, [.0815, .2, .3], .0175, .012, 1],
    [['F2'], [.0815, .2, .3], .0175, [.08, .083, .3], .022, .012, 1],
    [['F3'], [.08, .083, .3], .021, [.08, .04, .318], .0215, .01, 1],
    [[PELVIS, 'H0'], [.072, .815, -.41], .115, [.104, .61, -.31], .062, .045, .78],
    [[PELVIS, 'H0'], [.064, .79, -.49], .072, [.096, .56, -.425], .043, .04, .85],
    [['H1'], [.108, .595, -.3], .057, [.096, .45, -.42], .035, .025, .82],
    [['H1'], [.096, .45, -.42], .035, [.086, .325, -.53], .025, .016, .9],
    [['H1'], [.093, .49, -.455], .017, [.085, .352, -.562], .0165, .02, .8],
    [['H2'], [.085, .352, -.56], .018, [.084, .28, -.532], .0225, .015, .9],
    [['H2'], [.086, .315, -.534], .025, [.082, .2, -.516], .0195, .012, .95],
    [['H2'], [.082, .2, -.516], .0195, [.08, .085, -.5], .023, .012, 1],
    [['H3'], [.08, .085, -.5], .022, [.08, .04, -.48], .022, .01, 1],
    [[CHEST, NECK], [0, .8, .31], .142, [0, .935, .455], .1, .07, .74],
    [[NECK, NAPE], [0, .935, .455], .1, [0, 1.09, .578], .075, .04, .74],
    [[NAPE, HEAD], [0, 1.09, .578], .075, [0, 1.222, .668], .057, .03, .82],
    [[HEAD], [0, 1.252, .735], [.056, .061, .083], -.42, .03],
    [[HEAD], [0, 1.24, .79], .046, [0, 1.17, .92], .029, .025, .9],
    [[HEAD], [0, 1.17, .92], .029, [0, 1.144, .966], .0255, .015, 1],
    [[HEAD], [.021, 1.205, .762], [.028, .046, .06], -.5, .022],
    [[HEAD], [.036, 1.279, .782], [.015, .012, .024], -.4, .016],
    [[JAW], [0, 1.186, .78], .026, [0, 1.128, .925], .0145, .012, .85],
    [[TAIL, TAIL + 1], [0, .925, -.535], .032, [0, .845, -.6], .029, .02, .8],
    [[TAIL + 1, TAIL + 2], [0, .845, -.6], .029, [0, .72, -.622], .016, .02, .8],
  ],
  ear: { length: .175, width: .047, cup: .5, lean: -.35, splay: .86, tip: .75 },
  cloven: .023, eye: .0165,
  // Posture angles: neck, nape and head pitch, up from level.
  alert: [.95, 1.12, -.36], ease: [.72, .82, -.55], stride: [.6, .7, -.5], gallop: [.52, .5, -.42],
  coat: [.19, .098, .042], dorsal: [.115, .062, .03], pale: [.44, .36, .26], rump: [.64, .55, .42], sock: [.18, .12, .072], inner: [.5, .36, .27], nose: [.018, .014, .013],
  shine: [.2, 1, .35], fur: .5,
}

const FOX = {
  joints: {
    pelvis: [0, .8, -.5], chest: [0, .77, .26],
    neck: [0, .85, .37], nape: [0, .955, .53], head: [0, 1.075, .67], jaw: [0, 1.035, .8], nose: [0, .985, 1.085],
    ear: [.062, 1.14, .725], eye: [.054, 1.09, .872],
    tail: [[0, .855, -.69], [0, .7, -.92], [0, .54, -1.17], [0, .42, -1.5]],
    fore: [[.06, .82, .3], [.09, .5, .25], [.08, .23, .292], [.078, .06, .3], [.078, 0, .36]],
    hind: [[.075, .76, -.53], [.108, .505, -.385], [.084, .275, -.665], [.08, .06, -.62], [.08, 0, -.56]],
  },
  flesh: [
    [[CHEST], [0, .735, .275], [.124, .205, .235], 0, .05],
    [[PELVIS, CHEST], [0, .755, 0], [.134, .18, .34], .03, .07],
    [[PELVIS, CHEST], [0, .81, -.29], [.105, .132, .3], -.04, .07],
    [[PELVIS], [0, .805, -.52], [.108, .132, .185], .2, .06],
    [[CHEST], [0, .63, .4], [.082, .105, .1], .5, .08],
    [[CHEST, 'F0'], [.06, .87, .28], .068, [.09, .64, .37], .062, .05, .85],
    [['F0'], [.09, .64, .365], .062, [.092, .5, .27], .05, .04, .9],
    [['F1'], [.09, .51, .264], .05, [.082, .34, .282], .034, .025, .9],
    [['F1'], [.082, .34, .282], .034, [.08, .23, .292], .031, .015, .95],
    [['F2'], [.08, .23, .292], .03, [.078, .062, .302], .029, .015, 1],
    [['F3'], [.078, .048, .3], .031, [.078, .033, .355], .034, .015, 1.12],
    [['F3'], [.078, .033, .355], .033, [.078, .023, .39], .023, .012, 1.3],
    [[PELVIS, 'H0'], [.068, .775, -.52], .118, [.1, .54, -.41], .068, .05, .8],
    [[PELVIS, 'H0'], [.06, .74, -.6], .075, [.092, .5, -.51], .046, .05, .85],
    [['H1'], [.105, .52, -.395], .062, [.092, .38, -.54], .037, .03, .85],
    [['H1'], [.092, .38, -.54], .037, [.084, .28, -.66], .029, .018, .9],
    [['H1'], [.09, .42, -.58], .019, [.083, .3, -.69], .02, .025, .85],
    [['H2'], [.084, .285, -.672], .029, [.08, .065, -.622], .029, .015, 1],
    [['H3'], [.08, .046, -.62], .031, [.08, .033, -.565], .034, .015, 1.12],
    [['H3'], [.08, .033, -.565], .033, [.08, .023, -.53], .023, .012, 1.3],
    [[CHEST, NECK], [0, .81, .33], .15, [0, .905, .46], .12, .08, .84],
    [[NECK, NAPE], [0, .905, .46], .12, [0, 1.005, .59], .1, .05, .88],
    [[NAPE, HEAD], [0, 1.005, .59], .1, [0, 1.075, .685], .083, .04, .95],
    [[HEAD], [0, 1.083, .765], [.093, .078, .098], -.25, .035],
    [[HEAD], [0, 1.068, .845], .058, [0, 1.012, .985], .031, .035, 1],
    [[HEAD], [0, 1.012, .985], .031, [0, .995, 1.062], .021, .015, 1],
    [[HEAD], [.066, 1.03, .755], [.038, .058, .06], -.3, .045],
    [[HEAD], [.032, 1.118, .848], [.018, .013, .026], -.3, .02],
    [[JAW], [0, 1.012, .85], .026, [0, .972, 1.02], .0125, .014, .95],
    [[TAIL], [0, .85, -.67], .058, [0, .74, -.86], .098, .05, 1],
    [[TAIL, TAIL + 1], [0, .74, -.86], .098, [0, .6, -1.08], .125, .04, 1],
    [[TAIL + 1, TAIL + 2], [0, .6, -1.08], .125, [0, .47, -1.35], .095, .04, 1],
    [[TAIL + 2], [0, .47, -1.35], .095, [0, .415, -1.52], .03, .03, 1],
  ],
  ear: { length: .235, width: .078, cup: .42, lean: -.12, splay: .3, tip: .45 },
  paws: true, eye: .0165,
  alert: [.75, .85, -.2], ease: [.45, .5, -.28], stride: [.3, .3, -.22], gallop: [.2, .14, -.15],
  coat: [.37, .135, .04], dorsal: [.25, .085, .03], pale: [.72, .67, .59], sock: [.028, .022, .02], tip: [.86, .83, .77], inner: [.62, .52, .43], nose: [.014, .012, .012],
  shine: [1, .7, .15], fur: 1,
}

const RABBIT = {
  joints: {
    pelvis: [0, .6, -.52], chest: [0, .52, .3],
    neck: [0, .6, .46], nape: [0, .71, .6], head: [0, .82, .72], jaw: [0, .73, .9], nose: [0, .69, 1.22],
    ear: [.065, .99, .74], eye: [.13, .845, .955],
    tail: [[0, .6, -.93], [0, .66, -1.0], [0, .7, -1.05], [0, .74, -1.09]],
    fore: [[.1, .56, .4], [.15, .3, .33], [.13, .15, .46], [.125, .05, .52], [.125, 0, .6]],
    hind: [[.17, .52, -.54], [.27, .33, -.1], [.22, .12, -.68], [.22, .06, -.26], [.22, 0, -.08]],
  },
  flesh: [
    [[CHEST], [0, .5, .33], [.2, .245, .28], 0, .12],
    [[PELVIS, CHEST], [0, .56, -.08], [.25, .31, .46], .1, .14],
    [[PELVIS], [0, .6, -.5], [.265, .345, .4], -.12, .14],
    [[PELVIS], [0, .48, -.76], [.19, .24, .19], 0, .12],
    [[CHEST, 'F0'], [.1, .56, .38], .11, [.15, .32, .35], .078, .08, .9],
    [['F1'], [.15, .31, .34], .072, [.132, .155, .455], .052, .04, .95],
    [['F2'], [.13, .155, .455], .05, [.125, .06, .52], .045, .03, 1],
    [['F3'], [.125, .05, .51], .045, [.125, .038, .62], .038, .025, 1.2],
    [[PELVIS, 'H0'], [.17, .5, -.52], .225, [.25, .35, -.16], .115, .1, .75],
    [['H1'], [.255, .33, -.14], .1, [.22, .15, -.62], .062, .06, .85],
    [['H2'], [.22, .1, -.68], .058, [.22, .056, -.28], .052, .03, 1.05],
    [['H3'], [.22, .056, -.28], .052, [.22, .042, -.09], .046, .025, 1.2],
    [[CHEST, NECK], [0, .56, .42], .2, [0, .69, .59], .165, .1, .95],
    [[NAPE, HEAD], [0, .69, .59], .165, [0, .8, .72], .15, .08, .95],
    [[HEAD], [0, .835, .845], [.145, .152, .2], -.3, .06],
    [[HEAD], [0, .795, .97], .118, [0, .725, 1.15], .07, .06, .92],
    [[HEAD], [.055, .735, 1.03], [.062, .064, .1], -.3, .05],
    [[JAW], [0, .69, .95], .062, [0, .655, 1.12], .038, .035, 1],
    [[TAIL], [0, .6, -.93], .09, [0, .7, -1.05], .085, .05, 1],
  ],
  ear: { length: .56, width: .088, cup: .62, lean: -.42, splay: .2, tip: .82 },
  paws: true, eye: .0385,
  alert: [.95, 1, -.2], ease: [.62, .7, -.35], stride: [.45, .5, -.3], gallop: [.35, .3, -.2],
  coat: [.27, .165, .08], dorsal: [.155, .098, .052], pale: [.53, .46, .35], sock: [.27, .2, .125], tip: [.88, .87, .83], inner: [.5, .33, .26], nose: [.2, .12, .1],
  shine: [1, .3, .15], fur: .8,
}

// Rework a parent's measurements: pull points about a pivot, thicken flesh by bone.
const variant = (K, change) => {
  const V = structuredClone(K)
  change(V, (test, f) => {
    for (const p of V.flesh) if (test(p)) f(p)
  })
  return V
}
const bones = p => p[0]
const cone = p => Array.isArray(p[3])
const headMove = (V, k, dy, dz) => { // resize the head about the poll and carry it with the neck
  const [, py, pz] = V.joints.head, go = q => { q[0] *= k; q[1] = py + dy + (q[1] - py) * k; q[2] = pz + dz + (q[2] - pz) * k }
  for (const name of ['jaw', 'nose', 'ear', 'eye']) go(V.joints[name])
  V.joints.head[1] += dy; V.joints.head[2] += dz
  for (const p of V.flesh) if (bones(p).every(b => b === HEAD || b === JAW)) {
    go(p[1])
    if (cone(p)) { go(p[3]); p[2] *= k; p[4] *= k; p[5] *= k } else { p[2] = p[2].map(v => v * k); p[4] *= k }
  }
  V.eye *= k; V.ear.length *= k; V.ear.width *= k
}
const STAG = variant(DEER, (V, each) => {
  headMove(V, .97, .02, .02)
  each(p => bones(p).some(b => b === NECK || b === NAPE) && cone(p), p => { p[2] *= 1.2; p[4] *= 1.14 }) // the winter ruff
  V.flesh.push([[NECK, NAPE], [0, .83, .47], .09, [0, 1.03, .605], .06, .06, .72])
  each(p => bones(p)[0] === CHEST && bones(p).length === 1 && !cone(p), p => { p[2] = p[2].map(v => v * 1.06) })
  Object.assign(V, { antler: .62, coat: [.17, .088, .04], dorsal: [.1, .056, .028], mane: [.1, .062, .036], fur: .75 })
})
const FAWN = variant(DEER, (V, each) => {
  headMove(V, 1.24, -.07, -.05)
  each(p => bones(p).every(b => b === HEAD || b === JAW) && cone(p), p => { p[3][2] -= .035; p[1][2] -= .012 })
  V.joints.nose[2] -= .042
  each(p => !cone(p) && bones(p)[0] < 2, p => { p[2][1] *= .8; p[2][0] *= .92; p[1][1] += .02 })
  each(p => bones(p).some(b => typeof b === 'string'), p => { if (cone(p)) { p[2] *= p[2] < .03 ? 1.2 : .92; p[4] *= p[4] < .03 ? 1.2 : .95 } })
  Object.assign(V, { spots: 1, coat: [.27, .14, .058], dorsal: [.19, .095, .042] })
})
const CUB = variant(FOX, V => { headMove(V, 1.2, -.05, -.04); V.coat = [.36, .16, .06] })

// h: metres at the withers.
export const anatomy = { doe: { ...DEER, h: .92 }, stag: { ...STAG, h: 1.12 }, fawn: { ...FAWN, h: .58 }, rabbit: { ...RABBIT, h: .165 }, fox: { ...FOX, h: .38 }, cub: { ...CUB, h: .38 } }

// ---------------------------------------------------------------- the field
// Every piece of flesh becomes eleven numbers. The field is their smooth union: below zero is inside.
export function compile(K) {
  return K.flesh.map(p => {
    const round = !cone(p), [B, a] = p
    if (round) {
      const [rx, ry, rz] = p[2]
      return { B, round, ax: a[0], ay: a[1], az: a[2], rx, ry, rz, c: Math.cos(p[3]), s: Math.sin(p[3]), k: p[4], size: Math.min(rx, ry, rz) }
    }
    const b = p[3], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]
    return { B, ax: a[0], ay: a[1], az: a[2], bx: x, by: y, bz: z, inv: 1 / (x * x + y * y + z * z), ra: p[2], rb: p[4], k: p[5], flat: 1 / p[6] }
  })
}
function distance(p, x, y, z) { // x is already folded onto the +x side
  if (p.round) {
    const dy = y - p.ay, dz = z - p.az
    const X = (x - p.ax) / p.rx, Y = (dy * p.c - dz * p.s) / p.ry, Z = (dy * p.s + dz * p.c) / p.rz
    const k0 = Math.sqrt(X * X + Y * Y + Z * Z)
    if (k0 < 1e-5) return -p.size
    const k1 = Math.sqrt((X / p.rx) ** 2 + (Y / p.ry) ** 2 + (Z / p.rz) ** 2)
    return k0 * (k0 - 1) / k1
  }
  const dx = x - p.ax, dy = y - p.ay, dz = z - p.az
  let t = (dx * p.bx + dy * p.by + dz * p.bz) * p.inv
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const X = (dx - p.bx * t) * p.flat, Y = dy - p.by * t, Z = dz - p.bz * t
  return Math.sqrt(X * X + Y * Y + Z * Z) - (p.ra + (p.rb - p.ra) * t)
}
function field(list, x, y, z) {
  let d = 9
  if (x < 0) x = -x
  for (let i = 0; i < list.length; i++) {
    const p = list[i], e = distance(p, x, y, z), k = p.k, h = k - Math.abs(d - e)
    d = (d < e ? d : e) - (h > 0 ? h * h / (4 * k) : 0)
  }
  return d
}

// Naive surface nets over a box, skipping the blocks the surface never enters, then two Newton steps onto the true surface.
export function skin(prims, [x0, y0, z0, x1, y1, z1], cell, out, keep = () => true) {
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1
  const D = new Float32Array(nx * ny * nz).fill(9), at = (i, j, k) => i + nx * (j + ny * k), S = 5, half = S * cell * .5, diag = half * 1.75
  const local = new Map(), blockOf = (i, j, k) => local.get((i / S | 0) + 512 * ((j / S | 0) + 512 * (k / S | 0)))
  for (let bk = 0; bk < nz; bk += S) for (let bj = 0; bj < ny; bj += S) for (let bi = 0; bi < nx; bi += S) {
    const cx = Math.abs(x0 + bi * cell + half), cy = y0 + bj * cell + half, cz = z0 + bk * cell + half
    const near = prims.map(p => distance(p, cx, cy, cz)), least = Math.min(...near)
    if (Math.abs(least) > diag * 2.6 + .05) { if (least < 0) for (let k = bk; k < Math.min(nz, bk + S); k++) for (let j = bj; j < Math.min(ny, bj + S); j++) for (let i = bi; i < Math.min(nx, bi + S); i++) D[at(i, j, k)] = -9; continue }
    const list = prims.filter((p, i) => near[i] < Math.max(least, 0) + diag * 2.6 + p.k)
    local.set(bi / S + 512 * (bj / S + 512 * (bk / S)), list)
    for (let k = bk; k < Math.min(nz, bk + S); k++) for (let j = bj; j < Math.min(ny, bj + S); j++) for (let i = bi; i < Math.min(nx, bi + S); i++)
      D[at(i, j, k)] = field(list, x0 + i * cell, y0 + j * cell, z0 + k * cell)
  }
  const slot = new Int32Array(nx * ny * nz).fill(-1), e = cell * .25
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, X = 0, Y = 0, Z = 0
    const c = at(i, j, k), first = D[c] < 0
    let mixed = false
    for (let q = 1; q < 8 && !mixed; q++) mixed = D[c + (q & 1) + (q >> 1 & 1) * nx + (q >> 2) * nx * ny] < 0 !== first
    if (!mixed) continue
    for (let axis = 0; axis < 3; axis++) for (let q = 0; q < 4; q++) {
      const u = q & 1, v = q >> 1, o = axis === 0 ? [0, u, v] : axis === 1 ? [u, 0, v] : [u, v, 0]
      const a = D[at(i + o[0], j + o[1], k + o[2])], b = D[at(i + o[0] + (axis === 0), j + o[1] + (axis === 1), k + o[2] + (axis === 2))]
      if (a < 0 === b < 0) continue
      const t = a / (a - b)
      X += o[0] + (axis === 0 ? t : 0); Y += o[1] + (axis === 1 ? t : 0); Z += o[2] + (axis === 2 ? t : 0); n++
    }
    X = x0 + (i + X / n) * cell; Y = y0 + (j + Y / n) * cell; Z = z0 + (k + Z / n) * cell
    const list = blockOf(i, j, k) || prims
    let gx = 0, gy = 1, gz = 0
    for (let step = 0; step < 3; step++) {
      const d = field(list, X, Y, Z)
      gx = (field(list, X + e, Y, Z) - field(list, X - e, Y, Z)) / (2 * e)
      gy = (field(list, X, Y + e, Z) - field(list, X, Y - e, Z)) / (2 * e)
      gz = (field(list, X, Y, Z + e) - field(list, X, Y, Z - e)) / (2 * e)
      if (step === 2) break
      const m = Math.max(-.6 * cell, Math.min(.6 * cell, d)) / Math.max(.2, gx * gx + gy * gy + gz * gz)
      X -= gx * m; Y -= gy * m; Z -= gz * m
    }
    const m = Math.hypot(gx, gy, gz) || 1
    slot[c] = out.position.length / 3
    out.position.push(X, Y, Z); out.normal.push(gx / m, gy / m, gz / m)
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const c = at(i, j, k), inside = D[c] < 0
    for (let axis = 0; axis < 3; axis++) {
      const step = axis === 0 ? 1 : axis === 1 ? nx : nx * ny
      if (D[c + step] < 0 === inside) continue
      const u = axis === 0 ? nx : axis === 1 ? nx * ny : 1, v = axis === 0 ? nx * ny : axis === 1 ? 1 : nx
      const q = [slot[c], slot[c - u], slot[c - u - v], slot[c - v]]
      if (q.some(s => s < 0) || !keep(x0 + i * cell, y0 + j * cell, z0 + k * cell)) continue
      if (inside) out.index.push(q[0], q[1], q[2], q[0], q[2], q[3])
      else out.index.push(q[0], q[2], q[1], q[0], q[3], q[2])
    }
  }
}

// ---------------------------------------------------------------- the body
export function body(K, rnd) {
  const prims = compile(K), J = K.joints, out = { position: [], normal: [], index: [] }
  const deer = !!K.cloven, rabbit = K.ear.length > .5, foot = 0
  // One field, polygonised at three grains. The overlapping cells lie on the same surface, so no seam can show.
  const headBox = rabbit ? [-.26, .5, .66, .26, 1.1, 1.32] : [-.16, J.head[1] - .16, J.head[2] - .02, .16, J.head[1] + .16, J.nose[2] + .05]
  const shin = rabbit ? .2 : .43, coarse = rabbit ? .042 : .0225, fine = rabbit ? .024 : .0095, slim = rabbit ? .024 : .0115
  const front = [.0 + (rabbit ? .02 : .03), foot - .03, J.fore[2][2] - (rabbit ? .3 : .09), rabbit ? .27 : .15, shin, J.fore[4][2] + .12]
  const hind = [rabbit ? .08 : .03, foot - .03, J.hind[2][2] - .14, rabbit ? .38 : .17, shin, J.hind[4][2] + .14]
  const within = ([a, b, c, d, e, f], m) => (x, y, z) => (x = Math.abs(x), x > (a < 0 ? -1 : a + m) && x < d - m && y > b + m && y < e - m && z > c + m && z < f - m)
  const boxes = [headBox, front, hind].map(b => within(b, coarse * 1.05))
  const span = J.tail[3][2] - .12
  const width = Math.ceil((rabbit ? .42 : .24) / coarse) * coarse // keep a plane of samples on the midline
  skin(prims, [-width, -.03, span, width, J.head[1] + (rabbit ? .3 : .15), J.nose[2] + .06], coarse, out, (x, y, z) => !boxes.some(f => f(x, y, z)))
  const hw = Math.ceil(headBox[3] / fine) * fine
  skin(prims, [-hw, ...headBox.slice(1, 3), hw, ...headBox.slice(4)], fine, out)
  for (const box of [front, hind]) {
    const start = out.position.length / 3, from = out.index.length
    skin(prims, box, slim, out)
    const count = out.position.length / 3 - start, end = out.index.length
    for (let i = 0; i < count; i++) {
      const j = (start + i) * 3
      out.position.push(-out.position[j], out.position[j + 1], out.position[j + 2]); out.normal.push(-out.normal[j], out.normal[j + 1], out.normal[j + 2])
    }
    for (let i = from; i < end; i += 3) out.index.push(out.index[i] + count, out.index[i + 2] + count, out.index[i + 1] + count)
  }
  // Drop vertices no face kept.
  const used = new Map(), kept = []
  for (let i = 0; i < out.index.length; i++) {
    const v = out.index[i]
    if (!used.has(v)) { used.set(v, kept.length); kept.push(v) }
    out.index[i] = used.get(v)
  }

  const position = [], normal = [], color = [], bone = [], weight = [], uv = [], index = out.index, total = new Float32Array(BONES)
  const spread = rabbit ? .05 : .026 // how far a joint's influence reaches into its neighbour
  const nose = J.nose, eye = J.eye, dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  const bind = (x, y, z) => { // flesh near a joint follows both bones, by how close each lies
    total.fill(0)
    const X = Math.abs(x), side = x > 0 ? 0 : 1, d = prims.map(p => distance(p, X, y, z)), least = Math.min(...d)
    prims.forEach((p, i) => {
      let w = Math.exp((least - d[i]) / spread)
      if (w < .004) return
      let t = 0
      if (p.B.length > 1) t = p.round || p.B[1] === CHEST ? smooth(J.pelvis[2] + .06, J.chest[2] - .02, z) : smooth(.12, .88, ((X - p.ax) * p.bx + (y - p.ay) * p.by + (z - p.az) * p.bz) * p.inv)
      p.B.forEach((b, n) => {
        const leg = typeof b === 'string', id = leg ? legBone((b[0] === 'H') * 2 + side, +b[1]) : b
        total[id] += w * (p.B.length > 1 ? (n ? t : 1 - t) : 1) * (leg ? smooth(0, .035, X) : 1)
      })
    })
    const order = [...total.keys()].filter(i => total[i] > 0).sort((a, b) => total[b] - total[a]).slice(0, 4)
    const sum = order.reduce((s, i) => s + total[i], 0)
    for (let i = 0; i < 4; i++) { bone.push(order[i] ?? 0); weight.push(i < order.length ? total[order[i]] / sum : 0) }
    return total
  }
  for (const v of kept) {
    const x = out.position[v * 3], y = out.position[v * 3 + 1], z = out.position[v * 3 + 2], p = [x, y, z], X = Math.abs(x)
    const ny = out.normal[v * 3 + 1], nz = out.normal[v * 3 + 2], w = bind(x, y, z), all = w.reduce((a, b) => a + b, 0)
    const share = (...ids) => ids.reduce((s, i) => s + w[i], 0) / all
    const legs = sat(w.slice(LEG).reduce((a, b) => a + b, 0) / all), head = share(HEAD, JAW), tail = share(TAIL, TAIL + 1, TAIL + 2), neck = share(NECK, NAPE)
    const mottled = noise(x * 19 + z * 11, y * 17 - z * 5, 611) - .5
    let c = mix(K.coat, K.dorsal, sat(ny * 1.6 - .55 + mottled * .5) * (1 - legs) * (1 - head * .5))
    const under = sat(.12 - ny + (deer ? 0 : .2)) ** 1.2 * (1 - legs * .75)
    if (deer) {
      c = mix(c, K.pale, sat(under * 1.15) * (1 - neck * .55) * .85)
      if (K.mane) c = mix(c, K.mane, sat(neck * 1.4) * (.75 - .4 * sat(ny)) + .35 * sat((z - .3) * 6) * sat((.78 - y) * 6) * (1 - legs))
      const patch = 1 - smooth(.085, .15, Math.hypot(X * .82, (y - .83) * .8, (z + .6) * .9)) // the white target a fleeing deer shows
      c = mix(c, K.rump, patch * (1 - tail))
      if (tail > .3) c = mix(K.coat, K.rump, sat(-nz * .2 - ny * 1.2 + .3 + sat(nz * 2)))
      c = mix(c, K.sock, sat(legs * smooth(.46, .3, y)))
      c = mix(c, K.pale, sat(legs * smooth(.05, .12, .13 - X)) * smooth(.45, .62, y) * .5)
    } else if (rabbit) {
      c = mix(c, K.pale, sat(under * 1.3))
      c = mix(c, [.42, .25, .13], sat(neck * 1.3) * sat(ny * .5 + .5) * .6) // a rusty nape
      if (tail > .4) c = mix(K.dorsal, K.tip, sat(.55 - nz * .4 - ny * .9))
      c = mix(c, K.sock, sat(legs) * smooth(.3, .1, y))
    } else {
      const bib = sat((neck + head * .6 + share(CHEST) * .7) * sat(.45 - ny * 1.2) * sat((z - .3) * 5) * 1.5)
      c = mix(c, K.pale, Math.max(under * .8, bib * smooth(.12, .02, X - .05 * sat((z - .7) * 6))))
      c = mix(c, K.sock, sat(legs * 1.2) * smooth(.46, .24, y + mottled * .12))
      if (tail > .3) c = mix(mix(K.coat, K.dorsal, .5 + mottled), K.tip, smooth(-1.31, -1.41, z + mottled * .16))
    }
    if (head > .4) {
      const muzzle = dist(p, nose), long = deer ? .33 : rabbit ? .5 : .32
      if (deer) c = mix(c, [.12, .07, .042], .55 * sat(1 - Math.hypot(X * 1.4, y - 1.235, z - .86) / .11) * sat(ny * 2)) // darker down the bridge
      c = mix(c, K.pale, sat(.85 - ny * 2) * smooth(long * .5, long * .2, muzzle) * (deer ? .75 : .9))
      if (!deer && !rabbit) c = mix(c, [.1, .05, .025], .7 * sat(1 - Math.hypot((X - .034) * 1.3, (y - 1.035) * 1.6, z - .955) / .055)) // the tear line down a fox's muzzle
      const ring = dist([X, y, z], eye) / K.eye
      c = mix(c, deer || rabbit ? K.pale : K.dorsal, .24 * smooth(2.3, 1.5, ring))
      c = mix(c, [.03, .021, .017], smooth(1.32, 1.04, ring) * (1 + .5 * sat((z - eye[2]) / K.eye - .6)))
      c = mix(c, K.nose, smooth(deer ? .037 : rabbit ? .04 : .03, deer ? .024 : rabbit ? .02 : .019, muzzle))
      if (deer) c = mix(c, [.05, .035, .03], .65 * smooth(.012, .003, Math.abs(y - (1.152 - (z - .94) * .42))) * smooth(.13, .06, muzzle)) // the mouth line
    }
    const shade = 1 + mottled * .22
    position.push(x, y, z); normal.push(...out.normal.slice(v * 3, v * 3 + 3)); color.push(c[0] * shade, c[1] * shade, c[2] * shade)
    // uv.x: a fawn's dapples, or an eye when below -1. uv.y: which way the hair lies, 0 along the spine and 1 down a limb.
    const dapple = K.spots ? sat(ny * 2 + .75) * sat(1 - legs * 1.6) * sat(1 - head * 3 - neck * 1.2) * smooth(.62, .74, y) : 0
    uv.push(dapple, sat(legs + neck * .5))
  }

  // ---------------- what is too thin or too hard to be flesh
  const add = (g, b, paint, mark = 0, w = () => null) => {
    const base = position.length / 3, P = g.attributes.position, N = g.attributes.normal
    for (let i = 0; i < P.count; i++) {
      const p = [P.getX(i), P.getY(i), P.getZ(i)], n = [N.getX(i), N.getY(i), N.getZ(i)], c = typeof paint === 'function' ? paint(p, n, i) : paint, s = w(p, i)
      position.push(...p); normal.push(...n); color.push(...c); uv.push(mark, .5)
      bone.push(b, HEAD, 0, 0); weight.push(...(s == null ? [1, 0, 0, 0] : [s, 1 - s, 0, 0]))
    }
    for (const i of g.index.array) index.push(base + i)
  }
  const ball = (r, detail = 10) => new THREE.SphereGeometry(r, detail + 4, detail)
  for (const side of [1, -1]) {
    const flip = side < 0
    add(ball(K.eye).translate(side * eye[0], eye[1], eye[2]), HEAD, K.shine, -1 - K.eye * 2.2)
    // An ear is a cupped leaf, two sheets thick. Its base stays buried in the skull.
    const { length, width: broad, cup, lean, splay, tip } = K.ear, U = 11, V = 8, sheet = new THREE.PlaneGeometry(1, 1, V, U * 2 + 1), E = sheet.attributes.position
    const along = new Float32Array(E.count), inner = new Uint8Array(E.count)
    for (let i = 0; i < E.count; i++) {
      const row = i / (V + 1) | 0, front = row <= U, t = front ? row / U : (U * 2 + 1 - row) / U, v = i % (V + 1) / V * 2 - 1
      const wide = broad * (.42 + .58 * Math.sin(Math.PI * Math.min(1, t * .92 + .1) ** .82)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - tip) / (1.0001 - tip)) ** 2))
      const thick = (front ? 1 : -1) * broad * .085 * (1 - v * v) * (1 - t * .5)
      along[i] = t; inner[i] = front
      E.setXYZ(i, wide * v, t * length, -wide * cup * (1.1 - v * v) * (1 - .55 * t) + thick + wide * cup)
    }
    sheet.computeVertexNormals()
    const root = [side * J.ear[0], J.ear[1] - length * .1, J.ear[2]]
    sheet.rotateY(side * .55).rotateX(lean).rotateZ(-side * splay).translate(...root)
    add(sheet, EAR + flip, (p, n, i) => {
      const t = along[i], edge = Math.abs(i % (V + 1) / V * 2 - 1), dark = K.tip && !rabbit ? [.03, .022, .018] : [.05, .034, .024]
      const back = mix(mix(K.coat, K.dorsal, .3), dark, smooth(rabbit ? .86 : deer ? .8 : .35, 1, t))
      return inner[i] ? mix(mix(K.inner, K.pale, .5 * sat(edge * 1.5 - .2)), back, smooth(.72, 1, Math.max(edge, t * .97))) : back
    }, 0, (p, i) => smooth(0, .3, along[i]))
    if (K.antler) {
      const A = K.antler, from = [side * .03, J.head[1] + .066, J.head[2] + .045]
      const beam = t => [from[0] + side * A * (.3 * t + .2 * Math.sin(t * 2.6)), from[1] + A * (.8 * t + .1 * t ** 3), from[2] + A * (-.52 * t + .4 * t ** 3)]
      const bone = p => mix([.115, .073, .042], [.62, .5, .33], sat((p[1] - from[1]) / A * 1.1 - .1) ** 1.5)
      add(tube(beam, t => .0205 * (1 - .72 * t) * (1 + .5 * Math.exp(-((t / .03) ** 2))) * (t < 1 ? 1 : 0), 22, 9), HEAD, bone)
      for (const [start, rise, reach, out] of [[.04, .12, .36, .05], [.16, .17, .3, .06], [.44, .25, .24, .02], [.74, .22, .1, .12], [.76, .2, -.16, -.03]]) {
        const [bx, by, bz] = beam(start)
        add(tube(t => [bx + side * A * out * t, by + A * rise * (.35 * t + .65 * t * t), bz + A * reach * (t - .22 * t * t)], t => .0145 * (1.03 - t) ** .8 * (t < 1 ? 1 : 0), 8, 7), HEAD, bone)
      }
    }
    for (const leg of [J.fore, J.hind]) {
      const b = legBone((leg === J.hind) * 2 + flip, 3), toe = leg[4]
      if (K.cloven) for (const half of [-1, 1]) {
        const g = new THREE.CylinderGeometry(.62, 1, 1, 9, 3), P = g.attributes.position // two claws, pointed and flat underneath
        for (let i = 0; i < P.count; i++) {
          const y = P.getY(i) + .5, x = P.getX(i), z = P.getZ(i), point = Math.max(0, z)
          P.setXYZ(i, side * toe[0] + half * .0128 + x * .0135 * (1 - .4 * point), y * .058, toe[2] - .012 + z * .031 + (.5 - y) * .012)
        }
        g.computeVertexNormals()
        add(g, b, (p) => mix([.022, .017, .014], [.05, .036, .026], sat(p[1] * 18)))
      }
    }
  }
  const g = new THREE.BufferGeometry(), h = K.h, set = (name, data, n, T = Float32Array) => g.setAttribute(name, new THREE.BufferAttribute(new T(data), n))
  set('position', position.map(v => v * h), 3); set('normal', normal, 3); set('color', color, 3); set('uv', uv, 2)
  set('bone', bone, 4, Uint8Array); set('weight', weight, 4)
  g.setIndex(index).addGroup(0, index.length, 0)
  return { geometry: g, rig: skeleton(K) }
}

// A tapering tube along a path given as points, for antlers.
function tube(path, radius, rings, sides) {
  const g = new THREE.PlaneGeometry(1, 1, sides, rings), P = g.attributes.position, v = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3()
  for (let r = 0; r <= rings; r++) {
    const t = r / rings
    v.set(...path(t)); d.set(...path(Math.min(1, t + .01))).sub(b.set(...path(Math.max(0, t - .01)))).normalize()
    a.set(0, 0, 1).cross(d).normalize(); b.crossVectors(d, a)
    for (let s = 0; s <= sides; s++) {
      const q = s / sides * 6.2832, R = radius(t) * (1 + .06 * Math.sin(q * 3 + t * 7) * (t < .95))
      P.setXYZ(r * (sides + 1) + s, v.x + (a.x * Math.cos(q) + b.x * Math.sin(q)) * R, v.y + (a.y * Math.cos(q) + b.y * Math.sin(q)) * R, v.z + (a.z * Math.cos(q) + b.z * Math.sin(q)) * R)
    }
  }
  g.computeVertexNormals()
  // Paths climb, so the outward side depends on the sweep. Check one face and turn them all if it looks inward.
  const N = g.attributes.normal, i = Math.floor(rings / 2) * (sides + 1)
  v.set(...path(Math.floor(rings / 2) / rings))
  if ((P.getX(i) - v.x) * N.getX(i) + (P.getY(i) - v.y) * N.getY(i) + (P.getZ(i) - v.z) * N.getZ(i) < 0) {
    for (let k = 0; k < g.index.count; k += 3) { const s = g.index.getX(k + 1); g.index.setX(k + 1, g.index.getX(k + 2)); g.index.setX(k + 2, s) }
    g.computeVertexNormals()
  }
  return g
}

// The same joints in metres, with the lengths and rest angles the gait needs.
function skeleton(K) {
  const h = K.h, m = p => p.map(v => v * h), J = K.joints, pitch = (a, b) => Math.atan2(b[1] - a[1], b[2] - a[2])
  const rig = { h, hop: K === anatomy.rabbit, deer: !!K.cloven, pelvis: m(J.pelvis), chest: m(J.chest), neck: m(J.neck), nape: m(J.nape), head: m(J.head), jaw: m(J.jaw), nose: m(J.nose), ear: m(J.ear), tail: J.tail.map(m),
    restNeck: pitch(J.neck, J.nape), restNape: pitch(J.nape, J.head), restHead: pitch(J.head, J.nose), alert: K.alert, ease: K.ease, stride: K.stride, gallop: K.gallop, legs: [] }
  for (const [limb, hind] of [[J.fore, 0], [J.hind, 1]]) for (const side of [1, -1]) {
    const joints = limb.map(([x, y, z]) => [x * side * h, y * h, z * h]), L = (a, b) => Math.hypot(joints[b][1] - joints[a][1], joints[b][2] - joints[a][2])
    rig.legs.push({ hind, side, joints, upper: L(0, 1), lower: L(1, 2), cannon: L(2, 3), foot: L(3, 4),
      line: Math.atan2(joints[3][2] - joints[0][2], joints[0][1] - joints[3][1]), // 0 hangs straight down, positive reaches forward
      shank: Math.atan2(joints[2][2] - joints[3][2], joints[2][1] - joints[3][1]), // the cannon seen from the fetlock, positive leans forward
      toe: Math.atan2(joints[4][2] - joints[3][2], joints[3][1] - joints[4][1]) })
  }
  rig.hip = (rig.legs[0].joints[0][1] + rig.legs[2].joints[0][1]) / 2
  rig.length = rig.legs[0].joints[4][2] - rig.legs[2].joints[4][2]
  return rig
}
