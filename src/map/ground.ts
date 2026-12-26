/** Turns runway data and FAA surface surveys into the airport-diagram layers. Pure geometry. */
import type { LatLon } from '../core/types'
import type { Airport, Runway } from './data'
import type { AirportSurface, Feature } from './faa'
import { bearing, convexHull, destination, distanceNm, FT_M, labelPoint, localFrame, NM_M, pointInRing, ringArea, type Ring } from './geo'

type Geometry = { type: string; coordinates: unknown }
export interface Shape { type: 'Feature'; geometry: Geometry; properties: Record<string, unknown> }
export interface Collection { type: 'FeatureCollection'; features: Shape[] }
export const collection = (features: Shape[] = []): Collection => ({ type: 'FeatureCollection', features })
export const shape = (type: string, coordinates: unknown, properties: Record<string, unknown> = {}): Shape =>
  ({ type: 'Feature', geometry: { type, coordinates }, properties })

const ll = (p: LatLon): [number, number] => [p.lon, p.lat]

/** Four corners from a point: `ahead` metres along the heading, `wide` metres across, `side` metres right of centre. */
function slab(p: LatLon, hdg: number, start: number, ahead: number, side: number, wide: number): Ring {
  const at = (a: number, s: number) => ll(destination(destination(p, hdg, a / NM_M), hdg + 90, s / NM_M))
  const ring: Ring = [at(start, side - wide / 2), at(start, side + wide / 2), at(start + ahead, side + wide / 2), at(start + ahead, side - wide / 2)]
  return [...ring, ring[0]]
}

/**
 * Bundled runway ends are rounded to about ten metres. Where the FAA has surveyed the pavement,
 * take the ends and width from that polygon so numbers and centreline sit exactly on it.
 */
export function fitRunway(r: Runway, surveyed: Feature[]): Runway {
  const names = [r.ends[0].ident, r.ends[1].ident].map(n => n.replace(/^0/, ''))
  const match = surveyed.find(f => {
    const id = String(f.properties.RWY_ID ?? '').split('/').map(n => n.replace(/^0/, ''))
    return id.length === 2 && names.every(n => id.includes(n))
  })
  if (match?.geometry?.type !== 'Polygon') return r
  const [a, b] = r.ends, f = localFrame(a), axis = f.to(b), len = Math.hypot(...axis)
  if (len < 100) return r
  const pts = match.geometry.coordinates[0].map(([lon, lat]) => f.to({ lat, lon }))
  // Principal axis of the outline, seeded by the charted direction.
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length
  let xx = 0, xy = 0, yy = 0
  for (const [x, y] of pts) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my) }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  let ux = Math.cos(angle), uy = Math.sin(angle)
  if (ux * axis[0] + uy * axis[1] < 0) { ux = -ux; uy = -uy }
  let lo = Infinity, hi = -Infinity, left = Infinity, right = -Infinity
  for (const [x, y] of pts) {
    const s = x * ux + y * uy, t = x * uy - y * ux
    lo = Math.min(lo, s); hi = Math.max(hi, s); left = Math.min(left, t); right = Math.max(right, t)
  }
  if (Math.abs(hi - lo - r.lengthFt * FT_M) > 250 || right - left > 120) return r
  const mid = (left + right) / 2
  const end = (s: number) => f.from(s * ux + mid * uy, s * uy - mid * ux)
  const p0 = end(lo), p1 = end(hi)
  return {
    ...r, widthFt: (right - left) / FT_M,
    ends: [{ ...a, ...p0, hdgTrue: bearing(p0, p1) }, { ...b, ...p1, hdgTrue: bearing(p1, p0) }],
  }
}

export interface Diagram { patch: Shape[]; pavement: Shape[]; runways: Shape[]; paint: Shape[]; numbers: Shape[]; letters: Shape[] }

