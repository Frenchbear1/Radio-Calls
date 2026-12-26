/**
 * Flies a scenario's traffic. The clock belongs to the learner: at each step an aircraft arrives at its anchor together
 * with the learner's own aeroplane, then drifts on at real speed for a short way and eases to a stop, so what was said
 * on the radio stays true however long the learner thinks. It never jumps, and holds back rather than pass through anyone.
 */
import type { AircraftState, LatLon, Step, TrafficAircraft } from '../core/types'
import type { Airport } from '../map/data'
import { distanceNm, localFrame, NM_M } from '../map/geo'
import { onGround } from '../map/path'
import { perfOf, type Perf } from './perf'
import { along, stripNear, trueHdg, type Strip } from './runway'
import { connect, duration, lap, onward, poseFrom, sample, thenOn, trackOf, type TPose, type Track } from './track'
import { clockCalls, fits, names } from './words'

type Me = LatLon & { altFt: number; hdg?: number }
export interface Own {
  /** The learner's position a fraction (0..1) of the way through the move to this step */
  at: (f: number) => Me
  ms: number
}

interface Live {
  d: TrafficAircraft; perf: Perf; strip: Strip | null
  anchors: { i: number; s: AircraftState }[]
  track: Track | null; tau: number
  /** Moving into this step: from tau0 to tau1 while the learner's aeroplane moves */
  move: { from: number; to: number; warp: number; ms: number; now: number } | null
  limit: number; free: boolean
  here: AircraftState | null   // the anchor at the current step
  phase: AircraftState['phase']
  pose: TPose | null; alpha: number; want: 0 | 1
  climbing: -1 | 0 | 1
}
export interface Shown { d: TrafficAircraft; pose: TPose; alpha: number; climbing: -1 | 0 | 1 }

const eased = (f: number) => (f < 0.5 ? 2 * f * f : 1 - 2 * (1 - f) * (1 - f))
const GAP_NM = 0.3, GAP_FT = 400
/** Seconds on screen for so many seconds of flying: the same squeeze the learner's own aeroplane gets */
const squeeze = (s: number) => 1000 * Math.min(8, 1.2 + 0.95 * Math.log2(1 + s / 8))

export class TrafficSim {
  readonly steps: readonly Step[]
  readonly list: readonly TrafficAircraft[]
  private live: Live[]
  private me: (AircraftState | null)[] = []
  private index = -1
  private t0 = 0
  private own: Own | null = null
  private learner: AircraftState | null = null
  /** Reduced motion: aircraft sit where the step puts them */
  still = false

  constructor(steps: readonly Step[], list: readonly TrafficAircraft[], airports: Airport[]) {
    this.steps = steps
    this.list = list
    let me: AircraftState | null = steps.find(s => s.state)?.state ?? null
    for (const s of steps) { me = s.state ?? me; this.me.push(me) }
    this.live = list.map(d => {
      const perf = perfOf(d), anchors = d.anchors.map(({ step, ...s }) => ({ i: steps.findIndex(x => x.id === step), s: s as AircraftState })).filter(a => a.i >= 0).sort((a, b) => a.i - b.i)
      return { d, perf, anchors, strip: anchors.length ? stripNear(airports, d.runway, anchors[anchors.length - 1].s) : null, track: null, tau: 0, move: null, limit: 0, free: false, here: null, phase: 'cruise', pose: null, alpha: 0, want: 0, climbing: 0 }
    })
  }

  /** Go to a step. `own` describes the learner's aeroplane on its way there. */
  enter(stepId: string, now: number, own?: Own): boolean {
    const i = this.steps.findIndex(s => s.id === stepId)
    if (i < 0 || i === this.index) return false
    const next = i === this.index + 1 && !this.still
    const world = next ? this.leg(this.index, i) : 0
    this.index = i
    this.learner = this.me[i]
    this.t0 = now
    const moves = own && own.ms > 0
    const me = this.me[i], fixed: Me = me ? { ...me, hdg: trueHdg(me) } : { lat: 0, lon: 0, altFt: 0 }
    this.own = moves ? own : { at: () => fixed, ms: 0 }
    for (const a of this.live) this.start(a, i, next, world)
    if (this.still) this.finish()
    return true
  }

