import { useEffect, useSyncExternalStore } from 'react'
import { useStore } from '../../store'

const mq = matchMedia('(prefers-color-scheme: dark)')
const sub = (f: () => void) => { mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }

/** The theme on screen now, after following the system if that's the setting. */
export function useTheme(): 'light' | 'night' {
  const choice = useStore((s) => s.settings.theme)
  const dark = useSyncExternalStore(sub, () => mq.matches)
  return choice === 'system' ? (dark ? 'night' : 'light') : choice
}
export function useApplyTheme() {
  const theme = useTheme()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', theme === 'night' ? '#10201f' : '#f3f5ec'))
  }, [theme])
}
