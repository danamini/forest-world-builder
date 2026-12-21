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
  const terrain=objects.find(o=>o.geometry.attributes.trailOffset)
  const ground=()=>terrain.geometry.attributes.position.array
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
  assert.equal(profileName(next),'Hazel · Stag')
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
  assert.match(recognition(state,animal),/Under a year old.*\nNew individual/)
  const profile=logSighting(state,animal,{name:'Fawn',date:1},'Photo','print')
  profile.nickname='Hazel'
  state.years=5
  animal.name='Doe'
  const label=recognition(state,animal)
  assert.match(label,/Hazel · Doe · 2 years old/)
  assert.match(label,/Seen 1× · Photographed · Last Day 1, Year 3/)
  assert.match(label,/2 years older/)
  assert.doesNotMatch(recognition(state,{...animal,id:'two'}),/Hazel/)
  const bird={name:'Finch',range:5}
  logSighting(state,bird,{name:'Finch',date:2},'Binoculars')
  assert.match(recognition(state,bird),/Species seen 1× · Logged/)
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

test('a startled stag steps through a reversal before breaking into a run', () => {
  const z = setup(3), x = trail(z)
  const state = {years:0, current:'Summer', wind:0, fallen:{}}
  const world = populate({add(){}}, shapes, new Proxy({},{get:()=>({})}), mulberry(3), state)
  world(x,z,0,1)
  const stag = state.herds[0].find(o => o.id.includes('crossing'))
  const {px,pz,yaw,stride} = stag
  const wx = px + Math.sin(yaw)*3, wz = pz + Math.cos(yaw)*3
  world(wx,wz,.1,1)
  assert.ok(stag.feed > 0 && stag.feed < 1)
  assert.ok(stag.stride > stride && stag.step > 0)
  assert.ok(Math.abs(stag.yaw-yaw) < .39)
  assert.ok(stag.v < .1)
  const steering = stag.m.geometry.attributes.steering
  assert.ok(Math.abs(steering.getZ(stag.i)) > .1, 'feet step sideways during the pivot')
  assert.ok(steering.getY(stag.i) < .1, 'no forward stride while turning in place')
  assert.ok(stag.headTurn * (stag.yaw-yaw) > 0)
  for (let i=2; i<=13; i++) {
    const before = stag.yaw
    world(wx,wz,i/10,1)
    assert.ok(Math.abs(stag.yaw-before) <= .381)
  }
  assert.ok(stag.v > 5)
  assert.ok(steering.getY(stag.i) > .85, 'stride follows forward travel after the turn')
  assert.ok(stag.feed < .01)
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
