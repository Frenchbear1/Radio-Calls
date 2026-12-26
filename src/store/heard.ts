import { create } from 'zustand'

/** What the microphone gave us for a spoken call that didn't pass. Stays on this device unless the learner exports it. */
export interface Heard {
  at: number; scenarioId: string; stepId: string
  /** Word for word as recognised, best guess first */
  said: string[]
  /** The model call, callsign filled in */
  ideal: string
  missed: string[]
  /** The learner says the call was right and the app misheard it */
  disputed: boolean
}
const KEY = 'radiocalls.heard', KEEP = 500
export const cleanHeard = (raw: unknown): Heard[] => Array.isArray(raw)
  ? raw.filter((h) => h && typeof h.at === 'number' && typeof h.scenarioId === 'string' && typeof h.stepId === 'string' && Array.isArray(h.said) && typeof h.ideal === 'string' && Array.isArray(h.missed)) : []
const load = () => { try { return cleanHeard(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { return [] } }

export const useHeard = create<{ heard: Heard[] }>()(() => ({ heard: load() }))
export const setHeard = (heard: Heard[]) => useHeard.setState({ heard: heard.slice(-KEEP) })
export const addHeard = (h: Heard) => setHeard([...useHeard.getState().heard, h])
export const disputeHeard = (at: number) => setHeard(useHeard.getState().heard.map((h) => (h.at === at ? { ...h, disputed: true } : h)))
useHeard.subscribe((s) => { try { localStorage.setItem(KEY, JSON.stringify(s.heard)) } catch { dispatchEvent(new Event('radiocalls:unsaved')) } })