  /** Real seconds the learner's aeroplane takes between two steps */
  private leg(from: number, to: number): number {
    const a = this.me[from], b = this.me[to]
    if (!a || !b || a === b) return 0
    const kt = onGround(b) ? 14 : Math.max(50, b.ktas ?? 100)
    return (distanceNm(a, b) / kt) * 3600
  }

  private start(a: Live, i: number, next: boolean, world: number) {
    const k = a.anchors.findLastIndex(x => x.i <= i)
    const go = (from: number, to: number) => { a.move = { from, to, warp: 1, now: from, ms: Math.max(this.own!.ms, to > from ? squeeze(to - from) : 0, 300) } }
    if (k < 0) { a.move = null; a.want = 0; a.alpha = 0; a.pose = null; a.here = null; return }
    const last = a.anchors[k], here = last.i === i ? last.s : null, following = a.anchors[k + 1]
    // You moved on before it got there: it still flies the rest of the way first
    const cut = a.move, was = a.here
    a.here = here; a.want = 1
    const flying = next && a.pose !== null && a.alpha > 0
    if (here) {
      const end = poseFrom(here, a.perf)
      a.phase = here.phase
      if (flying) { a.track = connect(a.pose!, end, a.d, a.perf, a.strip); go(0, duration(a.track)) }
      else {
        // Seen for the first time: it comes in along its own track rather than popping up at a standstill
        const back = end.ground || !next ? 0 : (end.kt / 3600) * Math.min(600, Math.max(35, world)) * NM_M, f = localFrame(end), h = (end.hdg * Math.PI) / 180
        const start: TPose = { ...end, ...f.from(-Math.sin(h) * back, -Math.cos(h) * back) }
        a.track = trackOf(back ? [start, end] : [end]); a.alpha = 0
        go(0, duration(a.track))
      }
      a.pose = sample(a.track, 0)
    } else {
      if (!flying || !a.track) {
        a.phase = last.s.phase
        a.track = this.after(a, poseFrom(last.s, a.perf), following)
        let seconds = 0
        for (let n = last.i; n < i; n++) seconds += this.leg(n, n + 1)
        a.tau = Math.min(seconds, following ? duration(a.track) * 0.85 : Infinity); a.alpha = 0
        a.pose = sample(a.track, a.tau)
        go(a.tau, a.tau)
      } else {
        let owed = 0
        if (cut) {
          owed = cut.to - cut.now
          if (was) a.track = thenOn(a.track, cut.now, this.after(a, poseFrom(was, a.perf), following))
          a.tau = was ? 0 : cut.now
        }
        const cap = following ? Math.max(a.tau + owed, duration(a.track) * 0.85) : Infinity
        go(a.tau, Math.max(a.tau, Math.min(cap, a.tau + owed + Math.min(300, world))))
      }
    }
    const planned = a.move as Live['move']
    if (planned && planned.to > planned.from) this.keepClear(a)
  }

  /** Same track, different timing: pick the one that stays furthest from the learner's aeroplane. */
  private keepClear(a: Live) {
    const own = this.own!, move = a.move!
    let best = 1, room = -1
    for (const warp of [1, 0.6, 1.7, 0.35, 2.8]) {
      let least = Infinity
      for (let n = 0; n <= 24; n++) { const f = n / 24; least = Math.min(least, roomOf(this.atMove(a, f, warp), own.at(own.ms ? Math.min(1, (f * move.ms) / own.ms) : 1))) }
      if (least > room + 0.05) { room = least; best = warp }
      if (room >= 1.3) break
    }
    move.warp = best
  }
  private atMove(a: Live, f: number, warp: number): TPose {
    const m = a.move!
    return sample(a.track!, m.from + (m.to - m.from) * eased(f) ** warp)
  }

