import { noise, sat } from './noise.js'

export function weatherSystem(ui, state) {
  const button = document.getElementById('syncWeather'), status = document.getElementById('forecast')
  const weather = document.getElementById('weather')
  let forecast, refresh, request, nextStorm = 0, lastFlash = -100
  const phase = Math.random() * 24
  function stop() {
    request?.abort()
    clearTimeout(refresh)
    forecast = request = null
    status.textContent = ''
    button.textContent = 'Use local weather'
  }
  weather.addEventListener('change', stop)
  button.onclick = () => {
    if (request) return stop()
    if (!navigator.geolocation) { status.textContent = 'Location unavailable on this device.'; return }
    request = new AbortController()
    const { signal } = request
    button.textContent = 'Stop local weather'
    status.textContent = 'Finding conditions…'
    navigator.geolocation.getCurrentPosition(({coords}) => {
      const query = new URLSearchParams({ latitude: coords.latitude.toFixed(1), longitude: coords.longitude.toFixed(1),
        current: 'weather_code,precipitation,temperature_2m' })
      async function fetchWeather() {
        if (signal.aborted) return
        try {
          const response = await fetch('https://api.open-meteo.com/v1/forecast?' + query, {signal})
          if (!response.ok) throw Error()
          const { current } = await response.json()
          if (signal.aborted) return
          forecast = { wet: sat(current.precipitation / 1.5), storm: current.weather_code >= 95 }
          weather.value = forecast.storm ? 'storm' : forecast.wet ? '1' : '0'
          status.textContent = current.temperature_2m + ' °C and ' + current.precipitation + ' mm of rain, from Open-Meteo'
          refresh = setTimeout(fetchWeather, 900000)
        } catch {
          if (!signal.aborted) { stop(); status.textContent = 'Weather unavailable. Try again later.' }
        }
      }
      fetchWeather()
    }, () => {
      if (!signal.aborted) { stop(); status.textContent = 'Location unavailable. Choose weather from the clock.' }
    }, {timeout: 12000})
  }
  let wet, cloud
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  return (t,dt) => {
    state.elapsed=t
    const target = forecast?.wet ?? ui.rain() ?? sat(noise(t * .012 + phase, 0, 20) * 5 - 3.2) * sat((t - 14) / 9)
    wet ??= target
    cloud ??= target
    // Clouds build ahead of a shower and linger after the drops stop.
    const automatic = weather.value==='' && !forecast
    const approaching = automatic ? sat(noise((t+7)*.012+phase,0,20)*5-3.2) : target
    cloud += (Math.max(target,approaching)-cloud)*(1-Math.exp(-dt*(target>cloud?1.2:.24)))
    wet += (target-wet)*(1-Math.exp(-dt*(automatic ? .52 : .92)))
    if (Math.abs(target-wet)<.002) wet=target
    state.cloud=cloud
    state.storm = weather.value === 'storm' || (weather.value === '' && wet > .94 && noise(t * .017, phase, 151) > .65)
    if (state.storm && wet>.45 && t >= nextStorm) {
      state.strike = lastFlash = t
      nextStorm = t + 12 + Math.random() * 24
    }
    const elapsed=t-lastFlash
    state.flash = reduced.matches ? 0 : Math.exp(-10*elapsed)+(elapsed>.19 ? .43*Math.exp(-16*(elapsed-.19)) : 0)
    return wet
  }
}
