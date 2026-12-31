/**
 * Does the traffic agree with the radio? One scenario in, a list of problems out. scripts/validate.ts calls trafficProblems();
 * scripts/traffic/audit.ts runs it over every pack and also flies each scenario.
 */
import type { AircraftState, Scenario, TrafficAircraft } from '../../src/core/types.ts'
import { distanceNm, norm360, turn } from '../../src/map/geo.ts'
import { elsewhere, hurried, legTo, ownPerf, ownPose, OwnShip, shortWay } from '../../src/map/ownship.ts'
import { onGround } from '../../src/map/path.ts'
import { perfOf } from '../../src/traffic/perf.ts'
import { along, stripNear, trueHdg, type Strip } from '../../src/traffic/runway.ts'
import { TrafficSim } from '../../src/traffic/sim.ts'
import { clockCalls, fits, names, placesIn, seenFrom, type Place } from '../../src/traffic/words.ts'
import { variationAt } from '../../src/map/variation.ts'
import { airportOf, airports, learnerAt } from './lib.ts'

export interface Problem { error: boolean; at: string; message: string }

/** Lines about other aircraft that rightly have nobody on the chart, with the reason. Key: scenario id > step id, or the whole scenario. */
export const OFF_CHART: Record<string, string> = {
  'ppl-ground-missed-readback-error > s5': 'two stations at once, unreadable',
  'ppl-pattern-no-landing-clearance > s6': 'two stations at once, unreadable',
  'com-special-balloon-encounter': 'balloons: no symbol for them yet',
}
const TALK_ROLES = new Set(['tower', 'approach', 'departure', 'center', 'ground', 'unicom'])
const PHASES = 'ramp taxi runway climb cruise descent pattern approach hold final'.split(' ')
const THEN = 'pattern land depart enroute hold-short taxi-clear orbit'.split(' ')
const skip = (id: string, step: string) => id in OFF_CHART || `${id} > ${step}` in OFF_CHART

