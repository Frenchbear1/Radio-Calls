import type { Category, Element, Level, Ref, Scenario } from '../core/types'
export * from './labels'

export interface ScenarioInfo {
  id: string; pack: string; title: string; level: Level; category: Category; difficulty: 1 | 2 | 3; minutes: number
  summary: string; skills: string[]; airport: string; place: string
  /** First position in the scenario, [lat, lon]. */
  at: [number, number] | null
  kinds: Element['kind'][]; calls: number
  /** Everything the learner says, lowercase, for phrase search. */
  say: string
}

/* ---------- scenarios ---------- */
const packs = import.meta.glob<Scenario[]>('../../content/scenarios/*.json', { import: 'default' })
const loaded = new Map<string, Promise<Scenario[]>>()

/** A failed download is forgotten, so trying again really tries again. */
function once<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  let p = cache.get(key)
  if (!p) { p = load(); cache.set(key, p); p.catch(() => cache.delete(key)) }
  return p
}
export function loadPack(pack: string): Promise<Scenario[]> {
  const get = packs[`../../content/scenarios/${pack}.json`]
  return get ? once(loaded, pack, get) : Promise.reject(new Error(`No scenario pack called ${pack}`))
}

const indexCache = new Map<string, Promise<ScenarioInfo[]>>()
export const loadIndex = (): Promise<ScenarioInfo[]> =>
  once(indexCache, 'i', () => import('./scenario-index.json').then((m) => m.default as unknown as ScenarioInfo[]))

/** Resolves undefined when there is no such scenario; rejects when it could not be downloaded. */
export async function loadScenario(id: string): Promise<Scenario | undefined> {
  const info = (await loadIndex()).find((s) => s.id === id)
  if (!info) return undefined
  return (await loadPack(info.pack)).find((s) => s.id === id)
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
const hay = new WeakMap<ScenarioInfo, { title: string; skills: string; place: string; rest: string }>()
function fields(s: ScenarioInfo) {
  let h = hay.get(s)
  if (!h) {
    h = { title: fold(s.title), skills: fold(s.skills.join(' ')), place: fold(`${s.airport} ${s.airport.replace(/^K/, '')} ${s.place}`), rest: fold(`${s.summary} ${s.category.replace(/-/g, ' ')} ${s.level} ${s.say}`) }
    hay.set(s, h)
  }
  return h
}
/** Every word must appear somewhere. Titles count most, then airport and skills, then what is said. */
export function searchScenarios(list: ScenarioInfo[], query: string): ScenarioInfo[] {
  const words = fold(query).split(/[\s,]+/).filter(Boolean)
  if (!words.length) return list
  const phrase = words.join(' ')
  const scored: { s: ScenarioInfo; n: number }[] = []
  for (const s of list) {
    const f = fields(s)
    let n = 0
    for (const w of words) {
      const v = f.title.includes(w) ? (new RegExp(`(^|\\W)${w.replace(/[^\p{L}\p{N}]/gu, '\\$&')}`, 'u').test(f.title) ? 9 : 5) : f.place.includes(w) ? 6 : f.skills.includes(w) ? 5 : f.rest.includes(w) ? 1 : 0
      if (!v) { n = 0; break }
      n += v
    }
    if (!n) continue
    if (words.length > 1) n += f.title.includes(phrase) ? 12 : f.skills.includes(phrase) ? 8 : f.rest.includes(phrase) ? 4 : 0
    scored.push({ s, n })
  }
  return scored.sort((a, b) => b.n - a.n).map((x) => x.s)
}

/* ---------- reference ---------- */
export type LinkStatus = 'opened' | 'found' | 'unavailable'
export interface Section { id: string; title: string; url: string; status: LinkStatus; verified: string; paragraphs?: { id: string; title: string }[] }
export interface Source {
  key: string; title: string; short: string; publisher: string
  kind: 'manual' | 'order' | 'regulation' | 'advisory-circular' | 'handbook' | 'standard' | 'guide' | 'tool' | 'video' | 'newsletter' | 'web'
  edition: string; effective?: string; goodFor: string; url: string; status: LinkStatus; verified: string; notes?: string; usOnly?: boolean; sections: Section[]
}
export type PhraseGroup = 'basics' | 'ground' | 'takeoff-landing' | 'pattern-ctaf' | 'altitude-speed' | 'heading-route' | 'clearance'
  | 'radar-traffic' | 'airspace-vfr' | 'approach' | 'holding' | 'weather' | 'emergency' | 'airline-oceanic'
export interface Phrase {
  id: string; phrase: string; saidBy: 'pilot' | 'atc' | 'both'; group: PhraseGroup; meaning: string; when: string
  example: { by: 'pilot' | 'atc'; text: string }; mistake: string; standard: boolean; seeAlso?: string[]; ref: Ref
}
export interface RefTable {
  id: string; title: string; intro: string; layout: 'grid' | 'steps'; columns: { key: string; label: string }[]
  rows: (Record<string, string> & { ref?: string })[]; notes?: string[]; refs: Ref[]
}

const files = import.meta.glob<any>('../../content/reference/*.json', { import: 'default' })
const refCache = new Map<string, Promise<any>>()
function reference(name: string): Promise<any> {
  const get = files[`../../content/reference/${name}.json`]
  return get ? once(refCache, name, get) : Promise.reject(new Error(`Missing reference file ${name}`))
}
export const loadSources = (): Promise<Source[]> => reference('sources').then((f) => f.sources)
export const loadPhrases = (): Promise<Phrase[]> => reference('phrases').then((f) => f.phrases)
export const loadTables = (): Promise<RefTable[]> => reference('tables').then((f) => f.tables)
export const findSource = (key: string): Promise<Source | undefined> => loadSources().then((l) => l.find((s) => s.key === key))
