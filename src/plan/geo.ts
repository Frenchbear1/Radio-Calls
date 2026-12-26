/** Spherical geometry and route-versus-airspace intersection. Pure functions, no DOM. */
import type { LatLon } from '../core/types'

const R = 3440.065 // nautical miles
const rad = Math.PI / 180
export const norm360 = (d: number) => ((d % 360) + 360) % 360
/** Signed smallest turn from a to b, -180..180. */
export const turn = (a: number, b: number) => norm360(b - a + 180) - 180

export function distNm(a: LatLon, b: LatLon): number {
  const s1 = Math.sin(((b.lat - a.lat) * rad) / 2), s2 = Math.sin(((b.lon - a.lon) * rad) / 2)
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s1 * s1 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * s2 * s2)))
}

/** Initial true course a→b. */
export function courseTrue(a: LatLon, b: LatLon): number {
  const dl = (b.lon - a.lon) * rad
  const y = Math.sin(dl) * Math.cos(b.lat * rad)
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos(dl)
  return norm360(Math.atan2(y, x) / rad)
}

export function destination(p: LatLon, trueDeg: number, nm: number): LatLon {
  const d = nm / R, t = trueDeg * rad, la = p.lat * rad
  const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t))
  const lon = p.lon * rad + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat))
  return { lat: lat / rad, lon: norm360(lon / rad + 180) - 180 }
}

/** A route as a polyline fine enough that straight chart segments follow the great circle. */
export interface Track { pts: LatLon[]; cum: number[]; total: number }

export function makeTrack(points: LatLon[], stepNm = 8): Track {
  const pts: LatLon[] = [], cum: number[] = []
  let total = 0
  points.forEach((p, i) => {
    if (!i) { pts.push(p); cum.push(0); return }
    const a = points[i - 1], len = distNm(a, p)
    if (len < 1e-6) return
    const n = Math.max(1, Math.ceil(len / stepNm)), crs = courseTrue(a, p)
    for (let k = 1; k <= n; k++) { pts.push(k === n ? p : destination(a, crs, (len * k) / n)); cum.push(total + (len * k) / n) }
    total += len
  })
  return { pts, cum, total }
}

export function pointAt(t: Track, nm: number): LatLon {
  const d = Math.max(0, Math.min(t.total, nm))
  let i = 1
  while (i < t.cum.length - 1 && t.cum[i] < d) i++
  if (t.pts.length < 2) return t.pts[0]
  const span = t.cum[i] - t.cum[i - 1], f = span ? (d - t.cum[i - 1]) / span : 0
  const a = t.pts[i - 1], b = t.pts[i]
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f }
}

export function courseAt(t: Track, nm: number): number {
  const d = Math.max(0, Math.min(t.total, nm))
  let i = 1
  while (i < t.cum.length - 1 && t.cum[i] <= d) i++
  return t.pts.length < 2 ? 0 : courseTrue(t.pts[i - 1], t.pts[i])
}

/** Rings are [lon, lat, lon, lat, ...]; first ring outer, the rest holes. */
export type Ring = number[]
export interface Poly { rings: Ring[]; box: [number, number, number, number] }

export function makePoly(rings: Ring[]): Poly {
  const box: Poly['box'] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const r of rings) for (let i = 0; i < r.length; i += 2) {
    box[0] = Math.min(box[0], r[i]); box[1] = Math.min(box[1], r[i + 1])
    box[2] = Math.max(box[2], r[i]); box[3] = Math.max(box[3], r[i + 1])
  }
  return { rings, box }
}

export function inside(p: LatLon, poly: Poly): boolean {
  const x = p.lon, y = p.lat, b = poly.box
  if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false
  let c = false
  for (const r of poly.rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const yi = r[i + 1], yj = r[j + 1]
      if (yi > y !== yj > y && x < ((r[j] - r[i]) * (y - yi)) / (yj - yi) + r[i]) c = !c
    }
  }
  return c
}

export type Span = [number, number]

