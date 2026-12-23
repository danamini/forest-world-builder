import { familyRecord, lifespan, residentKey } from './ecology.js'
import { woodlandDay } from './calendar.js'
// A territory may be regenerated after it leaves the woodland's cache.
// Give its current occupants a distinct identity even if local IDs restart.
export function animalIdentity(state, family) {
  if (!family) return {}
  family.home.generation ??= state.nextGeneration = (state.nextGeneration || 0) + 1
  const { home,member } = family
  return { id: family.id + '/' + home.generation, born:member.born, family }
}

export function profileKey(subject) {
  return subject.id || subject.name
}

export function logSighting(state, subject, view, method, image) {
  const key = profileKey(subject)
  const year = Math.floor(state.years)
  const entry = { ...view, year, day: woodlandDay(state.years), method, range: Math.round(subject.range) }
  if (subject.id) {
    entry.age = year - subject.born
    entry.at = subject.at
  }
  const profile = state.sightings[key] ??= {
    individual: !!subject.id, number: subject.id ? ++state.animalCount : undefined,
    count: 0, events: [],
  }
  if (subject.family && profile.life?.died === undefined) profile.life = familyRecord(subject.family.home,subject.family.member)
  const last = profile.events[0]?.at
  if (last && entry.at) entry.offset = Math.round(Math.hypot(entry.at[0]-last[0],entry.at[1]-last[1]))
  profile.count++
  profile.events.unshift(entry)
  // Keep the first encounter even when the recent history fills up.
  if (profile.events.length > 24) profile.events.splice(23,1)
  if (image) {
    profile.image = image
    profile.photoDate = view.date
    const portraits = Object.values(state.sightings).filter(p => p.image)
    portraits.sort((a,b) => b.photoDate - a.photoDate)
    for (const old of portraits.slice(20)) delete old.image
  }
  return profile
}

export function profileName(profile, kind = profile.events[0].name) {
  return profile.nickname ? profile.nickname + ', ' + kind.toLowerCase() : kind + (profile.individual ? ' № ' + profile.number : '')
}

// Older photos have no individual ID. Keep them as unattributed records.
export function upgradeSightings(state) {
  for (const [name, old] of Object.entries(state.sightings)) {
    if (old.events) continue
    const { image, ...event } = old
    state.sightings[name] = { count:1, image, photoDate:event.date, events:[{ ...event, method:'Photo' }] }
  }
}


export function ageLabel(age) {
  if (age == null) return ''
  return age === 0 ? 'Under a year old' : age === 1 ? '1 year old' : age + ' years old'
}

export function growthLabel(profile, age) {
  const first = profile?.events.at(-1)
  if (first?.age == null || age <= first.age) return ''
  const change = age - first.age
  return change + (change === 1 ? ' year' : ' years') + ' older than at first sighting'
}

export function recognition(state, subject) {
  const previous = state.sightings[profileKey(subject)]
  const age = subject.id ? Math.floor(state.years) - subject.born : null
  const name = previous ? profileName(previous, subject.name) : subject.name
  const member = subject.family?.member
  const line = member ? 'generation ' + (member.line || 1) : ''
  const title = name + '\n' + [ageLabel(age),line,Math.round(subject.range) + ' m away'].filter(Boolean).join(', ')
  if (!previous) return title + '\n' + (subject.id ? 'New individual' : 'New species')
  const last = previous.events[0]
  const when = last.day ? 'day ' + last.day + ' of year ' + last.year : last.season
  const seen = (subject.id ? 'Seen ' : 'Kind seen ') + (previous.count === 1 ? 'once' : previous.count + ' times')
  const record = [seen, previous.photoDate != null ? 'photographed' : 'recorded', when && 'last on ' + when]
  const growth = growthLabel(previous, age)
  return title + '\n' + record.filter(Boolean).join(', ') + (growth ? '\n' + growth : '')
}


// Match by identity, never by territory alone. An evicted home isn't a death.
export function lifeRecords(state) {
  const living = new Map(), young = new Map()
  for (const home of Object.values(state.homes || {})) {
    if (home.generation == null) continue
    for (const member of home.members) {
      const key = residentKey(home,member.id)
      if (state.sightings[key]) living.set(key,familyRecord(home,member))
    }
  }
  const records = new Map()
  for (const [key,profile] of Object.entries(state.sightings)) {
    if (!profile.individual) continue
    const life = living.get(key) || profile.life
    const species = life?.species || key.split(':')[0]
    const last = profile.events[0]
    const born = life?.born ?? last.year - last.age
    const status = living.has(key) ? 'living' : life?.died !== undefined ? 'died' : 'unknown'
    const age = status === 'living' ? Math.floor(state.years) - born :
      life?.died != null ? life.died - born : last.age
    if (life?.mother) {
      if (!young.has(life.mother)) young.set(life.mother,[])
      young.get(life.mother).push(profile)
    }
    records.set(profile,{ ...life, key, born, age, status, limit:lifespan(species) })
  }
  for (const record of records.values()) {
    record.children = young.get(record.key) || []
    record.parent = state.sightings[record.mother]
  }
  return records
}
