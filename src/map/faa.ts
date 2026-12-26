/**
 * The FAA's own map services: chart tiles, airspace, and surveyed airport surfaces.
 * Confirmed against each service's metadata (chart cycle of 29 October 2026).
 */
import type { LatLon } from '../core/types'
import { airportsNear, loadAirports } from './data'
import { labelPoint, pointInPolygon, type Ring } from './geo'

const TILES = 'https://tiles.arcgis.com/tiles/ssFJjBXIUyZDrSYZ/arcgis/rest/services'
const FEATURES = 'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services'

export type ChartKind = 'sectional' | 'tac' | 'ifr-low' | 'ifr-high' | 'none'

/** Zooms are standard web-tile zooms (256 px tiles). */
export const CHARTS: Record<Exclude<ChartKind, 'none'>, { service: string; min: number; max: number }> = {
  sectional: { service: 'VFR_Sectional', min: 8, max: 12 },
  tac: { service: 'VFR_Terminal', min: 10, max: 12 },
  'ifr-low': { service: 'IFR_AreaLow', min: 7, max: 12 },
  'ifr-high': { service: 'IFR_High', min: 5, max: 9 },
}

export const tileUrl = (chart: Exclude<ChartKind, 'none'>, z: number | string, y: number | string, x: number | string) =>
  `${TILES}/${CHARTS[chart].service}/MapServer/tile/${z}/${y}/${x}`

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/* ---------- tiles ---------- */

let scratch: CanvasRenderingContext2D | null | undefined

/** Two quiet retries for a flaky connection; none when offline or when the tile does not exist. */
async function fetchTile(url: string, signal: AbortSignal): Promise<Response> {
  for (let tries = 0; ; tries++) {
    if (offline()) throw new Error('offline')
    try {
      const res = await fetch(url, { signal })
      if (res.ok) return res
      if (res.status < 500 && res.status !== 429) throw new Error(`no tile (${res.status})`, { cause: 'missing' })
      throw new Error(`tile ${res.status}`)
    } catch (e) {
      if (signal.aborted || tries >= 2 || (e as Error).cause === 'missing') throw e
      await new Promise(r => setTimeout(r, 1200 * 3 ** tries))
      if (signal.aborted) throw e
    }
  }
}

/**
 * Outside a chart's coverage the FAA serves plain white, not a 404. Left alone that would paint white
 * over the sectional beneath a terminal chart, so white that reaches in from a corner becomes clear.
 */
export async function loadChartTile(url: string, signal: AbortSignal, clearWhite: boolean): Promise<ImageBitmap> {
  const res = await fetchTile(url, signal)
  const bmp = await createImageBitmap(await res.blob())
  if (!clearWhite) return bmp
  const { width: w, height: h } = bmp
  if (scratch === undefined) scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!scratch) return bmp
  const c = scratch.canvas
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  scratch.clearRect(0, 0, w, h)
  scratch.drawImage(bmp, 0, 0)
  const img = scratch.getImageData(0, 0, w, h), px = new Uint32Array(img.data.buffer), d = img.data
  const white = (i: number) => d[i * 4] > 249 && d[i * 4 + 1] > 249 && d[i * 4 + 2] > 249 && d[i * 4 + 3] > 0
  const stack = [0, w - 1, (h - 1) * w, h * w - 1].filter(white)
  if (!stack.length) return bmp
  while (stack.length) {
    const i = stack.pop()!
    if (!white(i)) continue
    px[i] = 0
    const x = i % w
    if (x > 0) stack.push(i - 1)
    if (x < w - 1) stack.push(i + 1)
    if (i >= w) stack.push(i - w)
    if (i < w * (h - 1)) stack.push(i + w)
  }
  bmp.close()
  return createImageBitmap(img)
}

/* ---------- features ---------- */

export interface Feature<P = Record<string, unknown>> {
  type: 'Feature'
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] } | null
  properties: P
}

