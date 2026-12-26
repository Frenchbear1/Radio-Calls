import { sourceOf, type Outcome } from './log.ts'
import { itemKey, type Path, type PathItem } from './lessons.ts'

/**
 * What has been done, worked out from the calls alone so nothing extra needs saving.
 * Lesson: its last spoken call passed. Scenario: in the passed set. Drill: three passes. Trainers: two passes; the first-words warm-up: one go.
 */
export function doneItems(log: Outcome[], passedScenarios: ReadonlySet<string>): Set<string> {
  const done = new Set<string>([...passedScenarios].map((id) => `scenario:${id}`))
  const n = new Map<string, number>()
  for (const o of log) {
    const src = sourceOf(o.scenarioId)
    if (src === 'call') continue
    if (src === 'warmup') { done.add('trainer:first'); continue }
    if (!o.pass) continue
    if (src === 'lesson') { done.add(o.scenarioId); continue }
    const key = src === 'drill' ? o.scenarioId : `trainer:${src}`
    n.set(key, (n.get(key) ?? 0) + 1)
    if (n.get(key)! >= (src === 'drill' ? 3 : 2)) done.add(key)
  }
  return done
}
export interface Progress { stage: number; item: PathItem | null; done: number; total: number }
/** The first thing not done yet. The mix-ups quiz isn't graded by voice, so it never holds the path up. */
export function whereOn(path: Path, done: ReadonlySet<string>): Progress {
  const all = path.stages.flatMap((s, stage) => s.items.map((item) => ({ stage, item })))
  const next = all.find((x) => !done.has(itemKey(x.item)) && !(x.item.type === 'trainer' && x.item.id === 'mixups'))
  return { stage: next?.stage ?? path.stages.length - 1, item: next?.item ?? null, done: all.filter((x) => done.has(itemKey(x.item))).length, total: all.length }
}
