/** Top-down silhouettes, drawn nose up on a 64 x 64 field. Solid enough to read at 30 px over a chart. */
import type { Scenario } from '../core/types'

export type AircraftIcon = Scenario['aircraft']['icon']
type P = [number, number]

/** Mirror a right-hand half outline (x from the centreline) and round its corners. */
function hull(half: P[], round = 1.4): string {
  const pts: P[] = [...half.map(([x, y]): P => [32 + x, y]), ...half.filter(([x]) => x > 0).reverse().map(([x, y]): P => [32 - x, y])]
  return outline(pts, round)
}
function outline(pts: P[], round: number): string {
  const n = pts.length, f = (v: number) => v.toFixed(2)
  let d = ''
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n]
    const a = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1, b = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1
    const ra = Math.min(round, a / 2) / a, rb = Math.min(round, b / 2) / b
    const s: P = [c[0] + (p[0] - c[0]) * ra, c[1] + (p[1] - c[1]) * ra], e: P = [c[0] + (q[0] - c[0]) * rb, c[1] + (q[1] - c[1]) * rb]
    d += `${i ? 'L' : 'M'}${f(s[0])} ${f(s[1])}Q${f(c[0])} ${f(c[1])} ${f(e[0])} ${f(e[1])}`
  }
  return d + 'Z'
}
/** An outline offset to the right, plus its mirror image. */
const pair = (cx: number, pts: P[], round = 1.2) =>
  outline(pts.map(([x, y]): P => [32 + cx + x, y]), round) + outline(pts.map(([x, y]): P => [32 - cx - x, y]).reverse(), round)

interface Art { body: string[]; glass?: string; thin?: string; disc?: number; px: number }

