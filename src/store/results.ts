import { create } from 'zustand'

/** How much of the model call was on screen before the learner spoke. */
export type SupportLevel = 'script' | 'keywords' | 'letters' | 'none'
export const SUPPORT_ORDER: SupportLevel[] = ['none', 'letters', 'keywords', 'script']

/** One graded transmission, first tries and retries alike. Written once, never edited; only a misheard call is withdrawn. Drill calls have scenarioId "drill:<kind>". */
export interface CallResult {
  scenarioId: string
  stepId: string
  at: number                                      // ms since 1970
  score: number
  pass: boolean
  /** Same order as step.elements */
  statuses: ('hit' | 'wrong' | 'missing')[]
  /** Kind of each element, so results still mean something if the scenario is rewritten */
  kinds: string[]
  support: SupportLevel
  /** The written hint was opened */
  hint: boolean
  /** 1 = first go at this step during this visit */
  attempt: number
  typed: boolean
}
export const callIdOf = (r: { scenarioId: string; stepId: string }) => `${r.scenarioId}/${r.stepId}`

const KEY = 'radiocalls.results', KEEP = 10_000
export function cleanResults(raw: unknown): CallResult[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((r) => r && typeof r.scenarioId === 'string' && typeof r.stepId === 'string' && typeof r.at === 'number' && typeof r.score === 'number' && Array.isArray(r.statuses) && Array.isArray(r.kinds) && SUPPORT_ORDER.includes(r.support))
}
const load = () => { try { return cleanResults(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { return [] } }

export const useResults = create<{ results: CallResult[] }>()(() => ({ results: load() }))
export const addResult = (r: CallResult) => useResults.setState((s) => ({ results: [...s.results, r].slice(-KEEP) }))
/** The app misheard: the call never counted, so it leaves no trace in the record. */
export const withdrawResult = (at: number, scenarioId: string, stepId: string) =>
  useResults.setState((s) => ({ results: s.results.filter((r) => !(r.at === at && r.scenarioId === scenarioId && r.stepId === stepId)) }))
export const setResults = (results: CallResult[]) => useResults.setState({ results })

useResults.subscribe((s) => { try { localStorage.setItem(KEY, JSON.stringify(s.results)) } catch { dispatchEvent(new Event('radiocalls:unsaved')) } })
addEventListener('storage', (e) => { if (e.key === KEY) { const r = load(); if (r.length !== useResults.getState().results.length) useResults.setState({ results: r }) } })
