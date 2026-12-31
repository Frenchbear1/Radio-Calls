import { readdirSync, readFileSync, appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AircraftState, Scenario } from '../core/types'
import { load } from '../plan/__tests__/helpers'
import { buildPlan } from '../plan'
import { duration } from '../traffic/track'
import { distanceNm, turn } from './geo'
import { elsewhere, legTo, ownPerf, ownPose, OwnShip } from './ownship'
import { onGround } from './path'

const log = (t: string) => { if (process.env.LEGS) appendFileSync(process.env.LEGS, t + '\n') }
function legs(s: Scenario) {
  const perf = ownPerf(s.aircraft), out: { from: AircraftState; to: AircraftState; swung: number; nm: number; direct: number; sec: number; name: string; kts: number[] }[] = []
  let was: AircraftState | null = null
  for (const x of s.steps) {
    if (!x.state) continue
    if (was && elsewhere(was, x.state)) {
      const k = legTo(ownPose(was, perf), x.state, perf, s.route)
      if (k) {
        let nm = 0, sum = 0, lo = 0, hi = 0
        for (let i = 1; i < k.p.length; i++) { sum += turn(k.p[i - 1].hdg, k.p[i].hdg); lo = Math.min(lo, sum); hi = Math.max(hi, sum); nm += distanceNm(k.p[i - 1], k.p[i]) }
        const swung = hi - lo // the furthest it comes round one way: a circle is 360, an S-turn isn't one
        const end = ownPose(x.state, perf), last = k.p[k.p.length - 1]
        expect(distanceNm(end, last), `${s.id} ${x.id} ends in the right place`).toBeLessThan(0.02)
        expect(Math.abs(last.altFt - end.altFt), `${s.id} ${x.id} ends at the right height`).toBeLessThan(30)
        out.push({ from: was, to: x.state, swung, nm, direct: distanceNm(was, x.state), sec: duration(k), name: `${s.id} ${x.id}`, kts: k.p.filter(p => !p.ground).map(p => p.kt) })
      }
    }
    was = x.state
  }
  return out
}
const show = (l: ReturnType<typeof legs>[number]) => `${l.name} ${l.from.phase}>${l.to.phase} direct ${l.direct.toFixed(2)} flown ${l.nm.toFixed(2)} turned ${Math.round(l.swung)} in ${Math.round(l.sec)} s`

describe('a planned flight', () => {
  it('flies believable distances at believable speeds, and never circles', async () => {
    for (const route of ['KLYH KROA VFR 4500', 'KROA KLYH IFR 5000', 'KSEZ KFLG', 'KAPF KSRQ VFR 4500', 'KTPA KMIA IFR 8000', 'KBED KBTV']) {
      const p = await buildPlan({ route }, () => {}, { load, fetcher: null, now: new Date('2026-12-31T12:00:00Z') })
      const all = legs(p.scenario), sky = all.filter(l => !onGround(l.from) || !onGround(l.to))
      for (const l of all) { log(show(l)); expect(l.swung, show(l)).toBeLessThan(285) }
      for (const l of sky) { expect(Math.max(...l.kts), show(l)).toBeLessThanOrEqual(p.tas * 1.02); expect(l.nm, show(l)).toBeLessThan(l.direct * 2.2 + 2) }
      // Start to finish it takes about as long as the plan says, plus the taxi and the pattern
      const min = sky.reduce((n, l) => n + l.sec, 0) / 60
      log(`== ${route}: ${min.toFixed(1)} min in the air, plan says ${p.eteMin}`)
      expect(min).toBeGreaterThan(p.eteMin * 0.8); expect(min).toBeLessThan(p.eteMin * 1.3 + (p.scenario.id.includes('ifr') ? 9 : 6)) // an instrument approach goes the long way round
    }
  })
})
it('gets through every written scenario without circling', () => {
  for (const f of readdirSync('content/scenarios')) if (f.endsWith('.json')) for (const s of JSON.parse(readFileSync(`content/scenarios/${f}`, 'utf8')) as Scenario[]) for (const l of legs(s)) {
    if (l.swung > 230) log('! ' + show(l))
    expect(l.swung, show(l)).toBeLessThan(300)
  }
})
it('runs on its own clock: real time, faster on request, and easing in at the end', () => {
  const s: AircraftState = { lat: 37.33, lon: -79.2, altFt: 4500, hdg: 270, phase: 'cruise' }, perf = ownPerf({ type: 'Cessna 172S', icon: 'single', ktas: 120 })
  const ship = new OwnShip(ownPose(s, perf)), to = { ...s, lon: -79.45 }
  const track = legTo(ship.pose, to, perf)!
  let there = false
  ship.fly(track, 1, () => { there = true })
  for (let i = 0; i < 60 * 60; i++) ship.update(1 / 60)
  expect(distanceNm(s, ship.pose)).toBeGreaterThan(1.8); expect(distanceNm(s, ship.pose)).toBeLessThan(2.05) // a minute at 120 knots
  ship.speed = 20
  let n = 0
  while (!there && n++ < 60 * 60) ship.update(1 / 60)
  expect(n / 60).toBeGreaterThan(12); expect(n / 60).toBeLessThan(25)
  expect(ship.moving).toBe(false)
})
