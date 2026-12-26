import type { Element } from '../../core/types'
import type { SupportLevel } from '../../store/results'
import { nextSupportLevel } from '../../learn'
import type { Callsign } from './deps'

/** Finds each element's own words in the ideal call, so the marks sit on the call itself. */
export function locate(text: string, el: Element, cs: Callsign, taken: [number, number][]): [number, number] | null {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tries: RegExp[] = []
  switch (el.kind) {
    case 'callsign': for (const c of [cs.callsign, cs.short]) if (c) tries.push(new RegExp(esc(c), 'i')); break
    case 'facility': tries.push(new RegExp(esc(el.value), 'i')); break
    case 'runway': if (/hold(ing)? short/i.test(el.label)) tries.push(new RegExp(`hold(ing)? short (of )?(runway )?${esc(el.value)}\\b`, 'i')); tries.push(new RegExp(`runway ${esc(el.value)}\\b`, 'i')); break
    case 'altitude': tries.push(new RegExp(`(FL|flight level )${Math.round(el.value / 100)}\\b|\\b${esc(el.value.toLocaleString('en-US'))}\\b|\\b${el.value}\\b`, 'i')); break
    case 'heading': tries.push(new RegExp(`heading 0*${el.value}\\b|\\b0*${el.value}\\b`, 'i')); break
    case 'speed': case 'number': tries.push(new RegExp(`\\b${el.value}\\b`)); break
    case 'atis': tries.push(new RegExp(`information ${esc(el.value)}\\b`, 'i')); break
    case 'squawk': tries.push(new RegExp(`(squawk )?${esc(el.value)}\\b`, 'i')); break
    case 'altimeter': tries.push(new RegExp(`(altimeter )?${esc(el.value)}`, 'i')); break
    case 'taxiway': tries.push(new RegExp(`\\b${esc(el.value)}\\b`)); break
    case 'phrase': for (const p of [...el.any].sort((a, b) => b.length - a.length)) tries.push(new RegExp(`\\b${esc(p)}\\b`, 'i')); break
    default: tries.push(new RegExp(`\\b${esc(String(el.value))}\\b`, 'i'))
  }
  for (const r of tries) for (const m of text.matchAll(new RegExp(r, r.flags + 'g'))) {
    const a = m.index, b = a + m[0].length
    if (!taken.some(([x, y]) => a < y && b > x)) return [a, b]
  }
  return null
}

/** As much of the call as the level allows. `ideal` already has the callsign filled in. */
export function supportText(level: SupportLevel, ideal: string, elements: Element[], cs: Callsign): string {
  if (level === 'none') return ''
  if (level === 'script') return ideal
  // First letters keep the rhythm and punctuation: "Naples Ground, Skyhawk 738VT" becomes "N G, S 7"
  if (level === 'letters') return ideal.replace(/[A-Za-z0-9][A-Za-z0-9.,'’/-]*/g, (w) => w[0] + (/[.,]$/.test(w) ? w.slice(-1) : ''))
  const taken: [number, number][] = []
  for (const e of elements) { const at = locate(ideal, e, cs, taken); if (at) taken.push(at) }
  return taken.sort((a, b) => a[0] - b[0]).map(([a, b]) => ideal.slice(a, b)).join(' … ')
}

/** Where the learning plan would start this call. */
export function defaultSupport(callId: string): SupportLevel {
  try { return nextSupportLevel(callId) } catch { return 'none' }
}
