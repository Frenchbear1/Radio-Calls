import { sourceOf, type Outcome } from './log.ts'

/** Things that go wrong across many calls, each with a drill that produces fresh numbers every time. */
export const SKILLS = {
  callsign: { label: 'Your callsign', drill: 'altitude' },
  'hold-short': { label: 'Hold short', drill: 'hold-short' },
  runway: { label: 'Runways', drill: 'landing' },
  altitude: { label: 'Altitudes', drill: 'altitude' },
  heading: { label: 'Headings', drill: 'heading' },
  frequency: { label: 'Frequencies', drill: 'frequency' },
  squawk: { label: 'Squawk codes', drill: 'squawk' },
  altimeter: { label: 'Altimeter settings', drill: 'altimeter' },
  taxiway: { label: 'Taxi routes', drill: 'taxi' },
  facility: { label: 'Who you’re calling', drill: 'position-report' },
} as const
export type Skill = keyof typeof SKILLS
const isSkill = (k: string): k is Skill => k in SKILLS
const HOLDS = new Set(['drill:hold-short', 'drill:lahso'])

/** Whether each skill came out right in one call. Element kinds without a drill are skipped. `holds` = this call is about holding short. */
export function skillsIn(o: Outcome, holds = false): Map<Skill, boolean> {
  const out = new Map<Skill, boolean>()
  const hold = holds || HOLDS.has(o.scenarioId)
  o.kinds.forEach((k, n) => {
    const s = k === 'runway' && hold ? 'hold-short' : k
    if (isSkill(s)) out.set(s, (out.get(s) ?? true) && o.statuses[n] === 'hit')
  })
  return out
}
export interface SkillState { skill: Skill; label: string; drill: string; asked: number; missed: number; /** Recent miss rate, 0 to 1. Newer calls count more. */ rate: number }

export function skillStates(log: Outcome[], holds: (scenarioId: string) => boolean = () => false): Map<Skill, SkillState> {
  const m = new Map<Skill, SkillState>()
  for (const o of log) {
    if (o.attempt > 1 || sourceOf(o.scenarioId) === 'warmup') continue
    for (const [skill, ok] of skillsIn(o, holds(o.scenarioId))) {
      const s = m.get(skill) ?? { skill, ...SKILLS[skill], asked: 0, missed: 0, rate: 0 }
      s.asked++; if (!ok) s.missed++
      // A plain average until there are eight, then the last eight or so dominate.
      s.rate += ((ok ? 0 : 1) - s.rate) / Math.min(8, s.asked)
      m.set(skill, s)
    }
  }
  return m
}
/** Asked often enough to mean something, and still going wrong. */
export const weakest = (states: Iterable<SkillState>) => [...states].filter((s) => s.asked >= 4 && s.missed >= 2 && s.rate >= 0.15).sort((a, b) => b.rate - a.rate)
