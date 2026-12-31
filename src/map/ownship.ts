/**
 * The learner's own aeroplane. It flies real paths at real speeds on a clock that can be sped up, and never jumps
 * except when it's put somewhere new. No DOM in here: a page drives it with update() and the chart reads pose.
 */
import type { AircraftState, LatLon } from '../core/types'
import { perfOf, turnRadius, type Perf } from '../traffic/perf'
import { trueHdg } from '../traffic/runway'
import { duration, sample, trackOf, type TPose, type Track } from '../traffic/track'
import type { AirportSurface } from './faa'
import { alongGreatCircle, bearing, destination, distanceNm, localFrame, norm360, turn } from './geo'
import { onGround, routeBetween, turningPath } from './path'
import { taxiRoute } from './taxi'

type Craft = { type: string; icon: 'single' | 'twin' | 'jet' | 'heavy' | 'heli' | 'glider'; ktas?: number }
type Spot = LatLon & { hdg: number }
const TAXI_KT = 15

export function ownPerf(a: Craft): Perf {
  const p = perfOf(a), cruise = a.ktas ?? p.cruise
  return { ...p, cruise, climb: Math.min(p.climb, cruise * 0.85) }
}
export function ownPose(s: AircraftState, p: Perf): TPose {
  const ground = onGround(s)
  const kt = ground ? 0 : s.ktas ?? (s.phase === 'final' ? p.final : s.phase === 'pattern' ? p.downwind : s.phase === 'approach' ? Math.min(p.cruise, p.downwind * 1.1) : s.phase === 'climb' ? p.climb : p.cruise)
  return { lat: s.lat, lon: s.lon, altFt: s.altFt, hdg: trueHdg(s), kt, ground }
}
/** Two steps in one place are one place, even if the second has a new heading or altitude to say. */
export const elsewhere = (a: AircraftState, b: AircraftState) => a !== b && distanceNm(a, b) > (onGround(a) || onGround(b) ? 0.004 : 0.3)

/** Turn, straight, turn. Tightens up when there's little room, and never goes round in a circle to line up. */
function curved(a: Spot, b: Spot, radiusM: number): Spot[] {
  const f = localFrame(a), end = f.to(b), d = Math.hypot(...end)
  for (const r of [radiusM, radiusM * 0.7, radiusM * 0.45]) { // room for a steeper turn, but not a tighter one than that
    const c = turningPath([0, 0], a.hdg, end, b.hdg, r)
    if (!c) continue
    let swung = 0
    for (let i = 1; i < c.pts.length; i++) swung += Math.abs(turn(c.pts[i - 1][2], c.pts[i][2]))
    if (swung < 265 && c.length < d * 2 + r) return c.pts.map(([x, y, h]) => ({ ...f.from(x, y), hdg: norm360(h) }))
  }
  const R = Math.PI / 180, u = [Math.sin(a.hdg * R), Math.cos(a.hdg * R)], v = [Math.sin(b.hdg * R), Math.cos(b.hdg * R)]
  const ess = (k: number) => withHeadings(Array.from({ length: 41 }, (_, i) => {
    const s = i / 40, h1 = (s ** 3 - 2 * s ** 2 + s) * k, h2 = 3 * s ** 2 - 2 * s ** 3, h3 = (s ** 3 - s ** 2) * k
    return [h1 * u[0] + h2 * end[0] + h3 * v[0], h1 * u[1] + h2 * end[1] + h3 * v[1]] as const
  }).map(([x, y]) => f.from(x, y)), a.hdg, b.hdg)
  const swing = (p: Spot[]) => p.reduce((n, q, i) => n + (i ? Math.abs(turn(p[i - 1].hdg, q.hdg)) : 0), 0)
  return [0.7, 0.45, 0.25].map(q => ess(d * q)).reduce((m, p) => (swing(p) < swing(m) - 15 ? p : m))
}
function withHeadings(p: LatLon[], first?: number, last?: number): Spot[] {
  return p.map((q, i) => ({ ...q, hdg: i === 0 && first !== undefined ? first : i === p.length - 1 && last !== undefined ? last : bearing(p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]) }))
}
/** Evenly spaced, with `s` = miles from the start */
function spaced(p: Spot[], gap: number): (Spot & { s: number })[] {
  const at = [0]
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + distanceNm(p[i - 1], p[i]))
  const len = at[at.length - 1], n = Math.max(2, Math.min(900, Math.ceil(len / gap)))
  let k = 0
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = (len * i) / n
    while (k < p.length - 2 && at[k + 1] < s) k++
    const a = p[k], b = p[k + 1], f = Math.min(1, Math.max(0, (s - at[k]) / (at[k + 1] - at[k] || 1)))
    return { s, lat: a.lat + (b.lat - a.lat) * f, lon: norm360(a.lon + turn(a.lon, b.lon) * f + 180) - 180, hdg: norm360(a.hdg + turn(a.hdg, b.hdg) * f) }
  })
}

