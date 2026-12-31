import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AircraftState, LatLon, Scenario } from '../../core/types'
import { airportsNear, loadAirports } from '../../map/data'
import { loadSurface, type AirportSurface } from '../../map/faa'
import { elsewhere, hurried, legTo, ownPerf, ownPose, OwnShip, shortWay } from '../../map/ownship'
import { onGround } from '../../map/path'
import { variationAt } from '../../map/variation'
import { duration } from '../../traffic/track'

export type Speed = 1 | 5 | 20
export interface Trip { nm: number; min: number }
type At = { state: AircraftState }

/**
 * Flies the aeroplane through a flight's steps. In a planned flight every mile is flown at real speed, faster when asked;
 * in a short scenario the legs between calls are hurried along. Either way it keeps flying while you talk.
 */
export function useShip({ aircraft, steps, route, startAt = 0, real }: { aircraft: Scenario['aircraft']; steps: At[]; route?: LatLon[]; startAt?: number; real: boolean }) {
  const perf = useMemo(() => ownPerf(aircraft), [aircraft])
  const [ship] = useState(() => new OwnShip(ownPose(steps[startAt].state, perf)))
  const [speed, setSpeedState] = useState<Speed>(1)
  const [seen, setSeen] = useState(() => look(ship, steps[startAt].state))
  const at = useRef<{ i: number; nominal: AircraftState; aim: AircraftState | null; arriving: boolean }>({ i: -1, nominal: steps[startAt].state, aim: null, arriving: false })
  const now = useRef({ steps, route, real, speed }); now.current = { steps, route, real, speed }
  const pavement = useRef<AirportSurface[]>([])
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)'), [])

  // The taxiways at every field this flight touches the ground at
  useEffect(() => {
    let live = true
    const ground = steps.map((s) => s.state).filter((s, i, a) => onGround(s) && a.findIndex((x) => Math.abs(x.lat - s.lat) + Math.abs(x.lon - s.lon) < 0.08) === i)
    void loadAirports().then(async (list) => {
      const ids = new Set(ground.flatMap((g) => airportsNear(list, g, 4).slice(0, 1).map((x) => x.airport.local)))
      for (const id of ids) { const s = await loadSurface(id).catch(() => null); if (live && s?.taxiways.length) pavement.current.push(s) }
    }).catch(() => {})
    return () => { live = false; pavement.current = [] }
  }, [aircraft]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Head for wherever the next step is, so the aeroplane is never parked in the sky. */
  const drift = useCallback(() => {
    const { steps, route, real } = now.current, a = at.current
    a.aim = null
    if (onGround(a.nominal) || (still.matches && !real)) return
    const next = steps.slice(a.i + 1).find((s) => elsewhere(a.nominal, s.state))?.state
    if (!real) {
      const w = shortWay(ship.pose, next, perf, route, pavement.current)
      ship.drift(w.track, w.until)
      if (w.aim) a.aim = next!
      return
    }
    const track = next && legTo(ship.pose, next, perf, route, pavement.current)
    if (next && track) {
      ship.drift(track, onGround(next) ? duration(track) * 0.7 : duration(track)) // nobody lands without a clearance
      a.aim = next
    }
  }, [ship, perf, still])

  /** Go to a step. The promise is there only when the radio should wait for the aeroplane to get there. */
  const enter = useCallback((i: number): Promise<void> | undefined => {
    const { steps, route, real, speed } = now.current, a = at.current, to = steps[i].state
    const first = i !== a.i + 1 || a.i < 0
    a.i = i
    if (first) { a.nominal = to; a.arriving = false; ship.place(ownPose(to, perf)); drift(); return }
    if (!elsewhere(a.nominal, to)) { if (onGround(to) && !a.arriving) { a.nominal = to } return }
    a.nominal = to
    const track = a.aim === to ? null : legTo(ship.pose, to, perf, route, pavement.current)
    if (a.aim !== to && (!track || (still.matches && !real))) { ship.place(ownPose(to, perf)); drift(); return }
    return go(track)

    function go(track: ReturnType<typeof legTo>): Promise<void> | undefined {
      a.arriving = true
      let done = () => {}
      const landed = new Promise<void>((r) => { done = r })
      const arrive = () => { a.arriving = false; drift(); done() }
      const fly = (want: number) => { if (track) ship.fly(track, want, arrive); else ship.goOn(want, arrive) }
      fly(1)
      if (!a.arriving) return
      if (real) { ship.speed = speed; return landed }
      ship.speed = hurried(ship.seconds)
    }
  }, [ship, perf, still, drift])

  // The clock. It stops with the page, so nothing happens while you're away.
  useEffect(() => {
    let raf = 0, last = 0, shown = 0
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0
      last = t
      const was = ship.moving
      ship.update(dt)
      if ((ship.moving || was) && (t - shown > 480 || !ship.moving)) { shown = t; setSeen(look(ship, at.current.nominal)) }
    }
    raf = requestAnimationFrame(tick)
    const off = ship.onMove(() => setSeen(look(ship, at.current.nominal)))
    return () => { cancelAnimationFrame(raf); off(); ship.halt() }
  }, [ship])

  const setSpeed = useCallback((x: Speed) => { setSpeedState(x); if (at.current.arriving) ship.speed = x }, [ship])
  /** Straight to the next call: the rest of the leg in a couple of seconds. */
  const skip = useCallback(() => { if (at.current.arriving) ship.speed = Math.max(20, ship.seconds / 1.6) }, [ship])
  return { ship, enter, seen, speed, setSpeed, skip, real }
}
export type Ship = ReturnType<typeof useShip>

/** What the page shows about the aeroplane, a couple of times a second */
function look(ship: OwnShip, s: AircraftState) {
  const p = ship.pose, was = s.phase
  const phase: AircraftState['phase'] = p.ground ? (onGround(s) ? was : 'runway') : onGround(s) ? 'final' : was
  return {
    state: { lat: p.lat, lon: p.lon, altFt: Math.round(p.altFt / 10) * 10, hdg: Math.round((p.hdg - variationAt(p.lat, p.lon) + 720) % 360) || 360, phase } satisfies AircraftState,
    kt: Math.round(p.kt), nm: ship.miles, seconds: ship.seconds, ground: p.ground, to: s,
  }
}