  private after(a: Live, from: TPose, following?: { s: AircraftState }): Track {
    return following ? connect(from, poseFrom(following.s, a.perf), a.d, a.perf, a.strip) : onward(from, a.d, a.perf, a.strip, a.phase)
  }

  /** The move is over: line up what comes next and decide how far it may drift while the learner thinks. */
  private settle(a: Live) {
    const following = a.anchors.find(x => x.i > this.index)
    if (a.here) { a.track = this.after(a, poseFrom(a.here, a.perf), following); a.tau = 0 }
    else a.tau = a.move!.to
    a.move = null
    const p = a.pose!, me = this.learner, range = me ? distanceNm(me, p) : 5
    const nm = a.here ? Math.min(0.25, Math.max(0.03, 0.08 * range)) : 0.4
    a.limit = drifted(a.track!, a.tau, nm)
    if (following) a.limit = Math.min(a.limit, a.tau + (duration(a.track!) - a.tau) * 0.35)
    // Nothing on the radio depends on these any more, so they carry on: background traffic, and a landing roll once it's old news
    a.free = a.d.role === 'ambient' || (!a.here && !following && p.ground)
  }

  /** Reduced motion: put everything in place at once. */
  finish() { for (const a of this.live) { if (a.move) { a.pose = this.atMove(a, 1, 1); this.settle(a); a.limit = a.tau; a.free = false } a.alpha = a.want } }

  /** Advance to `now`. Returns whether anything is still moving. */
  update(now: number, dtMs: number): boolean {
    if (this.index < 0) return false
    if (this.still) { this.finish(); return false }
    const dt = Math.min(0.25, dtMs / 1000)
    let busy = false
    for (const a of this.live) {
      const f = a.move ? Math.min(1, Math.max(0, (now - this.t0) / a.move.ms)) : 1
      // A newcomer shows once the learner's aeroplane is most of the way there
      if (a.alpha !== a.want && !(a.want && a.alpha === 0 && f < 0.4)) { a.alpha = a.want > a.alpha ? Math.min(1, a.alpha + dt / 0.35) : Math.max(0, a.alpha - dt / 0.35); busy = true }
      if (!a.pose || !a.track) continue
      const was = a.pose.altFt
      if (a.move) {
        a.move.now = a.move.from + (a.move.to - a.move.from) * eased(f) ** a.move.warp
        a.pose = sample(a.track, a.move.now); busy = true
        if (f >= 1) this.settle(a)
      } else {
        const end = duration(a.track), left = a.free ? Infinity : a.limit - a.tau
        const rate = a.free ? 1 : Math.max(0, Math.min(1, left / 10))
        if (rate > 0.02 && end > 0) {
          let tau = a.tau + dt * rate
          if (tau >= end && (a.d.then === 'pattern' || a.d.then === 'orbit') && !a.anchors.some(x => x.i > this.index)) {
            if (a.d.then === 'pattern' && a.strip) a.track = lap(a.d, a.strip, a.perf)
            a.limit -= end; tau = 0
          }
          if (tau < end) {
            const p = sample(a.track, tau)
            if (!this.blocked(a, p)) { a.tau = tau; a.pose = p; busy = true }
          } else a.tau = end
        }
      }
      const vs = ((a.pose.altFt - was) / Math.max(0.001, dt)) * 60
      if (busy && !a.move) a.climbing = a.pose.ground ? 0 : vs > 200 ? 1 : vs < -200 ? -1 : 0
      else if (a.move) a.climbing = a.pose.ground ? 0 : a.phase === 'climb' ? 1 : a.phase === 'descent' || a.phase === 'final' ? -1 : 0
      // Parked out of the way or far off: let it go
      if (a.want && !a.here && !a.move && !a.anchors.some(x => x.i > this.index) && this.learner && distanceNm(this.learner, a.pose) > 45) a.want = 0
    }
    return busy
  }

