/** Who the pilot will talk to, in order, and on what. */
import { courseTrue, distNm, norm360, pointAt, altAt, turn, type Profile, type Track } from './geo'
import { declination } from './magvar'
import type { Data } from './data'
import type { CenterSite } from './live'
import type { Airport, FreqKind, FreqRow, RawFreq } from './types'
import type { LatLon } from '../core/types'
import { mhz, title } from './text'

export const CENTER: Record<string, string> = {
  ZAB: 'Albuquerque', ZAU: 'Chicago', ZBW: 'Boston', ZDC: 'Washington', ZDV: 'Denver', ZFW: 'Fort Worth', ZHU: 'Houston', ZID: 'Indianapolis',
  ZJX: 'Jacksonville', ZKC: 'Kansas City', ZLA: 'Los Angeles', ZLC: 'Salt Lake City', ZMA: 'Miami', ZME: 'Memphis', ZMP: 'Minneapolis', ZNY: 'New York',
  ZOA: 'Oakland', ZOB: 'Cleveland', ZSE: 'Seattle', ZTL: 'Atlanta', ZAN: 'Anchorage', ZHN: 'Honolulu', ZSU: 'San Juan', ZUA: 'Guam',
}
const DIRS: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315, NORTH: 0, NORTHEAST: 45, EAST: 90, SOUTHEAST: 135, SOUTH: 180, SOUTHWEST: 225, WEST: 270, NORTHWEST: 315 }

/** How well a NASR sector note ("151-219", "WEST", "5000 FT & BLO") fits. Higher is better. */
export function sectorFit(sector: string, bearings: number[], altFt: number): number {
  if (!sector) return 0.5
  const s = sector.toUpperCase()
  if (/\bCLSD|CLOSED|RWY|TRANSITION|MIL|HEL|DEPARTING/.test(s)) return -3
  let score = 0, m = /\b(\d{3})\s*(?:-|TO|THRU)\s*(\d{3})\b/.exec(s)
  if (m) {
    const a = Number(m[1]), z = Number(m[2]), b = norm360(bearings[0])
    score += (a <= z ? b >= a - 0.5 && b <= z + 0.5 : b >= a - 0.5 || b <= z + 0.5) ? 2 : -2
  } else {
    const word = s.split(/[^A-Z]+/).find(w => w in DIRS)
    if (word) { const off = Math.min(...bearings.map(b => Math.abs(turn(DIRS[word], b)))); score += off <= 65 ? 2 : off <= 95 ? 0.7 : -2 }
  }
  m = /(\d{1,2},?\d{3})\s*(?:FT)?\s*(?:MSL)?\s*(?:&|AND|OR)?\s*(BLO|BLW|BELOW|ABV|ABOVE)/.exec(s) ?? null
  if (m) { const lim = Number(m[1].replace(',', '')); score += (/^B/.test(m[2]) ? altFt <= lim : altFt >= lim) ? 1 : -2 }
  return score || -0.5
}

export const pick = (a: Airport, kinds: FreqKind[], data: Data, p: LatLon, altFt: number): RawFreq | undefined => pickFit(a, kinds, data, p, altFt).f
/** Also says how well the published sector matched: 1 or more means the sector really covers this point. */
export function pickFit(a: Airport, kinds: FreqKind[], data: Data, p: LatLon, altFt: number): { f?: RawFreq; fit: number } {
  let best: RawFreq | undefined, bs = -2.5
  for (const kind of kinds) {
    for (const f of a.freqs) {
      if (f.kind !== kind) continue
      const hub = data.airport(f.provider) ?? a, dec = declination(a.lat, a.lon)
      const from = (o: LatLon) => (distNm(o, p) > 1 ? [norm360(courseTrue(o, p) - dec)] : [])
      const b = [...from(hub), ...from(a)]
      const s = sectorFit(f.sector, b.length ? b : [0], altFt)
      if (s > bs) { bs = s; best = f }
    }
    if (best) break
  }
  return { f: best, fit: bs }
}

export interface Facility {
  /** "Fort Myers", "Miami" */
  name: string
  kind: 'approach' | 'center'
  mhz?: string
  fromNm: number; toNm: number
  source: string; live: boolean
  note?: string
  /** A published sector, or the airport's own frequency, backs this up */
  sure?: boolean
}
const TRACON_TOP = 13000

