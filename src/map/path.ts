/** How the aeroplane gets from one state to the next: a flyable path and a believable, compressed time. */
import type { AircraftState, LatLon } from '../core/types'
import { alongGreatCircle, bearing, distanceNm, localFrame, NM_M, norm360, turn } from './geo'
import { variationAt } from './variation'

export interface Pose extends LatLon { hdg: number /* true */; altFt: number }
export interface FlightPath { points: Pose[]; at: number[]; length: number /* nm */; ms: number }

const RAD = Math.PI / 180
const GROUND = new Set<AircraftState['phase']>(['ramp', 'taxi', 'runway'])
export const onGround = (s: Pick<AircraftState, 'phase'>) => GROUND.has(s.phase)

export const poseOf = (s: AircraftState): Pose =>
  ({ lat: s.lat, lon: s.lon, altFt: s.altFt, hdg: norm360(s.hdg + variationAt(s.lat, s.lon)) })

type XY = [number, number]

/** Shortest turn-straight-turn path (Dubins CSC) in metres. Headings in degrees true. */
export function turningPath(a: XY, h0: number, b: XY, h1: number, r: number): { pts: [number, number, number][]; length: number } | null {
  const centre = (p: XY, h: number, side: number): XY =>
    [p[0] + r * side * Math.cos(h * RAD), p[1] - r * side * Math.sin(h * RAD)]
  let best: { s0: number; s1: number; hs: number; straight: number; t0: number; t1: number; length: number } | null = null
  for (const s0 of [1, -1]) for (const s1 of [1, -1]) {
    const c0 = centre(a, h0, s0), c1 = centre(b, h1, s1)
    const dx = c1[0] - c0[0], dy = c1[1] - c0[1], d = Math.hypot(dx, dy)
    let hs = Math.atan2(dx, dy) / RAD, straight = d
    if (s0 !== s1) {
      if (d < 2 * r) continue
      hs += s0 * Math.asin((2 * r) / d) / RAD
      straight = Math.sqrt(d * d - 4 * r * r)
    } else if (d < 1e-6) hs = h0
    const clean = (t: number) => (t > 359.5 ? 0 : t)
    const t0 = clean(norm360(s0 * (hs - h0))), t1 = clean(norm360(s1 * (h1 - hs)))
    const length = straight + (t0 + t1) * RAD * r
    if (!best || length < best.length) best = { s0, s1, hs, straight, t0, t1, length }
  }
  if (!best) return null
  const pts: [number, number, number][] = []
  let [x, y] = a, h = h0
  const arc = (side: number, deg: number) => {
    const c = centre([x, y], h, side), from = h, n = Math.max(1, Math.ceil(deg / 4))
    for (let i = deg > 0 ? 1 : n + 1; i <= n; i++) {
      h = from + (side * deg * i) / n
      x = c[0] - r * side * Math.cos(h * RAD)
      y = c[1] + r * side * Math.sin(h * RAD)
      pts.push([x, y, h])
    }
  }
  pts.push([x, y, h])
  arc(best.s0, best.t0)
  h = best.hs
  const sx = Math.sin(h * RAD), sy = Math.cos(h * RAD), x0 = x, y0 = y
  const steps = Math.min(24, Math.max(1, Math.ceil(best.straight / 100)))
  for (let i = 1; i <= steps; i++) { x = x0 + (sx * best.straight * i) / steps; y = y0 + (sy * best.straight * i) / steps; pts.push([x, y, h]) }
  arc(best.s1, best.t1)
  return { pts, length: best.length }
}

/** If both states sit on the drawn route, the stretch of route between them with its corners eased. */
export function routeBetween(a: LatLon, b: LatLon, route: LatLon[] | undefined, toleranceNm: number): LatLon[] | null {
  if (!route || route.length < 3) return null
  const f = localFrame(a), pts = route.map(f.to)
  const locate = (p: XY, from: number) => {
    let best = { i: -1, d: Infinity, q: p }
    for (let i = Math.max(1, from); i < pts.length; i++) {
      const [u, v] = [pts[i - 1], pts[i]], dx = v[0] - u[0], dy = v[1] - u[1]
      const t = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / (dx * dx + dy * dy || 1)))
      const q: XY = [u[0] + t * dx, u[1] + t * dy], d = Math.hypot(p[0] - q[0], p[1] - q[1])
      if (d < best.d - 0.5) best = { i, d, q }
    }
    return best
  }
  const s = locate([0, 0], 1), e = locate(f.to(b), s.i), tol = toleranceNm * NM_M
  if (s.d > tol || e.d > tol || e.i <= s.i) return null
  let line: XY[] = [[0, 0], ...pts.slice(s.i, e.i), f.to(b)]
  line = line.filter((p, i) => i === 0 || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 1)
  for (let k = 0; k < 3; k++) {
    line = line.flatMap((p, i): XY[] => {
      const n = line[i + 1]
      if (!n) return [p]
      const cut = (t: number): XY => [p[0] + (n[0] - p[0]) * t, p[1] + (n[1] - p[1]) * t]
      return i === 0 ? [p, cut(0.8)] : i === line.length - 2 ? [cut(0.2)] : [cut(0.2), cut(0.8)]
    })
  }
  return line.map(p => f.from(p[0], p[1]))
}

