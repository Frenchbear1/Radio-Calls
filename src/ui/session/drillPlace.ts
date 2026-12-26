import type { AircraftState, HearStep, LatLon, TalkStep } from '../../core/types'
import { stationAt } from './stationAt'

/* Drills name a city. For each airport: its middle, its elevation, and an open spot clear of the runways to start from. */
const CITY: Record<string, { at: [number, number]; elev: number; spot: [number, number] }> = {
  Miami: { at: [25.796, -80.2897], elev: 8, spot: [25.798, -80.2837] },
  Tampa: { at: [27.9755, -82.5332], elev: 26, spot: [27.9813, -82.5332] },
  Orlando: { at: [28.4294, -81.309], elev: 96, spot: [28.4352, -81.309] },
  Savannah: { at: [32.1266, -81.2], elev: 50, spot: [32.1246, -81.1935] },
  Charleston: { at: [32.8962, -80.0382], elev: 46, spot: [32.8999, -80.0328] },
  Jacksonville: { at: [30.4925, -81.6878], elev: 30, spot: [30.4975, -81.6844] },
  Atlanta: { at: [33.6367, -84.4281], elev: 1026, spot: [33.6425, -84.4281] },
  Memphis: { at: [35.0438, -89.9763], elev: 341, spot: [35.0388, -89.9799] },
  Nashville: { at: [36.1245, -86.6782], elev: 599, spot: [36.1296, -86.6746] },
  Houston: { at: [29.9844, -95.3414], elev: 97, spot: [29.9902, -95.3414] },
  Immokalee: { at: [26.4279, -81.4035], elev: 37, spot: [26.4334, -81.4013] },
  Okeechobee: { at: [27.2628, -80.8498], elev: 34, spot: [27.2665, -80.8448] },
  Arcadia: { at: [27.1956, -81.8373], elev: 63, spot: [27.2014, -81.8373] },
  'La Belle': { at: [26.7442, -81.4326], elev: 20, spot: [26.75, -81.4326] },
  Airglades: { at: [26.7352, -81.0511], elev: 20, spot: [26.741, -81.0511] },
}
const cityOf = (text: string) => CITY[Object.keys(CITY).find((k) => text.includes(k)) ?? 'Tampa']
export const cityAt = (text: string): LatLon => { const [lat, lon] = cityOf(text).at; return { lat, lon } }

/** One made-up frequency per kind of facility, so ground sounds like ground. */
const FREQ: Partial<Record<HearStep['role'], string>> = { ground: '121.9', clearance: '118.6', tower: '118.3', approach: '120.6', departure: '119.7', center: '134.2', traffic: '122.8' }

/** Where a drill happens: parked at that airport while you're on the ground, a few miles out once you're flying. */
export function drillPlace(d: { hear: HearStep; talk: TalkStep }): { state: AircraftState; from: LatLon | undefined; freq: string; zoom: number } {
  const city = cityOf(`${d.hear.station} ${d.hear.text}`), [lat, lon] = city.at
  const ground = d.hear.role === 'ground' || d.hear.role === 'clearance' || /line up and wait|cleared for takeoff/.test(d.hear.text)
  const state: AircraftState = ground
    ? { lat: city.spot[0], lon: city.spot[1], altFt: city.elev, hdg: 50, phase: 'ramp' }
    : { lat: lat - 0.07, lon: lon - 0.08, altFt: d.hear.role === 'tower' || d.hear.role === 'traffic' ? 1200 : 2500, hdg: 50, phase: 'cruise' }
  return { state: { ...state, ...(d.hear.state ?? d.talk.state) }, from: stationAt(d.hear.role, d.hear.station, { lat, lon }), zoom: ground ? 12.75 : 10, freq: d.hear.freq ?? d.talk.freq ?? FREQ[d.hear.role] ?? '120.6' }
}