async function query(layer: string, params: Record<string, string>): Promise<Feature[]> {
  if (offline()) throw new Error('offline')
  const out: Feature[] = []
  for (let page = 0; page < 6; page++) {
    const q = new URLSearchParams({ where: '1=1', outSR: '4326', returnGeometry: 'true', geometryPrecision: '5', f: 'geojson', resultOffset: String(out.length), ...params })
    const res = await fetch(`${FEATURES}/${layer}/FeatureServer/0/query?${q}`)
    if (!res.ok) throw new Error(`${layer} ${res.status}`)
    const json = await res.json()
    if (!Array.isArray(json.features)) throw new Error(`${layer}: ${json.error?.message ?? 'bad answer'}`)
    out.push(...json.features)
    const more = json.properties?.exceededTransferLimit ?? json.exceededTransferLimit
    if (!more || !json.features.length) break
  }
  return out
}

/** Small promise cache: keeps the newest `max`, forgets failures so they are retried. */
function cached<T>(max: number, load: (key: string) => Promise<T>) {
  const map = new Map<string, Promise<T>>()
  return (key: string) => {
    let p = map.get(key)
    if (!p) {
      p = load(key)
      p.catch(() => map.delete(key))
      map.set(key, p)
      if (map.size > max) map.delete(map.keys().next().value!)
    }
    return p
  }
}

/* ---------- airport surfaces ---------- */

export interface AirportSurface { taxiways: Feature[]; runways: Feature[]; aprons: Feature[] }

/** Surveyed pavement for an airport by FAA id. The FAA publishes roughly 300 airports; others come back empty. */
export const loadSurface = cached<AirportSurface>(12, async id => {
  if (!/^[A-Z0-9]{2,5}$/.test(id)) return { taxiways: [], runways: [], aprons: [] }
  const where = `FAA_ID='${id}'`
  const [taxiways, runways, aprons] = await Promise.all([
    query('AM_Taxiway', { where, outFields: 'DESIGNATOR', maxAllowableOffset: '0.000005' }),
    query('AM_Runway', { where, outFields: 'RWY_ID' }),
    query('AM_Apron', { where, outFields: 'DESIGNATOR', maxAllowableOffset: '0.00001' }),
  ])
  return { taxiways, runways, aprons }
})

/* ---------- airspace ---------- */

export type AirspaceKind = 'A' | 'B' | 'C' | 'D' | 'E' | 'prohibited' | 'restricted' | 'warning' | 'alert' | 'MOA' | 'other'
export interface AltitudeLimit { ft: number; ref: 'MSL' | 'AGL' | 'SFC' }
export interface Airspace {
  id: string
  name: string                 // "Tampa Class B", "R-2901C"
  kind: AirspaceKind
  /** Class E type: 2 surface area, 4 surface extension, 5 usually 700 or 1,200 ft AGL... */
  subtype?: string
  /** Airport it belongs to, FAA id, when the FAA says */
  airport?: string
  floor: AltitudeLimit
  /** null = up to the overlying airspace */
  ceiling: AltitudeLimit | null
  /** FAA working-hours code: "H24", "NOTAM"... */
  hours?: string
  label: [number, number]
  polygons: Ring[][]
}

const SUA: Record<string, AirspaceKind> = { P: 'prohibited', R: 'restricted', W: 'warning', A: 'alert', MOA: 'MOA' }

function limit(value: unknown, uom: unknown, code: unknown): AltitudeLimit | null {
  if (value === null || value === undefined || value === '') return null
  let ft = Number(value)
  if (!Number.isFinite(ft) || ft < -1000) return null
  if (uom === 'FL') ft *= 100
  return { ft, ref: code === 'SFC' ? (ft <= 0 ? 'SFC' : 'AGL') : 'MSL' }
}

const titled = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())

export function parseAirspace(f: Feature, special: boolean): Airspace | null {
  const p = f.properties
  if (!f.geometry) return null
  const kind = special ? SUA[String(p.TYPE_CODE)] ?? 'other' : (String(p.CLASS) as AirspaceKind)
  if (!special && !'ABCDE'.includes(kind)) return null
  const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  if (!polygons[0]?.[0]?.length) return null
  const biggest = polygons.reduce((a, b) => (b[0].length > a[0].length ? b : a))
  return {
    id: `${special ? 's' : 'c'}${p.OBJECTID}`,
    name: special ? String(p.NAME) : titled(String(p.NAME)),
    kind,
    subtype: /CLASS_E(\d)/.exec(String(p.LOCAL_TYPE))?.[1],
    airport: (p.IDENT as string) || undefined,
    floor: limit(p.LOWER_VAL, p.LOWER_UOM, p.LOWER_CODE) ?? { ft: 0, ref: 'SFC' },
    ceiling: limit(p.UPPER_VAL, p.UPPER_UOM, p.UPPER_CODE),
    hours: (p.WKHR_CODE as string) || (p.TIMESOFUSE as string) || undefined,
    label: labelPoint(biggest),
    polygons,
  }
}