export function buildPath(from: Pose, to: AircraftState, route?: LatLon[], fromGround = false): FlightPath {
  const end = poseOf(to), direct = distanceNm(from, end), ground = onGround(to) && fromGround
  const kt = Math.max(ground ? 12 : 60, ground ? Math.min(to.ktas ?? 15, 30) : to.ktas ?? 110)
  let pts: Pose[]
  const followed = direct > 0.005 ? routeBetween(from, end, route, ground ? 0.05 : 1.5) : null
  if (followed) {
    pts = followed.map((p, i) => ({ ...p, altFt: 0, hdg: bearing(followed[Math.max(0, i - 1)], followed[Math.max(1, i)]) }))
    pts[0].hdg = from.hdg
    pts[pts.length - 1].hdg = end.hdg
  } else if (direct > 60) {
    pts = Array.from({ length: 97 }, (_, i) => {
      const p = alongGreatCircle(from, end, i / 96)
      return { ...p, altFt: 0, hdg: i < 96 ? bearing(p, end) : end.hdg }
    })
    pts[0].hdg = from.hdg
  } else {
    const f = localFrame(from), b = f.to(end), d = Math.hypot(...b)
    // Standard-rate turn radius, eased down for short hops so the picture stays readable.
    const r = Math.min(ground ? 25 : (kt / 188) * NM_M, Math.max(d * 0.28, 4))
    const curve = d > 8 ? turningPath([0, 0], from.hdg, b, end.hdg, r) : null
    const loops = curve && curve.length > d * 2.6 && to.phase !== 'hold' && to.phase !== 'pattern'
    pts = curve && !loops
      ? curve.pts.map(([x, y, h]) => ({ ...f.from(x, y), altFt: 0, hdg: norm360(h) }))
      : Array.from({ length: 25 }, (_, i) => ({
        ...f.from((b[0] * i) / 24, (b[1] * i) / 24), altFt: 0, hdg: norm360(from.hdg + (turn(from.hdg, end.hdg) * i) / 24),
      }))
  }
  const at = [0]
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + distanceNm(pts[i - 1], pts[i]))
  const length = at[at.length - 1]
  if (length < 1e-6) at.forEach((_, i) => { at[i] = i / (at.length - 1) })
  pts.forEach((p, i) => { p.altFt = from.altFt + (end.altFt - from.altFt) * (at[i] / (length || 1)) })
  // A minute of real flying takes about four seconds, an hour about nine: longer legs feel longer, never slow.
  const seconds = (length / kt) * 3600
  const ms = length < 1e-6 ? (Math.abs(turn(from.hdg, end.hdg)) > 1 ? 600 : 0) : 1000 * Math.min(9, 1 + 0.95 * Math.log2(1 + seconds / 8))
  return { points: pts, at, length: length || 1, ms }
}

/** Position a fraction of the way through (0..1), easing in and out. */
export function sampleAt(path: FlightPath, t: number): { pose: Pose; index: number } {
  const e = t < 0.2 ? (t * t) / 0.32 : t > 0.8 ? 1 - ((1 - t) * (1 - t)) / 0.32 : (t - 0.1) / 0.8
  const s = Math.max(0, Math.min(1, e)) * path.at[path.at.length - 1]
  let lo = 0, hi = path.at.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path.at[m] <= s) lo = m; else hi = m }
  const a = path.points[lo], b = path.points[hi], span = path.at[hi] - path.at[lo]
  const f = span > 0 ? Math.min(1, (s - path.at[lo]) / span) : 1
  const dLon = ((b.lon - a.lon + 540) % 360) - 180
  return {
    index: lo,
    pose: {
      lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + dLon * f, altFt: a.altFt + (b.altFt - a.altFt) * f,
      hdg: norm360(a.hdg + turn(a.hdg, b.hdg) * f),
    },
  }
}
