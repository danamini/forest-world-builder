// The guide's live animal: the body from anatomy.js walked by gait.js, on open ground where you can see its feet.
import * as THREE from 'three'
import { hash, noise } from './noise.js'
import { anatomy, body, legBone, HEAD, TAIL } from './anatomy.js'
import { gait, pose, ROW } from './gait.js'

const soil = (x, z) => .22 * (noise(x * .55, z * .55, 3) - .5) + .05 * (noise(x * 2.3, z * 2.3, 4) - .5)
export const topSpeed = { stag: 9.5, doe: 9.5, fawn: 8, fox: 8, rabbit: 7 }

export function specimen(canvas, strip) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = 1.25
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .05, 60), sun = new THREE.DirectionalLight(0xfff0d6, 4.2)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(1024); sun.shadow.normalBias = .012; sun.shadow.radius = 3
  renderer.shadowMap.enabled = true
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xdcecff, 0x6b5a3c, 2.1))

  // The ground stays still in the world and is redrawn around the animal, so a planted hoof can be checked against it.
  const N = 72, field = new THREE.PlaneGeometry(1, 1, N, N).rotateX(-Math.PI / 2), F = field.attributes.position
  field.setAttribute('color', new THREE.BufferAttribute(new Float32Array(F.count * 3), 3))
  const ground = new THREE.Mesh(field, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))
  ground.receiveShadow = true
  ground.frustumCulled = false
  scene.add(ground)
  const prints = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb4236f, transparent: true, opacity: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 28)
  prints.frustumCulled = false
  scene.add(prints)
  const coat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 })
  const flat = color => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false })
  const rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8), flat(0xb4236f), 40), joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), flat(0xffffff), 40)
  const from = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), spin = new THREE.Quaternion(), size = new THREE.Vector3()
  for (const [i, o] of [rods, joints].entries()) { o.frustumCulled = false; o.renderOrder = 2 + i; scene.add(o) }

  const cache = {}, data = new Float32Array(ROW * 4), matrix = new THREE.Matrix4()
  let kind, beast, skin, o, printed = 0, t = 0, speed = 0, view = 'coat', turn = .95, drag, cell
  const track = []

  function choose(name) {
    kind = name
    beast = cache[name] ??= body(anatomy[name])
    if (skin) scene.remove(skin)
    const g = beast.geometry.clone()
    beast.rest ??= [beast.geometry.attributes.position.array, beast.geometry.attributes.normal.array]
    // The walk's shader darkens the eyes and scatters a fawn's spots. Here they go into the vertex colours once.
    const U = g.attributes.uv, C = g.attributes.color, R = beast.geometry.attributes.position
    for (let i = 0; i < U.count; i++) {
      if (U.getX(i) < -.5) C.setXYZ(i, .012, .009, .007)
      else if (U.getX(i) > .1) {
        const k = 34, p = [R.getX(i) * k + 9, R.getY(i) * k, R.getZ(i) * k], c = p.map(Math.round), off = Math.hypot(...p.map((v, j) => v - c[j] - .3 * (hash(c[0] + j, c[2], c[1]) - .5)))
        const w = off < .3 && hash(c[0], c[2], c[1] + 50) > .35 ? U.getX(i) : 0
        C.setXYZ(i, C.getX(i) + (.8 - C.getX(i)) * w, C.getY(i) + (.72 - C.getY(i)) * w, C.getZ(i) + (.58 - C.getZ(i)) * w)
      }
    }
    skin = new THREE.Mesh(g, coat)
    skin.castShadow = skin.receiveShadow = true
    skin.frustumCulled = false
    scene.add(skin)
    o = { px: 0, pz: 0, yaw: 0, s: 1, gait: gait(beast.rig, .3) }
    track.length = 0
    for (let i = 0; i < prints.count; i++) prints.setMatrixAt(i, matrix.makeScale(0, 0, 0))
    const h = beast.rig.h, S = sun.shadow.camera
    Object.assign(S, { left: -2.2 * h, right: 2.2 * h, top: 2.2 * h, bottom: -2.2 * h, near: .1, far: 12 * h })
    S.updateProjectionMatrix()
    cell = h * .14
    show(view)
  }
  function show(name) {
    view = name
    rods.visible = joints.visible = name !== 'coat'
    coat.transparent = name === 'both'
    coat.opacity = name === 'both' ? .42 : 1
    coat.needsUpdate = true
    if (skin) skin.visible = name !== 'bones'
  }
  const carried = (b, p) => { const a = b * 12; return [0, 4, 8].map(k => data[a + k] * p[0] + data[a + k + 1] * p[1] + data[a + k + 2] * p[2] + data[a + k + 3]) }

  function step(dt) {
    t += dt
    const g = o.gait, rig = beast.rig, down = g.feet?.map(f => f.u >= 1), graze = speed < .05
    g.eased = (g.eased ?? 0) + (speed - (g.eased ?? 0)) * (1 - Math.exp(-2.5 * dt))
    const v = g.eased < .03 ? 0 : g.eased, pace = rig.hop && v ? v * (1 - .75 * Math.cos((g.phase - .08) * 6.2832) * Math.min(1, Math.max(0, 1.6 - v / 3.2))) : v
    o.pz += pace * dt
    const munch = t * 9.5
    const level = pose(o, rig, dt, t, soil, data, 0, { vx: 0, vz: v, spin: 0, mood: v > 4.5 ? 'run' : v ? 'walk' : 'ease', feeding: graze && !v ? 1 : 0, bound: rig.hop ? .5 : .2, look: v ? .12 * Math.sin(t * .4) : 0,
      tug: graze ? Math.max(0, Math.sin(munch * .37)) ** 6 : 0, jaw: graze ? .5 + .5 * Math.sin(munch) : 0, chew: Math.sin(munch * .5) })
    g.feet.forEach((f, i) => {
      if (!down || down[i] || f.u < 1) return
      matrix.makeScale(rig.h * .034, 1, rig.h * .045).setPosition(f.x, soil(f.x, f.z) + rig.h * .004, f.z)
      prints.setMatrixAt(printed++ % prints.count, matrix)
      prints.instanceMatrix.needsUpdate = true
    })
    track.push([t, ...g.feet.map(f => f.u >= 1)])
    while (track[0][0] < t - 3) track.shift()
    return level
  }
  function draw(level) {
    const rig = beast.rig, h = rig.h, [P, N0] = beast.rest, bone = beast.geometry.attributes.bone.array, weight = beast.geometry.attributes.weight.array
    if (skin.visible) {
      const Q = skin.geometry.attributes.position, M = skin.geometry.attributes.normal, q = Q.array, m = M.array
      for (let i = 0, a = 0, w = 0; i < Q.count; i++, a += 3, w += 4) {
        const x = P[a], y = P[a + 1], z = P[a + 2], u = N0[a], v = N0[a + 1], s = N0[a + 2]
        let X = 0, Y = 0, Z = 0, U = 0, V = 0, W = 0
        for (let k = 0; k < 4; k++) {
          const f = weight[w + k]
          if (!f) continue
          const b = bone[w + k] * 12
          X += f * (data[b] * x + data[b + 1] * y + data[b + 2] * z + data[b + 3]); U += f * (data[b] * u + data[b + 1] * v + data[b + 2] * s)
          Y += f * (data[b + 4] * x + data[b + 5] * y + data[b + 6] * z + data[b + 7]); V += f * (data[b + 4] * u + data[b + 5] * v + data[b + 6] * s)
          Z += f * (data[b + 8] * x + data[b + 9] * y + data[b + 10] * z + data[b + 11]); W += f * (data[b + 8] * u + data[b + 9] * v + data[b + 10] * s)
        }
        q[a] = X; q[a + 1] = Y; q[a + 2] = Z; m[a] = U; m[a + 1] = V; m[a + 2] = W
      }
      Q.needsUpdate = M.needsUpdate = true
    }
    if (rods.visible) {
      rods.count = joints.count = 0
      const limb = points => points.forEach((p, i) => {
        to.set(...p)
        joints.setMatrixAt(joints.count++, matrix.makeScale(h * .019, h * .019, h * .019).setPosition(to))
        if (!i) return
        from.set(...points[i - 1])
        const long = from.distanceTo(to)
        spin.setFromUnitVectors(up, size.subVectors(to, from).normalize())
        rods.setMatrixAt(rods.count++, matrix.compose(from.clone().lerp(to, .5), spin, size.set(h * .0105, long, h * .0105)))
      })
      const head = carried(HEAD, rig.head)
      limb([...rig.tail.slice(0, 3).map((p, i) => carried(TAIL + i, p)).reverse(), carried(0, rig.pelvis), carried(1, rig.chest), carried(2, rig.neck), carried(3, rig.nape), head, carried(HEAD, rig.nose)])
      rig.legs.forEach((leg, i) => limb([carried(leg.hind ? 0 : 1, leg.hind ? rig.pelvis : rig.chest), ...[0, 1, 2, 3].map(k => carried(legBone(i, k), leg.joints[k])), carried(legBone(i, 3), leg.joints[4])]))
      rods.instanceMatrix.needsUpdate = joints.instanceMatrix.needsUpdate = true
    }
    for (const thing of [skin, rods, joints]) thing.position.set(o.px, level, o.pz)
    const cx = Math.round(o.px / cell) * cell, cz = Math.round(o.pz / cell) * cell, C = field.attributes.color
    for (let i = 0; i < F.count; i++) {
      const x = (i % (N + 1) - N / 2) * cell, z = ((i / (N + 1) | 0) - N / 2) * cell, X = cx + x, Z = cz + z, k = .82 + .36 * noise(X / h * 3.1, Z / h * 3.1, 8), far = Math.max(0, 1 - Math.hypot(x, z) / (cell * N / 2))
      F.setXYZ(i, X, soil(X, Z) - (1 - Math.min(1, far * 2.4)) * h * .25, Z)
      C.setXYZ(i, .17 * k, .24 * k, .12 * k)
    }
    F.needsUpdate = C.needsUpdate = true
    field.computeVertexNormals()
    const tall = kind === 'stag' ? 1.22 : 1, focus = level + h * (kind === 'stag' ? .84 : .66), reach = h * tall * (camera.aspect > 1.5 ? 4.6 : 4.6 * 1.5 / camera.aspect)
    camera.position.set(o.px + Math.sin(turn) * reach, focus + h * .75, o.pz + Math.cos(turn) * reach)
    camera.lookAt(o.px, focus, o.pz + h * .1)
    sun.target.position.set(o.px, level, o.pz)
    sun.position.set(o.px + 2.6 * h, level + 5 * h, o.pz + 2.2 * h)
    renderer.render(scene, camera)
  }
  function chart() {
    const pen = strip.getContext('2d'), W = strip.width, H = strip.height, css = getComputedStyle(strip), rows = [3, 1, 2, 0], lane = H / 4
    pen.clearRect(0, 0, W, H)
    rows.forEach((leg, r) => {
      pen.fillStyle = css.getPropertyValue('--line')
      pen.fillRect(0, r * lane + lane * .2, W, lane * .6)
      pen.fillStyle = css.getPropertyValue('--foxglove')
      for (let i = 1; i < track.length; i++) if (track[i][leg + 1]) {
        const a = W * (1 - (t - track[i - 1][0]) / 3), b = W * (1 - (t - track[i][0]) / 3)
        pen.fillRect(a - .5, r * lane + lane * .2, b - a + 1, lane * .6)
      }
    })
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio, 2)
    renderer.setPixelRatio(r)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    strip.width = strip.clientWidth * r
    strip.height = strip.clientHeight * r
  }
  canvas.onpointerdown = e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId) }
  canvas.onpointermove = e => { if (drag == null) return; turn -= (e.clientX - drag) * .008; drag = e.clientX }
  canvas.onpointerup = canvas.onpointercancel = () => (drag = null)
  new ResizeObserver(resize).observe(canvas)
  resize()

  let last, visible = false
  const api = { choose, show, get kind() { return kind }, set speed(v) { speed = v }, get speed() { return o.gait.eased || 0 }, get pace() { return o.gait.pace } }
  function frame(now) {
    if (!visible) return
    const dt = Math.min(.05, (now - (last ?? now)) / 1000)
    last = now
    draw(step(dt))
    chart()
    api.tick?.()
    requestAnimationFrame(frame)
  }
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !visible) { visible = true; last = undefined; requestAnimationFrame(frame) } else visible = e.isIntersecting }).observe(canvas)
  return api
}