/** One-degree cells so panning reuses what is already here. */
const cell = cached<Airspace[]>(60, async key => {
  const [lat, lon] = key.split(',').map(Number)
  const box = {
    geometry: `${lon},${lat},${lon + 1},${lat + 1}`, geometryType: 'esriGeometryEnvelope', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', maxAllowableOffset: '0.0004', geometryPrecision: '4',
  }
  const [cls, sua] = await Promise.all([
    query('Class_Airspace', { ...box, where: "CLASS IN ('B','C','D','E')", outFields: 'OBJECTID,NAME,CLASS,LOCAL_TYPE,IDENT,UPPER_VAL,UPPER_UOM,UPPER_CODE,LOWER_VAL,LOWER_UOM,LOWER_CODE,WKHR_CODE' }),
    query('Special_Use_Airspace', { ...box, outFields: 'OBJECTID,NAME,TYPE_CODE,UPPER_VAL,UPPER_UOM,UPPER_CODE,LOWER_VAL,LOWER_UOM,LOWER_CODE,TIMESOFUSE' }),
  ])
  return [...cls.map(f => parseAirspace(f, false)), ...sua.map(f => parseAirspace(f, true))].filter(a => a !== null)
})

/** All class B-E and special use airspace touching a box. */
export async function loadAirspace(west: number, south: number, east: number, north: number): Promise<Airspace[]> {
  const jobs: Promise<Airspace[]>[] = []
  for (let la = Math.floor(south); la < north; la++) for (let lo = Math.floor(west); lo < east; lo++) jobs.push(cell(`${la},${lo}`))
  const seen = new Map<string, Airspace>()
  for (const list of await Promise.all(jobs)) for (const a of list) seen.set(a.id, a)
  return [...seen.values()]
}

export const airspaceCovers = (a: Airspace, p: LatLon) => a.polygons.some(poly => pointInPolygon(p.lon, p.lat, poly))

const RANK: AirspaceKind[] = ['prohibited', 'restricted', 'A', 'B', 'C', 'D', 'MOA', 'warning', 'alert', 'E', 'other']

/** Which of these contain the point at that altitude, most significant first. */
export function airspaceContaining(list: Airspace[], p: LatLon, altFt: number, groundFt: number): Airspace[] {
  const msl = (l: AltitudeLimit) => (l.ref === 'AGL' ? l.ft + groundFt : l.ref === 'SFC' ? -2000 : l.ft)
  return list
    .filter(a => altFt >= msl(a.floor) && altFt <= (a.ceiling ? msl(a.ceiling) : 17999) && airspaceCovers(a, p))
    .sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind) || msl(b.floor) - msl(a.floor))
}

/**
 * Airspace at a point, most significant first. An empty list below FL180 means nothing charted applies
 * there (class G, or class E above the surveyed floors). Floors given above ground use the nearest
 * airport's elevation, so treat them as approximate in mountains. Rejects when the FAA cannot be reached.
 */
export async function getAirspaceAt(lat: number, lon: number, altFt: number): Promise<Airspace[]> {
  const p = { lat, lon }
  const [list, airports] = await Promise.all([cell(`${Math.floor(lat)},${Math.floor(lon)}`), loadAirports().catch(() => [])])
  const found = airspaceContaining(list, p, altFt, airportsNear(airports, p, 40)[0]?.airport.elevFt ?? 0)
  if (altFt >= 18000 && altFt <= 60000) {
    found.push({
      id: 'class-a', name: 'Class A', kind: 'A', floor: { ft: 18000, ref: 'MSL' }, ceiling: { ft: 60000, ref: 'MSL' },
      label: [lon, lat], polygons: [],
    })
    found.sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind))
  }
  return found
}