export function airportDiagram(a: Airport, surface?: AirportSurface): Diagram {
  const out: Diagram = { patch: [], pavement: [], runways: [], paint: [], numbers: [], letters: [] }
  const usable = a.runways.filter(r => r.surface !== 'water')
  const runways = usable.map(r => fitRunway(r, surface?.runways ?? []))

  for (const r of runways) {
    const [p, q] = r.ends, hdg = p.hdgTrue, length = distanceNm(p, q) * NM_M, width = Math.max(r.widthFt * FT_M, 12)
    const paved = r.surface === 'paved' || r.surface === 'unknown'
    out.runways.push(shape('Polygon', [slab(p, hdg, 0, length, 0, width)], { paved }))
    if (paved && length > 300) {
      // Centreline: 120 ft stripes, 80 ft gaps, as painted.
      const stripe = 36.6, gap = 24.4, lead = 75
      for (let s = lead; s + stripe < length - lead; s += stripe + gap) {
        out.paint.push(shape('Polygon', [slab(p, hdg, s, stripe, 0, 1.2)]))
      }
      for (const [e, h] of [[p, hdg], [q, hdg + 180]] as const) {
        const shift = e.displacedFt * FT_M
        const bars = Math.max(4, Math.min(16, Math.round(width / 7.6) * 2)), step = (width - 4) / bars
        for (let i = 0; i < bars; i++) {
          out.paint.push(shape('Polygon', [slab(e, h, shift + 6, 24, -width / 2 + 2 + step * (i + 0.5), step * 0.55)]))
        }
        if (shift > 20) out.paint.push(shape('Polygon', [slab(e, h, shift, 3, 0, width - 3)]))
      }
    }
    for (const e of r.ends) {
      if (!/^\d/.test(e.ident)) continue
      const outward = (e.hdgTrue + 180) * Math.PI / 180
      out.numbers.push(shape('Point', ll(e), {
        ident: e.ident, off: [Math.sin(outward) * 1.25, -Math.cos(outward) * 1.25], rank: -r.lengthFt,
      }))
      if (paved) out.numbers.push(shape('Point', ll(destination(e, e.hdgTrue, (e.displacedFt * FT_M + 48) / NM_M)), {
        ident: e.ident, painted: true, hdg: e.hdgTrue,
      }))
    }
  }

  for (const f of surface?.aprons ?? []) if (f.geometry) out.pavement.push({ type: 'Feature', geometry: f.geometry, properties: { kind: 'apron' } })
  const named = new Map<string, { at: [number, number]; area: number }[]>()
  for (const f of surface?.taxiways ?? []) {
    if (!f.geometry) continue
    out.pavement.push({ type: 'Feature', geometry: f.geometry, properties: { kind: 'taxiway' } })
    // "A_UNK" and "E_F" are junctions; only a piece with one real name can carry its letter.
    const name = String(f.properties.DESIGNATOR ?? '')
    if (!/^[A-Z]{1,2}\d{0,2}$/.test(name) || f.geometry.type !== 'Polygon') continue
    const rings = f.geometry.coordinates
    named.set(name, [...(named.get(name) ?? []), { at: labelPoint(rings), area: Math.abs(ringArea(rings[0])) }])
  }
  for (const [name, pieces] of named) {
    const kept: [number, number][] = []
    for (const { at } of pieces.sort((x, y) => y.area - x.area)) {
      if (kept.length >= 6) break
      if (kept.some(k => distanceNm({ lat: k[1], lon: k[0] }, { lat: at[1], lon: at[0] }) * NM_M < 450)) continue
      kept.push(at)
      out.letters.push(shape('Point', at, { name, rank: name.length * 10 + kept.length }))
    }
  }

  const f = localFrame(a), cloud: Ring = []
  const spread = (lon: number, lat: number, m: number) => {
    const [x, y] = f.to({ lat, lon })
    if (Math.hypot(x, y) > 9000) return
    for (let i = 0; i < 12; i++) cloud.push([x + m * Math.cos((i * Math.PI) / 6), y + m * Math.sin((i * Math.PI) / 6)])
  }
  for (const r of runways) for (const e of r.ends) spread(e.lon, e.lat, 320)
  for (const s of out.pavement) if (s.geometry.type === 'Polygon') for (const [x, y] of (s.geometry.coordinates as Ring[])[0]) spread(x, y, 160)
  if (cloud.length) {
    const hull = convexHull(cloud).map(([x, y]) => ll(f.from(x, y)))
    out.patch.push(shape('Polygon', [[...hull, hull[0]]]))
  }
  return out
}

/** Is the point on this airport's ground patch? */
export const onPatch = (d: Diagram, p: LatLon) =>
  d.patch.some(s => pointInRing(p.lon, p.lat, (s.geometry.coordinates as Ring[])[0]))
