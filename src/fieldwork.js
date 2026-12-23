import { ageLabel, growthLabel } from './sightings.js'
import { fieldGoals } from './goals.js'

const $ = id => document.getElementById(id)

export function fieldwork(state, ask, ui, journal, resumeLook) {
  const welcome = $('welcome'), receipt = $('receipt')
  let goals = fieldGoals(state), timer
  function render() {
    const count = goals.filter(g => g.done).length
    const next = goals.find(g => !g.done)
    $('stampCount').textContent = count + ' of ' + goals.length
    $('openGoals').textContent = count ? 'Field goals, ' + $('stampCount').textContent : 'Field goals'
    $('nextGoal').querySelector('use').setAttribute('href','#' + (next?.icon || 'leaf'))
    $('nextGoal').querySelector('strong').textContent = next?.title || 'Field journal complete'
    $('nextGoal').querySelector('div > span:last-child').textContent = next?.task || 'All eight goals met. Your garden is fully grown.'
    const plant = (g,i) => { // each goal has its own plant, and shows a seedling until it is met
      const sprig = document.createElement('i')
      sprig.className = g.done ? 'plant grown' : 'plant'
      sprig.style.setProperty('--n', g.done ? i : 8)
      sprig.style.setProperty('--grown', g.progress / g.target)
      return sprig
    }
    $('garden').replaceChildren(...goals.map(plant))
    $('stamps').replaceChildren(...goals.map((g,i) => {
      const row = document.createElement('div')
      row.className = g.done ? 'earned' : ''
      const stamp = document.createElement('span')
      stamp.className = 'stamp'
      stamp.append(plant(g,i))
      stamp.style.setProperty('--done', g.progress / g.target)
      const text = document.createElement('div')
      const title = document.createElement('strong')
      const tally = document.createElement('span')
      tally.textContent = g.done ? 'Done' : g.target > 1 ? g.progress + ' of ' + g.target : ''
      title.append(g.title, tally)
      text.append(title, g.task)
      row.append(stamp,text)
      return row
    }))
  }
  render()
  function enter() {
    welcome.close()
    ui.showHint()
  }
  $('enterWood').onclick = () => { enter(); resumeLook() }
  $('openGoals').onclick = () => { enter(); journal() }
  welcome.oncancel = e => { e.preventDefault(); enter() }
  // Carry the launch settings through the explainer, including on a new tab.
  const article = document.querySelector('.growthLink')
  const destination = new URL(article.href)
  for (const key of ['seed','season','hour','rain']) {
    if (ask.has(key)) destination.searchParams.set(key,ask.get(key))
  }
  article.href = destination.href
  destination.searchParams.set('from', 'journal')
  $('journalGrowth').href = destination.href
  // Return from the article directly to the trail.
  if (location.hash !== '#walk' && !ask.has('view') && !ask.has('x') && !ask.has('year')) {
    if (state.photos.length || Object.keys(state.sightings).length) $('enterWood').firstChild.data = 'Return to the wood'
    welcome.showModal()
  } else ui.showHint()

  return function celebrate(profile, photo) {
    const updated = fieldGoals(state)
    const earned = updated.filter((g,i) => g.done && !goals[i].done)
    goals = updated
    state.save()
    render()
    const shot = profile?.events[0] || photo
    const print = receipt.querySelector('img')
    print.hidden = !photo
    if (photo) print.src = photo.image
    receipt.querySelector('strong').textContent = (profile?.nickname || shot.name) + (photo ? ', photographed' : ', recorded')
    receipt.querySelector('span').textContent = state.preview || state.storageError ? 'This session only' :
      profile ? (profile.count === 1 ? 'First sighting' : 'Sighting ' + profile.count) + ', ' + shot.range + ' m away' : 'Saved to your journal'
    if (shot.age != null) receipt.querySelector('span').textContent += '\n' + (growthLabel(profile,shot.age) || ageLabel(shot.age))
    receipt.querySelector('em').textContent = earned.length ? 'Goal reached: ' + earned.map(g => g.title).join(', ') : shot.season + ', ' + shot.time
    receipt.classList.toggle('awarded', !!earned.length)
    receipt.hidden = false
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      receipt.animate([{opacity:0,translate:'-24px 0'},{opacity:1,translate:'0 0'}],{duration:280,easing:'cubic-bezier(.2,.8,.3,1)'})
    }
    clearTimeout(timer)
    timer = setTimeout(() => receipt.hidden = true, earned.length ? 4300 : 2400)
  }
}
