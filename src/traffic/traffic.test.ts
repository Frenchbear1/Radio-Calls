import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AircraftState, Scenario, TrafficAircraft } from '../core/types'
import { parseAirports } from '../map/data'
import { distanceNm, turn } from '../map/geo'
import { ambientTraffic } from './ambient'
import { perfOf } from './perf'
import { along, glideFt, magnetic, pointAt, stripNear, stripOf } from './runway'
import { TrafficSim } from './sim'
import { duration, lap, onward, poseFrom, sample } from './track'
import { clockCalls, fits, placesIn } from './words'

const airports = parseAirports(JSON.parse(readFileSync('public/data/airports.json', 'utf8')))
const kgmu = airports.find(a => a.id === 'KGMU')!, rwy = stripOf(kgmu, '1')!
const cessna: TrafficAircraft = { id: 't1', callsign: 'Cessna 52B', type: 'Cessna 172', icon: 'single', role: 'story', runway: '1', turns: 'left', then: 'pattern', anchors: [] }
const onFinal = (nm: number): AircraftState => ({ ...pointAt(rwy, -nm, 0), altFt: kgmu.elevFt + glideFt(nm), hdg: magnetic(rwy.hdgTrue, rwy.threshold), phase: 'final', ktas: 65 })

describe('the circuit', () => {
  for (const [side, sign] of [['left', -1], ['right', 1]] as const) it(`${side} traffic stays on its side at pattern height and lands on a 3 degree final`, () => {
    const k = lap({ turns: side }, rwy, perfOf(cessna)), q = k.p.map(p => ({ ...along(rwy, p), agl: p.altFt - kgmu.elevFt, p }))
    const down = q.filter(x => Math.abs(turn(x.p.hdg, rwy.hdgTrue + 180)) < 1 && x.along > 0)
    expect(down.length).toBeGreaterThan(5)
    for (const d of down) { expect(d.right * sign).toBeCloseTo(0.8, 1); expect(d.agl).toBeCloseTo(1000, -1) }
    expect(Math.max(...q.map(x => x.agl))).toBeLessThanOrEqual(1000)
    expect(q.every(x => x.right * sign > -0.02)).toBe(true)
    const fin = q.slice(-4)
    for (const f of fin) expect(Math.abs(f.agl - glideFt(-f.along))).toBeLessThan(15)
    expect(duration(k)).toBeGreaterThan(200); expect(duration(k)).toBeLessThan(480)
  })
  it('flies turbine aircraft 500 feet higher', () => {
    const k = lap({ turns: 'left' }, rwy, perfOf({ type: 'Cessna Citation', icon: 'jet' }))
    expect(Math.max(...k.p.map(p => p.altFt)) - kgmu.elevFt).toBeCloseTo(1500, 0)
  })
  it('never turns tighter than a banked turn allows', () => {
    const k = lap({ turns: 'left' }, rwy, perfOf(cessna))
    for (let t = 1; t < duration(k); t++) expect(Math.abs(turn(sample(k, t - 1).hdg, sample(k, t).hdg))).toBeLessThan(9)
  })
})

it('lands, rolls out, turns off and stops clear of the runway', () => {
  const k = onward(poseFrom(onFinal(2), perfOf(cessna)), { then: 'land', turns: 'left' }, perfOf(cessna), rwy, 'final'), end = k.p[k.p.length - 1]
  expect(end.ground).toBe(true)
  const q = along(rwy, end)
  expect(Math.abs(q.right)).toBeGreaterThan(0.05); expect(q.along).toBeLessThan(rwy.lengthNm)
})

