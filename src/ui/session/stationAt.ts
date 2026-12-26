import type { LatLon, Role } from '../../core/types'

/* Where each center's building is, to the nearest few miles: enough to point the right way on the chart. */
const CENTER: Record<string, [number, number]> = {
  Albuquerque: [35.17, -106.57], Atlanta: [33.38, -84.3], Boston: [42.74, -71.48], Chicago: [41.78, -88.33], Cleveland: [41.3, -82.21], Denver: [40.19, -105.13],
  'Fort Worth': [32.83, -97.07], Houston: [29.96, -95.33], Indianapolis: [39.74, -86.28], Jacksonville: [30.7, -81.91], 'Kansas City': [38.88, -94.79], 'Los Angeles': [34.6, -118.08],
  Memphis: [35.07, -89.96], Miami: [25.82, -80.32], Minneapolis: [44.64, -93.15], 'New York': [40.78, -73.1], Oakland: [37.54, -122.02], 'Salt Lake': [40.79, -111.95],
  Seattle: [47.29, -122.19], Washington: [39.1, -77.54], Anchorage: [61.23, -149.78], Honolulu: [21.32, -157.92],
}
/** Where a voice comes from. Centers sit in their own building; everyone else is at the airport. Someone inside the airplane has no place on the chart. */
export function stationAt(role: Role, station: string, field?: LatLon): LatLon | undefined {
  if (role === 'traffic' || role === 'crew' || role === 'company' || role === 'pilot') return undefined
  if (role === 'center') { const c = Object.keys(CENTER).find((k) => station.startsWith(k)); if (c) return { lat: CENTER[c][0], lon: CENTER[c][1] } }
  return field
}
