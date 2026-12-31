import type { AircraftState, LatLon } from '../../core/types'
import { distanceNm } from '../../map/geo'

/**
 * Flying to or from somewhere, you should be able to see it. In the air the chart opens out until the
 * scenario's airport is in view, and closes in as you get near. Never closer than the scenario asks.
 */
export function zoomToSee(own: number, at: AircraftState, field?: LatLon): number {
  // On the ground you need to see the ramp and the taxiways, whatever suits the rest of the flight
  if (['ramp', 'taxi', 'runway'].includes(at.phase)) return own < 12 ? 14.2 : own
  if (!field) return own
  const nm = distanceNm(at, field)
  if (nm < 0.5 || nm > 60) return own // over the field, or it isn't part of the picture
  // room beside the plane: the chart shares the screen with the radio
  const side = innerWidth > innerHeight, room = Math.min(side ? innerWidth - 440 : innerWidth, side ? innerHeight : innerHeight * 0.5) * 0.3
  const fit = Math.log2((360 * 60 * room) / (512 * nm * Math.cos((at.lat * Math.PI) / 180)))
  return Math.min(own, Math.max(7.5, Math.floor(fit * 4) / 4))
}

/** On a planned flight: the taxiways on the ground, the field and its pattern near either end, open country in between. */
export function zoomAlong(own: number, at: AircraftState, route: LatLon[] = []): number {
  if (['ramp', 'taxi', 'runway'].includes(at.phase)) return 14.2
  const nm = Math.min(...[route[0], route[route.length - 1]].filter(Boolean).map((p) => distanceNm(at, p)))
  return Math.max(own, nm < 1.5 ? 11.9 : nm < 4 ? 11.75 : nm < 9 ? 11 : own)
}
