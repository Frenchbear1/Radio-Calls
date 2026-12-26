/**
 * Quiet background traffic. The rule is "when in doubt, none": anything said about other aircraft, any emergency, any
 * field without a tower and any runway the scenario mentions rules it out, and whatever is left is checked against
 * every place the learner goes. Same scenario, same traffic, every time.
 */
import type { AircraftState, LatLon, Scenario, TrafficAircraft } from '../core/types'
import type { Airport } from '../map/data'
import { alongGreatCircle, destination, distanceNm, turn } from '../map/geo'
import { onGround } from '../map/path'
import { perfOf } from './perf'
import { along, glideFt, magnetic, pointAt, stripOf, type Strip } from './runway'
import { duration, lap, onward, poseFrom, sample } from './track'

type Icon = TrafficAircraft['icon']
const QUIET = new Set(['emergency', 'abnormal', 'lost-comm', 'oceanic', 'nontowered', 'special-ops', 'radio-basics'])
/** Words after which an extra aeroplane on the chart could only confuse */
const HUSH = /traffic|number (two|three|2|3)|o'clock|follow|\bnobody\b|empty|to yourself|jumpers?|parachut|balloon|formation|blocked|closed|\bTFR\b|vector|spacing|wake|in sight ahead|other aircraft|another aircraft|only (one|aircraft)|behind you|ahead of you|frequency is quiet/i
const GA: [string, Icon][] = [['Cessna 172', 'single'], ['Piper Archer', 'single'], ['Cessna 152', 'single'], ['Diamond DA40', 'single']]
const AIR: [string, string, Icon][] = [['Delta', 'Boeing 737', 'jet'], ['American', 'Airbus A321', 'jet'], ['United', 'Airbus A320', 'jet'], ['Southwest', 'Boeing 737', 'jet'], ['SkyWest', 'Embraer 175', 'jet']]

function seeded(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}

