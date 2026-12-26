/**
 * US public airports with runways, bundled in public/data/airports.json (about 340 kB gzipped).
 * Built by scripts/build-airports.ts from OurAirports (public domain). Training use, not navigation.
 *
 * File format: { v: 1, source, airports: Row[] } sorted by id. A row is
 *   [id, local, name, city, state, lat, lon, elevFt, towered 0|1, runways[]]
 *     id      ICAO id when there is one ("KAPF"), otherwise the FAA id ("X06")
 *     local   FAA id ("APF")
 * and a runway, longest first, is
 *   [leIdent, heIdent, lengthFt, widthFt, surface, leLat, leLon, heLat, heLon, leHdgTrue,
 *    leDisplacedFt, heDisplacedFt, estimated 0|1]
 *     surface   p paved, t turf, g gravel/dirt/other, w water, "" unknown
 *     estimated 1 = no surveyed ends; centred on the airport from its number and length
 *
 * Nobody needs to touch the raw rows: use loadAirports(), findAirport(), airportsNear().
 */
import type { LatLon } from '../core/types'
import { distanceNm } from './geo'

export interface RunwayEnd extends LatLon { ident: string; hdgTrue: number; displacedFt: number }
export interface Runway {
  ends: [RunwayEnd, RunwayEnd]
  lengthFt: number
  widthFt: number
  surface: 'paved' | 'turf' | 'gravel' | 'water' | 'unknown'
  estimated: boolean
}
export interface Airport extends LatLon {
  id: string
  local: string
  name: string
  city: string
  state: string
  elevFt: number
  towered: boolean
  runways: Runway[]
}

type RawRunway = [string, string, number, number, string, number, number, number, number, number, number, number, number]
type RawAirport = [string, string, string, string, string, number, number, number, number, RawRunway[]]

const SURFACE = { p: 'paved', t: 'turf', g: 'gravel', w: 'water' } as const

let pending: Promise<Airport[]> | undefined
let byId = new Map<string, Airport>()

export function parseAirports(file: { airports: unknown }): Airport[] {
  return (file.airports as RawAirport[]).map(r => ({
    id: r[0], local: r[1], name: r[2], city: r[3], state: r[4], lat: r[5], lon: r[6], elevFt: r[7], towered: r[8] === 1,
    runways: r[9].map(w => ({
      ends: [
        { ident: w[0], lat: w[5], lon: w[6], hdgTrue: w[9], displacedFt: w[10] },
        { ident: w[1], lat: w[7], lon: w[8], hdgTrue: (w[9] + 180) % 360, displacedFt: w[11] },
      ],
      lengthFt: w[2], widthFt: w[3] || 60,
      surface: SURFACE[w[4] as keyof typeof SURFACE] ?? 'unknown',
      estimated: w[12] === 1,
    })),
  }))
}

/** Every airport. Fetched once; a failed fetch is retried on the next call. */
export function loadAirports(): Promise<Airport[]> {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/airports.json`)
    .then(r => { if (!r.ok) throw new Error(`airports.json ${r.status}`); return r.json() })
    .then(file => {
      const list = parseAirports(file)
      byId = new Map([...list.map(a => [a.local, a] as const), ...list.map(a => [a.id, a] as const)])
      return list
    })
    .catch(e => { pending = undefined; throw e })
  return pending
}

/** "KAPF", "APF" or "apf". */
export async function findAirport(id: string): Promise<Airport | undefined> {
  await loadAirports()
  return byId.get(id.trim().toUpperCase())
}

/** Airports within a radius, nearest first. */
export function airportsNear(list: Airport[], p: LatLon, nm: number): { airport: Airport; nm: number }[] {
  const dLat = nm / 60, dLon = dLat / Math.max(0.2, Math.cos(p.lat * Math.PI / 180))
  return list
    .filter(a => Math.abs(a.lat - p.lat) < dLat && Math.abs(a.lon - p.lon) < dLon)
    .map(airport => ({ airport, nm: distanceNm(airport, p) }))
    .filter(x => x.nm <= nm)
    .sort((a, b) => a.nm - b.nm)
}
