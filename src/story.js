// The guide's figures. They import the walk's own rules, so what you see here is what grows there.
import { hash, noise, fbm, sat, setSeed, mulberry } from './noise.js'
import { trail, fields, baseHeight, treeRule, treeKinds } from './fields.js'
import { species } from './species.js'
import { seasonLength, sunTimes, sunAt } from './daylight.js'

const $ = id => document.getElementById(id), lerp = (a, b, t) => a + (b - a) * t
const settings = new URLSearchParams(location.search), walkLinks = document.querySelectorAll('.toWalk'), walkURL = new URL(walkLinks[0].href)
for (const key of ['seed', 'season', 'hour', 'rain']) if (settings.has(key)) walkURL.searchParams.set(key, settings.get(key))
for (const link of walkLinks) {
  if (settings.get('from') === 'journal') link.remove() // the walk is still open in its own tab
  else link.href = walkURL.href
}
let SEED = Number(settings.get('seed') ?? 3) | 0
setSeed(SEED)
$('seed').value = SEED

const pen = (c, w, h) => { const r = Math.min(devicePixelRatio || 1, 2); c.width = w * r; c.height = h * r; const g = c.getContext('2d'); g.scale(r, r); return g }
const pixels = (c, f) => { const g = c.getContext('2d'), W = c.width, H = c.height, im = g.createImageData(W, H), d = im.data
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const v = f(x, y); d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255 }
  g.putImageData(im, 0, 0) }

// ---- 1. noise
function drawNoise() {
  const grey = v => [40 + v * 200, 50 + v * 195, 36 + v * 180]
  pixels($('n1'), (x, y) => grey(hash(x >> 4, y >> 4, 3)))
  pixels($('n2'), (x, y) => grey(noise(x / 16, y / 16, 3)))
  pixels($('n3'), (x, y) => grey(fbm(x / 32, y / 32, 4, 3)))
}

// ---- 2. the field map
let mode = 'all'
function drawMap() {
  const W = $('map').width, S = 500 / W
  pixels($('map'), (px, py) => {
    const x = (px - W / 2) * S, z = (py - W / 2) * S, e = fields(x, z)
    if (mode == 'glade') return [20 + e.glade * 200, 30 + e.glade * 210, 20 + e.glade * 90]
    if (mode == 'wet') { const w = sat(e.wet * 4 - 1.5); return [24, 34 + w * 120, 30 + w * 200] }
    if (mode == 'gap') { const g = 1 - e.gap; return [26 + g * 220, 40 + g * 190, 22 + g * 90] }
    const shade = .75 + 9 * (baseHeight(x - 2, z - 2) - baseHeight(x + 2, z + 2)) / 16
    if (mode == 'height') { const h = baseHeight(x, z) / 16; return [h * 230 * shade, h * 225 * shade, h * 190 * shade] }
    let c = [28, 62, 30]                                                             // closed forest
    c = c.map((v, i) => lerp(v, [22, 70, 74][i], sat(e.wet * 6 - 2.6) * .8))        // damp hollows
    c = c.map((v, i) => lerp(v, [70, 104, 44][i], (1 - e.gap) * .45))               // sun reaches the floor
    c = c.map((v, i) => lerp(v, [176, 196, 96][i], e.glade))                        // clearings
    c = c.map((v, i) => lerp(v, [226, 212, 176][i], sat(1.6 - e.path / 2.2)))       // the path
    return c.map(v => v * shade)
  })
  $('mapnote').textContent = { all: 'Bright patches are clearings and blue-green is damp ground.', glade: 'Bright where trees thin out and grass takes over.',
    wet: 'Bright where spruce, ferns and mushrooms do well.', gap: 'Bright where the canopy opens and sun reaches the floor.', height: 'Lit from the north-west. Hills rise about 16 metres.' }[mode]
}

