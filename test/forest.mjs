import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { setSeed, mulberry } from '../src/noise.js'
import { baseHeight, fields, populate, trail, walkHeight } from '../src/world.js'
import { valley, watersheds, waterDepth, shore } from '../src/brook.js'
import { historyFor } from '../src/history.js'

const bytes = readFileSync(new URL('../public/primitives.glb', import.meta.url))
const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
const shapes = {}
asset.scene.traverse(o => { if (o.isMesh) shapes[o.name] = o.geometry })

function setup(seed) {
  setSeed(seed)
  let z = 0
  while (z > -1500 && fields(trail(z),z).glade < .9) z -= 5
  const start = z > -1500 ? Math.min(0,z+70) : 0
  watersheds(start,baseHeight,trail)
  return start
}

test('the bed sits below a downhill stream and its banks rise above it', () => {
  for (const seed of [1,3,7,25]) {
    const v = valley(setup(seed))
    let last = Infinity
    for (let i=-52;i<=52;i+=.25) {
      const w = v.section(v.x0 + i*v.direction)
      assert.ok(w.y<=last+1e-9)
      assert.ok(walkHeight(w.x,w.z)<w.y)
      assert.ok(walkHeight(w.x,w.z+w.width+1)>w.y)
      last = w.y
    }
  }
})

test('the depth used for water colour matches the bed from bank to pool centre', () => {
  const v=valley(setup(3))
  const pool=v.section(v.x0+v.direction*v.pool)
  const ford=v.section(v.x0)
  for (const w of [ford,pool]) {
    for (const margin of [0,.15,.5,1,w.width]) {
      const z=w.z+w.width-margin
      assert.ok(Math.abs(w.y-walkHeight(w.x,z)-waterDepth(w.pond,margin))<1e-8)
    }
  }
  assert.ok(waterDepth(pool.pond,pool.width)>waterDepth(ford.pond,ford.width))
})

test('the seed 1 fallen log leaves the trail passable', () => {
  const start = setup(1)
  const world = populate({add(){}},shapes,new Proxy({},{get:()=>({})}),mulberry(1))
  for (const speed of [2.4,7]) {
    const p = {x:-6.54,z:-903}
    while (p.z>-912) {
      p.z -= speed/60
      assert.equal(world.collide(p),0)
    }
  }
  const p = {x:trail(start),z:start}
  for(let i=0;i<12000;i++) {
    p.z -= .11
    p.x += (trail(p.z)-p.x)*.1
    world.collide(p)
  }
  assert.ok(start-p.z>1319)
})

test('a century ends once, survives a reload and stays isolated from shared previews', () => {
  const store = new Map()
  Object.defineProperty(globalThis,'localStorage',{value:{
    getItem:k=>store.get(k)??null, setItem:(k,v)=>store.set(k,v)
  }})
  globalThis.addEventListener = () => {}
  globalThis.document = {addEventListener(){}}
  const start = setup(3)
  const p = {x:trail(start),z:start}
  const state = historyFor(3,new URLSearchParams())
  state.lapse=true
  state.until=100
  for(let i=0;i<500;i++) state.tick(.1,p,0,0,0)
  assert.equal(state.years,100)
  assert.equal(state.lapse,false)
  state.tick(.1,p,1,0,0)
  assert.ok(state.traffic(p.x,p.z)>0)
  state.herds = [[{id:'stag',px:12,pz:-100,yaw:2}]]
  state.save()
  const preview = historyFor(3,new URLSearchParams('year=14&season=Winter'))
  preview.tick(.1,p,0,0,0)
  assert.equal(preview.winter,1)
  preview.save()
  const loaded = historyFor(3,new URLSearchParams())
  assert.ok(loaded.years>=100)
  assert.ok(Math.abs(loaded.recall('stag',0,0).x-12)<.01)
  loaded.years += 1
  assert.equal(loaded.recall('stag',0,0).x,0)
  assert.ok(loaded.traffic(p.x,p.z)>0)
  assert.equal(historyFor(1,new URLSearchParams()).years,0)
})

