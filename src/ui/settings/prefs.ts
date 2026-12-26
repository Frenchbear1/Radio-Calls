import { create } from 'zustand'
import type { Level } from '../../core/types'
import { setRadioAmount } from '../../audio/radio'

/** Choices the shared store has no field for. Kept under their own key; export and import carry both. */
export interface Prefs {
  goal: Level | ''
  /** Home airport id, "KAPF" */
  home: string
  /** Radio character on recorded voices, 0 clean to 1 scratchy */
  radio: number
  /** Hear your own voice in the headset while transmitting */
  hearSelf: boolean
  /** auto = whatever chart suits the scenario */
  chart: 'auto' | 'sectional' | 'tac' | 'ifr-low' | 'none'
  routes: { route: string; title: string; at: number }[]
}
const KEY = 'radio-calls.prefs'
const base: Prefs = { goal: '', home: '', radio: 0.75, hearSelf: false, chart: 'auto', routes: [] }
const oneOf = <T,>(v: unknown, list: readonly T[], or: T): T => (list.includes(v as T) ? (v as T) : or)

export function cleanPrefs(raw: unknown): Prefs {
  const r = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>
  return {
    goal: oneOf(r.goal, ['', 'private', 'instrument', 'commercial', 'atp'] as const, ''),
    home: typeof r.home === 'string' ? r.home.slice(0, 5) : '',
    radio: typeof r.radio === 'number' && r.radio >= 0 && r.radio <= 1 ? r.radio : base.radio,
    hearSelf: r.hearSelf === true,
    chart: oneOf(r.chart, ['auto', 'sectional', 'tac', 'ifr-low', 'none'] as const, 'auto'),
    routes: Array.isArray(r.routes) ? r.routes.filter((x) => typeof x?.route === 'string' && typeof x?.title === 'string' && typeof x?.at === 'number').slice(0, 8) : [],
  }
}
const load = () => { try { return cleanPrefs(JSON.parse(localStorage.getItem(KEY) ?? 'null')) } catch { return base } }

export const usePrefs = create<Prefs>()(load)
setRadioAmount(usePrefs.getState().radio)
usePrefs.subscribe((s) => {
  setRadioAmount(s.radio)
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { dispatchEvent(new Event('radiocalls:unsaved')) }
})
addEventListener('storage', (e) => { if (e.key === KEY) usePrefs.setState(load()) })

export const setPrefs = (p: Partial<Prefs>) => usePrefs.setState(p)
export const rememberRoute = (route: string, title: string) =>
  usePrefs.setState((s) => ({ routes: [{ route, title, at: Date.now() }, ...s.routes.filter((r) => r.route !== route)].slice(0, 8) }))
