// Three fields (path, glade, wet) and the height of the ground: the whole ecology reads these. The guide draws its maps from the same functions.
import { noise, fbm, sat } from './noise.js'

export const trail = z => 45 * (noise(z * .011, 3.3, 5) - .5) + 12 * (noise(z * .035, 8.1, 6) - .5)
export const fields = (x, z) => ({
  path: Math.abs(x - trail(z)),                               // metres from the footpath
  glade: Math.max(sat((fbm(x * .007, z * .007, 3, 1) - .55) * 14), sat((noise(x * .028, z * .028, 21) - .74) * 9)), // 1 in a clearing: broad meadows, and small openings where a tree came down
  wet: fbm(x * .008, z * .008, 3, 2),                         // damp hollows: spruce, fern, moss, mist
  gap: sat(noise(x * .045, z * .045, 7) * 4 - 1.3),             // 0 where the canopy opens and sun reaches the floor
})
// Keep the slow contours for the camera. Soil and plant roots share the finer relief.
export const baseHeight = (x, z) => 16 * fbm(x * .006, z * .006, 4, 3) + 1.5 * fbm(x * .04, z * .04, 2, 4) - .2 * Math.exp(-(((x - trail(z)) / 3) ** 2))

// What stands in a five-metre square: which of 24 forms, four to a species, and how large. Undefined where nothing grows.
export const treeKinds = ['spruce', 'beech', 'birch', 'snag', 'pine', 'oak']
export function treeRule(e, r) {
  if (e.path < 2.4 || r() > .8 * sat(1 - 1.7 * e.glade) * (.25 + .75 * e.gap)) return
  const k = r(), damp = e.wet + (r() - .5) * .2 > .5
  const kind = k < .04 ? 3 : damp ? (k < .6 ? 0 : k < .8 ? 4 : 2) : k < .45 ? 1 : k < .7 ? 5 : k < .85 ? 2 : 4
  return [kind * 4 + (r() * 4 | 0), .7 + r() * .6]
}