test('the current splits at a rock, rejoins downstream and slows in its wake', async () => {
  const {currentAt}=await import('../src/brook.js')
  const rocks=[{along:0,z:0,radius:1}]
  assert.ok(currentAt(rocks,-1,.5).v>0)
  assert.ok(currentAt(rocks,-1,-.5).v<0)
  assert.ok(currentAt(rocks,1,.5).v<0)
  assert.ok(currentAt(rocks,2,0).u<currentAt(rocks,2,3).u)
  assert.deepEqual(currentAt(rocks,8,0),{u:1,v:0,wake:0,drift:0})
})

test('hunts remove one individual, survive a reload and allow recolonisation', async () => {
  const {ecosystem}=await import('../src/ecology.js')
  setup(3)
  const state={years:0,current:'Summer'}
  const world=ecosystem(state)
  const c={key:'burrow',x:1,z:1,form:0}
  const prey={family:world.family('rabbit',c,.8)[0]}
  const fox={family:world.family('fox',c,.8)[0]}
  assert.ok(world.catchPrey(fox,prey))
  assert.equal(world.catchPrey(fox,prey),false)
  assert.equal(fox.family.home.meals,1)
  const restored=structuredClone(state), next=ecosystem(restored)
  assert.equal(next.family('rabbit',c,.8).length,0)
  let births=0,adults=0
  for (let y=1;y<=100;y++) {
    restored.years=y
    next.tick()
    const rabbits=next.family('rabbit',c,.8)
    assert.ok(rabbits.length<=6)
    assert.ok(rabbits.every(a=>a.id!==prey.family.id))
    births+=rabbits.filter(a=>a.young).length
    adults+=rabbits.filter(a=>!a.young).length
  }
  assert.ok(births>0 && adults>0)
})

test('weather gathers, clears gradually and respects reduced motion', async () => {
  const {weatherSystem}=await import('../src/weather.js')
  const before={document:globalThis.document,matchMedia:globalThis.matchMedia}
  const weather={value:'0',addEventListener(){}}
  try {
    globalThis.document={getElementById:id=>id==='weather' ? weather : {}}
    globalThis.matchMedia=()=>({matches:true})
    const state={}
    const sample=weatherSystem({rain:()=>weather.value==='storm'?1:0},state)
    assert.equal(sample(0,0),0)
    weather.value='storm'
    const first=sample(.1,.1)
    assert.ok(first>0 && first<state.cloud)
    for(let i=2;i<=50;i++) sample(i/10,.1)
    assert.ok(state.strike>0)
    assert.equal(state.flash,0)
    weather.value='0'
    const clearing=sample(5.1,.1)
    assert.ok(clearing>0 && clearing<state.cloud)
    assert.equal(state.storm,false)
  } finally { Object.assign(globalThis,before) }
})

test('after a long winter all three populations can recover over a century', async () => {
  const {ecosystem}=await import('../src/ecology.js')
  setup(7)
  const state={years:0,current:'Winter'}
  const forest=ecosystem(state)
  for (const species of ['deer','fox','rabbit']) {
    for(let i=0;i<8;i++) forest.family(species,{key:String(i),form:0,x:i*45,z:4},.55)
  }
  const survivors=new Set(), newborns=new Set()
  for(let year=1;year<=100;year++) {
    state.years=year
    forest.tick()
    for(const h of Object.values(state.homes)) {
      if(year>90 && h.members.length) survivors.add(h.species)
      if(h.members.some(a=>a.born===year)) newborns.add(h.species)
      assert.ok(h.members.every(a=>year-a.born<17))
    }
  }
  assert.deepEqual([...survivors].sort(),['deer','fox','rabbit'])
  assert.deepEqual([...newborns].sort(),['deer','fox','rabbit'])
})

test('ground and foliage agree after walking away, returning and jumping mid-refresh', () => {
  const start=setup(3), x=trail(start)
  const objects=[]
  const world=populate({add:o=>objects.push(o)},shapes,new Proxy({},{get:()=>({})}),mulberry(3))
  const ground=()=>objects.find(o=>o.geometry.attributes.trailOffset && o.geometry.drawRange.count>0).geometry.attributes.position.array
  const tufts=objects.filter(o=>o.geometry.attributes.reach?.getX(0)>35 &&
    o.geometry.attributes.reach.getX(0)<36)
  const plants=()=>tufts.map(o=>o.instanceMatrix.array.slice(0,o.count*16))
  world(x,start,0,1)
  const initial=ground().slice(), foliage=plants()
  assert.ok(foliage.some(a=>a.length>0))
  for(let i=1;i<=40;i++) world(x,start-6,i/60,1)
  assert.equal(world.terrainGrid.y,Math.round((start-6)/2)*2)
  assert.notDeepEqual(ground().subarray(0,3),initial.subarray(0,3))
  world(x,start-11,1,1)
  world.refresh()
  world(x,start,1.1,1)
  assert.deepEqual(ground(),initial)
  assert.deepEqual(plants(),foliage)
  for(let i=1;i<=30;i++) world(x,start,1.1+i/60,1)
  assert.deepEqual(ground(),initial)
})

