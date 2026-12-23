// The journal trims older encounters. Keep the evidence for goals separately.
const species = name => ({ Stag:'Deer', Doe:'Deer', Fawn:'Deer', 'Fox cub':'Fox' }[name] || name)
const birds = ['Blackbird','Thrush','Tit','Finch','Crow','Wood pigeon','Buzzard']
const insects = ['Butterfly','Dragonfly','Moth']

export function fieldGoals(state) {
  const marks = state.marks ??= { kinds:[], seasons:[], birds:[], insects:[] }
  const add = (list,value) => { if (value && !list.includes(value)) list.push(value) }
  for (const profile of Object.values(state.sightings)) {
    const first = profile.events.at(-1)
    for (const event of profile.events) {
      add(marks.kinds,species(event.name))
      add(marks.seasons,event.season)
      if (birds.includes(event.name)) add(marks.birds,event.name)
      if (insects.includes(event.name)) add(marks.insects,event.name)
      if (event.method === 'Photo') {
        marks.photo = true
        const hour = parseInt(event.time,10)
        if (event.dark ?? (hour >= 20 || hour < 5)) marks.night = true
      }
      if (profile.individual && first.day && event.day &&
          (first.day !== event.day || first.year !== event.year)) marks.returned = true
    }
  }
  const goal = (icon,title,task,progress,target=1) => ({
    icon,title,task,target,progress:Math.min(Number(progress || 0),target),done:progress >= target
  })
  return [
    goal('track','First tracks','Record or photograph your first animal.',marks.kinds.length),
    goal('lens','Wild portrait','Photograph an animal in the centre of the frame.',marks.photo),
    goal('wing','Birdwatcher','Record three different kinds of bird.',marks.birds.length,3),
    goal('nightStamp','Night watch','Photograph wildlife after sunset.',marks.night),
    goal('leaf','A year in the wood','Record wildlife in all four seasons.',marks.seasons.length,4),
    goal('track','Familiar face','Find the same deer, rabbit or fox on another woodland day.',marks.returned),
    goal('wing','Small wonders','Record a butterfly, a dragonfly and a moth.',marks.insects.length,3),
    goal('leaf','Field naturalist','Record ten different animal species.',marks.kinds.length,10),
  ]
}
