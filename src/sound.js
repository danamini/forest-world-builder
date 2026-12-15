// The wood has its own random stream so listening never changes what grows.
import { mulberry, sat } from './noise.js'

function buildForestAudio(ctx, seed) {
  const random = mulberry(seed ^ 0x7251)
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)

  // Two independent noise channels feed both continuous weather and short impacts.
  const noise = ctx.createBuffer(2, ctx.sampleRate * 5, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = noise.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1
  }
  function filteredNoise(frequency, quality) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
    source.buffer = noise
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = quality
    source.connect(filter)
    return { source, filter }
  }
  function bed(frequency, quality, rate, destination = master) {
    const { source, filter } = filteredNoise(frequency, quality)
    const level = ctx.createGain()
    level.gain.value = 0
    filter.connect(level).connect(destination)
    source.loop = true
    source.playbackRate.value = rate
    source.start(0, random() * 4)
    return level.gain
  }
  const wind = bed(185, .65, .72), leaves = bed(1250, .62, .93), rain = bed(3600, .48, 1.1)

  const channel = ctx.createStereoPanner()
  channel.connect(master)
  const brook = bed(1050,.52,.67,channel), waterfall = bed(325,.7,1.14,channel)

  function envelope(node, start, attack, duration, volume, pan, sustain = 0) {
    const gain = ctx.createGain(), stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + attack)
    if (sustain) gain.gain.exponentialRampToValueAtTime(volume*.58, start + duration*sustain)
    gain.gain.exponentialRampToValueAtTime(.00001, start + duration)
    node.connect(gain).connect(stereo).connect(master)
  }
  function rustle(start, frequency, volume, duration, pan) {
    const { source, filter } = filteredNoise(frequency, 1)
    envelope(filter, start, .009, duration, volume, pan)
    source.start(start, random() * Math.max(0, 5-duration), duration)
  }
  function whistle(start, pitch, end, duration, volume, pan, sustain) {
    const voice = ctx.createOscillator()
    voice.frequency.setValueAtTime(pitch, start)
    voice.frequency.exponentialRampToValueAtTime(end, start + duration * .68)
    envelope(voice, start, duration * .18, duration, volume, pan, sustain)
    voice.start(start)
    voice.stop(start + duration)
  }

  // Longer decay and upper harmonics keep thunder audible on small speakers.
  function thunder(start) {
    const pan = random()*1.4-.7
    rustle(start, 840, .48, .42, pan)
    rustle(start+.035, 315, 1.18, 1.7, pan)
    for (let i=0;i<7;i++) {
      const when=start+.09+i*.33+random()*.15
      rustle(when, 86+random()*98, 1.14-i*.1, 2.55, pan*(1-i*.21))
      rustle(when, 268+random()*120, .39-i*.038, 1.42, pan*.48)
    }
  }

  const insects = mulberry(seed ^ 0x64af)
  const chorus = [0,.32,.67]
  function chirps(now,day,wet,state) {
    if (state.winter) return
    const warmth = state.current==='Summer' ? 1 : .68
    const level = warmth*(1-.65*wet)*(1-.54*day)
    for (let i=0;i<chorus.length;i++) {
      if (now<chorus[i]) continue
      const pitch = [2390,3260,4170][i]*(.985+insects()*.03)
      const pan = [-.68,.54,.08][i]+insects()*.22-.11
      const count = 3+Math.floor(insects()*4)
      for (let j=0;j<count;j++) {
        const at = now+j*(.062-i*.009)
        const gain = level*(.032+.018*Math.sin(Math.PI*j/count))
        whistle(at,pitch*.96,pitch,.046,gain,pan,.69)
        whistle(at+.009,pitch*1.05,pitch*1.025,.037,gain*.4,pan,.6)
      }
      chorus[i]=now+.68+insects()*1.14+day*.94+wet*.43
    }
  }
  let nextBubble=0
  function wade(now,force,foot,depth) {
    const pan=foot*.21
    rustle(now,420+random()*170,.31*force,.37,pan)
    rustle(now+.04,1550+random()*500,.15*force,.48,pan)
    rustle(now+.14,720,.14*force,.64,pan)
    for(let i=0;i<4;i++) {
      const pitch=(420+random()*570)*(1-.36*depth)
      whistle(now+.055+random()*.23,pitch,pitch*1.6,.047+random()*.058,.023*force,pan+random()*.24-.12)
    }
  }

  let nextCall = 0, nextDrop = 0, stride = 0, foot = 1, nextMix = 0
  let lastStrike, nextWood = 4, nextDrip = 0
  function update(day, wet, ground, distance, speed, state) {
    const now = ctx.currentTime
    if (state.strike !== lastStrike) {
      lastStrike = state.strike
      const delay = 1.1+3.7*random() - ((state.elapsed ?? lastStrike)-lastStrike)
      if (delay>0) thunder(now+delay)
    }
    const grass = sat(ground.path - .5)
    stride += distance
    if (stride >= .76 + .15 * Math.max(0, speed - 1.5)) {
      stride = 0
      foot *= -1
      const force = .75 + random() * .35 + .4 * sat(speed / 6)
      if (state.water?.bank<0 && !state.winter) {
        wade(now,force,foot,sat(-state.water.bank))
      } else {
        if (state.winter) rustle(now,2900,.09,.32,foot*.2)
        rustle(now, 135 + random()*86, .24*force, .19, foot*.09)
        rustle(now+.023, 720+grass*1150+random()*430, .064*force*(1-.4*wet), .27+.11*grass, foot*.19)
        rustle(now+.08, 1100+random()*1500,.032*force,.18,foot*.15)
      }
    }
    if (now < nextMix) return
    nextMix = now + .08
    chirps(now,day,wet,state)
    const gust = .55 + .23 * Math.sin(now * .68) + .19 * Math.sin(now * 1.21)
    wind.setTargetAtTime(.082 + .14 * gust + .09 * wet, now, .35)
    leaves.setTargetAtTime((.023 + .058 * gust) * (1 - .68 * ground.glade), now, .25)
    const water = state.water
    const flow = water && !state.winter ? sat(1 - water.bank/16) : 0
    channel.pan.setTargetAtTime(water ? Math.sin(state.yaw)*Math.sign(state.z-water.z)*.8 : 0,now,.14)
    const current = flow*(1-.65*(water?.pond || 0))
    brook.setTargetAtTime(current*(.11+.06*gust),now,.25)
    if (current>.12 && now>=nextBubble) {
      const pitch=305+random()*465
      whistle(now,pitch,pitch*1.52,.085,.018*current,random()*1.6-.8)
      rustle(now,890+random()*920,.082*current,.43,random()*1.6-.8)
      nextBubble=now+(.12+random()*.41)/current
    }
    waterfall.setTargetAtTime(flow*.38*sat(1-Math.abs((water?.along||0)-state.fall)/15),now,.3)
    rain.setTargetAtTime(.112 * wet * (state.winter ? .1 : 1), now, .23)
    if (!state.winter && now>nextDrip && state.damp>.12 && ground.glade<.55) {
      const pan=random()*2-1
      whistle(now,760,1540,.07,.026*state.damp,pan)
      rustle(now,3200,.052*state.damp,.14,pan)
      nextDrip=now+.5+random()*3
    }
    if (now>nextWood) {
      const pan=random()*2-1
      if (day>.4 && wet<.5 && random()<.57) {
        for (let i=0;i<11;i++) rustle(now+i*.061,830+120*random(),.2-i*.012,.063,pan)
      } else {
        whistle(now,158,93,.68,.022,pan)
        rustle(now+.23,470,.12,.3,pan)
      }
      nextWood=now+9+random()*22
    }
    if (state.winter) wet=0
    if (wet > .06 && now >= nextDrop) {
      rustle(now, 1300 + 3300 * random(), wet * (.04 + .09 * random()), .06 + .09 * random(), random() * 2 - 1)
      nextDrop = now + (.06 + .24 * random()) / wet
    }
    if (now < nextCall || speed>4 || day<=.5) return
    const pan = state.bird ? state.bird.pan : random() * 1.8 - .9, strength = (1 - .85 * wet) * (.45 + .55 * random())
    const pitch = 1450 + 1300 * random()
    for (let i = 0, count = 2 + Math.floor(random() * 4); i < count; i++) {
      const base = pitch * (.85 + .3 * random())
      whistle(now + i * .19, base, base * (i % 2 ? .75 : 1.38), .13 + .09 * random(), .052 * strength, pan)
    }
    if (random()<.67) {
      whistle(now+1.45,pitch*.78,pitch,.17,.022*strength,-pan)
      whistle(now+1.68,pitch,pitch*.81,.18,.019*strength,-pan)
    }
    nextCall = now + 2.4 + 5 * random() + wet * 5
  }
  return { update, gain: master.gain }
}

