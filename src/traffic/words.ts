/** What the radio says about where other aircraft are, read out of a line so positions can be checked against it. */
import type { AircraftState, LatLon } from '../core/types'
import { bearing, distanceNm, norm360, turn } from '../map/geo'
import { trueHdg } from './runway'

export interface ClockCall { clock: number; miles: number; altFt?: number; toward?: number /* magnetic */; relative?: 'opposite' | 'same' }
const NOT_AIRCRAFT = /airport|field|falcon|spirit|raleigh|precipitation|weather|balloon|bird|drone|it will be|tower is|runway/i
const TOWARD: Record<string, number> = { north: 360, northeast: 45, east: 90, southeast: 135, south: 180, southwest: 225, west: 270, northwest: 315 }

const feet = (t: string) => { const fl = /(?:FL|flight level )(\d{3})/i.exec(t); if (fl) return +fl[1] * 100; const m = /\b(\d{1,2},\d{3})\b/.exec(t); return m ? +m[1].replace(',', '') : undefined }

/** "traffic, 2 o'clock, 3 miles, southbound, 4,500" */
export function clockCalls(text: string): ClockCall[] {
  const out: ClockCall[] = []
  for (const m of text.matchAll(/(\d{1,2}) o'clock,?(?: and)? (\d+) miles?/gi)) {
    const before = text.slice(0, m.index), clause = before.slice(Math.max(before.lastIndexOf('. '), before.lastIndexOf(';')) + 1)
    if (NOT_AIRCRAFT.test(clause.replace(/^.*\btraffic\b/i, ''))) continue
    const after = text.slice(m.index + m[0].length).split(/\. /)[0]
    if (NOT_AIRCRAFT.test(after) && !/final/i.test(after)) continue
    const dir = /\b(north|south)?(east|west)?bound\b/i.exec(after)?.[0].toLowerCase().replace('bound', '')
    out.push({
      clock: +m[1], miles: +m[2], altFt: feet(after.replace(/\b(?:for|climb and maintain|descend and maintain|maintain) (?:FL ?\d{3}|\d{1,2},\d{3})/gi, '')), toward: dir ? TOWARD[dir] : undefined,
      relative: /opposite direction/i.test(after) ? 'opposite' : /same direction/i.test(after) ? 'same' : undefined,
    })
  }
  return out
}

export type Place = { at: 'final'; nm: number } | { at: 'short-final' | 'final-any' | 'base' | 'downwind' | 'crosswind' | 'holding-short' } | { at: 'miles'; nm: number; from?: number /* magnetic bearing from the field */ }
/** Pattern and position words in a line about, or from, another aircraft. */
export function placesIn(text: string): Place[] {
  const out: Place[] = []
  for (const m of text.matchAll(/(\d+)[- ]mile final/gi)) out.push({ at: 'final', nm: +m[1] })
  if (/short final/i.test(text)) out.push({ at: 'short-final' })
  else if (!out.length && /\bon final\b/i.test(text)) out.push({ at: 'final-any' })
  if (/\b(left|right|on) base\b/i.test(text)) out.push({ at: 'base' })
  if (/\b(left|right|midfield) downwind\b/i.test(text) && !/inbound|will cross|about to enter/i.test(text)) out.push({ at: 'downwind' })
  if (/\bon crosswind\b/i.test(text)) out.push({ at: 'crosswind' })
  if (/holding short/i.test(text)) out.push({ at: 'holding-short' })
  for (const m of text.matchAll(/(\d+) miles (north|south)?(east|west)?\b(?!bound)/gi)) if (m[2] || m[3]) out.push({ at: 'miles', nm: +m[1], from: TOWARD[((m[2] ?? '') + (m[3] ?? '')).toLowerCase()] })
  return out
}

/** Where one aircraft sees another: degrees right of the nose (0 to 360), nautical miles, feet above. */
export function seenFrom(me: Pick<AircraftState, 'lat' | 'lon' | 'hdg' | 'altFt'>, p: LatLon & { altFt: number }) {
  const off = norm360(bearing(me, p) - trueHdg(me))
  return { off, clock: Math.round(off / 30) || 12, nm: distanceNm(me, p), above: p.altFt - me.altFt }
}
export function fits(c: ClockCall, me: AircraftState, p: AircraftState): { ok: boolean; why: string; miss: number } {
  const s = seenFrom(me, p), dOff = Math.abs(turn(c.clock * 30, s.off)), dNm = Math.abs(s.nm - c.miles), why: string[] = []
  if (dOff > 20) why.push(`is at ${s.clock} o'clock (${Math.round(s.off)} degrees), said ${c.clock}`)
  if (dNm > Math.max(0.4, c.miles * 0.15)) why.push(`is ${s.nm.toFixed(1)} miles away, said ${c.miles}`)
  if (c.altFt !== undefined && Math.abs(p.altFt - c.altFt) > 200) why.push(`is at ${p.altFt} ft, said ${c.altFt}`)
  if (c.toward !== undefined && Math.abs(turn(c.toward, p.hdg)) > 50) why.push(`is heading ${p.hdg}, said to be moving ${c.toward}`)
  const across = Math.abs(turn(me.hdg, p.hdg))
  if (c.relative === 'opposite' && across < 120) why.push('is not opposite direction')
  if (c.relative === 'same' && across > 50) why.push('is not the same direction')
  return { ok: !why.length, why: why.join('; '), miss: dOff / 20 + dNm / Math.max(0.4, c.miles * 0.15) }
}

const word = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '')
/** Does the line name this aircraft, by callsign or by type? */
export function names(text: string, a: { callsign: string; type: string }): boolean {
  const t = ` ${word(text)} `
  return [a.callsign, a.type, ...a.type.split(' '), a.callsign.split(' ')[0]].some(n => word(n).length > 3 && t.includes(` ${word(n)}`))
}
