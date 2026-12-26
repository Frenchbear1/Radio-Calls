import { callId, splitCallId, sourceOf, recallOf, type Outcome } from './log.ts'
import { isDue, review, urgency, type Card } from './schedule.ts'
import { SKILLS, skillsIn, type Skill } from './skills.ts'

export interface Cards { calls: Map<string, Card>; skills: Map<Skill, Card> }
/** A call from a scenario or lesson, or a drill on one skill with new numbers. */
export type DueItem =
  | { type: 'call'; callId: string; scenarioId: string; stepId: string; due: number }
  | { type: 'skill'; skill: Skill; label: string; drill: string; due: number }

export function buildCards(log: Outcome[], holds: (scenarioId: string) => boolean = () => false): Cards {
  const calls = new Map<string, Card>(), skills = new Map<Skill, Card>()
  const put = <K>(m: Map<K, Card>, k: K, c: Card | undefined) => { if (c) m.set(k, c) }
  for (const o of log) {
    if (o.attempt > 1) continue
    const src = sourceOf(o.scenarioId)
    if (src === 'warmup') continue
    if (src === 'call' || src === 'lesson') put(calls, callId(o), review(calls.get(callId(o)), recallOf(o), o.at))
    // Help on screen doesn't excuse a wrong number, but it does mean a right one proves little.
    for (const [s, ok] of skillsIn(o, holds(o.scenarioId))) put(skills, s, review(skills.get(s), !ok ? 'missed' : o.support === 'script' ? 'shaky' : 'clean', o.at))
  }
  return { calls, skills }
}

export interface DueOpts {
  /** About five minutes' worth. What's left waits without comment. */
  limit?: number
  /** False for a call that is no longer in the library */
  exists?: (scenarioId: string, stepId: string) => boolean
  /** Calls in the same group are kept apart: the scenario's category */
  group?: (scenarioId: string) => string
}
export function dueItems(cards: Cards, now: number, { limit = 8, exists = () => true, group = (id) => id }: DueOpts = {}): DueItem[] {
  const drills = [...cards.skills].filter(([, c]) => c.misses >= 2 && isDue(c, now)).sort((a, b) => urgency(b[1], now) - urgency(a[1], now)).slice(0, 2)
    .map(([skill, c]): DueItem => ({ type: 'skill', skill, ...SKILLS[skill], due: c.due }))
  const calls = [...cards.calls].map(([id, c]) => ({ id, c, ...splitCallId(id) })).filter((x) => isDue(x.c, now) && exists(x.scenarioId, x.stepId))
    .sort((a, b) => urgency(b.c, now) - urgency(a.c, now)).slice(0, Math.max(0, limit - drills.length))
    .map((x): DueItem => ({ type: 'call', callId: x.id, scenarioId: x.scenarioId, stepId: x.stepId, due: x.c.due }))
  return spread([...calls, ...drills], (i) => (i.type === 'skill' ? `skill:${i.skill}` : group(i.scenarioId)))
}

/** Mixes groups so neighbours differ wherever that's possible, keeping the original order otherwise. */
export function spread<T>(items: T[], group: (t: T) => string): T[] {
  const left = [...items], out: T[] = []
  while (left.length) {
    const prev = out.length ? group(out[out.length - 1]) : null
    const count = new Map<string, number>()
    for (const i of left) count.set(group(i), (count.get(group(i)) ?? 0) + 1)
    const big = [...count].sort((a, b) => b[1] - a[1])[0]
    // A group with more than half of what's left has to go now or it ends up side by side.
    const must = big[1] * 2 > left.length && big[0] !== prev ? left.findIndex((i) => group(i) === big[0]) : -1
    const n = must >= 0 ? must : Math.max(0, left.findIndex((i) => group(i) !== prev))
    out.push(...left.splice(n, 1))
  }
  return out
}
