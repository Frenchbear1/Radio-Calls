import type { Scenario, TalkStep } from '../core/types.ts'
import { spread, type DueItem } from './queue.ts'
import type { SkillState } from './skills.ts'

/**
 * Five minutes before a real flight: the calls from that route you'd least like to fumble, in the order you'll make them.
 * First call always; then one per station, preferring calls that lean on what you've been missing and calls with the most to read back.
 */
export function pickFromFlight(s: Pick<Scenario, 'id' | 'steps'>, weak: SkillState[], limit = 6): DueItem[] {
  const talks = s.steps.map((x, n) => ({ x, n })).filter((t): t is { x: TalkStep; n: number } => t.x.type === 'talk')
  if (!talks.length) return []
  const bad = new Map(weak.map((w) => [w.skill as string, w.rate]))
  const worth = (t: TalkStep) => t.elements.reduce((n, e) => n + (e.weight === 'critical' ? 0.3 : 0.1) + (bad.get(e.kind) ?? 0) * 2, 0)
  const picked = new Set([talks[0].n]), stations = new Set([talks[0].x.to])
  const ranked = [...talks].sort((a, b) => worth(b.x) - worth(a.x) || a.n - b.n)
  for (const fresh of [true, false]) for (const t of ranked) if (picked.size < limit && !picked.has(t.n) && (!fresh || !stations.has(t.x.to))) { picked.add(t.n); stations.add(t.x.to) }
  return talks.filter((t) => picked.has(t.n)).map((t) => ({ type: 'call', callId: `${s.id}/${t.x.id}`, scenarioId: s.id, stepId: t.x.id, due: 0 }))
}
/** No route: what's due, topped up with drills on weak skills, then a general mix. */
export function pickGeneral(due: DueItem[], weak: SkillState[], limit = 6): DueItem[] {
  const out = due.slice(0, limit), have = new Set(out.flatMap((i) => (i.type === 'skill' ? [i.drill] : [])))
  const add = (i: { skill: SkillState['skill']; label: string; drill: string }) => { if (out.length < limit && !have.has(i.drill)) { have.add(i.drill); out.push({ type: 'skill', skill: i.skill, label: i.label, drill: i.drill, due: 0 }) } }
  weak.forEach(add)
  ;([['taxiway', 'Taxi routes', 'taxi'], ['hold-short', 'Hold short', 'hold-short'], ['runway', 'Runways', 'landing'], ['heading', 'Headings', 'heading'], ['frequency', 'Frequencies', 'frequency'], ['squawk', 'Squawk codes', 'squawk']] as const)
    .forEach(([skill, label, drill]) => add({ skill, label, drill }))
  return spread(out, (i) => (i.type === 'skill' ? i.drill : i.scenarioId))
}
