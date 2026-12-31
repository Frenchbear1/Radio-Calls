import type { AircraftState, LatLon, Scenario } from '../core/types'
import type { ChartKind } from './faa'
import type { OwnShip } from './ownship'

export interface Talker {
  who: 'you' | 'them'
  /** Where the station is. With 'you' it is who you are talking to; remembered from the last 'them' if left out. */
  at?: LatLon
  /** 0..1. Pass a function to have the map read the meter itself each frame, with no re-rendering. */
  level: number | (() => number)
}

export interface ChartMarker extends LatLon {
  id: string
  label: string
  kind: 'traffic' | 'airport' | 'fix' | 'navaid' | 'station' | (string & {})
  /** Degrees true; turns traffic symbols */
  hdg?: number
}

export interface TrafficFeed {
  /** The whole scenario, even when only some of its steps are being flown */
  scenario: Scenario
  /** Id of the step on screen */
  step: string
  /** Id of the line being transmitted right now, when it isn't the step on screen (a replay) */
  speaking?: string
}

export interface Padding { top: number; right: number; bottom: number; left: number }

export interface ChartMapProps {
  state: AircraftState | null
  /** The aeroplane as it's flown. Without it the aeroplane sits at `state`. */
  own?: OwnShip | null
  /** Centre the chart here instead of on the aeroplane */
  focus?: LatLon | null
  /** False when there's no flight yet */
  plane?: boolean
  route?: LatLon[]
  chart: ChartKind
  /** MapLibre zoom: 9 is about 40 nm across a phone, 14 frames an airport. */
  zoom: number
  icon: Scenario['aircraft']['icon']
  /** Keep the aeroplane centred in the clear area. Default true. */
  follow?: boolean
  talker?: Talker | null
  /** Draw FAA airspace over the chart */
  airspace?: boolean
  markers?: ChartMarker[]
  /** Other aircraft, flown from the scenario. The show-traffic switch in trafficPref.ts hides them. */
  traffic?: TrafficFeed | null
  /** Pixels covered by other things (the radio), so the aeroplane sits in what is left */
  padding?: Padding
  theme: 'light' | 'night'
  onMarker?: (id: string) => void
}

export const NO_PADDING: Padding = { top: 0, right: 0, bottom: 0, left: 0 }
