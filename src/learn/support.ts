/** Full call, key words, first letters, nothing: how much is on screen, stepped by results. */
import { callId, sourceOf, type Outcome, type SupportLevel } from './log.ts'

export const FADE: SupportLevel[] = ['script', 'keywords', 'letters', 'none']
const less = (l: SupportLevel) => FADE[Math.min(3, FADE.indexOf(l) + 1)]
const more = (l: SupportLevel) => FADE[Math.max(0, FADE.indexOf(l) - 1)]

/** One step from what was on screen last time. Two misses in a row at the same call bring the whole call back. */
function step(o: Outcome, missedBefore: boolean): SupportLevel {
  if (o.pass) return less(o.support)
  if (missedBefore) return 'script'
  // First letters are no use for a call you've just got wrong.
  return o.support === 'none' ? 'keywords' : more(o.support)
}

/**
 * Help for the next go at a call.
 * Seen before: follow that call. New: follow how the last few calls went, starting from the whole call for a beginner
 * and from nothing for anyone who already holds a certificate, because worked examples slow down people who don't need them.
 */
export function supportFor(id: string, log: Outcome[], beginner: boolean): SupportLevel {
  const src = sourceOf(id)
  if (src === 'drill' || src === 'copy' || src === 'ear' || src === 'warmup') return 'none'
  let own: SupportLevel | null = null, general: SupportLevel = beginner ? 'script' : 'none', ownMiss = false, runMiss = false, n = 0, steady = 0
  for (const o of log) {
    if (o.attempt > 1) continue
    const s = sourceOf(o.scenarioId)
    if (s !== 'call' && s !== 'lesson') continue
    if (callId(o) === id) { own = step(o, ownMiss); ownMiss = !o.pass }
    // Across different calls, help goes only after two passes in a row at the same level: each call is still new.
    if (!o.pass) { general = step(o, runMiss); steady = 0 } else if (o.support === general && ++steady < 2) { /* once more at this level */ } else { general = less(o.support); steady = 0 }
    runMiss = !o.pass; n++
  }
  if (own) return own
  // Past the first few calls a new one never opens with the answer. Trying first is what makes it stick.
  return n >= 3 && general === 'script' ? 'keywords' : general
}