test('a named fawn grows into a stag without merging with a replacement', async () => {
  const { animalIdentity, logSighting, profileName } = await import('../src/sightings.js')
  const state = { years:2, animalCount:0, sightings:{} }
  const family = { id:'deer:pool:0', home:{}, member:{born:2} }
  const observe = (animal,name,at,method) => logSighting(state,
    { ...animalIdentity(state,animal), name, at, range:12 }, { name, date:state.years }, method)
  const first = observe(family,'Fawn',[1,1],'Binoculars')
  first.nickname = 'Hazel'
  state.years++
  const next = observe(structuredClone(family),'Stag',[4,5],'Photo')
  assert.equal(first,next)
  assert.equal(profileName(next),'Hazel, stag')
  assert.equal(next.events[0].age,1)
  assert.equal(next.events[0].offset,5)
  assert.equal(next.events[1].age,0)
  assert.notEqual(observe({...family,home:{}},'Stag',[4,5],'Photo'),first)
  for (let i=0;i<30;i++) observe(family,'Stag',[4,5],'Binoculars')
  assert.equal(first.events.length,24)
  assert.equal(first.events.at(-1).name,'Fawn')
  assert.equal(first.count,32)
})

test('legacy records keep their photo and species without inventing an identity', async () => {
  const { upgradeSightings, logSighting } = await import('../src/sightings.js')
  const state = { years:2, sightings:{ Buzzard:{ name:'Buzzard', image:'portrait', date:10 } } }
  upgradeSightings(state)
  const profile = logSighting(state,{name:'Buzzard',range:30},{name:'Buzzard',date:15},'Binoculars')
  assert.equal(profile.image,'portrait')
  assert.equal(profile.events[1].method,'Photo')
  assert.equal(profile.count,2)
  assert.ok(!profile.individual)
})

test('the woodland calendar rolls over after 240 days, including at year 100', async () => {
  const { woodlandDay } = await import('../src/calendar.js')
  for (const year of [0,1,99,100,10000]) {
    for (let day=0;day<240;day++) assert.equal(woodlandDay(year + day/240),day+1)
    assert.equal(woodlandDay(year + .999999),240)
    assert.equal(woodlandDay(year + 1),1)
  }
})

test('animals recalled at the same spot separate before rendering and stay apart', () => {
  const z=setup(3), x=trail(z)
  let recalled=0
  const state={years:0,wind:0,fallen:{},current:'Summer', recall(id) {
    if (id.startsWith('20:') && recalled++ < 3) return {x,z,yaw:0}
  }}
  const world=populate({add(){}},shapes,new Proxy({},{get:()=>({})}),mulberry(3),state)
  for(let frame=0;frame<36;frame++) {
    if(frame===15) world.refresh()
    world(x,z,frame/15,1)
    assert.ok(recalled>=3)
    for(const herd of state.herds) for(const [i,a] of herd.entries()) {
      if(a.dead || a.hidden>frame/15) continue
      const positions=a.m.instanceMatrix.array
      assert.ok(Math.abs(positions[16*a.i+12]-a.px)<.001)
      assert.ok(Math.abs(positions[16*a.i+14]-a.pz)<.001)
      for(let j=0;j<i;j++) {
        const b=herd[j]
        if(b.dead || b.hidden>frame/15) continue
        const distance=Math.hypot(a.px-b.px,a.pz-b.pz)
        assert.ok(distance >= a.room+b.room-.001,frame+' '+a.id+' and '+b.id+' at '+distance)
      }
    }
  }
})