function taxi(from: TPose, end: TPose, pavement: AirportSurface[]): Track | null {
  const d = distanceNm(from, end), way = bearing(from, end)
  const along = Math.abs(turn(from.hdg, end.hdg)) < 20 && Math.abs(turn(from.hdg, way)) < 20 // down a runway
  let line: Spot[] | null = along ? [{ ...from, hdg: from.hdg }, end] : null
  if (!line) for (const s of pavement) { const p = taxiRoute(from, end, s); if (p && p.length > 1) { line = withHeadings(p, undefined, end.hdg); break } }
  if (!line) line = d < 0.15 ? curved(from, end, 22) : null
  if (!line) return null
  const pts = spaced(line, 0.003), len = pts[pts.length - 1].s, start = Math.max(4, from.kt)
  // Look a few metres either way so corners are turned, not snapped
  const hdg = (i: number) => (i < 2 || i > pts.length - 3 ? pts[i].hdg : bearing(pts[i - 2], pts[i + 2]))
  return trackOf(pts.map((q, i) => ({ lat: q.lat, lon: q.lon, altFt: end.altFt, hdg: hdg(i), ground: true, kt: Math.min(Math.max(TAXI_KT, start - q.s * 250), start + q.s * 600, 4 + (len - q.s) * 600) })))
}

/** The way from where it is to a step's position, or null when only a jump would do. */
export function legTo(from: TPose, to: AircraftState, perf: Perf, route: LatLon[] = [], pavement: AirportSurface[] = []): Track | null {
  const end = ownPose(to, perf), d = distanceNm(from, end)
  if (d > 2500 || (end.ground && d > 25)) return null
  if (from.ground && end.ground) return taxi(from, end, pavement)
  const r = (kt: number, tight = false) => turnRadius(kt, tight)
  let line: Spot[], lift = 0, roll = 0
  if (from.ground) {
    // Down the runway, straight out until there's height to turn, then on the way
    lift = Math.min(perf.takeoffRoll, d * 0.5)
    const clear = Math.min(d * 0.45, Math.max(lift + 0.5, 0.9)), turnAt = { ...destination(from, from.hdg, clear), hdg: from.hdg }
    line = [from, ...curved(turnAt, end, r(perf.climb))]
  } else if (end.ground) {
    // Onto a final long enough to be stable, down to the runway, and roll out
    roll = Math.min(perf.landRoll, d * 0.45)
    const back = norm360(end.hdg + 180), off = Math.abs(turn(from.hdg, end.hdg)), out = d * Math.cos((turn(back, bearing(end, from)) * Math.PI) / 180)
    const on = off < 12 && Math.abs(Math.sin((turn(back, bearing(end, from)) * Math.PI) / 180) * d) < 0.06
    const fix = { ...destination(end, back, roll + (on ? 0.1 : Math.max(0.35, Math.min(perf.wide * 0.9, out > roll + 0.6 ? (out - roll) * 0.6 : perf.wide * 0.9)))), hdg: end.hdg }
    line = on ? [from, end] : [...curved(from, fix, r(perf.base, true)), end]
  } else {
    const bends = routeBetween(from, end, route, 1.5)
    line = bends && bends.length > 2 ? withHeadings(bends, from.hdg, undefined)
      : d > 50 ? withHeadings(Array.from({ length: 97 }, (_, i) => alongGreatCircle(from, end, i / 96)), from.hdg)
      : curved(from, end, r(Math.max(from.kt, end.kt), to.phase === 'pattern' || to.phase === 'final'))
  }
  const rough = line.reduce((n, p, i) => n + (i ? distanceNm(line[i - 1], p) : 0), 0)
  const pts = spaced(line, Math.max(0.02, rough / 700)), len = pts[pts.length - 1].s, touch = len - roll
  const a0 = from.altFt, a1 = end.altFt, rise = a1 - a0
  const alt = (s: number) => {
    if (roll) return s >= touch ? a1 : Math.min(a0, a1 + Math.max(318, (a0 - a1) / Math.max(0.1, touch)) * (touch - s))
    if (s <= lift) return a0
    if (rise > 0) return Math.min(a1, a0 + (s - lift) * Math.max(rise / Math.max(0.05, len - lift), to.phase === 'climb' ? 0 : perf.climbFtNm))
    // Down late enough to be a normal descent, early enough to make it
    return Math.min(a0, a1 + (len - s) * Math.max(-rise / Math.max(0.05, len), to.phase === 'descent' ? 0 : 318))
  }
  const mix = (a: number, b: number, f: number) => a + (b - a) * Math.min(1, Math.max(0, f))
  const kt = (s: number) => {
    if (s < lift) return Math.max(6, perf.climb * 0.85 * Math.sqrt(s / lift))
    if (roll && s > touch) return Math.max(TAXI_KT, perf.final * 0.9 * Math.sqrt(Math.max(0, 1 - (s - touch) / roll)))
    const h = alt(s), up = rise > 60 && h < a1 - 40
    const steady = up ? perf.climb * 1.08 : roll ? perf.final : perf.cruise
    const began = lift ? perf.climb * 0.85 : from.kt, near = Math.min(2.5, len / 2)
    const v = mix(began, steady, (s - lift) / Math.min(roll ? 1 : 0.8, len / 3))
    return roll ? v : mix(end.kt, v, (len - s) / near)
  }
  return trackOf(pts.map(q => ({ lat: q.lat, lon: q.lon, hdg: q.hdg, altFt: alt(q.s), kt: kt(q.s), ground: q.s < lift || (roll > 0 && q.s >= touch) })))
}
/** Straight on, for when there's nowhere in particular to go next */
export const ahead = (p: TPose, nm: number): Track => trackOf([p, { ...p, ...destination(p, p.hdg, nm) }])

