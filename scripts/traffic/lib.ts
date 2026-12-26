/** Shared by the placing and checking scripts: airports, and ways to say where an aircraft is. */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AircraftState, Scenario, TrafficAircraft } from '../../src/core/types.ts'
import { parseAirports, type Airport } from '../../src/map/data.ts'
import { destination } from '../../src/map/geo.ts'
import { perfOf } from '../../src/traffic/perf.ts'
import { along, glideFt, magnetic, pointAt, stripNear, stripOf, trueHdg, type Strip } from '../../src/traffic/runway.ts'
import { variationAt } from '../../src/map/variation.ts'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export const airports: Airport[] = parseAirports(JSON.parse(readFileSync(resolve(root, 'public/data/airports.json'), 'utf8')))
/** Outside the bundled US list, only for placing */
const ABROAD: Airport = { id: 'EGPH', local: 'EGPH', name: 'Edinburgh', city: 'Edinburgh', state: '', lat: 55.95, lon: -3.3725, elevFt: 135, towered: true, runways: [{ lengthFt: 8392, widthFt: 148, surface: 'paved', estimated: false,
  ends: [{ ident: '06', lat: 55.944, lon: -3.39014, hdgTrue: 59, displacedFt: 700 }, { ident: '24', lat: 55.955898, lon: -3.35506, hdgTrue: 239, displacedFt: 700 }] }] }
export const airportOf = (id: string) => airports.find(a => a.id === id || a.local === id) ?? (id === ABROAD.id ? ABROAD : undefined)

/** Where the learner is at each step */
export function learnerAt(sc: Scenario): Map<string, AircraftState> {
  const out = new Map<string, AircraftState>()
  let me = sc.steps.find(s => s.state)?.state
  for (const s of sc.steps) { me = s.state ?? me; if (me) out.set(s.id, me) }
  return out
}

export interface Ctx { me: AircraftState; field?: Airport; strip: Strip | null; side: 1 | -1; perf: ReturnType<typeof perfOf>; light: boolean }
export type Spot = (c: Ctx) => AircraftState
const need = (c: Ctx) => { if (!c.strip) throw new Error('no runway to place it on'); return c.strip }
const put = (p: { lat: number; lon: number }, altFt: number, hdgTrue: number, phase: AircraftState['phase'], ktas: number): AircraftState =>
  ({ lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), altFt: Math.round(altFt / (altFt > 3000 ? 50 : 10)) * (altFt > 3000 ? 50 : 10), hdg: magnetic(hdgTrue, p), ktas: Math.round(ktas), phase })
const ground = (s: AircraftState, elev: number): AircraftState => ({ ...s, altFt: Math.round(elev) })