// ---- scatter: the walk's own tree layer
const tones = ['#3f7d6a', '#9ccf5c', '#e8e3c4', '#8a7a6a', '#5fa07a', '#c9a24a']
function treeAt(ix, iz) {
  let k = 0
  const r = () => hash(ix, iz, k++), x = (ix + r()) * 5, z = (iz + r()) * 5, hit = treeRule(fields(x, z), r)
  return hit && { x, z, kind: hit[0] >> 2, s: hit[1] }
}
function drawScatter() {
  const W = 560, g = pen($('scatter'), W, W), span = 90, k = W / span, cz = -$('walk').value, cx = trail(cz)
  const X = x => (x - cx + span / 2) * k, Z = z => (z - cz + span / 2) * k
  g.fillStyle = '#16210f'; g.fillRect(0, 0, W, W)
  for (let py = 0; py < W; py += 6) for (let px = 0; px < W; px += 6) { const e = fields(cx + (px + 3) / k - span / 2, cz + (py + 3) / k - span / 2)
    g.fillStyle = `rgba(190,205,110,${e.glade * .35})`; g.fillRect(px, py, 6, 6); g.fillStyle = `rgba(40,110,140,${sat(e.wet * 6 - 2.6) * .25})`; g.fillRect(px, py, 6, 6) }
  g.strokeStyle = '#ffffff12'; g.lineWidth = 1; g.beginPath()
  for (let i = Math.floor((cx - span / 2) / 5); i * 5 < cx + span / 2; i++) { g.moveTo(X(i * 5), 0); g.lineTo(X(i * 5), W) }
  for (let i = Math.floor((cz - span / 2) / 5); i * 5 < cz + span / 2; i++) { g.moveTo(0, Z(i * 5)); g.lineTo(W, Z(i * 5)) }
  g.stroke()
  g.strokeStyle = '#e2d4b0'; g.lineWidth = 2.4 * k / 2; g.lineCap = 'round'; g.beginPath()
  for (let z = cz - span / 2; z <= cz + span / 2; z += 1) g.lineTo(X(trail(z)), Z(z))
  g.stroke()
  for (let ix = Math.floor((cx - span / 2) / 5) - 1; ix * 5 < cx + span / 2; ix++) for (let iz = Math.floor((cz - span / 2) / 5) - 1; iz * 5 < cz + span / 2; iz++) {
    const t = treeAt(ix, iz)
    if (!t) continue
    g.fillStyle = tones[t.kind]; g.beginPath(); g.arc(X(t.x), Z(t.z), 2 + t.s * 3.2, 0, 7); g.fill()
  }
  g.fillStyle = '#f3e9c6'; g.beginPath(); g.arc(W / 2, W / 2, 4, 0, 7); g.fill(); g.strokeStyle = '#0008'; g.lineWidth = 1; g.stroke()
}
$('key').innerHTML = treeKinds.map((k, i) => `<span><i style="background:${tones[i]}"></i>${k}</span>`).join('') + '<span><i style="background:#f3e9c6"></i>you</span>'

