import { usePrefs } from '../settings/prefs'
import { audio, type ListenSession } from './deps'

/* Dev-only hook so calls can be "spoken" in tests: __radiocalls.say('Naples ground ...') before pressing the key. */
let script: string | null = null
let force = false
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__radiocalls = { mic: (on = true) => { force = on }, say: (t: string) => { script = t; force = true } }
}
function fake(o: { onLevel: (l: number) => void; onPartial?: (t: string) => void }): ListenSession {
  const words = (script ?? '').split(' ')
  const t0 = performance.now()
  let n = 0
  const a = setInterval(() => o.onLevel(0.35 + 0.5 * Math.abs(Math.sin(performance.now() / 130))), 40)
  const b = setInterval(() => { n = Math.min(words.length, n + 1); o.onPartial?.(words.slice(0, n).join(' ')) }, 70)
  const off = () => { clearInterval(a); clearInterval(b) }
  return { cancel: off, stop: async () => { off(); return { transcript: script ?? '', alternatives: [], durationMs: Math.max(performance.now() - t0, words.length * 330) } } }
}
export const listen: typeof audio.listen = (o) => (import.meta.env.DEV && force ? Promise.resolve(fake(o))
  : audio.listen({ record: true, sidetone: usePrefs.getState().hearSelf ? 0.3 : 0, ...o }))

/** ok = talking works here. fixable = it could after a change of setting, so keep offering it. Phones can't also record, which is fine. */
export function micState(): { ok: boolean; fixable: boolean; reason?: string } {
  if (import.meta.env.DEV && force) return { ok: true, fixable: true }
  const m = audio.micSupport()
  const ok = m.recognition === 'live'
  return { ok, fixable: ok || ['denied', 'no-mic', 'busy', 'service', 'network'].includes(m.problem ?? ''), reason: ok ? undefined : m.reason }
}
/** Words fit for the screen, whatever went wrong. */
export const micProblem = (e: unknown): string => (e instanceof audio.MicError ? e.message : 'The microphone didn’t start. Try the key again, or type your call.')

/** Voice level, kept out of React state so 60 updates a second cost nothing. */
export const level = {
  value: 0, subs: new Set<(l: number) => void>(),
  set(l: number) { this.value = Math.max(0, Math.min(1, l)); this.subs.forEach((f) => f(this.value)) },
  on(f: (l: number) => void) { this.subs.add(f); return () => { this.subs.delete(f) } },
}
