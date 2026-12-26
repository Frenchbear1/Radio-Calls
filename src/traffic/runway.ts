/** A runway as a pilot sees it: distance along it from the landing threshold, and distance to the right of it. Nautical miles. */
import type { AircraftState, LatLon } from '../core/types'
import type { Airport } from '../map/data'
import { bearing, destination, distanceNm, norm360, turn } from '../map/geo'
import { variationAt } from '../map/variation'

export interface Strip { ident: string; airport: LatLon & { id: string }; threshold: LatLon; hdgTrue: number; lengthNm: number; elevFt: number }

const RAD = Math.PI / 180
const bare = (id: string) => id.toUpperCase().replace(/^0/, '')

export function stripOf(airport: Airport, ident: string): Strip | null {
  for (const r of airport.runways) {
    const i = r.ends.findIndex(e => bare(e.ident) === bare(ident))
    if (i < 0) continue
    const [a, b] = [r.ends[i], r.ends[1 - i]], hdgTrue = bearing(a, b)
    const threshold = destination(a, hdgTrue, a.displacedFt / 6076.1)
    return { ident: bare(ident), airport, threshold, hdgTrue, lengthNm: distanceNm(threshold, b), elevFt: airport.elevFt }
  }
  return null
}

/** The runway of that name nearest to a position, so traffic at the field across the bay uses its own runway. */
export function stripNear(airports: Airport[], ident: string | undefined, at: LatLon, withinNm = 30): Strip | null {
  if (!ident) return null
  let best: Strip | null = null, d = withinNm
  for (const a of airports) {
    if (Math.abs(a.lat - at.lat) > withinNm / 60) continue
    const n = distanceNm(a, at)
    if (n < d) { const s = stripOf(a, ident); if (s) { best = s; d = n } }
  }
  return best
}

export function along(s: Strip, p: LatLon): { along: number; right: number } {
  const d = distanceNm(s.threshold, p), t = turn(s.hdgTrue, bearing(s.threshold, p)) * RAD
  return { along: d * Math.cos(t), right: d * Math.sin(t) }
}
export function pointAt(s: Strip, alongNm: number, rightNm: number): LatLon {
  const q = destination(s.threshold, s.hdgTrue, alongNm)
  return rightNm ? destination(q, s.hdgTrue + 90, rightNm) : q
}
/** Height of a 3 degree path that crosses the threshold at 50 feet */
export const glideFt = (nm: number) => 50 + nm * 318

export const magnetic = (hdgTrue: number, at: LatLon) => Math.round(norm360(hdgTrue - variationAt(at.lat, at.lon))) || 360
export const trueHdg = (s: Pick<AircraftState, 'hdg' | 'lat' | 'lon'>) => norm360(s.hdg + variationAt(s.lat, s.lon))
