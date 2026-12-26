/**
 * Live FAA data (ArcGIS feature services, CORS open).
 *
 * How the tables join: Frequencies.SERVICE_ID = Services.GLOBAL_ID, and Services.REF_ID =
 * US_Airport.GLOBAL_ID when REF_TYPE is AIRPORT. Services only holds ATIS, Center transmitter
 * sites (RCAG), flight service outlets and a few AWOS, so towers, ground and approach always come
 * from the bundled NASR file.
 */
import { makePoly, type Track } from './geo'
import type { Space } from './data'
import type { AirspaceType } from './types'
import type { LatLon } from '../core/types'

const ROOT = 'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/'
export type Fetcher = (url: string, signal?: AbortSignal) => Promise<unknown>
export interface Feature { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> }
interface Collection { features?: Feature[]; properties?: { exceededTransferLimit?: boolean }; exceededTransferLimit?: boolean; error?: { message?: string } }

export const defaultFetcher: Fetcher = async (url, signal) => {
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

export class Live {
  private get: Fetcher
  private timeoutMs: number
  constructor(get: Fetcher = defaultFetcher, timeoutMs = 9000) { this.get = get; this.timeoutMs = timeoutMs }

  async query(layer: string, params: Record<string, string>): Promise<Feature[]> {
    const out: Feature[] = [], ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), this.timeoutMs)
    try {
      for (let page = 0; page < 5; page++) {
        const q = new URLSearchParams({ where: '1=1', outSR: '4326', f: 'geojson', ...params, ...(page ? { resultOffset: String(out.length) } : {}) })
        const c = (await this.get(`${ROOT}${layer}/FeatureServer/0/query?${q}`, ctl.signal)) as Collection
        if (c.error || !c.features) throw new Error(c.error?.message ?? 'No features returned')
        out.push(...c.features)
        if (!(c.properties?.exceededTransferLimit ?? c.exceededTransferLimit) || !c.features.length) return out
      }
      throw new Error('Too many results')
    } finally { clearTimeout(timer) }
  }

  /** Everything whose boundary meets the route: class B/C/D, special use, TRSA, SFRA and special rules. */
  async airspace(track: Track): Promise<Space[]> {
    const every = Math.max(1, Math.ceil(track.pts.length / 120))
    const path = track.pts.filter((_, i) => i % every === 0 || i === track.pts.length - 1).map(p => [+p.lon.toFixed(4), +p.lat.toFixed(4)])
    const area = {
      geometry: JSON.stringify({ paths: [path], spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPolyline', inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects', distance: '2', units: 'esriSRUnit_NauticalMile',
      geometryPrecision: '5', maxAllowableOffset: '0.0003',
    }
    const lim = 'NAME,TYPE_CODE,LOWER_VAL,LOWER_UOM,LOWER_CODE,UPPER_DESC,UPPER_VAL,UPPER_UOM,UPPER_CODE'
    const [a, b, c] = await Promise.all([
      this.query('Class_Airspace', { ...area, where: "LOCAL_TYPE IN ('CLASS_B','CLASS_C','CLASS_D')", outFields: `${lim},IDENT,LOCAL_TYPE,WKHR_RMK` }),
      this.query('Special_Use_Airspace', { ...area, outFields: `${lim},TIMESOFUSE` }),
      this.query('Boundary_Airspace', { ...area, where: "LOCAL_TYPE IN ('TRSA','SFRA','SPEC_AT_RULES','NAT_SEC_AREA')", outFields: `${lim},IDENT,LOCAL_TYPE` }),
    ])
    return [...a, ...b, ...c].map(toSpace).filter((s): s is Space => s !== null)
  }

  /** Center transmitter sites near the route with their VHF frequencies. */
  async centers(box: [number, number, number, number]): Promise<CenterSite[]> {
    const sites = await this.query('Services', {
      where: "TYPE_CODE='RCAG'", geometry: box.map(n => n.toFixed(3)).join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326',
      outFields: 'GLOBAL_ID,NAME,ARTCC_NAME', geometryPrecision: '4',
    })
    return joinCenters(sites, sites.length ? await this.query('Frequencies', {
      where: `SERVICE_ID IN (${sites.map(s => `'${String(s.properties.GLOBAL_ID).replace(/[^0-9A-Fa-f-]/g, '')}'`).join(',')}) AND FREQ_TRANS > 118 AND FREQ_TRANS < 137`,
      outFields: 'FREQ_TRANS,SERVICE_ID,REMARKS', returnGeometry: 'false',
    }) : [])
  }

  /** ATIS frequencies by FAA identifier. A split ATIS (arrival/departure) comes back under "TPA:ARR" and "TPA:DEP". */
  async atis(faaIds: string[]): Promise<Record<string, number>> {
    const ids = faaIds.map(i => `'${i.replace(/[^A-Z0-9]/g, '')}'`).join(',')
    const svc = await this.query('Services', { where: `IDENT IN (${ids}) AND TYPE_CODE IN ('ATIS','ATIS-ARR','ATIS-DEP')`, outFields: 'GLOBAL_ID,IDENT,TYPE_CODE', returnGeometry: 'false' })
    if (!svc.length) return {}
    return joinAtis(svc, await this.query('Frequencies', {
      where: `SERVICE_ID IN (${svc.map(s => `'${String(s.properties.GLOBAL_ID).replace(/[^0-9A-Fa-f-]/g, '')}'`).join(',')}) AND FREQ_TRANS > 118 AND FREQ_TRANS < 137`,
      outFields: 'FREQ_TRANS,SERVICE_ID', returnGeometry: 'false',
    }))
  }

  async point(ident: string): Promise<({ kind: 'fix' | 'vor' } & LatLon)[]> {
    const where = `IDENT='${ident.replace(/[^A-Z0-9]/g, '')}'`
    const [f, n] = await Promise.all([
      this.query('DesignatedPoints', { where, outFields: 'IDENT' }), this.query('NAVAIDSystem', { where, outFields: 'IDENT' }),
    ])
    const at = (kind: 'fix' | 'vor') => (x: Feature) => { const [lon, lat] = x.geometry!.coordinates as number[]; return { kind, lat, lon } }
    return [...n.map(at('vor')), ...f.map(at('fix'))]
  }
}

export function joinAtis(services: Feature[], freqs: Feature[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of services) {
    const f = freqs.find(x => x.properties.SERVICE_ID === s.properties.GLOBAL_ID && Number(x.properties.FREQ_TRANS) > 118 && Number(x.properties.FREQ_TRANS) < 137)
    const part = /-(ARR|DEP)$/.exec(String(s.properties.TYPE_CODE))?.[1]
    if (f) out[`${s.properties.IDENT}${part ? ':' + part : ''}`] = Math.round(Number(f.properties.FREQ_TRANS) * 1000) / 1000
  }
  return out
}

export interface CenterSite extends LatLon { center: string; site: string; mhz: number[] }
export function joinCenters(sites: Feature[], freqs: Feature[]): CenterSite[] {
  return sites.map(s => {
    const [lon, lat] = s.geometry!.coordinates as number[]
    const mine = freqs.filter(f => f.properties.SERVICE_ID === s.properties.GLOBAL_ID).map(f => Math.round(Number(f.properties.FREQ_TRANS) * 1000) / 1000)
    return { lat, lon, center: String(s.properties.ARTCC_NAME ?? ''), site: String(s.properties.NAME ?? ''), mhz: [...new Set(mine)].filter(m => m > 118 && m < 137 && m !== 121.5).sort((a, b) => a - b) }
  }).filter(s => s.mhz.length && s.center)
}

const TYPES: Record<string, AirspaceType> = {
  CLASS_B: 'B', CLASS_C: 'C', CLASS_D: 'D', TRSA: 'TRSA', SFRA: 'SFRA', SPEC_AT_RULES: 'SATR', NAT_SEC_AREA: 'NSA',
  MOA: 'MOA', R: 'RESTRICTED', P: 'PROHIBITED', W: 'WARNING', A: 'ALERT', D: 'WARNING',
}
export function toSpace(f: Feature): Space | null {
  const p = f.properties, g = f.geometry
  if (!g) return null
  const type = TYPES[String(p.LOCAL_TYPE ?? p.TYPE_CODE)]
  if (!type) return null
  const polys = (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]) as number[][][][]
  const val = (v: unknown, uom: unknown) => (uom === 'FL' ? Number(v) * 100 : Number(v))
  const upper = val(p.UPPER_VAL, p.UPPER_UOM)
  return {
    type, name: String(p.NAME ?? ''), ident: String(p.IDENT ?? ''),
    floorFt: Math.max(0, val(p.LOWER_VAL, p.LOWER_UOM)), floorAgl: p.LOWER_CODE === 'SFC',
    // -9998 means "no upper limit published here"
    ceilFt: upper < 0 ? 60000 : upper, ceilAgl: p.UPPER_CODE === 'SFC', ceilIncl: p.UPPER_DESC !== 'TNI',
    schedule: String(p.TIMESOFUSE ?? p.WKHR_RMK ?? '').replace(/%/g, '').trim(),
    poly: makePoly(polys.flatMap(rings => rings.map(r => r.flatMap(([x, y]) => [x, y])))),
    source: 'FAA Aeronautical Data (live)',
  }
}