export function forestSound(seed) {
  let ctx, forest, enabled = false, volume = .45, timer
  try {
    const saved = Number(localStorage.getItem('wood.volume'))
    if (saved > 0 && saved <= 1) volume = saved
  } catch {}
  function sync() {
    if (!ctx) return
    clearTimeout(timer)
    const audible = enabled && !document.hidden
    if (audible) ctx.resume().catch(() => setEnabled(false))
    forest.gain.setTargetAtTime(audible ? volume : 0, ctx.currentTime, .025)
    if (!audible) timer = setTimeout(() => ctx.suspend(), 160)
  }
  const button = document.getElementById('sound'), slider = document.getElementById('volume')
  const quick = document.getElementById('quickVolume')
  const quickLevel = document.getElementById('quickLevel')
  if (!window.AudioContext) {
    document.getElementById('soundLevel').hidden = true
    button.hidden = slider.hidden = slider.labels[0].hidden = true
    return () => {}
  }
  function setEnabled(value) {
    if (value && !ctx) {
      ctx = new AudioContext()
      forest = buildForestAudio(ctx, seed)
    }
    enabled = value
    quick.value = slider.value = enabled ? Math.round(volume * 100) : 0
    quickLevel.textContent = slider.value + '%'
    for (const input of [quick,slider]) input.setAttribute('aria-valuetext',enabled ? quickLevel.textContent : 'Muted')
    document.getElementById('level').textContent = enabled ? slider.value + '%' : 'Muted'
    button.setAttribute('aria-pressed', String(enabled))
    button.title = enabled ? 'Mute sound (M)' : 'Enable sound (M)'
    sync()
  }
  button.onclick = () => setEnabled(!enabled)
  function adjust(percent) {
    if (percent <= 0) return setEnabled(false)
    volume = Math.min(100,percent)/100
    setEnabled(true)
    try { localStorage.setItem('wood.volume',String(volume)) } catch {}
  }
  for (const input of [quick,slider]) input.oninput = () => adjust(input.valueAsNumber)
  document.addEventListener('keydown', e => {
    if (e.target.matches('input[type=text],textarea') || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'KeyM' && !e.repeat) setEnabled(!enabled)
    if (['+','=','-'].includes(e.key)) {
      e.preventDefault()
      adjust(quick.valueAsNumber + (e.key === '-' ? -5 : 5))
    }
  })
  document.addEventListener('visibilitychange', sync)
  setEnabled(false)
  return (...args) => {
    if (enabled && !document.hidden && ctx.state === 'running') forest.update(...args)
  }
}
