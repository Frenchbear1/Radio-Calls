import type { AircraftState, LatLon, Scenario, Step } from '../../core/types'
import type { AirspaceHit, FlightPlan, FreqRow } from '../../plan/types'

export type Stop =
  | { id: string; kind: 'talk'; nm: number; row: FreqRow; steps: Step[] }
  | { id: string; kind: 'airspace'; nm: number; hit: AirspaceHit }

/** The flight in order: who you talk to and what you enter, with the scenario's lines filed under whoever they belong to. */
export function buildStrip(plan: FlightPlan): Stop[] {
  const rows = plan.frequencies.filter((r) => r.phase !== 'any')
  const atField = (r: FreqRow) => ['weather', 'clearance', 'ground', 'tower', 'ctaf'].includes(r.role)
  const talk = rows.map((row, i): Extract<Stop, { kind: 'talk' }> & { key: number } => ({
    id: row.id, kind: 'talk', nm: row.atNm, row, steps: [], key: (atField(row) && row.phase === 'departure' ? -1 : atField(row) && row.phase === 'arrival' ? plan.distanceNm + 1 : row.atNm) + i / 1e4,
  }))
  let at = 0, freq: string | undefined
  for (const s of plan.scenario.steps) {
    freq = s.freq ?? freq
    const who = s.type === 'hear' && s.role !== 'traffic' ? s.station : s.type === 'talk' ? s.to : undefined
    const named = (t: (typeof talk)[number]) => who !== undefined && t.row.station.toLowerCase().startsWith(who.toLowerCase())
    const tuned = (t: (typeof talk)[number]) => freq !== undefined && t.row.mhz === freq
    const from = (fits: (t: (typeof talk)[number]) => boolean) => talk.findIndex((t, i) => i >= at && fits(t))
    // Two sectors can share a name and a tower can share its frequency with the CTAF, so the pair decides first.
    const next = [from((t) => named(t) && tuned(t)), from(tuned), from(named)].find((i) => i >= 0) ?? -1
    if (next >= 0) at = next
    talk[at]?.steps.push(s)
  }
  const spaces = plan.airspace.map((hit): Extract<Stop, { kind: 'airspace' }> & { key: number } => ({ id: hit.id, kind: 'airspace', nm: hit.enterNm, hit, key: hit.enterNm < 1 ? -0.5 : hit.enterNm + 0.05 }))
  return [...talk, ...spaces].sort((a, b) => a.key - b.key)
}

const rad = Math.PI / 180
function nmBetween(a: LatLon, b: LatLon) {
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 6880 * Math.asin(Math.sqrt(h))
}
/** Where the aeroplane is that far along the route. */
export function along(plan: FlightPlan, nm: number): AircraftState {
  const line = plan.line
  let left = Math.max(0, nm), p = line[0]
  for (let i = 1; i < line.length; i++) {
    const d = nmBetween(line[i - 1], line[i])
    if (left <= d) { const f = d ? left / d : 0; p = { lat: line[i - 1].lat + (line[i].lat - line[i - 1].lat) * f, lon: line[i - 1].lon + (line[i].lon - line[i - 1].lon) * f }; break }
    left -= d; p = line[i]
  }
  let sum = 0, leg = plan.legs[0]
  for (const l of plan.legs) { leg = l; sum += l.distanceNm; if (nm < sum) break }
  const ground = nm <= 0.5 ? plan.departure.elevFt : nm >= plan.distanceNm - 0.5 ? plan.destination.elevFt : null
  return { ...p, altFt: ground ?? plan.altitudeFt, hdg: Math.round(leg?.magCourse ?? 360) || 360, phase: ground === null ? 'cruise' : 'ramp' }
}
/** Map zoom that shows the whole route in a box of this many pixels. */
export function fitZoom(line: LatLon[], w: number, h: number): number {
  const merc = (lat: number) => Math.asinh(Math.tan(lat * rad)) / Math.PI / 2
  const lat = line.map((p) => p.lat), lon = line.map((p) => p.lon)
  const x = (Math.max(...lon) - Math.min(...lon)) / 360, y = merc(Math.max(...lat)) - merc(Math.min(...lat))
  return Math.max(3.5, Math.min(11, Math.log2(Math.min((w * 0.76) / 512 / Math.max(x, 1e-5), (h * 0.7) / 512 / Math.max(y, 1e-5)))))
}
/** Middle of the route's box, so the whole of it is in view. */
export function middle(plan: FlightPlan): AircraftState {
  return along(plan, plan.distanceNm / 2)
}

export const spanTime = (min: number) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() }
export const altitude = (ft: number) => (ft >= 18000 ? `FL${Math.round(ft / 100)}` : `${ft.toLocaleString('en-US')} ft`)
export const SPACE: Record<string, string> = { A: 'Class A', B: 'Class B', C: 'Class C', D: 'Class D', TRSA: 'TRSA', RESTRICTED: 'Restricted area', PROHIBITED: 'Prohibited area', WARNING: 'Warning area', MOA: 'MOA', ALERT: 'Alert area', NSA: 'National security area', 'MODE-C': 'Mode C veil', SFRA: 'Special flight rules area', SATR: 'Special air traffic rules area' }
export const spaceName = (h: AirspaceHit) => (h.type.length === 1 || !h.name.toLowerCase().includes((SPACE[h.type] ?? h.type).toLowerCase()) ? `${h.name.replace(/\s+class\s+[a-e]$/i, '')} ${SPACE[h.type] ?? h.type}`.trim() : h.name)

/** A printed card can end up in a cockpit, so it says which parts are invented. */
export const EXAMPLES_NOTE = 'Squawk codes, altimeter settings, ATIS letters and taxi routes in these calls are examples. Use the ones you’re given.'
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
type Say = (text: string) => string
/** Plain text for the clipboard. */
export function cardText(plan: FlightPlan, stops: Stop[], say: Say): string {
  const out = [`${plan.departure.ident} to ${plan.destination.ident}, ${plan.rules}, ${altitude(plan.altitudeFt)}`, `${Math.round(plan.distanceNm)} nm, ${spanTime(plan.eteMin)}. ${plan.scenario.aircraft.callsign}`, `Route: ${plan.points.map((p) => p.ident).join(' ')}`, '']
  for (const s of stops) {
    if (s.kind === 'airspace') out.push(`* ${spaceName(s.hit)}, ${s.hit.floor} to ${s.hit.ceiling}, ${s.nm < 1 ? 'at departure' : `at ${Math.round(s.nm)} nm`}. ${s.hit.requirement}`, '')
    else {
      out.push(`${s.row.mhz ?? 'look up'}  ${s.row.station}${s.row.expected ? ' (expected)' : ''}`)
      for (const x of s.steps) if (x.type === 'talk') out.push(`   ${say(x.ideal)}`)
      out.push('')
    }
  }
  for (const r of plan.frequencies.filter((f) => f.phase === 'any' && f.mhz)) out.push(`${r.mhz}  ${r.station}`)
  out.push('', EXAMPLES_NOTE, 'Radio Calls. For training only, not for navigation. Check current charts, NOTAMs and frequencies before you fly.')
  return out.join('\n')
}
export type { Scenario }