describe('the sim', () => {
  const me = (lat: number, lon: number): AircraftState => ({ lat, lon, altFt: 2050, hdg: 190, phase: 'pattern', ktas: 90 })
  const a = pointAt(rwy, 0.5, -0.9), b = pointAt(rwy, -0.2, -0.9)
  const steps = [{ id: 's1', state: me(a.lat, a.lon) }, { id: 's2', state: me(b.lat, b.lon) }].map(s => ({ ...s, type: 'talk' })) as unknown as Scenario['steps']
  const plane = { ...cessna, then: 'land' as const, anchors: [{ step: 's1', ...onFinal(2) }, { step: 's2', ...onFinal(0.4) }] }
  it('is at its anchor as each step begins, and stays near it however long you think', () => {
    const sim = new TrafficSim(steps, [plane], airports)
    let now = 0
    for (const [n, id] of ['s1', 's2'].entries()) {
      sim.enter(id, now)
      for (let i = 0; i < 90; i++) sim.update((now += 100), 100)
      expect(distanceNm(sim.poseOf('t1')!, plane.anchors[n])).toBeLessThan(0.12)
      for (let i = 0; i < 6000; i++) sim.update((now += 100), 100)
      expect(distanceNm(sim.poseOf('t1')!, plane.anchors[n])).toBeLessThan(0.3)
    }
  })
  it('does not jump when you move on before it has arrived', () => {
    const sim = new TrafficSim([...steps, { ...steps[1], id: 's3', state: undefined }] as Scenario['steps'], [{ ...plane, anchors: plane.anchors.slice(0, 1) }], airports)
    let now = 0, was: { lat: number; lon: number } | null = null
    for (const id of ['s1', 's2', 's3']) {
      sim.enter(id, now)
      for (let i = 0; i < 25; i++) {
        sim.update((now += 100), 100)
        const p = sim.shown()[0]?.pose
        if (!p) continue
        if (was) expect(distanceNm(was, p)).toBeLessThan(0.25)
        was = p
      }
    }
  })
  it('comes to rest, so the chart can stop drawing', () => {
    const sim = new TrafficSim(steps, [plane], airports)
    sim.enter('s1', 0)
    let now = 0, busy = true
    for (let i = 0; i < 1200; i++) busy = sim.update((now += 100), 100)
    expect(busy).toBe(false)
  })
  it('puts everyone straight in place when motion is reduced', () => {
    const sim = new TrafficSim(steps, [plane], airports)
    sim.still = true
    sim.enter('s2', 0)
    expect(sim.update(10, 10)).toBe(false)
    expect(distanceNm(sim.poseOf('t1')!, plane.anchors[1])).toBeLessThan(0.001)
  })
})

describe('reading the radio', () => {
  it('finds traffic by the clock and leaves airports and weather alone', () => {
    expect(clockCalls("{cs}, traffic, 2 o'clock, 5 miles, southbound, altitude indicates 4,300, type unknown.")).toEqual([{ clock: 2, miles: 5, altFt: 4300, toward: 180, relative: undefined }])
    expect(clockCalls("{CS}, traffic 12 o'clock, 3 miles, descend and maintain FL320.")[0].altFt).toBeUndefined()
    expect(clockCalls("{CS}, Kewanee airport, 12 o'clock, 4 miles. Report it in sight.")).toEqual([])
  })
  it('rejects traffic in the wrong place', () => {
    const me: AircraftState = { lat: 41, lon: -90, altFt: 4500, hdg: 270, phase: 'cruise' }
    const there = { ...me, lat: 41.07, lon: -90.05, altFt: 4300, hdg: 180 }
    const c = clockCalls("traffic, 2 o'clock, 5 miles, southbound, 4,300")[0]
    expect(fits(c, me, there).ok).toBe(true)
    expect(fits(c, me, { ...there, lat: 40.93 }).ok).toBe(false)
    expect(fits(c, me, { ...there, altFt: 5500 }).ok).toBe(false)
    expect(fits(c, me, { ...there, hdg: 360 }).ok).toBe(false)
  })
  it('reads pattern positions', () => {
    expect(placesIn('Traffic, King Air, 5-mile final.')).toEqual([{ at: 'final', nm: 5 }])
    expect(placesIn('left downwind runway 28')).toEqual([{ at: 'downwind' }])
  })
})

describe('background traffic', () => {
  const packs = ['ppl-pattern', 'ppl-airspace', 'ifr-approach', 'emergency-ga', 'ppl-nontowered', 'atp-surface'].flatMap(p => JSON.parse(readFileSync(`content/scenarios/${p}.json`, 'utf8')) as Scenario[])
  it('is the same every time and never more than four', () => {
    for (const s of packs) { const a = ambientTraffic(s, airports); expect(a.length).toBeLessThanOrEqual(4); expect(ambientTraffic(s, airports)).toEqual(a) }
  })
  it('stays out of emergencies, fields without a tower and runways the scenario uses', () => {
    for (const s of packs) {
      const a = ambientTraffic(s, airports)
      if (['emergency', 'nontowered'].includes(s.category) || s.traffic?.length) expect(a).toEqual([])
      const text = JSON.stringify(s.steps)
      for (const x of a) if (x.runway) { expect(text).not.toMatch(new RegExp(`runway ${x.runway}\\b`, 'i')); expect(stripNear(airports, x.runway, x.anchors[0])).not.toBeNull() }
    }
  })
})