test('field stamps count distinct species and survive journal trimming and reload', async () => {
  const { fieldGoals } = await import('../src/goals.js')
  const state = { sightings:{} }
  assert.ok(fieldGoals(state).every(g => !g.done))
  const entry = {name:'Fawn',method:'Photo',time:'20:00',day:1,year:0,season:'Spring'}
  state.sightings.deer = {individual:true, events:[{...entry,name:'Stag'},entry]}
  const partial = fieldGoals(state)
  assert.equal(partial.at(-1).progress,1)
  assert.deepEqual(partial.filter(g=>g.done).map(g=>g.title),['First tracks','Wild portrait','Night watch'])
  state.sightings.deer.events.unshift({...entry,name:'Stag',year:1})
  for (const [i,name] of ['Rabbit','Fox','Butterfly','Moth','Dragonfly','Blackbird','Buzzard','Crow','Tit'].entries()) {
    state.sightings[name] = {events:[{ name, method:'Binoculars', season:['Summer','Autumn','Winter'][i%3] }]}
  }
  assert.ok(fieldGoals(state).every(g=>g.done))
  state.sightings.deer.events = [{...entry,method:'Binoculars'}]
  assert.ok(fieldGoals(JSON.parse(JSON.stringify(state))).every(g=>g.done))
})

test('earlier wildlife photos count without assuming a repeat encounter or a night shot', async () => {
  const { upgradeSightings } = await import('../src/sightings.js')
  const { fieldGoals } = await import('../src/goals.js')
  const state = { sightings:{ Doe:{ name:'Doe',date:1,time:'05:00',season:'Summer' } } }
  upgradeSightings(state)
  assert.deepEqual(fieldGoals(state).filter(g=>g.done).map(g=>g.title),['First tracks','Wild portrait'])
})

test('recognition uses the live adult form and measures age from the first encounter', async () => {
  const { logSighting, recognition } = await import('../src/sightings.js')
  const state={years:3,sightings:{},animalCount:0}
  const animal={id:'one',name:'Fawn',born:3,range:9}
  assert.match(recognition(state,animal),/^Fawn\nUnder a year old.*\nNew individual/)
  const profile=logSighting(state,animal,{name:'Fawn',date:1},'Photo','print')
  profile.nickname='Hazel'
  state.years=5
  animal.name='Doe'
  const label=recognition(state,animal)
  assert.match(label,/^Hazel, doe\n2 years old/)
  assert.match(label,/Seen once, photographed, last on day 1 of year 3/)
  assert.match(label,/2 years older/)
  assert.doesNotMatch(recognition(state,{...animal,id:'two'}),/Hazel/)
  const bird={name:'Finch',range:5}
  logSighting(state,bird,{name:'Finch',date:2},'Binoculars')
  assert.match(recognition(state,bird),/Kind seen once, recorded/)
  assert.doesNotMatch(recognition(state,bird),/years old/)
})

test('maternal generations and recorded deaths survive a reload and territory changes', async () => {
  const {ecosystem,lifespan} = await import('../src/ecology.js')
  const {animalIdentity,logSighting,lifeRecords} = await import('../src/sightings.js')
  setup(3)
  const state={years:0,current:'Summer',animalCount:0,sightings:{}}
  const world=ecosystem(state)
  const home={key:'family',x:1,z:1,form:0}
  function observe(family) {
    const subject={...animalIdentity(state,family),name:'Rabbit',range:9}
    return logSighting(state,subject,{name:'Rabbit',date:1},'Binoculars')
  }
  const founder=observe(world.family('rabbit',home,.9)[0])
  let child
  for(let year=1;year<6 && !child;year++) {
    state.years=year
    world.tick()
    child=world.family('rabbit',home,.9).find(a=>a.member.mother===0)
  }
  assert.ok(child)
  const young=observe(child)
  const family=lifeRecords(state)
  assert.equal(family.get(young).line,2)
  assert.equal(family.get(young).parent,founder)
  assert.equal(family.get(founder).children[0],young)
  assert.equal(family.get(founder).line,1)
  const fox=world.family('fox',home,.9)[0]
  world.catchPrey({family:fox},{family:child})
  const copy=JSON.parse(JSON.stringify(state))
  const profiles=Object.values(copy.sightings)
  const restored=lifeRecords(copy)
  assert.equal(restored.get(profiles[1]).status,'died')
  assert.equal(restored.get(profiles[1]).died,state.years)
  assert.equal(restored.get(profiles[1]).age,0)
  assert.equal(restored.get(profiles[1]).parent,profiles[0])
  copy.homes={}
  assert.equal(lifeRecords(copy).get(profiles[0]).status,'unknown')
  assert.deepEqual(['deer','fox','rabbit'].map(lifespan),[17,10,6])
  for(let year=state.years+1;year<=7;year++) { state.years=year; world.tick() }
  assert.equal(lifeRecords(state).get(founder).status,'died')
  assert.ok(lifeRecords(state).get(founder).age<=6)
})

