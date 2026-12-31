/** A way across the airport on surveyed pavement: the middle of the taxiways, off the runways unless there is no other way. */
import type { LatLon } from '../core/types'
import type { AirportSurface, Feature } from './faa'
import { localFrame, type Ring } from './geo'

const APRON = 1, TAXIWAY = 2, RUNWAY = 3
const COST = [Infinity, 1.7, 1, 4]
const REACH_M = 60, MARGIN_M = 600, MAX_CELLS = 700

/** Most ways stay near the straight line. At a big airport some go right round the end of a runway, so look wider before giving up. */
export const taxiRoute = (from: LatLon, to: LatLon, surface: AirportSurface): LatLon[] | null => search(from, to, surface, MARGIN_M) ?? search(from, to, surface, 2500)

function search(from: LatLon, to: LatLon, surface: AirportSurface, margin: number): LatLon[] | null {
  if (!surface.taxiways.length) return null
  const f = localFrame(from), end = f.to(to)
  if (Math.hypot(...end) > 8000) return null
  const x0 = Math.min(0, end[0]) - margin, y0 = Math.min(0, end[1]) - margin
  const wide = Math.abs(end[0]) + 2 * margin, high = Math.abs(end[1]) + 2 * margin
  const cell = Math.max(4, Math.max(wide, high) / MAX_CELLS), w = Math.ceil(wide / cell), h = Math.ceil(high / cell)
  const kind = new Uint8Array(w * h)

  // Paint the pavement onto a grid, one scan line at a time
  const paint = (features: Feature[], value: number) => {
    for (const { geometry: g } of features) for (const rings of g ? (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) : []) {
      const local = rings.map((r: Ring) => r.map(([lon, lat]) => { const [x, y] = f.to({ lat, lon }); return [(x - x0) / cell, (y - y0) / cell] }))
      const ys = local[0].map(p => p[1]), top = Math.min(h - 1, Math.floor(Math.max(...ys)))
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= top; y++) {
        const cuts: number[] = []
        for (const r of local) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const [xa, ya] = r[i], [xb, yb] = r[j]
          if (ya > y + 0.5 !== yb > y + 0.5) cuts.push(xa + ((y + 0.5 - ya) * (xb - xa)) / (yb - ya))
        }
        cuts.sort((a, b) => a - b)
        for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.max(0, Math.round(cuts[i])); x < Math.min(w, Math.round(cuts[i + 1])); x++) kind[y * w + x] = value
      }
    }
  }
  paint(surface.aprons, APRON); paint(surface.taxiways, TAXIWAY); paint(surface.runways, RUNWAY)

  // How far each cell is from the grass, so the path keeps to the middle
  const room = new Float32Array(w * h), D = Math.SQRT2
  for (let i = 0; i < room.length; i++) room[i] = kind[i] ? 1e6 : 0
  const ease = (i: number, j: number, d: number) => { if (room[j] + d < room[i]) room[i] = room[j] + d }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; ease(i, i - 1, 1); ease(i, i - w, 1); ease(i, i - w - 1, D); ease(i, i - w + 1, D) }
  for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; ease(i, i + 1, 1); ease(i, i + w, 1); ease(i, i + w + 1, D); ease(i, i + w - 1, D) }

  const near = (px: number, py: number) => {
    const cx = Math.round((px - x0) / cell), cy = Math.round((py - y0) / cell), r = Math.ceil(REACH_M / cell)
    let best = -1, d = r + 0.01
    for (let y = Math.max(1, cy - r); y <= Math.min(h - 2, cy + r); y++) for (let x = Math.max(1, cx - r); x <= Math.min(w - 2, cx + r); x++) {
      const q = Math.hypot(x - cx, y - cy)
      if (kind[y * w + x] && q < d) { d = q; best = y * w + x }
    }
    return best
  }
  const start = near(0, 0), goal = near(...end)
  if (start < 0 || goal < 0) return null

  // A* with a small binary heap
  const cost = new Float32Array(w * h).fill(Infinity), came = new Int32Array(w * h).fill(-1), gx = goal % w, gy = (goal / w) | 0
  const heap: [number, number][] = []
  const push = (n: [number, number]) => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = 2 * i + 1; if (l >= heap.length) break; const c = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } }
    return top
  }
  const steps: [number, number][] = [[1, 1], [-1, 1], [w, 1], [-w, 1], [w + 1, D], [w - 1, D], [-w + 1, D], [-w - 1, D]]
  cost[start] = 0; push([0, start])
  while (heap.length) {
    const [score, i] = pop()
    if (i === goal) break
    const x = i % w, y = (i / w) | 0
    if (score > cost[i] + Math.hypot(x - gx, y - gy) + 0.01 || x < 1 || y < 1 || x > w - 2 || y > h - 2) continue
    for (const [s, d] of steps) {
      const j = i + s
      if (!kind[j]) continue
      // Rounded the way the array stores it. Otherwise a cost can look better than itself and the search never ends.
      const c = Math.fround(cost[i] + d * COST[kind[j]] * (1 + 2.5 * Math.max(0, 1 - (room[j] * cell) / 11)))
      if (c < cost[j]) { cost[j] = c; came[j] = i; push([c + Math.hypot((j % w) - gx, ((j / w) | 0) - gy), j]) }
    }
  }
  if (cost[goal] === Infinity) return null
  const line: [number, number][] = []
  for (let i = goal; i >= 0; i = came[i]) line.push([x0 + ((i % w) + 0.5) * cell, y0 + (((i / w) | 0) + 0.5) * cell])
  line.reverse()
  const pts = [[0, 0] as [number, number], ...thin(line, 3.5), end]
  if (pts.length < 4) pts.splice(1, 0, [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2])
  return pts.map(([x, y]) => f.from(x, y))
}

/** Drop the points a straight line can stand in for. */
function thin(p: [number, number][], tolerance: number): [number, number][] {
  if (p.length < 3) return p
  const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1
  let far = 0, at = 0
  p.forEach((q, i) => { const d = Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / len; if (d > far) { far = d; at = i } })
  return far <= tolerance ? [a, b] : [...thin(p.slice(0, at + 1), tolerance).slice(0, -1), ...thin(p.slice(at), tolerance)]
}