// ---- growth: the recursion from forms.js, drawn side-on
const shown = ['spruce', 'beech', 'birch', 'pine', 'oak', 'snag', 'bush', 'fir', 'bramble']
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l) }
function growTree(base, rnd) {
  const sp = { ...base, spread: base.spread * (.75 + .5 * rnd()), crown: Math.min(.8, base.crown * (.7 + .6 * rnd())), size: base.size * (.85 + .3 * rnd()) }
  const limbs = [], leaves = [], H = sp.h * (.75 + rnd() * .5), R = H * sp.girth
  const grow = (from, dir, len, r, lvl) => {
    const bend = add([(rnd() - .5) * len * sp.wander, 0, (rnd() - .5) * len * sp.wander], [0, 1, 0], len * (sp.lift[lvl] || 0))
    const path = t => add(add(from, dir, len * t), bend, t * t)
    const rad = lvl ? t => r * (1 - .85 * t) + .004 : t => r * ((1 - t) ** sp.taper + .04)
    limbs.push({ path, rad, lvl })
    for (let i = 0, n = sp.n[lvl] || 0; i < n; i++) {
      const f = (i + rnd()) / n, t = lvl ? .25 + .75 * f : sp.crown + (1 - sp.crown) * f * .97, az = i * 2.4 + rnd()
      let side = [Math.cos(az), 0, Math.sin(az)]
      side = unit(add(side, dir, -dot(side, dir)))
      const pitch = sp.pitch[lvl] * (.8 + .4 * rnd()), d = add(dir.map(v => v * Math.cos(pitch)), side, Math.sin(pitch))
      grow(path(t), d, (lvl ? len * sp.reach : H * sp.spread * sp.shape(f)) * (.7 + .6 * rnd()), Math.max(rad(t) * .45, .01), lvl + 1)
    }
    if (lvl >= sp.leafAt) for (let j = 0; j < sp.cards; j++) leaves.push({ p: path(.25 + .75 * (j + rnd()) / sp.cards), s: sp.size * (.7 + .6 * rnd()), k: .8 + .4 * rnd() })
  }
  grow([0, 0, 0], unit([(rnd() - .5) * sp.lean, 1, (rnd() - .5) * sp.lean]), H, R, 0)
  return { sp, limbs, leaves, H }
}
let kind = 'beech', treeSeed = 1
function drawTree() {
  const W = 560, HH = 620, g = pen($('tree'), W, HH), t = growTree(species[kind], mulberry(SEED * 977 + treeSeed)), sp = t.sp
  let top = t.H, wide = 1
  for (const l of t.limbs) for (const u of [.5, 1]) { const p = l.path(u); top = Math.max(top, p[1] + 1); wide = Math.max(wide, Math.abs(p[0]) + 1) }
  const k = Math.min((HH - 50) / top, (W - 40) / (wide * 2)), X = p => W / 2 + p[0] * k, Y = p => HH - 26 - p[1] * k
  const sky = g.createLinearGradient(0, 0, 0, HH); sky.addColorStop(0, '#1c2a22'); sky.addColorStop(1, '#10160f'); g.fillStyle = sky; g.fillRect(0, 0, W, HH)
  g.fillStyle = '#26301c'; g.fillRect(0, HH - 26, W, 26)
  const col = (c, base, m = 1) => `rgb(${c.map((v, i) => Math.min(255, v * base[i] * m) | 0)})`
  g.lineCap = 'round'
  for (const l of [...t.limbs].sort((a, b) => a.lvl - b.lvl)) for (let i = 0; i < 8; i++) { const a = l.path(i / 8), b = l.path((i + 1) / 8)
    g.strokeStyle = col(sp.bark, [150, 125, 105], .8 + .25 * (a[2] > 0)); g.lineWidth = Math.max(.6, l.rad(i / 8) * 2 * k); g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); g.stroke() }
  for (const f of t.leaves.sort((a, b) => a.p[2] - b.p[2])) { const z = .6 + .4 * sat(.5 + f.p[2] / (wide * 1.2))
    g.fillStyle = col(sp.leaf, sp.flat ? [70, 125, 110] : [120, 185, 80], f.k * z); g.globalAlpha = .85
    g.beginPath(); g.ellipse(X(f.p), Y(f.p), f.s * k * (sp.flat ? .42 : .2), f.s * k * (sp.flat ? .09 : .15), sp.flat ? (f.p[0] > 0 ? .25 : -.25) : f.k * 9, 0, 7); g.fill() }
  g.globalAlpha = 1
  g.fillStyle = '#f3e9c6'; g.fillRect(22, HH - 26 - 1.7 * k, 2, 1.7 * k); g.font = '600 15px "National Park", sans-serif'; g.fillText('you, 1.7 m', 30, HH - 30)
  const b = species[kind]
  $('treenote').textContent = `This one is ${t.H.toFixed(1)} metres tall, with ${t.limbs.length} limbs and ${t.leaves.length} leaf cards. Its species asks for a height near ${b.h} metres${b.n.length ? `, ${b.n.join(' then ')} branches at each level` : ''} and a crown starting ${Math.round(b.crown * 100)}% of the way up.`
}
$('species').innerHTML = shown.map(k => `<button data-k="${k}" aria-pressed="${k == kind}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('') + '<button id="regrow">Grow another</button>'

// ---- the colour of the air: the same formula as light() in look.js, one band for each season
function drawDay() {
  const W = 720, H = 264, g = pen($('day'), W, H), band = 60
  g.font = '600 15px "National Park", sans-serif'
  ;['Winter', 'Spring', 'Summer', 'Autumn'].forEach((season, row) => {
    const length = seasonLength(season), { rise, set } = sunTimes(length), y = row * (band + 8)
    for (let x = 0; x < W; x++) {
      const { up } = sunAt(x / W * 24, length), day = sat(up * 5 + .9), high = sat(up * 2.5), dusk = Math.exp(-((up / .13) ** 2))
      const c = [lerp(.018, .54 - .26 * high, day) + .3 * dusk, lerp(.041, .29 + .11 * high, day) + .07 * dusk, lerp(.083, .2 + .24 * high, day)].map(v => Math.sqrt(v) * 255 | 0)
      g.fillStyle = `rgb(${c})`; g.fillRect(x, y, 1, band)
    }
    const at = h => String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.round(h % 1 * 60) % 60).padStart(2, '0')
    g.fillStyle = '#fff'
    g.fillText(season, 14, y + 36)
    g.fillText(at(rise), rise / 24 * W + 10, y + 36)
    g.textAlign = 'right'; g.fillText(at(set), set / 24 * W - 10, y + 36); g.textAlign = 'left'
    g.fillRect(rise / 24 * W - 1, y, 2, band); g.fillRect(set / 24 * W - 1, y, 2, band)
  })
}

// ---- wiring
const all = () => { drawNoise(); drawMap(); drawScatter(); drawTree() }
$('seed').oninput = e => { setSeed(SEED = +e.target.value | 0); all(); drawSighting() }
$('reseed').onclick = () => { setSeed($('seed').value = SEED = Math.random() * 1e5 | 0); all(); drawSighting() }
$('mapmode').onclick = e => { if (!e.target.dataset.m) return; mode = e.target.dataset.m; for (const b of $('mapmode').children) b.setAttribute('aria-pressed', b == e.target); drawMap() }
$('walk').oninput = drawScatter
$('species').onclick = e => { if (e.target.id == 'regrow') treeSeed++; else if (e.target.dataset.k) { kind = e.target.dataset.k; for (const b of $('species').children) b.setAttribute('aria-pressed', b == e.target) } else return; drawTree() }
// A two-dimensional cross-section of the lens test. Use the same paths to
// draw and sample the scene so the dots follow the visible outline exactly.
function drawSighting() {
  const g = $('sight').getContext('2d')
  g.clearRect(0,0,720,268)
  const x = 212 + (Number($('trunk').value)-50)*4.8
  const bark = new Path2D('M-64 -5 L64 -5 L59 179 L79 270 L-81 270 L-57 172 Z')
  const deer = new Path2D('M123 139 Q114 127 127 115 Q142 105 202 113 Q242 118 257 91 L274 59 L264 40 Q279 43 282 56 L294 38 L293 58 L318 71 L315 79 L292 77 L277 112 Q272 144 254 154 L251 223 L243 223 L240 160 L226 218 L220 218 L226 156 Q190 144 164 153 L143 181 L145 225 L136 225 L130 177 L140 150 L111 211 L103 211 L122 157 Z')
  const sky = g.createLinearGradient(0,0,0,268)
  sky.addColorStop(0,'#a4b19a')
  sky.addColorStop(1,'#415643')
  g.fillStyle = sky
  g.fillRect(0,0,424,268)
  for (let i=0;i<27;i++) {
    g.fillStyle = i%2 ? '#25372638' : '#39483726'
    g.fillRect(hash(i,3)*424,0,4+hash(i,8)*22,170+hash(i,7)*82)
  }
  g.fillStyle = '#263c30'
  g.beginPath()
  g.moveTo(0,217)
  g.quadraticCurveTo(197,233,424,201)
  g.lineTo(424,268)
  g.lineTo(0,268)
  g.fill()
  g.fillStyle = '#673d29'
  g.fill(deer)
  g.fillStyle = '#171c17'
  g.fillRect(292,64,4,4)
  g.save()
  g.beginPath()
  g.rect(0,0,424,268)
  g.clip()
  g.translate(x,0)
  g.fillStyle = '#302c20'
  g.fill(bark)
  g.clip(bark)
  for(let j=0;j<24;j++){
    g.strokeStyle = j%2 ? '#443d2d' : '#24241b'
    g.lineWidth = 1+j%4
    g.beginPath()
    const start = j*6-68
    g.moveTo(start,0)
    g.quadraticCurveTo(start+12*Math.sin(j),160,start*1.25,270)
    g.stroke()
  }
  g.restore()
  g.strokeStyle = '#ffedbb'
  g.lineWidth = 1.5
  g.beginPath()
  g.arc(212,134,49,0,Math.PI*2)
  g.stroke()
  let hits=0
  for(let j=-16;j<=16;j++) for(let i=-16;i<=16;i++){
    if(i*i+j*j>256) continue
    const px=212+i*3, py=134+j*3
    const visible=g.isPointInPath(deer,px,py) && !g.isPointInPath(bark,px-x,py)
    if(visible) hits++
    g.fillStyle=visible ? '#ffd68c' : '#455342'
    g.fillRect(570+i*7,132+j*7,4,4)
  }
  $('reading').textContent = hits+' samples, '+(hits>=5?'deer visible':'no sighting')
}
$('trunk').oninput = drawSighting
all(); drawSighting()
document.fonts.ready.then(() => { drawDay(); drawTree() })

// ---- the live animal. It needs the 3D library, so it loads as you scroll towards it.
new IntersectionObserver(async ([entry], watcher) => {
  if (!entry.isIntersecting) return
  watcher.disconnect()
  try {
    const { specimen, topSpeed } = await import('./specimen.js')
    const live = specimen($('beast'), $('falls')), slider = $('speed')
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) slider.value = 0
    const set = () => { live.speed = slider.value < 2 ? 0 : topSpeed[live.kind] * (slider.value / 100) ** 1.15 }
    const press = (group, button) => { for (const b of group.children) b.setAttribute('aria-pressed', b === button) }
    live.choose('stag'); set()
    let said
    live.tick = () => {
      const pace = live.pace, words = pace === 'standing' ? 'Grazing' : pace[0].toUpperCase() + pace.slice(1) + ', ' + live.speed.toFixed(1) + ' m/s'
      if (words !== said) $('pace').textContent = said = words
    }
    slider.oninput = set
    $('kinds').onclick = e => { if (e.target.dataset.kind) { press($('kinds'), e.target); live.choose(e.target.dataset.kind); set() } }
    $('views').onclick = e => { if (e.target.dataset.view) { press($('views'), e.target); live.show(e.target.dataset.view) } }
  } catch (error) {
    console.error(error)
    $('pace').textContent = 'Needs WebGL'
  }
}, { rootMargin: '600px' }).observe($('beast'))

// ---- mark the section being read. The ivy beside the contents has grown as far as you have.
const links = [...document.querySelectorAll('.contents a')], parts = links.map(a => $(a.hash.slice(1)))
const mark = () => {
  const now = parts.findLastIndex(p => p.getBoundingClientRect().top < innerHeight * .4)
  links.forEach((a, i) => i === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))
  const box = parts[Math.max(0, now)].getBoundingClientRect(), through = now < 0 ? 0 : sat((innerHeight * .4 - box.top) / box.height)
  $('contents').style.setProperty('--read', (Math.max(0, now) + .5 + through) / (links.length + .5))
}
addEventListener('scroll', mark, { passive: true })
mark()