function facilityAt(p: LatLon, altFt: number, data: Data, centers: CenterSite[]): Omit<Facility, 'fromNm' | 'toNm'> | null {
  const list = data.near(p, 45, ['APP', 'CTR']), nasr = `FAA NASR ${data.cycle}`
  const n = altFt < TRACON_TOP ? list[0] : undefined
  if (n && n.airport.freqs.some(f => f.kind === 'APP')) {
    const { f, fit } = pickFit(n.airport, ['APP'], data, p, altFt)
    const name = n.airport.approachName || (f && data.airport(f.provider)?.spoken) || n.airport.spoken
    return { name, kind: 'approach', mhz: f && mhz(f.mhz), source: nasr, live: false, sure: fit >= 1 }
  }
  const any = list[0]?.airport ?? data.near(p, 90, [])[0]?.airport
  const name = any && CENTER[any.artcc]
  if (!name) return null
  const site = centers.filter(c => c.center.toUpperCase() === name.toUpperCase()).map(c => ({ c, nm: distNm(c, p) })).sort((a, b) => a.nm - b.nm)[0]
  const byAirport = list.find(l => l.airport.artcc === any.artcc && l.airport.freqs.some(f => f.kind === 'CTR'))
  const listed = byAirport?.airport.freqs.find(f => f.kind === 'CTR')
  const liveHasListed = !!listed && !!site && centers.some(c => distNm(c, p) < 120 && c.mhz.includes(listed.mhz))
  if (listed && liveHasListed) return { name, kind: 'center', mhz: mhz(listed.mhz), source: 'FAA Aeronautical Data (live)', live: true, note: `Listed for ${byAirport!.airport.name}` }
  if (listed && !site) return { name, kind: 'center', mhz: mhz(listed.mhz), source: nasr, live: false, note: `Listed for ${byAirport!.airport.name}` }
  if (site && site.nm < 120) {
    const rest = site.c.mhz.slice(1).map(mhz)
    return { name, kind: 'center', mhz: mhz(site.c.mhz[0]), source: 'FAA Aeronautical Data (live)', live: true, note: `${title(site.c.site)} transmitter${rest.length ? `; it also uses ${rest.join(', ')}` : ''}` }
  }
  return { name, kind: 'center', source: nasr, live: false }
}

export function facilities(track: Track, prof: Profile, dep: Airport, dest: Airport, data: Data, centers: CenterSite[]): Facility[] {
  const segs: Facility[] = [], step = 4
  const nasr = `FAA NASR ${data.cycle}`
  const own = (a: Airport, kinds: FreqKind[], p: LatLon, alt: number) => {
    const f = pick(a, kinds, data, p, alt)
    return f && { name: a.approachName || data.airport(f.provider)?.spoken || a.spoken, kind: 'approach' as const, mhz: mhz(f.mhz), source: nasr, live: false, sure: true }
  }
  const out = Math.min(track.total / 2, 12), first = own(dep, ['DEP', 'APP'], pointAt(track, out), 3000)
  const back = Math.max(track.total / 2, track.total - 12), last = own(dest, ['APP'], pointAt(track, back), 3000)
  for (let d = 0; ; d = Math.min(track.total, d + step)) {
    const f = d < Math.min(12, track.total / 3) && first ? first : d > Math.max(track.total - 20, (track.total * 2) / 3) && last ? last : facilityAt(pointAt(track, d), altAt(prof, d), data, centers)
    const prev = segs[segs.length - 1]
    if (f) {
      // Stay put inside one facility unless its published sectors say otherwise: guessing would invent handoffs
      if (prev && prev.name === f.name && prev.kind === f.kind && (prev.mhz === f.mhz || !f.sure)) prev.toNm = d
      else segs.push({ ...f, fromNm: prev ? prev.toNm : 0, toNm: d })
    } else if (prev) prev.toNm = d
    if (d >= track.total) break
  }
  // Short slivers are an artefact of using the nearest airport as the boundary, not real sectors
  const keep = segs.filter((s, i) => i === 0 || i === segs.length - 1 || s.toNm - s.fromNm >= 12)
  const merged: Facility[] = []
  for (const s of keep) {
    const p = merged[merged.length - 1]
    if (p && p.name === s.name && p.kind === s.kind && p.mhz === s.mhz) p.toNm = s.toNm
    else { if (p) p.toNm = s.fromNm; merged.push({ ...s }) }
  }
  return merged
}
export const stationName = (f: Pick<Facility, 'name' | 'kind'>, departing = false) => `${f.name} ${f.kind === 'center' ? 'Center' : departing ? 'Departure' : 'Approach'}`

