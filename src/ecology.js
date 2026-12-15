import { hash, sat } from './noise.js'

// A territory holds a breeding group. Neighbours supply mates and occasional
// immigrants. Only the occupants of visited territories need a saved identity.
const traits = {
  deer:   { limit: 5, lifespan: 17, maturity: 2, litter: 2, loss: .045 },
  rabbit: { limit: 6, lifespan: 6, maturity: 1, litter: 4, loss: .26 },
  fox:    { limit: 4, lifespan: 10, maturity: 2, litter: 3, loss: .12 },
}

export const lifespan = species => traits[species]?.lifespan

// The home generation is a cache identity, independent of maternal descent.
export const residentKey = (home,id) => home.key + ':' + id + '/' + home.generation

export function familyRecord(home, member) {
  return {
    species:home.species, born:member.born, line:member.line || 1,
    mother:member.mother == null ? null : residentKey(home,member.mother),
    offspring:member.offspring || 0,
  }
}

export function ecosystem(state) {
  const homes = state.homes ??= {}
  const neighbours = new Map()
  const local = (x,z) => Math.floor(x/95) + ',' + Math.floor(z/95)
  function district(x,z) {
    const key = local(x,z)
    if (!neighbours.has(key)) neighbours.set(key,{deer:0,rabbit:0,fox:0})
    return neighbours.get(key)
  }
  function census() {
    neighbours.clear()
    for (const h of Object.values(homes)) district(h.x,h.z)[h.species] += h.members.length
  }
  census()
  const random = (h,year,k) => hash(Math.round(h.x*8),Math.round(h.z*8),year*4001+k)
  function recordLoss(h,member,year) {
    const profile = state.sightings?.[residentKey(h,member.id)]
    if (!profile) return
    state.lastLoss = (state.lastLoss || 0) + 1
    profile.life = familyRecord(h,member)
    // A long absence can skip simulated years. Do not invent a death date.
    profile.life.died = year > h.year + 1 ? null : year
  }
  function add(h,year,age=0,male=false,mother) {
    const id = h.next++
    const member = {id,born:year-age,male,size:.9+.2*random(h,year,id+41)}
    if (mother) {
      member.mother = mother.id
      member.line = (mother.line || 1) + 1
      mother.offspring = (mother.offspring || 0) + 1
    }
    h.members.push(member)
  }
  function advance(h,year) {
    const {species,x,z} = h, spec=traits[species], area=district(x,z)
    const drought = random(h,year,301)<.16
    const browse = area.deer*.019 + area.rabbit*.009
    const food = species==='fox' ? sat(.38+area.rabbit*.09+h.meals*.16) :
      sat(.72+h.grass*.32-browse-(drought ? .23 : 0)-h.grazed*.24)
    const predation = species==='rabbit' ? Math.min(.34,area.fox*.07) : 0
    h.grazed *= .36
    h.meals = 0
    h.members = h.members.filter(a=>{
      const age = year-a.born
      const loss = spec.loss + predation + (1-food)*.24 + (age===1 ? .09 : 0)
      const survived = age<spec.lifespan && random(h,year,100+a.id%100) >= loss
      if (!survived) recordLoss(h,a,year)
      return survived
    })
    // Animals that disperse from neighbouring families can reclaim empty ground.
    if (!h.members.length && random(h,year,310)<.31+.39*food) add(h,year,spec.maturity)
    const mother = h.members.find(a=>!a.male && year-a.born>=spec.maturity)
    if (mother && random(h,year,311)<.29+.68*food) {
      const count = Math.min(spec.limit-h.members.length,1+Math.floor(random(h,year,312)*spec.litter*food))
      for (let i=0;i<count;i++) add(h,year,0,random(h,year,313+i)<.5,mother)
    }
    h.year=year
  }
  function tick() {
    const year=Math.floor(state.years)
    const list=Object.values(homes)
    // After a long absence, at most two deer lifetimes of cohort history matter.
    let first=year
    for (const h of list) first=Math.min(first,h.year+1)
    for (let y=Math.max(first,year-34);y<=year;y++) {
      census()
      for (const h of list) if (h.year<y) advance(h,y)
    }
    census()
  }
  function family(species,c,grass) {
    const key=species+':'+c.key
    let h=homes[key]
    const year=Math.floor(state.years)
    if (!h) {
      if (Object.keys(homes).length>=480) {
        const oldest=Object.values(homes).reduce((a,b)=>a.seen<=b.seen ? a : b)
        for (const member of oldest.members) {
          const profile = state.sightings?.[residentKey(oldest,member.id)]
          if (profile) profile.life = familyRecord(oldest,member)
        }
        delete homes[oldest.key]
      }
      h=homes[key]={key,species,x:c.x,z:c.z,grass,next:0,year,meals:0,grazed:0,members:[]}
      add(h,year,traits[species].maturity+1,c.form===1)
      for (const [form,size] of c.more || []) add(h,year,form===2 || size<.8 ? 0 : 2,form===1)
    }
    h.seen=state.years
    const members=h.members.map(a=>{
      const age=year-a.born
      const young=age===0
      const growth=young ? ({ Spring:.65,Summer:.83,Autumn:.94,Winter:1 }[state.current] ?? .85) : 1
      const form=species==='deer' ? young ? 2 : Number(a.male) : 0
      const scale=a.size*growth*(young && species!=='deer' ? .68 : 1)
      return {id:key+':'+a.id,form,scale,young,home:h,member:a}
    })
    return members
  }
  function catchPrey(hunter,prey) {
    if (!hunter.family || !prey.family || prey.dead) return false
    const {home,member}=prey.family
    const i=home.members.indexOf(member)
    if(i<0) return false
    recordLoss(home,member,Math.floor(state.years))
    home.members.splice(i,1)
    prey.dead=true
    hunter.family.home.meals++
    return true
  }
  return {family,tick,catchPrey}
}