/** How much faster than life to fly a hop in a short scenario: a minute of flying in about four seconds, an hour in nine */
export const hurried = (s: number) => Math.max(1, (1.25 * s) / Math.min(9, 1 + 0.95 * Math.log2(1 + s / 8)))
/** How many seconds it may carry on towards the next call while you talk in a short scenario, so what was said stays true */
const shortDrift = (all: number, kt: number) => Math.min(all * 0.35, (0.6 / kt) * 3600)

/** Where it carries on to while you talk in a short scenario. It doesn't start a turn back the other way before anyone has asked for one. */
export function shortWay(from: TPose, next: AircraftState | undefined, perf: Perf, route: LatLon[] = [], pavement: AirportSurface[] = []): { track: Track; until: number; aim: boolean } {
  const track = next && Math.abs(turn(from.hdg, bearing(from, next))) < 100 ? legTo(from, next, perf, route, pavement) : null
  return track ? { track, until: shortDrift(duration(track), Math.max(40, from.kt)), aim: true } : { track: ahead(from, 0.6), until: Infinity, aim: false }
}

export class OwnShip {
  pose: TPose
  /** Goes up each time it's put somewhere rather than flown there */
  jumps = 0
  /** Seconds of flying per second of yours, right now */
  rate = 0
  private track: Track | null = null
  private tau = 0
  private stop = 0
  private want = 1
  private soft = false
  private get arriving() { return !this.soft }
  private arrive: (() => void) | null = null
  private listeners = new Set<() => void>()

  constructor(at: TPose) { this.pose = at }

  /** Called when it starts moving or is moved, so a sleeping chart can wake */
  onMove(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  private tell() { for (const f of this.listeners) f() }

  place(at: TPose) { this.pose = at; this.track = null; this.arrive = null; this.rate = 0; this.jumps++; this.tell() }
  /** Fly this. `arrive` runs once at the end. */
  fly(track: Track, want: number, arrive?: () => void) { this.track = track; this.tau = 0; this.stop = duration(track); this.want = want; this.soft = false; this.arrive = arrive ?? null; this.tell() }
  /** Carry on along this at real speed, easing to a stop by `until` seconds if nothing else happens first. */
  drift(track: Track, until: number) { this.track = track; this.tau = 0; this.stop = Math.min(until, duration(track)); this.want = 1; this.soft = true; this.arrive = null; this.tell() }
  /** It was drifting this way already: go all the way. */
  goOn(want: number, arrive?: () => void) { if (!this.track) { arrive?.(); return } this.stop = duration(this.track); this.want = want; this.soft = false; this.arrive = arrive ?? null; this.tell() }
  set speed(x: number) { this.want = x; this.tell() }
  halt() { this.track = null; this.arrive = null; this.rate = 0 }

  get moving() { return this.track !== null && this.tau < this.stop }
  /** Real seconds left on this leg */
  get seconds() { return this.track ? Math.max(0, this.stop - this.tau) : 0 }
  /** Miles left on this leg */
  get miles() {
    if (!this.track) return 0
    let n = 0, p: LatLon = this.pose
    this.track.t.forEach((t, i) => { if (t > this.tau && t <= this.stop + 0.001) { n += distanceNm(p, this.track!.p[i]); p = this.track!.p[i] } })
    return n
  }
  /** How long the leg it's on takes on screen when it's hurried along between steps. 0 otherwise. */
  get quickMs() { return this.arriving && this.moving && this.want > 1 ? Math.min(9000, 1000 * (this.seconds / this.want + 1.1 * Math.log(this.want))) : 0 }
  /** Where it will be a fraction of the way through that */
  preview(): (f: number) => TPose { const t = this.track, a = this.tau, b = this.stop, p = this.pose; return f => (t ? sample(t, a + (b - a) * f) : p) }

  update(dt: number): void {
    if (!this.track || this.tau >= this.stop) { this.rate = 0; return }
    const left = this.stop - this.tau
    // Fast stretches slow down to real time as they arrive; a drift eases off instead of stopping dead
    const cap = this.soft ? Math.min(1, left / 8) : 1 + left / 1.1
    const goal = Math.min(this.want, cap)
    this.rate = Math.min(cap, this.rate + (goal - this.rate) * (1 - Math.exp(-dt / 0.35)))
    this.tau = this.soft && this.rate < 0.02 && goal < 0.02 ? this.stop : Math.min(this.stop, this.tau + dt * Math.max(this.rate, 0.01))
    this.pose = sample(this.track, this.tau)
    if (this.tau >= this.stop) { this.rate = 0; const f = this.arrive; this.arrive = null; f?.() }
  }
}
