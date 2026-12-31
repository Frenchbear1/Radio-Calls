import type { LatLon, Scenario } from '../core/types'
import type { Profile } from './geo'

export type Rules = 'VFR' | 'IFR'

import type { Ramp } from './ground'
export type { Ramp }

export interface PlanInput {
  /** What the pilot typed or pasted: "KAPF V157 LAL KLAL", "KTEB..KBDR VFR 3500", or an ICAO "(FPL-...)" message. */
  route: string
  /** These override anything found in the route text. */
  rules?: Rules
  altitudeFt?: number
  /** "N738VT", "Skyhawk 738VT" or an airline-style call sign. */
  callsign?: string
  /** ICAO type designator or plain name: "C172", "Cessna 172S". */
  aircraftType?: string
  tas?: number
  /** VFR only. Default true. */
  flightFollowing?: boolean
  /** Runway the pilot picked instead of the suggested one. */
  runways?: { departure?: string; arrival?: string }
  /** IFR only: an approach name from FlightPlan.approaches, or "visual". */
  approach?: string
  /** Set false to skip the weather request. */
  weather?: boolean
}

export interface Note { level: 'info' | 'caution' | 'stop'; text: string; url?: string }

export interface RoutePoint extends LatLon {
  ident: string
  kind: 'airport' | 'vor' | 'ndb' | 'fix' | 'coordinate'
  name?: string
  /** Airway used to reach this point */
  via?: string
  /** Minimum en route altitude of the airway segment that ends here */
  meaFt?: number
  /** Filled in because of an airway, not typed by the pilot */
  expanded?: boolean
}

export interface Leg {
  from: string; to: string; via?: string
  distanceNm: number
  trueCourse: number
  /** Degrees magnetic, 1-360 */
  magCourse: number
  /** No-wind minutes at TAS */
  eteMin: number
}

export interface Runway {
  id: string; headingTrue: number; headingMag: number; lengthFt: number; rightTraffic: boolean; ils: boolean
  lat: number; lon: number; paved: boolean
}
export interface RunwayChoice extends Runway {
  headwindKt?: number; crosswindKt?: number
}

export type FreqKind = 'ATIS' | 'ASOS' | 'AWOS' | 'CD' | 'GND' | 'TWR' | 'CTAF' | 'UNIC' | 'APP' | 'DEP' | 'CLB' | 'CLC' | 'TRSA' | 'CTR' | 'FSS'
export interface RawFreq { kind: FreqKind; mhz: number; sector: string; provider: string }

export interface Airport extends LatLon {
  ident: string; faaId: string; name: string; city: string; state: string
  elevFt: number; artcc: string; towered: boolean
  /** Spoken name for tower/ground, or for the CTAF at non-towered fields */
  spoken: string
  /** Approach facility that serves it, "Fort Myers" */
  approachName: string
  patternAltFt: number
  publicUse: boolean
  runways: Runway[]
  freqs: RawFreq[]
}

export interface Weather {
  station: string; raw: string; observed: string
  /** Degrees true; null when variable or calm */
  windDir: number | null; windKt: number; gustKt?: number
  visSm?: string; ceilingFt?: number; clouds: string; /** Rain, mist and the like, in words */ falling?: string; tempC?: number; dewC?: number
  altimeter?: string
  category?: 'VFR' | 'MVFR' | 'IFR' | 'LIFR'
  taf?: string
}

export type AirspaceType =
  | 'A' | 'B' | 'C' | 'D' | 'TRSA' | 'RESTRICTED' | 'PROHIBITED' | 'WARNING' | 'MOA' | 'ALERT' | 'NSA'
  | 'MODE-C' | 'SFRA' | 'SATR'

export interface AirspaceHit {
  id: string
  type: AirspaceType
  name: string
  floor: string; ceiling: string
  floorFt: number; ceilingFt: number
  /** Along-route distance, nm */
  enterNm: number; exitNm: number
  enter: LatLon; exit: LatLon
  altitudeFt: number
  /** What the pilot must have before entering. One or two plain sentences. */
  requirement: string
  need: 'clearance' | 'two-way' | 'permission' | 'equipment' | 'procedure' | 'awareness'
  schedule?: string
  url: string
  source: string
}
export interface AirspaceNear { type: AirspaceType; name: string; atNm: number; text: string }

export interface FreqRow {
  id: string
  role: 'weather' | 'clearance' | 'ground' | 'tower' | 'ctaf' | 'departure' | 'approach' | 'center' | 'fss' | 'guard'
  station: string
  /** Undefined = not in the data. Show `note`. */
  mhz?: string
  /** ATC may use another sector: show "expected" */
  expected: boolean
  phase: 'departure' | 'enroute' | 'arrival' | 'any'
  atNm: number
  note?: string
  /** True only when the live FAA service gave this frequency. False = saved data: show "check the chart supplement". */
  confirmed: boolean
  source: string
  date: string
}

export interface SourceInfo { name: string; date: string; live: boolean; url?: string }

export interface FlightPlan {
  id: string
  title: string
  rules: Rules
  altitudeFt: number
  tas: number
  flightFollowing: boolean
  aircraft: Scenario['aircraft']
  points: RoutePoint[]
  legs: Leg[]
  /** For drawing on the chart */
  line: LatLon[]
  distanceNm: number
  eteMin: number
  profile: Profile
  departure: Airport
  destination: Airport
  runways: { departure: string; arrival: string; departureOptions: RunwayChoice[]; arrivalOptions: RunwayChoice[] }
  /** IFR: published approaches at the destination, best match for the runway first */
  approaches: string[]
  /** Ramps at each end, likeliest first. Empty where nobody has surveyed the pavement. */
  ramps: { departure: Ramp[]; arrival: Ramp[]; from?: string; to?: string }
  /** The same flight from or to a different ramp */
  withRamps: (from?: string, to?: string) => FlightPlan
  approach?: string
  weather: { departure?: Weather; destination?: Weather }
  airspace: AirspaceHit[]
  /** Passed over or under without entering */
  nearby: AirspaceNear[]
  frequencies: FreqRow[]
  scenario: Scenario
  notes: Note[]
  sources: SourceInfo[]
}

export interface PlanIssue { token?: string; message: string; suggestion?: string }
/** Thrown by buildPlan when the route can't be worked out. `message` is ready to show. */
export class PlanError extends Error {
  issues: PlanIssue[]
  constructor(issues: PlanIssue[]) {
    super(issues.map(i => i.message + (i.suggestion ? ' ' + i.suggestion : '')).join('\n'))
    this.name = 'PlanError'
    this.issues = issues
  }
}
export type Progress = (p: { step: string; done: number; of: number }) => void