export function trafficProblems(sc: Scenario): Problem[] {
  const out: Problem[] = [], say = (error: boolean, at: string, message: string) => out.push({ error, at, message })
  const mine = learnerAt(sc), order = new Map(sc.steps.map((s, i) => [s.id, i])), list = sc.traffic ?? []
  const here = (step: string) => list.flatMap(a => { const k = a.anchors?.find(x => x.step === step); return k ? [{ a, s: k as AircraftState }] : [] })

  const seen = new Set<string>()
  for (const a of list) {
    const at = `traffic ${a.id}`
    if (!a.id || seen.has(a.id)) say(true, at, 'needs its own id')
    seen.add(a.id)
    if (!a.callsign || !a.type) say(true, at, 'needs callsign and type')
    if (!['single', 'twin', 'jet', 'heavy', 'heli', 'glider'].includes(a.icon)) say(true, at, `icon "${a.icon}" is not allowed`)
    if (!['story', 'ambient'].includes(a.role)) say(true, at, `role "${a.role}" is not allowed`)
    if (a.then && !THEN.includes(a.then)) say(true, at, `then "${a.then}" is not allowed`)
    if (!a.anchors?.length) { say(true, at, 'needs at least one anchor'); continue }
    let last = -1
    for (const k of a.anchors) {
      const i = order.get(k.step), here = `${at} @ ${k.step}`
      if (i === undefined) { say(true, here, 'no such step'); continue }
      if (i <= last) say(true, here, 'anchors must follow the order of the steps')
      last = i
      if (!(Math.abs(k.lat) <= 90 && Math.abs(k.lon) <= 180) || !(k.hdg >= 1 && k.hdg <= 360) || typeof k.altFt !== 'number' || !PHASES.includes(k.phase)) { say(true, here, 'needs lat, lon, altFt, hdg 1-360 and a phase'); continue }
      const me = mine.get(k.step)
      if (me) {
        const s = seenFrom(me, k), both = onGround(me) && onGround(k)
        if (both ? s.nm < 0.03 : s.nm < 0.09 && Math.abs(s.above) < 300) say(true, here, `is on top of the learner (${s.nm.toFixed(2)} NM, ${Math.round(s.above)} ft)`)
        if (s.nm > 60) say(false, here, `is ${Math.round(s.nm)} NM from the learner`)
      }
    }
    for (const id of a.speaks ?? []) if (sc.steps[order.get(id) ?? -1]?.type !== 'hear') say(true, at, `speaks in ${id}, which is not a hear step`)
    if (a.runway && !stripNear(airports, a.runway, a.anchors[a.anchors.length - 1]) && airports.some(f => f.id === sc.place.airport)) say(true, at, `no runway ${a.runway} nearby`)
  }

  for (const [n, s] of sc.steps.entries()) {
    if (s.type !== 'hear' || skip(sc.id, s.id) || ['atis', 'crew', 'company', 'pilot'].includes(s.role)) continue
    const me = mine.get(s.id), at = `> ${s.id}`, now = here(s.id)
    if (!me) continue
    const speaker = list.find(a => a.speaks?.includes(s.id))
    if (s.role === 'traffic' && !speaker) say(true, at, `${s.station} transmits but no traffic "speaks" here`)
    // By the clock
    for (const c of TALK_ROLES.has(s.role) ? clockCalls(s.text) : []) {
      if (!now.length) { say(true, at, `traffic called at ${c.clock} o'clock, ${c.miles} miles, but none is placed here`); continue }
      const r = now.map(x => ({ ...x, f: fits(c, me, x.s) })).sort((x, y) => x.f.miss - y.f.miss)[0]
      if (!r.f.ok) say(true, at, `${r.a.callsign} ${r.f.why}`)
    }
    // By the pattern: what a pilot says of himself, or what the controller says about someone else
    const claims: { text: string; who: typeof now }[] = []
    if (s.role === 'traffic') { if (speaker) claims.push({ text: s.text, who: now.filter(x => x.a === speaker) }) }
    else if (TALK_ROLES.has(s.role)) {
      for (const part of s.text.split(/(?<=[a-z\d])\. |, behind /)) {
        const about = /\btraffic\b|\bfollow(ing)?\b|number (two|three)|^(?!\{)[A-Z]\w+ \w*\d\w*,/i.test(part) && !/\bmake|\benter|report|traffic pattern/i.test(part.replace(/.*\b(traffic,|follow)/i, ''))
        if (about && placesIn(part).length) claims.push({ text: part.replace(/^.*?\b(traffic\b|follow(ing)?\b|two,)/i, '$1'), who: now.some(x => names(part, x.a)) ? now.filter(x => names(part, x.a)) : now })
      }
    }
    for (const c of claims) for (const p of placesIn(c.text)) {
      if (!c.who.length) { say(s.role !== 'traffic' || !clearlyOwn(p), at, `"${describe(p)}" is said but nobody is placed here`); continue }
      const why = c.who.map(x => wrong(p, x.a, x.s, sc, me))
      if (!why.includes('')) say(true, at, `${c.who[0].a.callsign} ${why[0]}`)
    }
    if (!now.length && !list.length && TALK_ROLES.has(s.role) && /\btraffic,|\bfollow (the|a) (?!truck|marshal|airport|tracks|vehicle)|number two/i.test(s.text)) say(false, at, 'mentions other aircraft but the scenario has no traffic')
    void n
  }
  return out
}
const clearlyOwn = (p: Place) => p.at === 'miles'
const describe = (p: Place) => (p.at === 'final' ? `${p.nm} mile final` : p.at === 'miles' ? `${p.nm} miles ${p.from ?? ''}` : p.at.replace('-', ' '))

/** Empty when the position fits the words */
function wrong(p: Place, a: TrafficAircraft, s: AircraftState, sc: Scenario, me: AircraftState): string {
  if (p.at === 'miles') {
    // "6 miles north" is from the field, unless it's from you
    const seen = seenFrom(me, s), way = norm360(seen.off + me.hdg)
    if (Math.abs(seen.nm - p.nm) <= Math.max(0.5, p.nm * 0.15) && (p.from === undefined || Math.abs(turn(p.from, way)) <= 35)) return ''
    const f = airportOf(sc.place.airport)
    if (!f) return ''
    const d = distanceNm(f, s), b = norm360(trueBearing(f, s) - variationAt(f.lat, f.lon))
    if (Math.abs(d - p.nm) > Math.max(0.7, p.nm * 0.15)) return `is ${d.toFixed(1)} miles out, said ${p.nm}`
    return p.from !== undefined && Math.abs(turn(p.from, b)) > 35 ? `is ${Math.round(b)} degrees from the field, said ${p.from}` : ''
  }
  const r: Strip | null = stripNear(airports, a.runway, s)
  if (!r) return 'has no runway to check its position against'
  const q = along(r, s), out = -q.along, line = Math.abs(q.right), h = Math.abs(turn(r.hdgTrue, trueHdg(s))), lined = h < 30 && line < 0.2 + Math.max(0, out) * 0.1
  const air = !onGround(s), wide = perfOf(a).wide
  switch (p.at) {
    case 'final': return air && lined && Math.abs(out - p.nm) <= Math.max(0.45, p.nm * 0.2) ? '' : `is ${out.toFixed(1)} from the threshold and ${line.toFixed(1)} off the centerline, said ${p.nm} mile final`
    case 'short-final': return air && lined && out < 1 && out > -0.1 ? '' : `is ${out.toFixed(1)} from the threshold, said short final`
    case 'final-any': return air && lined && out < 12 ? '' : 'is not on final'
    case 'base': return air && h > 55 && h < 125 && out > 0 ? '' : 'is not on base'
    case 'downwind': return air && h > 145 && line > 0.3 && line < wide * 2 ? '' : 'is not on downwind'
    case 'crosswind': return air && h > 55 && h < 125 && q.along > r.lengthNm ? '' : 'is not on crosswind'
    case 'holding-short': return !air && line < 0.15 ? '' : 'is not at the hold line'
  }
}
const trueBearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const k = Math.cos((a.lat * Math.PI) / 180); return norm360((Math.atan2((b.lon - a.lon) * k, b.lat - a.lat) * 180) / Math.PI)
}