const ART: Record<AircraftIcon, Art> = {
  // High wing with a slight taper outboard, long tail cone: a Skyhawk from above.
  single: {
    px: 46,
    body: [
      hull([[0, 7], [2.2, 8.5], [3.4, 12], [4, 20], [4.2, 32], [3.2, 40], [1.7, 51], [1.4, 57], [0, 58.5]]),
      hull([[0, 20.4], [16, 20.4], [29.5, 21.8], [30.2, 23.4], [29.6, 27.8], [16, 30.2], [0, 30.6]], 1.6),
      hull([[0, 49.4], [9.6, 50.6], [10.4, 52], [10, 54.8], [0, 55.8]]),
    ],
    glass: hull([[0, 15.6], [2.5, 16.2], [3, 19.2], [0, 19.6]], 0.8),
    thin: 'M24.5 7.2H39.5',
  },
  // Low wing, two nacelles ahead of the spar.
  twin: {
    px: 48,
    body: [
      hull([[0, 4], [1.8, 6.5], [3.4, 13], [4, 22], [4, 34], [2.8, 43], [1.6, 53], [0, 59]]),
      hull([[0, 22.6], [12, 23.2], [30, 25.4], [30.8, 26.8], [30, 29.6], [12, 33], [0, 34]], 1.6),
      hull([[0, 49.6], [11, 51.4], [11.8, 52.6], [11.2, 55.4], [0, 56.4]]),
      pair(11, [[0, 14.6], [2, 16], [2.5, 21], [2.2, 30], [0, 34.4], [-2.2, 30], [-2.5, 21], [-2, 16]]),
    ],
    glass: hull([[0, 12.4], [2.4, 14], [3, 18.4], [0, 18]], 0.8),
    thin: 'M36.4 14.8H49.6M14.4 14.8H27.6',
  },
  // Swept wing, engines on the tail: a light business jet.
  jet: {
    px: 50,
    body: [
      hull([[0, 2], [1.7, 5], [3.2, 12], [3.5, 24], [3.5, 42], [2.4, 52], [1, 60], [0, 61.5]]),
      hull([[0, 24], [4, 26.4], [27.6, 39.6], [28.6, 41.4], [28, 43], [25.6, 42.6], [10, 38.8], [0, 39.4]], 1.4),
      hull([[0, 52.4], [10.6, 57.4], [11.4, 59], [10.8, 60.4], [0, 58.6]], 1.1),
      pair(5.6, [[0, 40.6], [1.8, 41.6], [2, 47], [1.4, 50], [-1.4, 50], [-2, 47], [-1.8, 41.6]]),
    ],
    glass: hull([[0, 7], [1.9, 9], [2.3, 11.8], [0, 11.2]], 0.7),
  },
  // Wide wing with two big engines under it.
  heavy: {
    px: 60,
    body: [
      hull([[0, 1.5], [2, 4], [3.4, 9], [3.7, 18], [3.7, 43], [2.6, 53], [1, 61], [0, 62.5]]),
      hull([[0, 19.5], [4, 23], [30, 41.4], [31.2, 43.6], [30.8, 45], [28.6, 44.2], [13, 37.6], [0, 38.6]], 1.4),
      hull([[0, 51.4], [11.4, 58], [12.2, 59.6], [11.6, 60.8], [0, 58.4]], 1.1),
      pair(11.4, [[0, 20.8], [2, 21.6], [2.3, 26], [1.7, 31], [-1.7, 31], [-2.3, 26], [-2, 21.6]]),
    ],
    glass: hull([[0, 5.2], [2, 6.8], [2.5, 9], [0, 8.2]], 0.7),
  },
  heli: {
    px: 48,
    disc: 25,
    body: [
      hull([[0, 13], [3.6, 14.6], [5.6, 19], [6, 27], [4.6, 34], [2, 39], [1.3, 55], [0, 57]], 2),
      hull([[0, 50.6], [6.2, 51.2], [6.2, 53.6], [0, 54]], 0.8),
      outline([[33.2, 51.5], [35.4, 51.5], [35.4, 61.5], [33.8, 61.5], [33.8, 56.6], [33.2, 56]], 0.4),
    ],
    glass: hull([[0, 15.4], [3, 16.6], [4.4, 20.8], [0, 21.6]], 1),
    thin: 'M14.3 11.3L49.7 46.7M49.7 11.3L14.3 46.7',
  },
  // Long thin wings and a T-tail.
  glider: {
    px: 54,
    body: [
      hull([[0, 10], [1.7, 12.4], [2.5, 18], [2.4, 26], [1.2, 34], [0.9, 53], [0, 55]]),
      hull([[0, 23], [16, 23.2], [31, 25], [31.6, 25.8], [31, 26.8], [16, 27.8], [0, 28.4]], 0.9),
      hull([[0, 50.4], [7.2, 51], [7.8, 51.9], [7.2, 53.2], [0, 54]], 0.8),
    ],
    glass: hull([[0, 14], [1.5, 15.2], [1.8, 20.4], [0, 21.4]], 0.7),
  },
}

export const aircraftSize = (icon: AircraftIcon) => ART[icon].px

/** Colours come from the element: `color` fills, --casing outlines. */
export function aircraftSvg(icon: AircraftIcon): string {
  const a = ART[icon]
  const casing = a.body.map(d => `<path d="${d}"/>`).join('')
  const disc = a.disc
    ? `<circle cx="32" cy="29" r="${a.disc}" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-opacity=".55" stroke-width="1"/>` : ''
  const thin = a.thin ?? ''
  return `<svg viewBox="-3 -3 70 70" width="100%" height="100%" aria-hidden="true" style="display:block;overflow:visible">`
    + `<g fill="none" stroke="var(--casing)" stroke-width="5.4" stroke-linejoin="round" stroke-linecap="round">${casing}${thin && `<path d="${thin}"/>`}</g>${disc}`
    + `<g fill="currentColor">${casing}</g>`
    + (a.glass ? `<path d="${a.glass}" fill="var(--casing)" fill-opacity=".92"/>` : '')
    + (thin && `<path d="${thin}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`)
    + '</svg>'
}
