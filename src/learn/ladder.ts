/** Copying clearances: more to hold in your head, then faster. Uses the drill generator, so wording and numbers stay realistic. */
import type { DrillKind } from '../core/drills.ts'
import type { Outcome } from './log.ts'

export interface Rung { kinds: DrillKind[]; rate: number; /** Things to remember, not counting your callsign */ items: string; ifr?: boolean }
export const RUNGS: Rung[] = [
  { kinds: ['altitude', 'frequency', 'squawk'], rate: 0.9, items: 'One thing' },
  { kinds: ['hold-short', 'altimeter', 'line-up'], rate: 0.95, items: 'Two things' },
  { kinds: ['heading', 'lahso', 'altimeter'], rate: 1, items: 'Heading and altitude together' },
  { kinds: ['taxi', 'heading'], rate: 1, items: 'A taxi route with a hold short' },
  { kinds: ['takeoff', 'taxi', 'heading'], rate: 1.15, items: 'The same, faster' },
  { kinds: ['approach', 'crossing'], rate: 1, items: 'Approach clearances', ifr: true },
  { kinds: ['holding', 'approach'], rate: 1, items: 'Holding instructions', ifr: true },
  { kinds: ['ifr-clearance'], rate: 0.95, items: 'A full IFR clearance', ifr: true },
  { kinds: ['ifr-clearance', 'holding'], rate: 1.15, items: 'IFR clearances, faster', ifr: true },
  { kinds: ['ifr-clearance', 'holding', 'approach'], rate: 1.3, items: 'IFR clearances at a busy pace', ifr: true },
]
/** VFR pilots top out at the last rung without an IFR clearance. */
export const topRung = (ifr: boolean) => (ifr ? RUNGS.length : RUNGS.filter((r) => !r.ifr).length) - 1

/** Two right in a row at this rung: up one. Two misses in a row: down one. Steps are logged under `${prefix}:${rung}`. */
export function rungFrom(log: Outcome[], prefix: 'copy' | 'ear', top: number, start = 0): number {
  let at = Math.min(start, top), run = 0
  for (const o of log) {
    if (o.attempt > 1 || !o.scenarioId.startsWith(prefix + ':')) continue
    const n = Number(o.scenarioId.slice(prefix.length + 1))
    if (!Number.isInteger(n) || n < 0) continue
    if (n !== at) { at = Math.min(n, top); run = 0 }
    run = o.pass ? Math.max(1, run + 1) : Math.min(-1, run - 1)
    if (run >= 2) { at = Math.min(top, at + 1); run = 0 } else if (run <= -2) { at = Math.max(0, at - 1); run = 0 }
  }
  return at
}