/** Flies the whole scenario with a slow learner and watches for jumps, near misses and positions that stop being true. */
export function flyThrough(sc: Scenario, list: TrafficAircraft[], thinkSeconds = 40, rushed = false): Problem[] {
  const out = new Map<string, Problem>(), say = (at: string, message: string) => { if (!out.has(at + message.slice(0, 30))) out.set(at + message.slice(0, 30), { error: true, at, message }) }
  const sim = new TrafficSim(sc.steps, list, airports), mine = learnerAt(sc)
  const perf = ownPerf(sc.aircraft)
  let now = 0, prev: AircraftState | undefined, ship: OwnShip | undefined
  const last = new Map<string, { lat: number; lon: number; hdg: number }>()
  for (const s of sc.steps) {
    const me = mine.get(s.id)
    if (!me) return []
    ship ??= new OwnShip(ownPose(me, perf))
    // The learner's own aeroplane, flown the way the app flies it: hurried to the call, then carrying on at real speed while they talk
    const own = ship, next = sc.steps.slice(sc.steps.indexOf(s) + 1).map(x => mine.get(x.id)).find(x => x && elsewhere(me, x))
    const drift = () => {
      if (onGround(me)) return
      const w = shortWay(own.pose, next, perf, sc.route)
      own.drift(w.track, w.until)
    }
    if (!prev || elsewhere(prev, me)) {
      const k = prev && legTo(own.pose, me, perf, sc.route)
      if (k) { own.fly(k, 1, drift); own.speed = hurried(own.seconds) } else { own.place(ownPose(me, perf)); drift() }
    }
    const quick = own.quickMs
    sim.enter(s.id, now, quick ? { ms: quick, at: own.preview() } : undefined)
    const t0 = now, ms = quick || 1300, wanted = new Map(list.flatMap(a => a.anchors.filter(k => k.step === s.id).map(k => [a.id, k] as const)))
    for (let k = 0; k < (rushed ? 6 : (ms + thinkSeconds * 1000) / 100); k++) {
      now += 100
      sim.update(now, 100)
      own.update(0.1)
      const you = own.pose
      for (const { d, pose, alpha } of sim.shown()) {
        const was = last.get(d.id), at = `${d.callsign} in ${s.id}`
        if (was && alpha > 0.3) {
          const step = distanceNm(was, pose)
          const moving = now - t0 <= Math.max(8200, ms + 300) // hurried along with the learner
          if (step > (moving ? 2.5 : 0.03)) say(at, `jumps ${step.toFixed(2)} NM`)
          if (Math.abs(turn(was.hdg, pose.hdg)) > (moving ? (pose.ground ? 120 : 75) : 12)) say(at, `snaps round ${Math.round(turn(was.hdg, pose.hdg))} degrees`)
        }
        last.set(d.id, pose)
        const gap = distanceNm(you, pose), high = Math.abs(you.altFt - pose.altFt), k0 = wanted.get(d.id)
        const close = pose.ground || onGround(me) ? gap < 0.015 && high < 200 : gap < 0.12 && high < 200
        if (close && !(k0 && distanceNm(me, k0) < 0.2)) say(at, `passes ${gap.toFixed(2)} NM and ${Math.round(high)} ft from the learner`)
      }
    }
    if (rushed) { prev = me; continue }
    // After all that thinking, is what was said still true?
    for (const { d, pose } of sim.shown()) {
      const k = wanted.get(d.id)
      if (!k) continue
      const drift = distanceNm(k, pose)
      if (d.role === 'story' && drift > 0.3) say(`${d.callsign} in ${s.id}`, `drifts ${drift.toFixed(2)} NM from where the words put it`)
      if (s.type === 'hear') for (const c of clockCalls(s.text)) {
        const before = fits(c, me, k), after = seenFrom(me, pose)
        if (before.ok && Math.abs(turn(c.clock * 30, after.off)) > 32) say(`${d.callsign} in ${s.id}`, `slides from ${c.clock} o'clock to ${Math.round(after.off)} degrees`)
      }
    }
    prev = me
  }
  return [...out.values()]
}
