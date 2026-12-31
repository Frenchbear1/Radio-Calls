/** Ramps, and the taxi route from one of them to a runway, read off surveyed pavement. Pure, so it can be tested and ported. */
import type { LatLon } from '../core/types'
import type { AirportSurface, Feature } from '../map/faa'
import { bearing, destination, distanceNm, labelPoint, localFrame, NM_M, pointInPolygon, ringArea, type Ring } from '../map/geo'
import { taxiRoute } from '../map/taxi'
import { title } from './text'

export interface Ramp extends LatLon {
  id: string
  /** "General aviation ramp", "Ramp by taxiway E" */
  name: string
  /** How the pilot says it, after "at the" */
  say: string
  /** Which part of the airport */
  side: string
}
export interface Taxi {
  /** Taxiways in order: ["G", "B", "B1"] */
  via: string[]
  crossings: { runway: string; hold: LatLon; hdgTrue: number }[]
  /** Which way the plane points as it leaves the ramp */
  outHdg: number
  hold: LatLon; holdHdg: number
  /** Metres it has to roll along the runway to reach the end. Over about 150 there's no taxiway all the way. */
  backTaxi: number
}

const rings = (f: Feature): Ring[][] => (!f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
const names = (f: Feature) => String(f.properties.DESIGNATOR ?? '').toUpperCase().split(/[_/ ]+/).filter(n => /^(?:[A-Z]{1,2}\d{0,2}|\d{1,2}[A-Z]?)$/.test(n) && n !== 'UNK')
const NOT_PARKING = /RUN-?\s?UP|DE-?\s?IC|NO ENTRY|HOLD|COMPASS|HELI|CLOSED|BLAST|ENGINE|\bPAD\b|HOT CARGO|EMAS|NOT USE|NON-?\s?VIS/
const same = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) < 3e-5 && Math.abs(a[1] - b[1]) < 3e-5