/** On the extended centerline, nm from the threshold, on a 3 degree path (light aircraft no higher than the pattern) */
export const final = (nm: number, kt?: number): Spot => c => { const s = need(c); return put(pointAt(s, -nm, 0), s.elevFt + Math.min(glideFt(nm), c.light ? c.perf.patternAgl : 1e5), s.hdgTrue, 'final', kt ?? c.perf.final) }
/** On downwind; `at` is nm up the runway from the landing threshold, negative once past it */
export const downwind = (at: number, wide?: number): Spot => c => { const s = need(c); return put(pointAt(s, at, (wide ?? c.perf.wide) * c.side), s.elevFt + c.perf.patternAgl, s.hdgTrue + 180, 'pattern', c.perf.downwind) }
export const base = (out = 0.5, back?: number): Spot => c => { const s = need(c), w = c.perf.wide; return put(pointAt(s, -(back ?? w), out * w * c.side), s.elevFt + glideFt(w * (1 + out)) + 60, s.hdgTrue - 90 * c.side, 'pattern', c.perf.base) }
export const crosswind = (out = 0.4): Spot => c => { const s = need(c); return put(pointAt(s, s.lengthNm + 0.9, out * c.perf.wide * c.side), s.elevFt + c.perf.patternAgl - 150, s.hdgTrue + 90 * c.side, 'pattern', c.perf.climb) }
/** Climbing out, nm beyond the landing threshold */
export const upwind = (at: number, agl: number, right = 0): Spot => c => { const s = need(c); return put(pointAt(s, at, right), s.elevFt + agl, s.hdgTrue, 'climb', c.perf.climb) }
/** On the runway, a fraction of the way along it */
export const roll = (frac: number, kt = 0): Spot => c => { const s = need(c); return ground(put(pointAt(s, s.lengthNm * frac, 0), 0, s.hdgTrue, 'runway', kt), s.elevFt) }
/** Just off the runway edge at the hold line, facing it, on the terminal side unless told otherwise */
export const holdShort = (at = 0.02, out = 0.05, side?: 1 | -1): Spot => c => { const s = need(c), k = side ?? (Math.sign(along(s, s.airport).right) || 1); return ground(put(pointAt(s, at, out * k), 0, s.hdgTrue - 90 * k, 'taxi', 0), s.elevFt) }
/** Landed, turned off and past the hold line */
export const clear = (frac = 0.7, out = 0.07, side?: 1 | -1): Spot => c => { const s = need(c), k = side ?? (Math.sign(along(s, s.airport).right) || 1); return ground(put(pointAt(s, s.lengthNm * frac, out * k), 0, s.hdgTrue + 90 * k, 'taxi', 0), s.elevFt) }
/** By the clock from the learner */
export const clock = (hour: number, nm: number, altFt: number | null, hdgMag: number, phase: AircraftState['phase'] = 'cruise', kt?: number): Spot => c => {
  const p = destination(c.me, trueHdg(c.me) + hour * 30, nm)
  return { ...put(p, 0, 0, phase, kt ?? (phase === 'taxi' || phase === 'ramp' ? 0 : c.perf.cruise)), altFt: altFt ?? c.me.altFt, hdg: hdgMag }
}
/** Bearing (magnetic) and distance from the airport */
export const from = (brg: number, nm: number, altFt: number, hdgMag: number, phase: AircraftState['phase'] = 'cruise', kt?: number): Spot => c => {
  const f = c.field!; return { ...put(destination(f, brg + variationAt(f.lat, f.lon), nm), 0, 0, phase, kt ?? c.perf.cruise), altFt, hdg: hdgMag }
}
export const at = (lat: number, lon: number, altFt: number, hdgMag: number, phase: AircraftState['phase'] = 'cruise', kt?: number): Spot => c => ({ lat, lon, altFt, hdg: hdgMag, ktas: kt ?? c.perf.cruise, phase })

export interface Plan { callsign: string; type: string; icon: TrafficAircraft['icon']; runway?: string; /** another airport's runway */ field?: string; turns?: 'left' | 'right'; then?: TrafficAircraft['then']; speaks?: string[]; at: Record<string, Spot> }
export function build(sc: Scenario, plans: Plan[]): TrafficAircraft[] {
  const mine = learnerAt(sc)
  return plans.map((p, n) => {
    const field = airportOf(p.field ?? sc.place.airport), perf = perfOf(p), first = mine.values().next().value
    const strip = p.runway ? (field && stripOf(field, p.runway)) || (first ? stripNear(airports, p.runway, first, 12) : null) : null
    const anchors = Object.entries(p.at).map(([step, spot]) => {
      const me = mine.get(step)
      if (!me) throw new Error(`${sc.id}: no step ${step}`)
      return { step, ...spot({ me, field, strip, side: p.turns === 'right' ? 1 : -1, perf, light: perf.patternAgl <= 1000 }) }
    })
    return { id: `t${n + 1}`, callsign: p.callsign, type: p.type, icon: p.icon, role: 'story' as const, anchors, ...(p.then && { then: p.then }), ...(p.runway && { runway: p.runway }), ...(p.turns && { turns: p.turns }), ...(p.speaks && { speaks: p.speaks }) }
  })
}