export function ambientTraffic(sc: Scenario, airports: Airport[]): TrafficAircraft[] {
  const text = [sc.brief, ...sc.steps.flatMap(s => [s.situation, s.type === 'hear' ? s.text : s.type === 'talk' ? s.ideal : `${s.question} ${s.options.map(o => o.text).join(' ')}`])].filter(Boolean).join(' \n ')
  const mine = sc.steps.flatMap(s => (s.state ? [s.state] : []))
  if (sc.traffic?.length || QUIET.has(sc.category) || HUSH.test(text) || !mine.length) return []
  const field = airports.find(a => a.id === sc.place.airport || a.local === sc.place.airport)
  if (!field?.towered) return []
  const rnd = seeded(sc.id), first = sc.steps[0].id, out: TrafficAircraft[] = []
  const add = (d: Omit<TrafficAircraft, 'id' | 'role' | 'anchors'>, at: AircraftState) => {
    const a: TrafficAircraft = { ...d, id: `bg${out.length + 1}`, role: 'ambient', anchors: [{ step: first, ...at }] }
    if (!text.includes(a.callsign) && !out.some(o => o.callsign === a.callsign || distanceNm(o.anchors[0], at) < 2) && clearOf(a, mine, stripOf(field, a.runway ?? ''))) out.push(a)
  }
  const tail = () => `${1 + Math.floor(rnd() * 9)}${1 + Math.floor(rnd() * 9)}${'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(rnd() * 24)]}`
  const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]

  const said = new Set([...text.matchAll(/runway (\d{1,2}[LRC]?)/gi)].map(m => m[1].toUpperCase()))
  const inUse = [...said].map(r => stripOf(field, r)).find(Boolean)
  const hub = field.runways.filter(r => r.lengthFt >= 9000).length >= 3 && field.runways.length >= 4
  if (inUse) {
    // A parallel the scenario never mentions, used in the same direction
    const spare = field.runways.flatMap(r => r.ends).filter(e => Math.abs(turn(e.hdgTrue, inUse.hdgTrue)) < 4)
      .map(e => stripOf(field, e.ident)!).filter(s => !said.has(s.ident) && Math.abs(along(inUse, s.threshold).right) > (hub ? 0.4 : 0.05))
      .sort((a, b) => Math.abs(along(inUse, b.threshold).right) - Math.abs(along(inUse, a.threshold).right))[0]
    if (spare && hub) for (const nm of [3.5 + rnd() * 2, 8.5 + rnd() * 2]) {
      const [line, type, icon] = pick(AIR), p = pointAt(spare, -nm, 0)
      add({ callsign: `${line} ${1000 + Math.floor(rnd() * 1400)}`, type, icon, then: 'land', runway: spare.ident }, { ...p, altFt: Math.round(spare.elevFt + glideFt(nm)), hdg: magnetic(spare.hdgTrue, p), ktas: nm > 6 ? 170 : 140, phase: 'final' })
    } else if (spare && ['private', 'commercial'].includes(sc.level)) {
      const side = -Math.sign(along(spare, inUse.threshold).right) || 1, [type, icon] = pick(GA), p = pointAt(spare, spare.lengthNm * rnd(), 0.8 * side)
      add({ callsign: `Cessna ${tail()}`.replace('Cessna', type.split(' ')[0]), type, icon, then: 'pattern', runway: spare.ident, turns: side > 0 ? 'right' : 'left' }, { ...p, altFt: spare.elevFt + 1000, hdg: magnetic(spare.hdgTrue + 180, p), ktas: 88, phase: 'pattern' })
    }
  }
  // Someone going somewhere else, well away and at a hemispheric altitude
  if (mine.some(s => !onGround(s)) && rnd() < 0.75) {
    const me = mine[Math.floor(mine.length / 2)], from = destination(me, rnd() * 360, 9 + rnd() * 5), jet = sc.level === 'atp' || me.altFt > 15000
    const hdg = Math.round(rnd() * 35) * 10 || 360, east = hdg < 180, over = me.altFt + (jet ? 4000 : 3000)
    const altFt = jet ? Math.max(29000, Math.round(over / 2000) * 2000 + (east ? 1000 : 0)) : Math.ceil(over / 2000) * 2000 + (east ? 1500 : 500)
    const [line, type, icon] = pick(AIR), [gaType, gaIcon] = pick(GA)
    if (jet || altFt < 12000) add(jet ? { callsign: `${line} ${1000 + Math.floor(rnd() * 1400)}`, type, icon, then: 'enroute' } : { callsign: `${gaType.split(' ')[0]} ${tail()}`, type: gaType, icon: gaIcon, then: 'enroute' },
      { ...from, altFt: jet && altFt > 41000 ? 41000 : altFt, hdg, ktas: jet ? 440 : 110, phase: 'cruise' })
  }
  return out.slice(0, 4)
}

/** Follows it for ten minutes and compares with everywhere the learner's aeroplane goes. */
function clearOf(a: TrafficAircraft, mine: AircraftState[], strip: Strip | null): boolean {
  const perf = perfOf(a), start = poseFrom(a.anchors[0], perf), path = onward(start, a, perf, strip, a.anchors[0].phase)
  const laps = a.then === 'pattern' && strip ? [path, lap(a, strip, perf)] : [path]
  const line: (LatLon & { altFt: number; ground: boolean })[] = []
  mine.forEach((s, i) => {
    const p = mine[i - 1]
    for (let k = 1; p && k < 8; k++) line.push({ ...alongGreatCircle(p, s, k / 8), altFt: p.altFt + ((s.altFt - p.altFt) * k) / 8, ground: onGround(p) && onGround(s) })
    line.push({ ...s, ground: onGround(s) })
  })
  return laps.every(k => {
    const end = Math.min(600, duration(k))
    for (let t = 0; t <= end; t += 5) {
      const q = sample(k, t)
      for (const m of line) {
        const d = distanceNm(m, q), high = Math.abs(m.altFt - q.altFt)
        if (m.ground || q.ground ? d < 0.12 : a.then === 'enroute' ? d < 5 && high < 2000 : d < 1 && high < 800) return false
      }
    }
    return true
  })
}
