// A small circular crop of the rendered view. Require a cluster of visible
// samples so a stray wing tip or a single gap in the leaves can't earn a sighting.
export const width = 33
export function visibleAnimal(pixels) {
  const mid = (width - 1) / 2, hits = new Map()
  let best, score = Infinity
  for (let y = -mid; y <= mid; y++) for (let x = -mid; x <= mid; x++) {
    const r2 = x*x + y*y
    if (r2 > mid*mid) continue
    const i = ((y+mid)*width + x+mid)*4
    const id = pixels[i] + 256*pixels[i+1]
    if (!id) continue
    const hit = hits.get(id) || { count: 0, nearest: Infinity }
    hit.count++
    hit.nearest = Math.min(hit.nearest, r2)
    hits.set(id, hit)
    if (hit.count >= 5 && hit.nearest < score) {
      best = id
      score = hit.nearest
    }
  }
  return best
}
