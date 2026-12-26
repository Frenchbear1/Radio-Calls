import { create } from 'zustand'
import { customCallsign, isValidNNumber } from '../core/callsign.ts'
import { cleanHeard, setHeard, useHeard } from './heard'
import { cleanResults, setResults, useResults } from './results'
import type { GradeResult, Scenario } from '../core/types'

export type ThemeChoice = 'system' | 'light' | 'night'
export type CaptionMode = 'on' | 'after' | 'off'

export interface Settings {
  theme: ThemeChoice
  /** on = as they talk, after = once you have answered, off = only if you ask */
  captions: CaptionMode
  /** Move on by itself after a passed call */
  handsFree: boolean
  /** A quick tap keeps the key down until the next tap */
  tapToLock: boolean
  /** Always type instead of talking */
  typing: boolean
  /** Voice speed, 0.8 to 1.3 */
  rate: number
  /** Learner's own aeroplane. tail: "N738VT". make: how it's said on the radio, "Skyhawk" */
  tail: string
  make: string
  airspace: boolean
}
export interface CallRecord { stepId: string; score: number; pass: boolean; /** Element labels that were wrong or missing */ missed: string[]; kinds: string[]; /** The learner said it right and the app misheard: passed, but left out of the average */ misheard?: boolean }
export interface Attempt { scenarioId: string; title: string; at: number; score: number; calls: CallRecord[]; /** true when only missed calls were repeated */ partial?: boolean }
export interface DrillStat { tries: number; passes: number; best: number; lastAt: number }
export interface Resume { scenarioId: string; title: string; step: number; at: number }

interface Data {
  v: 1
  settings: Settings
  onboarded: boolean
  attempts: Attempt[]
  drills: Record<string, DrillStat>
  resume: Resume | null
  /** Flights made in Plan; #/fly/<scenario.id> plays them */
  flights: Scenario[]
}
interface Actions {
  set(patch: Partial<Settings>): void
  finishWelcome(): void
  addAttempt(a: Attempt): void
  addDrill(kind: string, pass: boolean, streak: number): void
  /** Take back the last try at a drill, when the app misheard it */
  dropDrill(kind: string): void
  setResume(r: Resume | null): void
  saveFlight(s: Scenario): void
  removeFlight(id: string): void
  exportData(): string
  /** Returns false and changes nothing if the file isn't a Radio Calls export */
  importData(json: string): boolean
  clearProgress(): void
}

const KEY = 'radiocalls'
const defaults = (): Data => ({
  v: 1,
  settings: { theme: 'system', captions: 'on', handsFree: false, tapToLock: true, typing: false, rate: 1, tail: '', make: '', airspace: true },
  onboarded: false, attempts: [], drills: {}, resume: null, flights: [],
})

const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** Accepts any older or damaged shape and keeps what is usable. */
function migrate(raw: unknown): Data {
  const d = defaults()
  if (!obj(raw)) return d
  if (obj(raw.settings)) for (const k of Object.keys(d.settings) as (keyof Settings)[]) if (typeof raw.settings[k] === typeof d.settings[k]) (d.settings as unknown as Record<string, unknown>)[k] = raw.settings[k]
  if (!['system', 'light', 'night'].includes(d.settings.theme)) d.settings.theme = 'system'
  if (!['on', 'after', 'off'].includes(d.settings.captions)) d.settings.captions = 'on'
  d.settings.rate = Math.min(1.3, Math.max(0.8, d.settings.rate || 1))
  d.onboarded = raw.onboarded === true
  if (Array.isArray(raw.attempts)) d.attempts = raw.attempts.filter((a) => obj(a) && typeof a.scenarioId === 'string' && typeof a.at === 'number' && typeof a.score === 'number' && Array.isArray(a.calls)) as Attempt[]
  if (obj(raw.drills)) for (const [k, v] of Object.entries(raw.drills)) if (obj(v) && typeof v.tries === 'number' && typeof v.passes === 'number') d.drills[k] = { tries: v.tries, passes: v.passes, best: Number(v.best) || 0, lastAt: Number(v.lastAt) || 0 }
  if (obj(raw.resume) && typeof raw.resume.scenarioId === 'string' && typeof raw.resume.step === 'number') d.resume = raw.resume as unknown as Resume
  if (Array.isArray(raw.flights)) d.flights = raw.flights.filter((f) => obj(f) && typeof f.id === 'string' && Array.isArray(f.steps) && obj(f.aircraft) && obj(f.place)) as unknown as Scenario[]
  return d
}
function load(): Data {
  try { const s = localStorage.getItem(KEY); return migrate(s ? JSON.parse(s) : null) } catch { return defaults() }
}
const pick = (s: Data): Data => ({ v: 1, settings: s.settings, onboarded: s.onboarded, attempts: s.attempts, drills: s.drills, resume: s.resume, flights: s.flights })

