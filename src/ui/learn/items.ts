import type { PathItem } from '../../learn/lessons'
import index from '../../../content/lessons/lessons.json'
import { core } from '../session/deps'
import type { ScenarioInfo } from '../../content'

export const TRAINERS = {
  first: { title: 'Say it with them', detail: 'Hear a call, say the same thing. Nothing is scored.' },
  copy: { title: 'Copy and read back', detail: 'Hear it once, write it down, read it back. It gets longer as you improve.' },
  ear: { title: 'Pick out your callsign', detail: 'A busy frequency. Catch the call that’s yours.' },
  mixups: { title: 'Easily mixed up', detail: 'Pairs of phrases that sound close and mean different things.' },
} as const
let titles: Map<string, ScenarioInfo> | null = null
export const setTitles = (l: ScenarioInfo[]) => { titles = new Map(l.map((s) => [s.id, s])) }
export function itemTitle(i: PathItem): string {
  if (i.type === 'lesson') return index.find((l) => l.id === i.id)?.title ?? 'Lesson'
  if (i.type === 'trainer') return TRAINERS[i.id].title
  if (i.type === 'drill') return core.DRILL_KINDS.find((d) => d.kind === i.kind)?.title ?? 'Drill'
  return titles?.get(i.id)?.title ?? 'Scenario'
}
export function itemDetail(i: PathItem): string {
  if (i.type === 'lesson') return index.find((l) => l.id === i.id)?.summary ?? ''
  if (i.type === 'trainer') return TRAINERS[i.id].detail
  if (i.type === 'drill') return `Drill. ${core.DRILL_KINDS.find((d) => d.kind === i.kind)?.summary ?? ''}`
  const s = titles?.get(i.id)
  return s ? `Flight at ${s.place}, about ${s.minutes} minutes` : 'Flight'
}
