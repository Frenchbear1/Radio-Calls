/**
 * Learning: what to practise, when, and with how much help. Everything is worked out from the graded calls in
 * src/store/results, so there is nothing else to save, export or clear.
 *
 *   record(result)            add a graded call (the session player already does this through addResult)
 *   due(now?, limit?)         calls and skills to review now, mixed, at most about five minutes' worth
 *   nextSupportLevel(callId)  how much of the call to show: script, keywords, letters or none
 *   weakSkills()              skills still going wrong, worst first, each with a drill
 *   pathFor(level)            the course for a certificate, with what's done and what's next
 *   warmupFor(flight?)        up to six calls to say before a real flight
 *
 * The other files here are pure functions over a list of outcomes; port those. This one only connects them to the app's stores.
 * In React use the hooks in src/ui/learn/useLearn.ts, which also re-render when results change.
 */
import type { Level, Scenario } from '../core/types'
import { loadIndex, type ScenarioInfo } from '../content'
import { useStore } from '../store'
import { addResult, useResults, type CallResult } from '../store/results'
import { usePrefs } from '../ui/settings/prefs'
import lessons from '../../content/lessons/lessons.json'
import paths from '../../content/lessons/paths.json'
import { rungFrom, topRung } from './ladder'
import { EAR_RUNGS } from './ear'
import type { Path } from './lessons'
import { sourceOf, splitCallId, type SupportLevel } from './log'
import { learned } from './schedule'
import { doneItems, whereOn, type Progress } from './path'
import { buildCards, dueItems, type Cards, type DueItem } from './queue'
import { skillStates, weakest, type SkillState } from './skills'
import { supportFor } from './support'
import { pickFromFlight, pickGeneral } from './warmup'

export type { DueItem, SkillState, SupportLevel, Path, Progress }

let catalog: Map<string, ScenarioInfo> | null = null
/** Lets reviews mix categories and skip scenarios that no longer exist. Fetched once when first needed; everything works without it. */
export const ready = (): Promise<void> => (catalog ? Promise.resolve() : loadIndex().then((l) => { catalog = new Map(l.map((s) => [s.id, s])); memo = null }))

let memo: { log: CallResult[]; cards: Cards; skills: Map<string, SkillState> } | null = null
const holds = (id: string) => !!catalog?.get(id)?.skills.some((s) => /hold short/i.test(s))
function state() {
  const log = useResults.getState().results
  if (memo?.log !== log) memo = { log, cards: buildCards(log, holds), skills: skillStates(log, holds) }
  return memo
}
const flights = () => useStore.getState().flights
const stepsIn = new Map(lessons.flatMap((l) => l.say.map((s) => [`lesson:${l.id}/${s.id}`, true])))
const gone = new Set<string>()
/** A call that turned out not to be in its scenario any more. It stops being offered. */
export const forget = (callId: string): void => { gone.add(callId) }
const exists = (id: string, step: string) => gone.has(`${id}/${step}`) ? false : sourceOf(id) === 'lesson' ? stepsIn.has(`${id}/${step}`)
  : !catalog || catalog.has(id) || flights().some((f) => f.id === id && f.steps.some((s) => s.id === step))
const goal = (): Level | '' => usePrefs.getState().goal

export const record = (r: CallResult): void => addResult(r)
export const due = (now: number = Date.now(), limit = 8): DueItem[] =>
  dueItems(state().cards, now, { limit, exists, group: (id) => catalog?.get(id)?.category ?? id })
/** When the next thing comes back, or null when nothing is waiting. */
export function nextDue(): number | null {
  let t = Infinity
  for (const [id, c] of state().cards.calls) { const { scenarioId, stepId } = splitCallId(id); if (!learned(c) && exists(scenarioId, stepId)) t = Math.min(t, c.due) }
  return t === Infinity ? null : t
}
export const nextSupportLevel = (callId: string): SupportLevel => supportFor(callId, state().log, goal() === '' || goal() === 'private')
export const weakSkills = (): SkillState[] => weakest(state().skills.values())

export const copyRung = (): number => rungFrom(state().log, 'copy', topRung(goal() !== 'private' && goal() !== ''))
export const earRung = (): number => rungFrom(state().log, 'ear', EAR_RUNGS.length - 1)

const passed = () => new Set(useStore.getState().attempts.filter((a) => !a.partial && a.calls.length && a.calls.every((c) => c.pass)).map((a) => a.scenarioId))
export function pathFor(level: Level | ''): { path: Path; done: Set<string>; at: Progress } {
  const path = (paths as Path[]).find((p) => p.level === (level || 'private')) ?? (paths as Path[])[0]
  const done = doneItems(state().log, passed())
  return { path, done, at: whereOn(path, done) }
}
/** Pass the scenario of a planned flight (FlightPlan.scenario), or nothing for a general refresh. */
export const warmupFor = (flight?: Pick<Scenario, 'id' | 'steps'>): DueItem[] =>
  flight ? pickFromFlight(flight, weakSkills()) : pickGeneral(due(Date.now(), 6), weakSkills())