export const useStore = create<Data & Actions>()((set, get) => ({
  ...load(),
  set: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
  finishWelcome: () => set({ onboarded: true }),
  addAttempt: (a) => set((s) => ({ attempts: [...s.attempts, a].slice(-600) })),
  addDrill: (kind, pass, streak) => set((s) => {
    const o = s.drills[kind] ?? { tries: 0, passes: 0, best: 0, lastAt: 0 }
    return { drills: { ...s.drills, [kind]: { tries: o.tries + 1, passes: o.passes + (pass ? 1 : 0), best: Math.max(o.best, streak), lastAt: Date.now() } } }
  }),
  dropDrill: (kind) => set((s) => { const o = s.drills[kind]; return o ? { drills: { ...s.drills, [kind]: { ...o, tries: Math.max(0, o.tries - 1) } } } : {} }),
  setResume: (resume) => set({ resume }),
  saveFlight: (f) => set((s) => ({ flights: [f, ...s.flights.filter((x) => x.id !== f.id)].slice(0, 12) })),
  removeFlight: (id) => set((s) => ({ flights: s.flights.filter((x) => x.id !== id) })),
  exportData: () => JSON.stringify({ app: 'radiocalls', savedAt: new Date().toISOString(), ...pick(get()), results: useResults.getState().results, heard: useHeard.getState().heard }, null, 2),
  importData: (json) => {
    try { const r: unknown = JSON.parse(json); if (!obj(r) || r.app !== 'radiocalls') return false; set(migrate(r)); setResults(cleanResults(r.results)); setHeard(cleanHeard(r.heard)); return true } catch { return false }
  },
  clearProgress: () => { set({ attempts: [], drills: {}, resume: null }); setResults([]); setHeard([]) },
}))

let warned = false
let timer: ReturnType<typeof setTimeout> | undefined
const save = () => {
  timer = undefined
  try { localStorage.setItem(KEY, JSON.stringify(pick(useStore.getState()))) } catch { if (!warned) { warned = true; dispatchEvent(new Event('radiocalls:unsaved')) } }
}
useStore.subscribe(() => { timer ??= setTimeout(save, 120) })
addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); save() } })
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) try { useStore.setState(migrate(JSON.parse(e.newValue))); clearTimeout(timer); timer = undefined } catch { /* other tab wrote something unreadable: keep ours */ } })

/* ---------- derived ---------- */
export const bestScore = (attempts: Attempt[], id: string): number | null =>
  attempts.reduce<number | null>((b, a) => (a.scenarioId === id && !a.partial && (b === null || a.score > b) ? a.score : b), null)

/** Average over the calls that were really graded; null if none were. */
export const averageOf = (ids: string[], calls: CallRecord[]): number | null => {
  const by = new Map(calls.map((c) => [c.stepId, c])), counted = ids.filter((id) => !by.get(id)?.misheard)
  return counted.length ? Math.round(counted.reduce((n, id) => n + (by.get(id)?.score ?? 0), 0) / counted.length) : null
}

export const recordOf = (stepId: string, g: GradeResult): CallRecord => {
  const bad = g.elements.filter((e) => e.status !== 'hit' && e.element.weight !== 'nice')
  return { stepId, score: g.score, pass: g.pass, missed: bad.map((e) => e.element.label), kinds: bad.map((e) => e.element.kind) }
}

/** Callsign to use for a scenario, honouring the learner's own N-number where the scenario allows it. */
export function callsignFor(aircraft: Scenario['aircraft'], s: Pick<Settings, 'tail' | 'make'>): { callsign: string; short?: string } {
  return (aircraft.customisable && customCallsign(s.tail, s.make.trim() || undefined)) || { callsign: aircraft.callsign, short: aircraft.short }
}
export const validTail = (t: string): boolean => isValidNNumber(t.replace(/[\s-]/g, ''))
export * from './results'
export * from './heard'