export function frequencyList(dep: Airport, dest: Airport, segs: Facility[], track: Track, data: Data, vfrAlone: boolean, atis: Record<string, number>, today: string): FreqRow[] {
  const rows: FreqRow[] = [], date = data.cycle
  const add = (r: Omit<FreqRow, 'id' | 'date' | 'confirmed'> & { date?: string; confirmed?: boolean }) => rows.push({ date, confirmed: false, ...r, id: `f${rows.length + 1}` })
  const UNKNOWN = 'Not in the data. Check the chart supplement.'
  const field = (a: Airport, phase: 'departure' | 'arrival') => {
    const atNm = phase === 'departure' ? 0 : track.total, src = `FAA NASR ${data.cycle}`, away = pointAt(track, phase === 'departure' ? Math.min(12, track.total) : Math.max(0, track.total - 12))
    const one = (role: FreqRow['role'], station: string, kinds: FreqKind[], required: boolean, note?: string) => {
      const f = pick(a, kinds, data, away, a.elevFt + 1000)
      if (f || required) add({ role, station, mhz: f && mhz(f.mhz), expected: false, phase, atNm, note: f ? note ?? (f.sector ? `Sector: ${f.sector}` : undefined) : UNKNOWN, source: src })
    }
    const wx = (() => {
      const all = a.freqs.filter(f => f.kind === 'ATIS'), want = phase === 'departure' ? /DEP/ : /ARR/
      const f = all.find(x => want.test(x.sector)) ?? all.find(x => !x.sector) ?? all[0] ?? a.freqs.find(x => x.kind === 'ASOS' || x.kind === 'AWOS')
      return f
    })()
    const liveAtis = wx?.kind === 'ATIS' || a.towered ? atis[`${a.faaId}:${phase === 'departure' ? 'DEP' : 'ARR'}`] ?? atis[a.faaId] : undefined
    if (wx || liveAtis) add({ role: 'weather', station: `${a.towered ? a.spoken : a.name} ${liveAtis ? 'ATIS' : wx!.kind}`, mhz: mhz(liveAtis ?? wx!.mhz), expected: false, phase, atNm, confirmed: !!liveAtis, ...(liveAtis ? { date: today } : {}), source: liveAtis ? 'FAA Aeronautical Data (live)' : src, note: wx?.sector ? `Use the ${/DEP/.test(wx.sector) ? 'departure' : /ARR/.test(wx.sector) ? 'arrival' : wx.sector.toLowerCase()} recording` : undefined })
    const parts: (() => void)[] = a.towered
      ? [() => one('clearance', `${a.spoken} Clearance`, ['CD'], false), () => one('ground', `${a.spoken} Ground`, ['GND'], true), () => one('tower', `${a.spoken} Tower`, ['TWR'], true)]
      : [() => one('ctaf', `${a.spoken} traffic (CTAF)`, ['CTAF', 'UNIC'], true), ...(phase === 'departure' ? [() => one('clearance', `${a.approachName || CENTER[a.artcc] || 'ATC'} Clearance Delivery`, ['CD'], false)] : [])]
    if (phase === 'arrival' && a.towered) { parts.shift(); parts.reverse() }
    parts.forEach(p => p())
    if (a.towered) { const c = a.freqs.find(f => f.kind === 'CTAF'); if (c) add({ role: 'ctaf', station: `${a.spoken} CTAF`, mhz: mhz(c.mhz), expected: false, phase, atNm, note: 'When the tower is closed', source: src }) }
  }
  field(dep, 'departure')
  segs.forEach((s, i) => add({
    role: s.kind === 'center' ? 'center' : i === 0 ? 'departure' : 'approach', station: stationName(s, i === 0 && !vfrAlone && dep.towered), mhz: s.mhz, expected: true,
    phase: i === 0 ? 'departure' : i === segs.length - 1 ? 'arrival' : 'enroute', atNm: s.fromNm,
    note: s.mhz ? ['Expected. ATC may give you a different sector.', s.note].filter(Boolean).join(' ') : UNKNOWN, source: s.source, confirmed: s.live, ...(s.live ? { date: today } : {}),
  }))
  field(dest, 'arrival')
  const mid = pointAt(track, track.total / 2), fss = data.near(mid, 70, ['FSS'])[0]
  const f = fss?.airport.freqs.find(x => x.kind === 'FSS')
  add({ role: 'fss', station: 'Flight Service', mhz: f && mhz(f.mhz), expected: true, phase: 'any', atNm: track.total / 2, note: f ? `Outlet near ${fss.airport.name}` : UNKNOWN, source: `FAA NASR ${data.cycle}` })
  add({ role: 'guard', station: 'Emergency', mhz: '121.5', expected: false, phase: 'any', atNm: 0, confirmed: true, note: 'Use it when you have an emergency and no one else to talk to. Monitor it if you have a second radio.', source: 'AIM 6-3-1', date: '2026-12' })
  return rows
}
