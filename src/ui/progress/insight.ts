import type { Level } from '../../core/types'
import { CATEGORIES, LEVELS, type ScenarioInfo } from '../../content'
import type { Attempt, CallResult, Resume } from '../../store'
import { skillStates } from '../../learn/skills'

/** Passed means every call in a complete run passed. Repeating only the missed calls doesn't count as a run. */
export function passedIds(attempts: Attempt[]): Set<string> {
  return new Set(attempts.filter((a) => !a.partial && a.calls.length > 0 && a.calls.every((c) => c.pass)).map((a) => a.scenarioId))
}
export function bestScores(attempts: Attempt[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const a of attempts) if (!a.partial) m.set(a.scenarioId, Math.max(m.get(a.scenarioId) ?? 0, a.score))
  return m
}

const flightOrder = new Map(CATEGORIES.map((c, i) => [c.id, i]))
/** Easy ones first, each pass going through a flight in order. */
export const inOrder = (list: ScenarioInfo[]) =>
  [...list].sort((a, b) => a.difficulty - b.difficulty || flightOrder.get(a.category)! - flightOrder.get(b.category)! || a.id.localeCompare(b.id))

export interface Next { info: ScenarioInfo; why: 'resume' | 'retry' | 'new' | 'again'; step?: number }
/** The one thing to do now: finish what's open, then retry what you just missed, then the next unpassed one for your certificate. */
export function nextUp(index: ScenarioInfo[], attempts: Attempt[], resume: Resume | null, goal: Level | ''): Next | null {
  if (!index.length) return null
  const open = resume && index.find((s) => s.id === resume.scenarioId)
  if (open) return { info: open, why: 'resume', step: resume.step }
  const passed = passedIds(attempts)
  const last = [...attempts].reverse().find((a) => !a.partial)
  const missed = last && !passed.has(last.scenarioId) && index.find((s) => s.id === last.scenarioId)
  if (missed) return { info: missed, why: 'retry' }
  const from = Math.max(0, LEVELS.findIndex((l) => l.id === (goal || 'private')))
  for (const l of [...LEVELS.slice(from), ...LEVELS.slice(0, from)]) {
    const s = inOrder(index.filter((x) => x.level === l.id && !passed.has(x.id)))[0]
    if (s) return { info: s, why: 'new' }
  }
  const oldest = [...attempts].filter((a) => index.some((s) => s.id === a.scenarioId))[0]
  return { info: index.find((s) => s.id === oldest?.scenarioId) ?? index[0], why: 'again' }
}

export interface SkillBar { skill: string; label: string; drill: string; asked: number; missed: number }
/** Every skill tried so far with how often it went wrong on the first go, most missed first. */
export function skillBars(index: ScenarioInfo[], results: CallResult[]): SkillBar[] {
  const holds = new Set(index.filter((s) => s.skills.some((k) => /hold short/i.test(k))).map((s) => s.id))
  return [...skillStates(results, (id) => holds.has(id)).values()].sort((a, b) => b.missed / b.asked - a.missed / a.asked || b.asked - a.asked)
}

export function when(at: number, now = Date.now()): string {
  const day = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }
  const days = Math.round((day(now) - day(at)) / 864e5)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return new Date(at).toLocaleDateString(undefined, { weekday: 'long' })
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: days > 300 ? 'numeric' : undefined })
}
