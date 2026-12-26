/** How each kind of aircraft flies: speeds in knots, heights above the field, turn radii. Typical figures, rounded. */
import type { TrafficAircraft } from '../core/types'

export interface Perf {
  downwind: number; base: number; final: number; climb: number; cruise: number
  /** Pattern height above the field: 1,000 ft propeller, 1,500 ft large or turbine, about 500 ft helicopters (AIM 4-3-3, AC 90-66C) */
  patternAgl: number
  /** Downwind distance from the runway, nm */
  wide: number
  /** Feet gained per nm in the climb */
  climbFtNm: number
  /** Landing roll to a turn-off and takeoff roll, nm */
  landRoll: number; takeoffRoll: number
}

const LIGHT: Perf = { downwind: 88, base: 75, final: 65, climb: 76, cruise: 110, patternAgl: 1000, wide: 0.8, climbFtNm: 520, landRoll: 0.36, takeoffRoll: 0.2 }
const FAST: Perf = { ...LIGHT, downwind: 100, base: 88, final: 80, climb: 95, cruise: 160, wide: 0.9, climbFtNm: 600 }
const TWIN: Perf = { ...FAST, downwind: 110, base: 100, final: 90, climb: 105, cruise: 170, wide: 1, landRoll: 0.45, takeoffRoll: 0.3 }
const TURBOPROP: Perf = { downwind: 140, base: 120, final: 110, climb: 140, cruise: 230, patternAgl: 1500, wide: 1.3, climbFtNm: 700, landRoll: 0.55, takeoffRoll: 0.45 }
const BIZJET: Perf = { downwind: 160, base: 135, final: 120, climb: 180, cruise: 350, patternAgl: 1500, wide: 1.6, climbFtNm: 800, landRoll: 0.7, takeoffRoll: 0.6 }
const AIRLINER: Perf = { downwind: 190, base: 165, final: 140, climb: 200, cruise: 420, patternAgl: 1500, wide: 2.2, climbFtNm: 650, landRoll: 0.95, takeoffRoll: 0.95 }
const HEAVY: Perf = { ...AIRLINER, final: 145, landRoll: 1.1, takeoffRoll: 1.3, wide: 2.6, climbFtNm: 550 }
const HELI: Perf = { downwind: 70, base: 60, final: 45, climb: 60, cruise: 100, patternAgl: 500, wide: 0.4, climbFtNm: 700, landRoll: 0.08, takeoffRoll: 0.02 }
const GLIDER: Perf = { downwind: 55, base: 55, final: 55, climb: 55, cruise: 55, patternAgl: 800, wide: 0.45, climbFtNm: 300, landRoll: 0.15, takeoffRoll: 0.15 }
const SLOW: Perf = { ...LIGHT, downwind: 62, base: 55, final: 50, climb: 55, cruise: 70, wide: 0.6, landRoll: 0.2 }

export function perfOf(a: Pick<TrafficAircraft, 'type' | 'icon'>): Perf {
  if (/champ|cub\b|pawnee/i.test(a.type)) return SLOW
  if (a.icon === 'heli') return HELI
  if (a.icon === 'glider') return GLIDER
  if (/king air|caravan|twin otter|pilatus|pc-12|dash 8|atr/i.test(a.type)) return TURBOPROP
  if (/citation|lear|gulfstream|phenom|challenger|hawker/i.test(a.type)) return BIZJET
  if (a.icon === 'heavy') return HEAVY
  if (a.icon === 'jet') return AIRLINER
  if (a.icon === 'twin') return TWIN
  return /cirrus|sr2|bonanza|mooney|rv-/i.test(a.type) ? FAST : LIGHT
}

/** Metres. Standard rate (3 degrees a second) en route, never steeper than 25 degrees of bank; 25 degrees in the pattern. */
export function turnRadius(kt: number, pattern: boolean): number {
  const v = kt * 0.514444, banked = (v * v) / (9.80665 * Math.tan((25 * Math.PI) / 180))
  return pattern ? banked : Math.max(banked, v / ((3 * Math.PI) / 180))
}
