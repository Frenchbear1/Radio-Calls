import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { load, badCalls } from './helpers'
import { buildPlan } from '../index'
import type { AirportSurface, Feature } from '../../map/faa'
import { ramps, taxiTo } from '../ground'

const lyh = (): AirportSurface => {
  const s: AirportSurface = { taxiways: [], runways: [], aprons: [] }
  for (const l of readFileSync(new URL('./fixtures/lyh-ground.txt', import.meta.url), 'utf8').split('\n')) {
    if (!l || l[0] === '#') continue
    const [k, name, pts] = l.split('|')
    const f = { type: 'Feature', properties: k === 'R' ? { RWY_ID: name } : { DESIGNATOR: name }, geometry: { type: 'Polygon', coordinates: [pts.split(' ').map(p => { const [w, n] = p.split(',').map(Number); return [-(79 + w / 1e5), 37 + n / 1e5] })] } } as Feature
    ;(k === 'T' ? s.taxiways : k === 'A' ? s.aprons : s.runways).push(f)
  }
  return s
}
const ENDS: Record<string, { lat: number; lon: number }> = { 22: { lat: 37.33185, lon: -79.19665 }, 4: { lat: 37.31485, lon: -79.2079 }, 17: { lat: 37.33395, lon: -79.2009 }, 35: { lat: 37.32545, lon: -79.1972 } }

describe('Lynchburg', () => {
  const s = lyh(), all = ramps(s), find = (n: string) => all.find(r => r.name.startsWith(n))!
  const way = (n: string, end: string) => { const t = taxiTo(s, find(n), ENDS[end], end)!; return [t.via.join(' '), ...t.crossings.map(c => c.runway)] }
  it('lists the ramps, general aviation first, without run-up areas', () => {
    expect(all.map(r => r.name)).toEqual(['General aviation ramp', 'Main ramp', 'Ramp by taxiway D', 'Ramp by taxiway H', 'Large aircraft parking ramp'])
  })
  it('taxis by the named taxiways and knows which runways it crosses', () => {
    expect(way('General', '22')).toEqual(['G B B1', '17'])
    expect(way('General', '4')).toEqual(['B B5'])
    expect(way('Main', '22')).toEqual(['A'])
    expect(way('Main', '4')).toEqual(['A B B5', '22', '17'])
    expect(way('Ramp by taxiway D', '4')).toEqual(['D B B5'])
  })
  it('knows when no taxiway reaches the runway end', () => expect(taxiTo(s, find('Main'), ENDS[35], '35')!.backTaxi).toBeGreaterThan(300))
  it('puts the plane on the chosen ramp and every call can be said and graded', async () => {
    for (const route of ['KLYH KROA VFR 4500', 'KLYH KROA IFR 5000', 'KROA KLYH VFR 5500']) for (const departure of route.startsWith('KLYH') ? ['22', '4', '17', '35'] : [undefined]) {
      const arrival = departure ? undefined : '4'
      const p = await buildPlan({ route, runways: { departure, arrival } }, () => {}, { load, fetcher: null, now: new Date('2026-12-31T12:00:00Z'), surface: async id => (id === 'LYH' ? s : { taxiways: [], runways: [], aprons: [] }) })
      for (const r of departure ? p.ramps.departure : p.ramps.arrival) {
        const q = departure ? p.withRamps(r.id) : p.withRamps(undefined, r.id)
        expect(badCalls(q.scenario)).toEqual([])
        if (departure) { const first = q.scenario.steps.find(x => x.state)!; expect(Math.abs(first.state!.lat - r.lat) + Math.abs(first.state!.lon - r.lon)).toBeLessThan(1e-4) }
        if (process.env.SHOW) console.log(r.name, departure ?? 'in', '\n' + q.scenario.steps.filter(x => /taxi|cross runway/i.test(x.type === 'hear' ? x.text : x.type === 'talk' ? x.ideal : '')).map(x => '   ' + (x.type === 'hear' ? `${x.station}: ${x.text}` : x.type === 'talk' ? `YOU: ${x.ideal}` : '')).join('\n'))
      }
    }
  })
})