/**
 * Along-track intervals (nm) inside the polygon. Every edge crossing only splits the segment;
 * each piece is then classified by its midpoint, so clipping a corner or running through a
 * vertex can't flip inside and outside the way counting crossings does.
 */
export function spansInside(t: Track, poly: Poly): Span[] {
  const out: Span[] = [], b = poly.box
  for (let s = 1; s < t.pts.length; s++) {
    const p = t.pts[s - 1], q = t.pts[s], d0 = t.cum[s - 1], len = t.cum[s] - d0
    if (Math.max(p.lon, q.lon) < b[0] || Math.min(p.lon, q.lon) > b[2] || Math.max(p.lat, q.lat) < b[1] || Math.min(p.lat, q.lat) > b[3]) continue
    const dx = q.lon - p.lon, dy = q.lat - p.lat, cuts = [0, 1]
    for (const r of poly.rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const ex = r[i] - r[j], ey = r[i + 1] - r[j + 1], den = dx * ey - dy * ex
        if (den === 0) continue
        const wx = r[j] - p.lon, wy = r[j + 1] - p.lat
        const u = (wx * ey - wy * ex) / den, v = (wx * dy - wy * dx) / den
        if (u > 0 && u < 1 && v >= -1e-9 && v <= 1 + 1e-9) cuts.push(u)
      }
    }
    cuts.sort((m, n) => m - n)
    for (let k = 1; k < cuts.length; k++) {
      const u0 = cuts[k - 1], u1 = cuts[k]
      if ((u1 - u0) * len < 1e-4) continue
      const m = (u0 + u1) / 2
      if (!inside({ lon: p.lon + dx * m, lat: p.lat + dy * m }, poly)) continue
      const a = d0 + u0 * len, z = d0 + u1 * len, last = out[out.length - 1]
      if (last && a - last[1] < 1e-3) last[1] = z
      else out.push([a, z])
    }
  }
  return out
}

/** Altitude as a piecewise-linear function of distance. */
export interface Profile { d: number[]; alt: number[] }

export function altAt(p: Profile, nm: number): number {
  if (nm <= p.d[0]) return p.alt[0]
  for (let i = 1; i < p.d.length; i++) if (nm <= p.d[i]) {
    const span = p.d[i] - p.d[i - 1]
    return span ? p.alt[i - 1] + ((p.alt[i] - p.alt[i - 1]) * (nm - p.d[i - 1])) / span : p.alt[i]
  }
  return p.alt[p.alt.length - 1]
}

/** The part of [a,z] where floor <= altitude <= ceiling (ceiling exclusive if told so). */
export function verticalSpans(span: Span, prof: Profile, floor: number, ceil: number, ceilIncl = true): Span[] {
  const cuts = [span[0], span[1]]
  for (let i = 1; i < prof.d.length; i++) {
    const d0 = prof.d[i - 1], d1 = prof.d[i], a0 = prof.alt[i - 1], a1 = prof.alt[i]
    if (d1 > span[0] && d1 < span[1]) cuts.push(d1)
    if (a0 === a1) continue
    for (const lim of [floor, ceil]) {
      const d = d0 + ((lim - a0) / (a1 - a0)) * (d1 - d0)
      if (d > Math.max(d0, span[0]) && d < Math.min(d1, span[1])) cuts.push(d)
    }
  }
  cuts.sort((m, n) => m - n)
  const out: Span[] = []
  for (let k = 1; k < cuts.length; k++) {
    if (cuts[k] - cuts[k - 1] < 1e-3) continue
    const h = altAt(prof, (cuts[k] + cuts[k - 1]) / 2)
    if (h < floor || h > ceil || (!ceilIncl && h >= ceil)) continue
    const last = out[out.length - 1]
    if (last && cuts[k - 1] - last[1] < 1e-3) last[1] = cuts[k]
    else out.push([cuts[k - 1], cuts[k]])
  }
  return out
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
export const compass = (deg: number) => COMPASS[Math.round(norm360(deg) / 45) % 8]
