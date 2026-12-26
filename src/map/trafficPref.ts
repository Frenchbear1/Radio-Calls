/** Whether other traffic is drawn. Off means working from the radio alone. Kept on the device. */
import { useSyncExternalStore } from 'react'

const KEY = 'rc-traffic', listeners = new Set<() => void>()
let shown = true
try { shown = localStorage.getItem(KEY) !== 'off' } catch { /* private mode: on */ }

export function setShowTraffic(on: boolean) {
  shown = on
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* lasts until the page closes */ }
  listeners.forEach(f => f())
}
export const useShowTraffic = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f) } }, () => shown)
