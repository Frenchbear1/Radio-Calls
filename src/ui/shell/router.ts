import { useSyncExternalStore } from 'react'

/** Hash routes: #/ , #/scenarios, #/scenarios/:id, #/fly/:id, #/drills, #/learn, #/plan, #/reference, #/progress, #/settings */
export type ScreenName = 'home' | 'scenarios' | 'fly' | 'drills' | 'learn' | 'plan' | 'reference' | 'progress' | 'settings'
export interface Route { name: ScreenName; params: string[]; query: URLSearchParams; path: string }

const NAMES = new Set<ScreenName>(['scenarios', 'fly', 'drills', 'learn', 'plan', 'reference', 'progress', 'settings'])
const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

export function parse(hash: string): Route {
  const [path, q = ''] = hash.replace(/^#\/?/, '').split('?')
  const [head = '', ...rest] = path.split('/').filter(Boolean)
  const name = NAMES.has(head as ScreenName) ? (head as ScreenName) : 'home'
  return { name, params: rest.map(decode), query: new URLSearchParams(q), path: '/' + path }
}

let current = parse(location.hash)
const subs = new Set<() => void>()
addEventListener('hashchange', () => { current = parse(location.hash); subs.forEach((f) => f()) })

export function useRoute(): Route {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => current)
}
/** go('/fly/ppl-ground-1'). Links can simply use href="#/fly/ppl-ground-1". */
export function go(path: string, opts?: { replace?: boolean }) {
  const url = '#' + (path.startsWith('/') ? path : '/' + path)
  if (opts?.replace) location.replace(url)
  else location.hash = url
}