test('a startled stag steps round before breaking into a run', () => {
  const z = setup(3), x = trail(z)
  const state = {years:0, current:'Summer', wind:0, fallen:{}}
  const world = populate({add(){}}, shapes, new Proxy({},{get:()=>({})}), mulberry(3), state)
  world(x,z,0,1)
  const stag = state.herds[0].find(o => o.id.includes('crossing'))
  const {px,pz,yaw} = stag
  const wx = px + Math.sin(yaw)*3, wz = pz + Math.cos(yaw)*3
  world(wx,wz,.1,1)
  assert.ok(Math.abs(stag.yaw-yaw) < .39)
  assert.ok(stag.v < .1)
  let steps = 0
  for (let i=2; i<=16; i++) {
    const before = stag.yaw, down = stag.gait.feet.filter(f=>f.u>=1).length
    world(wx,wz,i/10,1)
    if (stag.gait.feet.filter(f=>f.u>=1).length !== down) steps++
    assert.ok(Math.abs(stag.yaw-before) <= .381)
  }
  assert.ok(steps > 2, 'the feet step as it turns')
  assert.ok(stag.v > 5)
  assert.ok(Math.hypot(stag.px-px,stag.pz-pz) > 1)
})

// The skeleton as the vertex shader reads it: where bone b carries a point given in the rest pose.
function posed(data, row, b, p, rowSize) {
  const at = row*rowSize*4 + b*12
  return [0,4,8].map(k => data[at+k]*p[0] + data[at+k+1]*p[1] + data[at+k+2]*p[2] + data[at+k+3])
}
test('hooves stay where they land at every gait, through turns, slopes and slow frames', async () => {
  const { anatomy, body, legBone } = await import('../src/anatomy.js')
  const { gait, pose, bones, ROW } = await import('../src/gait.js')
  const soil = (x,z) => .5*Math.sin(x*.4) + .3*Math.cos(z*.3)
  for (const kind of ['stag','doe','fawn','rabbit','fox']) {
    const { rig } = body(anatomy[kind])
    for (const [speed,mood] of [[.3,'ease'],[.9,'walk'],[2.4,'walk'],[7,'run']]) for (const dt of [1/60,1/20]) {
      const o = {px:0,pz:0,yaw:.4,s:.95,gait:gait(rig,.3)}, held = []
      let planted = 0, worst = 0, gap = 0
      const act = {vx:0,vz:0,spin:.35,mood,feeding:0,look:0,tilt:0,tug:0,chew:0,jaw:0,rear:0,bound:.2}
      for (let i=0; i<4/dt; i++) {
        o.yaw += act.spin*dt
        act.vx = Math.sin(o.yaw)*speed; act.vz = Math.cos(o.yaw)*speed
        o.px += act.vx*dt; o.pz += act.vz*dt
        const level = pose(o,rig,dt,i*dt,soil,bones.image.data,0,act)
        rig.legs.forEach((leg,k) => {
          const [X,Y,Z] = posed(bones.image.data,0,legBone(k,3),leg.joints[4],ROW).map(v=>v*o.s)
          const at = [o.px+X*Math.cos(o.yaw)+Z*Math.sin(o.yaw), level+Y, o.pz-X*Math.sin(o.yaw)+Z*Math.cos(o.yaw)]
          assert.ok(at.every(Number.isFinite))
          const f = o.gait.feet[k]
          if (f.u >= 1) {
            planted++
            gap = Math.max(gap, Math.hypot(at[0]-f.x,at[1]-f.y,at[2]-f.z))
            if (held[k]) worst = Math.max(worst, Math.hypot(f.x-held[k][0],f.z-held[k][1]))
            held[k] = [f.x,f.z]
          } else held[k] = null
        })
      }
      const label = `${kind} at ${speed} m/s, ${Math.round(1/dt)} fps`
      assert.ok(planted > 0, label)
      assert.equal(worst, 0, label+': a planted foot moved')
      // Exact at a walk. At a run a forefoot may leave the ground early over a crest. A rabbit's short forelegs do so sooner.
      const slack = kind === 'rabbit' ? (speed > 1 ? .32 : .12) : speed > 5 ? .16 : speed > 1 ? .035 : .015
      assert.ok(gap < rig.h*slack, `${label}: hoof ${gap.toFixed(3)} m from its print`)
    }
  }
})

