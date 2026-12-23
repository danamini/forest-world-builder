// How long the sun is up. A wood at 52 degrees north: about eight hours of light in January and sixteen in July.
const { PI, cos, sin, sqrt } = Math
const midseason = { Spring: 105, Summer: 197, Autumn: 288, Winter: 15 } // the middle of April, July, October and January

export const dayLength = dayOfYear => 12.15 + 4.2 * cos(2 * PI * (dayOfYear - 172) / 365.25)
export const seasonLength = season => dayLength(midseason[season])
export const lengthToday = (now = new Date()) => dayLength((now - new Date(now.getFullYear(), 0, 1)) / 864e5 + 1)

export const sunTimes = length => ({ rise: 12 - length / 2, set: 12 + length / 2 })
// Where the light is at an hour. angle runs 0 at sunrise, half a turn at sunset and a full turn at the next sunrise.
// up is the sine of its height, below zero at night. A short day also keeps the sun low.
export function sunAt(hour, length) {
  const { rise, set } = sunTimes(length), h = ((hour % 24) + 24) % 24, day = h >= rise && h < set
  const angle = day ? (h - rise) / length * PI : PI + ((h - set + 24) % 24) / (24 - length) * PI
  const peak = day ? .38 + .46 * (length - 7.95) / 8.4 : .72
  return { angle, day, up: peak * sin(angle), east: cos(angle), south: sqrt(1 - peak * peak) * sin(angle) }
}
