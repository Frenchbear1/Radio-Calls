/** Loads and decodes the bundled FAA data (see scripts/build-freqs.ts). */
import { declination } from './magvar'
import { distNm, makePoly, norm360, type Poly } from './geo'
import type { LatLon } from '../core/types'
import type { Airport, AirspaceType, FreqKind } from './types'
import { airportName, ctafName, title } from './text'

export type Loader = (file: string) => Promise<unknown>
type Row = [string, string, string, string, number, number, number, string, 0 | 1, string, string, number, 0 | 1,
  [string, number, number, 0 | 1, 0 | 1, number, number, 0 | 1][], [string, number, string, string][]]
interface FreqFile { cycle: string; source: string; airports: Record<string, Row> }
type NavaidRow = [string, string, string, number, number, number]
type AirwayRow = [string, string, [string, number, number, number][]]
interface NavFile { cycle: string; navaids: NavaidRow[]; airways: AirwayRow[] }
interface FixFile { ids: string; pos: number[] }
type Limit = [number, 0 | 1, 0 | 1]
type SpaceRow = [string, string, string, Limit, Limit, string, string, number[][]]
interface SpaceFile { cycle: string; spaces: SpaceRow[] }
export type Iap = [name: string, id: string, runway: string, faf: 0 | [string, number, number, number]]
interface IapFile { cycle: string; iap: Record<string, Iap[]>; sid: Record<string, string[]>; star: Record<string, string[]> }

export interface Space {
  type: AirspaceType | 'ARTCC'
  name: string; ident: string
  floorFt: number; floorAgl: boolean
  ceilFt: number; ceilAgl: boolean; ceilIncl: boolean
  schedule: string
  poly: Poly
  source: string
}

/* v8 ignore next 5 */
const browserLoader: Loader = async file => {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
  const r = await fetch(`${base}data/${file}`)
  if (!r.ok) throw new Error(`Couldn't load ${file}`)
  return r.json()
}

const TYPE: Record<string, Space['type']> = { CLASS_B: 'B', CLASS_C: 'C', CLASS_D: 'D' }

export class Data {
  private cache = new Map<string, Promise<unknown>>()
  private decoded = new Map<string, Airport>()
  cycle = ''
  private load: Loader
  constructor(load: Loader = browserLoader) { this.load = load }

  private get<T>(file: string): Promise<T> {
    let p = this.cache.get(file)
    if (!p) {
      p = this.load(file)
      p.catch(() => this.cache.delete(file)) // allow a retry once back online
      this.cache.set(file, p)
    }
    return p as Promise<T>
  }

  private freqFile!: FreqFile
  private byFaa = new Map<string, string>()
  nav!: NavFile
  async init() {
    const [f, n] = await Promise.all([this.get<FreqFile>('freqs.json'), this.get<NavFile>('nav.json')])
    this.freqFile = f; this.nav = n; this.cycle = f.cycle
    if (!this.byFaa.size) for (const k in f.airports) this.byFaa.set(f.airports[k][0], k)
  }

  /** Accepts KAPF, APF, X01 and the common slip of adding K to a local identifier (KX01). */
  airport(id: string): Airport | undefined {
    const all = this.freqFile.airports
    const key = all[id] ? id : this.byFaa.get(id) ?? (/^K/.test(id) ? this.byFaa.get(id.slice(1)) : undefined)
    if (!key) return undefined
    const hit = this.decoded.get(key)
    if (hit) return hit
    const r = all[key], pos = { lat: r[4], lon: r[5] }, dec = declination(r[4], r[5])
    const a: Airport = {
      ident: key, faaId: r[0], name: airportName(r[1]), city: title(r[2]), state: r[3], ...pos, elevFt: r[6], artcc: r[7],
      towered: r[8] === 1, spoken: r[8] && r[9] ? airportName(r[9]) : ctafName(r[1], r[2]), approachName: r[10] ? airportName(r[10]) : '',
      patternAltFt: Math.round((r[6] + (r[11] || 1000)) / 100) * 100, publicUse: r[12] === 1,
      runways: r[13].filter(w => /^\d{1,2}[LRC]?$/.test(w[0])).map(w => {
        const t = w[1] >= 0 ? w[1] : norm360(parseInt(w[0]) * 10 + dec)
        return { id: w[0], headingTrue: t, headingMag: norm360(t - dec), lengthFt: w[2], rightTraffic: w[3] === 1, ils: w[4] === 1, lat: w[5] || r[4], lon: w[6] || r[5], paved: w[7] === 1 }
      }),
      freqs: r[14].map(([kind, mhz, sector, provider]) => ({ kind: kind as FreqKind, mhz, sector, provider })),
    }
    this.decoded.set(key, a)
    return a
  }

  /** Airports near a point that have a frequency of the given kinds, nearest first. */
  near(p: LatLon, withinNm: number, kinds: FreqKind[]): { airport: Airport; nm: number }[] {
    const out: { key: string; nm: number }[] = [], all = this.freqFile.airports
    const dLat = withinNm / 60, dLon = dLat / Math.cos((p.lat * Math.PI) / 180)
    for (const key in all) {
      const r = all[key]
      if (Math.abs(r[4] - p.lat) > dLat || Math.abs(r[5] - p.lon) > dLon) continue
      if (kinds.length && !r[14].some(f => kinds.includes(f[0] as FreqKind))) continue
      const nm = distNm(p, { lat: r[4], lon: r[5] })
      if (nm <= withinNm) out.push({ key, nm })
    }
    return out.sort((a, b) => a.nm - b.nm).map(o => ({ airport: this.airport(o.key)!, nm: o.nm }))
  }

  navaids(id: string): NavaidRow[] { return this.nav.navaids.filter(n => n[0] === id) }
  airways(id: string): AirwayRow[] { return this.nav.airways.filter(a => a[0] === id) }

  async fixes(id: string): Promise<LatLon[]> {
    if (!/^[A-Z]{2,5}$/.test(id)) return []
    const f = await this.get<FixFile>(`nav-fix-${id[0]}.json`)
    const hay = ' ' + f.ids + ' '
    const out: LatLon[] = []
    for (let at = hay.indexOf(` ${id} `); at >= 0; at = hay.indexOf(` ${id} `, at + 1)) {
      let i = 0
      for (let k = 0; k < at; k++) if (hay.charCodeAt(k) === 32) i++
      out.push({ lat: f.pos[i * 2] / 1e4, lon: f.pos[i * 2 + 1] / 1e4 })
    }
    return out
  }

  private spaceCache?: Space[]
  async spaces(): Promise<Space[]> {
    if (this.spaceCache) return this.spaceCache
    const f = await this.get<SpaceFile>('nav-airspace.json')
    return (this.spaceCache = f.spaces.map(s => ({
      type: TYPE[s[0]] ?? (s[0] as Space['type']),
      name: s[1], ident: s[2],
      floorFt: s[3][0], floorAgl: s[3][1] === 1, ceilFt: s[4][0], ceilAgl: s[4][1] === 1, ceilIncl: s[4][2] === 1,
      schedule: s[5], source: `FAA NASR, ${f.cycle}`,
      poly: makePoly(s[7].map(r => {
        const o: number[] = []; let x = 0, y = 0
        for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; o.push(x / 1e5, y / 1e5) }
        return o
      })),
    })))
  }

  procedures(): Promise<IapFile> { return this.get<IapFile>('nav-iap.json') }
}