  /** Would this put it on top of the learner, or on a runway the learner is using? */
  private blocked(a: Live, p: TPose): boolean {
    const me = this.learner
    if (!me || !a.pose) return false
    const now = distanceNm(me, a.pose), then = distanceNm(me, p)
    if (then < now) {
      if (onGround(me) && p.ground) { if (then < 0.05) return true }
      else if (then < GAP_NM && Math.abs(p.altFt - me.altFt) < GAP_FT) return true
    }
    if (a.strip && !p.ground && (me.phase === 'runway' || me.phase === 'final')) {
      const mine = along(a.strip, me), its = along(a.strip, p)
      const using = Math.abs(mine.right) < 0.1 && mine.along > -2.5 && mine.along < a.strip.lengthNm && mine.along > its.along - 0.2
      if (using && its.along > -0.7 && its.along < 0.3 && Math.abs(its.right) < 0.1 && p.altFt - a.strip.elevFt < 300 && its.along < mine.along + 0.7) return true
    }
    return false
  }

  shown(): Shown[] { return this.live.flatMap(a => (a.pose && a.alpha > 0 ? [{ d: a.d, pose: a.pose, alpha: a.alpha, climbing: a.climbing }] : [])) }
  /** Something is on its way to a new place, rather than drifting */
  get moving() { return this.live.some(a => a.move !== null || a.alpha !== a.want) }
  /** Named aircraft within so many miles of the learner that this step, or one just before it, talks about */
  near(nm: number): LatLon[] {
    return this.live.flatMap(a => {
      const p = a.here ?? (a.want && a.anchors.some(x => x.i < this.index && x.i >= this.index - 2) ? a.pose : null)
      return p && a.d.role === 'story' && this.learner && distanceNm(p, this.learner) <= nm ? [p] : []
    })
  }
  poseOf(id: string): TPose | null { return this.live.find(a => a.d.id === id)?.pose ?? null }
  /** Whoever is transmitting in this step */
  speaker(stepId: string): TrafficAircraft | undefined { return this.list.find(d => d.speaks?.includes(stepId)) }

  /** The aircraft a controller points out in a step, once the step is on screen. */
  called(stepId: string): TrafficAircraft | undefined {
    const i = this.steps.findIndex(s => s.id === stepId), s = this.steps[i]
    if (s?.type !== 'hear' || ['traffic', 'pilot', 'atis', 'crew', 'company'].includes(s.role)) return undefined
    const here = this.live.filter(a => a.d.role === 'story' && a.anchors.some(x => x.i === i)), me = this.me[i]
    if (!here.length || !me || !/\btraffic\b|follow|o'clock|behind/i.test(s.text)) return undefined
    const c = clockCalls(s.text)[0], at = (a: Live) => a.anchors.find(x => x.i === i)!.s
    if (c) return here.map(a => ({ a, m: fits(c, me, at(a)).miss })).sort((x, y) => x.m - y.m)[0].a.d
    return (here.find(a => names(s.text, a.d)) ?? (here.length === 1 ? here[0] : undefined))?.d
  }
}

/** The time at which it has covered so many miles from `tau` */
function drifted(k: Track, tau: number, nm: number): number {
  let p = sample(k, tau), t = tau, left = nm
  for (let i = 0; i < k.p.length; i++) {
    if (k.t[i] <= tau) continue
    const d = distanceNm(p, k.p[i])
    if (d >= left) return t + ((k.t[i] - t) * left) / d
    left -= d; p = k.p[i]; t = k.t[i]
  }
  // A lap or a hold carries on round
  return t + (left / Math.max(30, p.kt)) * 3600
}
/** Separation as a multiple of the minimum gap: 1 is just enough. On the ground only distance counts. */
function roomOf(p: TPose, m: Me): number {
  const d = distanceNm(p, m)
  return p.ground ? d / 0.05 : Math.max(d / GAP_NM, Math.abs(p.altFt - m.altFt) / GAP_FT)
}