test('an animal at rest stops stepping, and each gait keeps its own footfall order', async () => {
  const { anatomy, body } = await import('../src/anatomy.js')
  const { gait, pose, bones } = await import('../src/gait.js')
  const { rig } = body(anatomy.doe)
  const o = {px:0,pz:0,yaw:0,s:1,gait:gait(rig,.6)}
  const act = {vx:0,vz:0,spin:0,mood:'walk',feeding:0,look:0,tilt:0,tug:0,chew:0,jaw:0,rear:0,bound:.2}
  const run = (speed,seconds,landed) => {
    act.vz = speed
    for (let i=0;i<seconds*60;i++) {
      const up = o.gait.feet?.map(f=>f.u<1)
      o.pz += speed/60
      pose(o,rig,1/60,i/60,()=>0,bones.image.data,0,act)
      if (up) o.gait.feet.forEach((f,k) => { if (up[k] && f.u>=1) landed?.push(k) })
    }
  }
  run(.9,4)
  const order = []
  run(.9,4,order)
  // A walk goes hind, then the fore on the same side: hind -x, front -x, hind +x, front +x.
  const next = {3:1, 1:2, 2:0, 0:3}
  assert.ok(order.length >= 10)
  for (let i=1;i<order.length;i++) assert.equal(order[i],next[order[i-1]],order.join())
  run(0,3)
  assert.ok(o.gait.feet.every(f=>f.u>=1))
  const still = JSON.stringify(o.gait.feet.map(f=>[f.x,f.z]))
  run(0,5)
  assert.equal(JSON.stringify(o.gait.feet.map(f=>[f.x,f.z])),still)
})

test('the lens only identifies visible wildlife inside the circular reticle', async () => {
  const { width, visibleAnimal } = await import('../src/reticle.js')
  const pixels = new Uint8Array(width*width*4)
  const paint = (offset, count, id) => {
    for (let i = offset; i < offset+count; i++) {
      pixels[i*4] = id & 255
      pixels[i*4+1] = id >> 8
    }
  }
  const centre = Math.floor(width*width/2)
  paint(0, 8, 1) // outside the circle
  paint(centre, 4, 2) // only a sliver between branches
  assert.equal(visibleAnimal(pixels), undefined)
  paint(centre+6, 6, 300)
  assert.equal(visibleAnimal(pixels), 300)
  paint(centre-1, 1, 2)
  assert.equal(visibleAnimal(pixels), 2)
  pixels.fill(0) // the tree now covers both animals
  assert.equal(visibleAnimal(pixels), undefined)
})

test('land animals recalled into a pond stay on the bank through a freeze and thaw', () => {
  const v = valley(setup(3)), pool = v.section(v.x0 + v.direction*v.pool)
  const state = {years:0, wind:0, fallen:{}, current:'Winter', winter:1,
    recall(id) {
      if (id.includes('crossing')) return {x:pool.x, z:pool.z, yaw:Math.PI}
    }}
  const world = populate({add(){}},shapes,new Proxy({},{get:()=>({})}),mulberry(3),state)
  for (let frame=0; frame<35; frame++) {
    if (frame===20) { state.winter=0; state.current='Spring'; world.refresh() }
    world(pool.x,pool.z+pool.width+4,frame/10,1)
    assert.ok(state.herds[0].some(a=>a.id.includes('crossing')))
    for (const animal of state.herds.flat()) {
      if (animal.dead || animal.hidden>frame/10) continue
      const water = shore(animal.px,animal.pz)
      if (water) assert.ok(water.bank >= animal.room*(state.winter ? .9 : .48), animal.id)
    }
  }
})

