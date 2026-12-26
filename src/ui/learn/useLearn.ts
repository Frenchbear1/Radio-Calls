import { useEffect, useMemo, useState } from 'react'
import { copyRung, due, earRung, nextDue, pathFor, ready, weakSkills } from '../../learn'
import { useStore } from '../../store'
import { useResults } from '../../store/results'
import { usePrefs } from '../settings/prefs'

/** Everything a screen needs to say what's next. Re-renders when a call is graded, the course changes or the scenario list arrives. */
export function useLearn() {
  const results = useResults((s) => s.results), attempts = useStore((s) => s.attempts), flights = useStore((s) => s.flights), goal = usePrefs((s) => s.goal)
  const [loaded, setLoaded] = useState(0)
  useEffect(() => { let live = true; ready().then(() => { if (live) setLoaded(1) }, () => {}); return () => { live = false } }, [])
  return useMemo(() => ({ due: due(), nextDue: nextDue(), weak: weakSkills(), course: pathFor(goal), copyRung: copyRung(), earRung: earRung() }),
    [results, attempts, flights, goal, loaded]) // eslint-disable-line react-hooks/exhaustive-deps
}
/** Rough time to go through n reviews, in words. */
export const howLong = (n: number) => { const m = Math.max(1, Math.round(n * 0.6)); return m === 1 ? 'About a minute' : `About ${m} minutes` }