export function ramps(s: AirportSurface): Ramp[] {
  const all = s.aprons.flatMap(f => rings(f).map(r => ({ r, d: String(f.properties.DESIGNATOR ?? 'UNK').toUpperCase().trim() }))).filter(x => x.r[0]?.length > 3 && !NOT_PARKING.test(x.d))
  if (!all.length) return []
  const f = localFrame({ lon: all[0].r[0][0][0], lat: all[0].r[0][0][1] })
  const area = (r: Ring[]) => Math.abs(ringArea(r[0].map(([lon, lat]) => f.to({ lat, lon }))))
  // Neighbouring pieces with no name, or the same one, are one ramp to a pilot
  const groups: { d: string; parts: Ring[][] }[] = []
  for (const x of all) {
    const touching = groups.filter(g => g.d === x.d && g.parts.some(p => p[0].filter(a => x.r[0].some(b => same(a, b))).length > 1))
    const into = touching[0] ?? (groups.push({ d: x.d, parts: [] }), groups[groups.length - 1])
    into.parts.push(x.r)
    for (const g of touching.slice(1)) { into.parts.push(...g.parts); groups.splice(groups.indexOf(g), 1) }
  }
  const mid = (() => { const p = (s.runways.length ? s.runways : s.aprons).flatMap(rings).flatMap(r => r[0]); return { lon: p.reduce((n, q) => n + q[0], 0) / p.length, lat: p.reduce((n, q) => n + q[1], 0) / p.length } })()
  const out: (Ramp & { size: number; rank: number })[] = []
  for (const g of groups) {
    const size = g.parts.reduce((n, p) => n + area(p), 0), known = !/^(UNK|UNKNOWN|N\/?A|)$/.test(g.d)
    if (size < (known ? 600 : 2500)) continue
    const big = g.parts.reduce((a, b) => (area(b) > area(a) ? b : a)), [lon, lat] = labelPoint(big)
    const side = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(bearing(mid, { lat, lon }) / 45) % 8]
    let name: string, say: string
    if (known) {
      const t = title(g.d.replace(/^.*\bCUSTOMS\b.*$/, 'CUSTOMS').replace(/\bU\.? ?S\.?\s/g, 'US ').replace(/\bGA\b/, 'GENERAL AVIATION').replace(/\bMTX\b/, 'MAINTENANCE').replace(/\bRON\b/, 'OVERNIGHT').replace(/\s+/g, ' ')).replace(/\bFbo\b/g, 'FBO').replace(/\bUs\b/g, 'US').replace(/\bAng\b/g, 'Air Guard').replace(/^(Nc|Az|Fl|Ga|Tx|Ny|Ca|Tn|Sc|Va)\b/, m => m.toUpperCase())
      name = /^General Aviation/.test(t) ? t.replace(/^General Aviation( (Parking|Ramp|Apron|Area))?/, 'General aviation ramp') : /\bParking$/.test(t) ? `${t} ramp` : /\b(Ramp|Apron|Parking|Airside [A-Z]|Terminal|Concourse)\b/.test(t) ? t : `${t} Ramp`
      name = name.replace(/ (Ramp|Apron|Parking|Aircraft)\b/g, m => m.toLowerCase())
      say = name.replace(/^(General|Main|Large|Air|Cargo|North|South|East|West|Remote|Overnight|Maintenance|Terminal)\b/, m => m.toLowerCase())
    } else {
      const near = s.taxiways.map(tw => ({ n: names(tw), hits: rings(tw).flatMap(r => r[0]).filter(a => g.parts.some(p => p[0].some(b => same(a, b)))).length })).filter(t => t.n.length && t.hits).sort((a, b) => b.hits - a.hits || a.n.length - b.n.length)[0]
      name = near ? `Ramp by taxiway ${near.n[0]}` : `${side[0].toUpperCase()}${side.slice(1)} ramp`
      say = name[0].toLowerCase() + name.slice(1)
    }
    const rank = /general aviation|\bFBO\b|transient|executive/i.test(name) ? 4 : /\bmain\b/i.test(name) ? 3 : !known || /^(north|south|east|west)\w* ramp/i.test(name) ? 2 : /cargo|force|guard|navy|army|military|customs|maintenance|remote|airside|terminal|concourse|overnight/i.test(name) ? 0 : 1
    out.push({ id: '', name, say, side, lat, lon, size, rank })
  }
  out.sort((a, b) => b.rank - a.rank || b.size - a.size)
  // Two ramps with one name get told apart by where they are
  for (const n of new Set(out.map(r => r.name))) {
    const twins = out.filter(r => r.name === n)
    if (twins.length > 1) twins.forEach((r, i) => { const by = twins.filter(o => o.side === r.side).length === 1 ? r.side : `${r.side} ${twins.slice(0, i + 1).filter(o => o.side === r.side).length}`; r.name += `, ${by}` })
  }
  return out.slice(0, 24).map(({ size: _s, rank: _r, ...r }) => ({ ...r, lat: Math.round(r.lat * 1e5) / 1e5, lon: Math.round(r.lon * 1e5) / 1e5, id: r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') }))
}

/** Fewest taxiways that explain where the path goes. Junctions belong to every taxiway that meets there. */
function readOff(spots: { n: string[]; m: number }[]): string[] {
  const out: string[] = []
  let may: string[] = []
  const put = () => { if (may.length && out[out.length - 1] !== may[0]) out.push(may[0]) }
  for (const s of spots) {
    if (!s.n.length || s.m < 14) continue
    const both = may.filter(n => s.n.includes(n))
    if (!may.length || both.length) { may = both.length ? both : s.n; continue }
    put(); may = s.n
  }
  put()
  // Controllers name the taxiway, not every little connector along it: "A, A5, A6" is "A, A6"
  const main = out.filter((n, i) => i === out.length - 1 || !/\d/.test(n) || !(out[i - 1]?.[0] === n[0] || out[i + 1]?.[0] === n[0]))
  return main.filter((n, i) => n !== main[i - 1])
}

/** end = the runway's threshold, and which way it points. ident = "22" */
export function taxiTo(s: AirportSurface, from: LatLon, end: LatLon & { headingTrue?: number }, ident: string): Taxi | null {
  if (end.headingTrue === undefined) return reach(s, from, end, ident)
  // The very end first, for full length. Where a taxiway wraps round it, aim a little further in.
  for (const m of [8, 30, 60]) { const t = reach(s, from, destination(end, end.headingTrue, m / NM_M), ident); if (t) return t }
  return null
}
function reach(s: AirportSurface, from: LatLon, end: LatLon, ident: string): Taxi | null {
  const path = taxiRoute(from, end, s)
  if (!path || path.length < 2) return null
  const pts: (LatLon & { hdg: number })[] = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], m = distanceNm(a, b) * NM_M, n = Math.max(1, Math.round(m / 4)), hdg = m > 0.5 ? bearing(a, b) : pts[pts.length - 1]?.hdg ?? 0
    for (let k = 0; k < n; k++) pts.push({ lat: a.lat + ((b.lat - a.lat) * k) / n, lon: a.lon + ((b.lon - a.lon) * k) / n, hdg })
  }
  const inside = (f: Feature, p: LatLon) => rings(f).some(r => pointInPolygon(p.lon, p.lat, r))
  const strip = (id: string) => id.split('/').map(x => x.trim().replace(/^0/, ''))
  const mine = ident.replace(/^0/, '')
  const on = pts.map(p => s.runways.find(r => inside(r, p)))
  // Everything from the last step onto our own runway is the takeoff end, not a crossing
  let last = pts.length
  while (last > 0 && (on[last - 1] ? strip(String(on[last - 1]!.properties.RWY_ID)).includes(mine) : last === pts.length)) last--
  if (last === pts.length || last < 3) return null
  const step = (i: number) => (i + 1 < pts.length ? distanceNm(pts[i], pts[i + 1]) * NM_M : 0)
  const back = (i: number, metres: number) => { let m = 0; while (i > 0 && m < metres) { i--; m += step(i) } return i }
  const crossings: Taxi['crossings'] = []
  for (let i = 0; i < last; i++) {
    if (!on[i] || (i && on[i - 1] === on[i])) continue
    let j = i
    while (j < last && on[j] === on[i]) j++
    const ends = strip(String(on[i]!.properties.RWY_ID)), ring = rings(on[i]!)[0][0]
    if (ends.length !== 2) continue
    // Named for the end you're closest to
    const far = ring.reduce((a, p) => Math.max(a, distanceNm({ lat: p[1], lon: p[0] }, pts[i])), 0), tip = ring.find(p => distanceNm({ lat: p[1], lon: p[0] }, pts[i]) === far)!
    const away = bearing(pts[i], { lat: tip[1], lon: tip[0] }), towards = (e: string) => Math.abs(((parseInt(e) * 10 - away + 540) % 360) - 180)
    const h = back(i, 45)
    crossings.push({ runway: towards(ends[0]) < towards(ends[1]) ? ends[0] : ends[1], hold: { lat: pts[h].lat, lon: pts[h].lon }, hdgTrue: pts[h].hdg })
    i = j - 1
  }
  const spots: { n: string[]; m: number }[] = []
  for (let i = 0; i < last; i++) {
    if (on[i]) continue
    const n = [...new Set(s.taxiways.filter(t => inside(t, pts[i])).flatMap(names))], prev = spots[spots.length - 1]
    if (prev && prev.n.join() === n.join()) prev.m += step(i); else spots.push({ n, m: step(i) })
  }
  const via = readOff(spots), h = back(last, 40)
  let backTaxi = 0
  for (let i = last; i < pts.length; i++) backTaxi += step(i)
  return { via, crossings, outHdg: pts[Math.min(6, last)].hdg, hold: { lat: pts[h].lat, lon: pts[h].lon }, holdHdg: pts[h].hdg, backTaxi: Math.round(backTaxi) }
}