test('walking towards a deer leaves a photo opportunity before it flees', () => {
  const z=setup(3), x=trail(z)
  const state={years:0,wind:0,fallen:{},current:'Summer',speed:1.6}
  const world=populate({add(){}},shapes,new Proxy({},{get:()=>({})}),mulberry(3),state)
  world(x,z,0,1)
  const stag=state.herds[0].find(a=>a.id.includes('crossing'))
  world(stag.px,stag.pz+14,.1,1)
  assert.equal(stag.go,3) // watching
  state.speed=0
  state.quiet=15
  world(stag.px,stag.pz+9,.2,1)
  assert.notEqual(stag.go,2) // a patient observer can wait for a closer shot
  state.speed=1.6
  state.quiet=0
  world(stag.px,stag.pz+12,.3,1)
  assert.equal(stag.go,2) // bolting
})

test('balanced rendering reduces scenery while preserving herds and nearby obstacles', () => {
  function sample(balanced) {
    const z = setup(3), x = trail(z), meshes = []
    const state = {years:0, current:'Summer', wind:0, fallen:{}, balanced}
    const world = populate({add(m){ if (m.isInstancedMesh) meshes.push(m) }},
      shapes, new Proxy({},{get:()=>({})}), mulberry(3), state)
    world(x,z,0,1)
    return {
      animals: state.herds.flat().map(a=>a.id),
      trees: state.trees.map(t=>t.key),
      collisions: state.trees.map(t=>world.collide({x:t.x+.1,z:t.z})),
      triangles: meshes.reduce((sum,m)=>sum + m.count*m.geometry.index.count/3,0)
    }
  }
  const full=sample(false), balanced=sample(true)
  assert.deepEqual(balanced.animals,full.animals)
  assert.deepEqual(balanced.trees,full.trees)
  assert.deepEqual(balanced.collisions,full.collisions)
  assert.ok(balanced.triangles < full.triangles*.75)
})

test('days lengthen towards summer, and the sun crosses the horizon at the times shown', async () => {
  const { seasonLength, sunTimes, sunAt, dayLength } = await import('../src/daylight.js')
  const [spring,summer,autumn,winter] = ['Spring','Summer','Autumn','Winter'].map(seasonLength)
  assert.ok(summer > 15.5 && summer > spring && spring > autumn && autumn > winter && winter < 8.7)
  assert.ok(dayLength(172) > dayLength(197))
  for (const length of [winter,12,summer]) {
    const { rise, set } = sunTimes(length)
    assert.ok(Math.abs(set - rise - length) < 1e-9)
    for (const edge of [rise,set]) assert.ok(Math.abs(sunAt(edge,length).up) < 1e-9)
    let last
    for (let hour=0; hour<48; hour+=.05) {
      const s = sunAt(hour,length)
      assert.equal(s.up > 1e-9, s.day && s.up > 1e-9)
      assert.ok(Math.abs(Math.hypot(s.up,s.east,s.south) - 1) < 1e-9)
      if (last) assert.ok(Math.hypot(s.up-last.up,s.east-last.east) < .04, 'no jump at ' + hour.toFixed(2))
      last = s
    }
  }
  assert.ok(sunAt(12,winter).up < sunAt(12,summer).up * .55)
})

test('a season change moves sunset gradually, and a photo after a winter sunset counts as night', async () => {
  const { seasonLength } = await import('../src/daylight.js')
  const { fieldGoals } = await import('../src/goals.js')
  const start = setup(3), state = historyFor(3,new URLSearchParams('year=1&season=Summer')), p = {x:trail(start),z:start}
  state.tick(.1,p,0,0,0)
  assert.equal(state.daylight,seasonLength('Summer'))
  state.season = 'Winter'
  state.tick(.1,p,0,0,0)
  assert.ok(state.daylight < seasonLength('Summer') && state.daylight > seasonLength('Winter') + 5)
  for (let i=0;i<100;i++) state.tick(.1,p,0,0,0)
  assert.ok(Math.abs(state.daylight - seasonLength('Winter')) < .01)
  const night = event => fieldGoals({sightings:{a:{events:[{name:'Fox',method:'Photo',...event}]}}}).find(g=>g.title==='Night watch').done
  assert.equal(night({time:'17:00',dark:true}),true)
  assert.equal(night({time:'20:30',dark:false}),false)
  assert.equal(night({time:'20:30'}),true)
})
