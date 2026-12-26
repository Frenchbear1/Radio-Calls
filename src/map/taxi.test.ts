import { expect, it } from 'vitest'
import type { Feature } from './faa'
import { distanceNm, localFrame, NM_M } from './geo'
import { taxiRoute } from './taxi'

const f = localFrame({ lat: 40, lon: -90 })
const box = (x0: number, y0: number, x1: number, y1: number): Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(([x, y]): [number, number] => { const p = f.from(x, y); return [p.lon, p.lat] })] } })
// Ramp, a taxiway up to a parallel, along it, and down to the runway end. The grass is the short way.
const surface = { aprons: [box(-50, -50, 50, 50)], taxiways: [box(-9, 50, 9, 218), box(-9, 200, 1009, 218), box(991, 218, 1009, 330)], runways: [box(-200, 330, 1200, 375)] }

it('goes round by the middle of the taxiways', () => {
  const way = taxiRoute(f.from(0, 0), f.from(1000, 310), surface)!, xy = way.map(f.to)
  const length = way.slice(1).reduce((n, p, i) => n + distanceNm(way[i], p) * NM_M, 0)
  expect(length).toBeGreaterThan(1200); expect(length).toBeLessThan(1420)
  for (const [x, y] of xy.slice(2, -2)) if (x > 60 && x < 940) expect(Math.abs(y - 209)).toBeLessThan(5)
  expect(Math.max(...xy.map(p => p[1]))).toBeLessThan(330)
})
it('gives up when there is no pavement there', () => {
  expect(taxiRoute(f.from(0, 0), f.from(600, -300), surface)).toBeNull()
  expect(taxiRoute(f.from(0, 0), f.from(10, 10), { aprons: [], taxiways: [], runways: [] })).toBeNull()
})
