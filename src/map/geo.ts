/** Small spherical geometry kit. Distances in nautical miles, bearings in degrees true. */
import type { LatLon } from '../core/types'

const RAD = Math.PI / 180
const EARTH_NM = 3440.065
export const NM_M = 1852
export const FT_M = 0.3048

export const norm360 = (d: number) => ((d % 360) + 360) % 360
/** Shortest signed turn from a to b, -180..180 */
export const turn = (a: number, b: number) => norm360(b - a + 180) - 180

export function distanceNm(a: LatLon, b: LatLon): number {
  const s1 = Math.sin((b.lat - a.lat) * RAD / 2), s2 = Math.sin((b.lon - a.lon) * RAD / 2)
  const h = s1 * s1 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * s2 * s2
  return 2 * EARTH_NM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearing(a: LatLon, b: LatLon): number {
  const dl = (b.lon - a.lon) * RAD, p1 = a.lat * RAD, p2 = b.lat * RAD
  return norm360(Math.atan2(Math.sin(dl) * Math.cos(p2),
    Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD)
}

export function destination(a: LatLon, brg: number, nm: number): LatLon {
  const d = nm / EARTH_NM, p1 = a.lat * RAD, b = brg * RAD
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b))
  const l = a.lon * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2))
  return { lat: p2 / RAD, lon: ((l / RAD + 540) % 360) - 180 }
}

/** Point a fraction of the way along the great circle. */
export function alongGreatCircle(a: LatLon, b: LatLon, f: number): LatLon {
  return destination(a, bearing(a, b), distanceNm(a, b) * f)
}

/** Flat local frame in metres around an origin: accurate to well under a metre across an airport. */
export function localFrame(o: LatLon) {
  const ky = 111132.95 - 559.85 * Math.cos(2 * o.lat * RAD)
  const kx = 111412.84 * Math.cos(o.lat * RAD) - 93.5 * Math.cos(3 * o.lat * RAD)
  return {
    to: (p: LatLon): [number, number] => [(p.lon - o.lon) * kx, (p.lat - o.lat) * ky],
    from: (x: number, y: number): LatLon => ({ lat: o.lat + y / ky, lon: o.lon + x / kx }),
  }
}

export type Ring = [number, number][]

export function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Point in polygon with holes (GeoJSON ring order). */
export const pointInPolygon = (x: number, y: number, rings: Ring[]) =>
  pointInRing(x, y, rings[0]) && !rings.slice(1).some(h => pointInRing(x, y, h))

export function ringArea(ring: Ring): number {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  return a / 2
}

export function convexHull(points: Ring): Ring {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 4) return p
  const half = (list: Ring) => {
    const h: Ring = []
    for (const q of list) {
      while (h.length > 1) {
        const [a, b] = [h[h.length - 2], h[h.length - 1]]
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break
        h.pop()
      }
      h.push(q)
    }
    h.pop()
    return h
  }
  return [...half(p), ...half(p.reverse())]
}

/** A point comfortably inside a polygon, for its label. */
export function labelPoint(rings: Ring[]): [number, number] {
  const o = rings[0]
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of o) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  let best: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2], score = -1
  const n = 14
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * j) / n
    if (!pointInPolygon(x, y, rings)) continue
    let d = Infinity
    for (const r of rings) for (let k = 1; k < r.length; k++) d = Math.min(d, segmentDistance(x, y, r[k - 1], r[k]))
    if (d > score) { score = d; best = [x, y] }
  }
  return best
}

export function segmentDistance(x: number, y: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
}
