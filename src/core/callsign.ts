import { AIRLINES, DIGIT_NAMES, DIGIT_SERVICES, GA_TYPES, PHONETIC, TEENS, TENS } from './lexicon.ts'

export interface Callsign { callsign: string; short?: string }
export interface CallsignParts { prefix: string; suffix: string; tail: string; airline: boolean }

const lower = (a: string[]) => new Set(a.map(s => s.toLowerCase()))
const GA = lower([...GA_TYPES, ...DIGIT_SERVICES])
const AIR = lower(AIRLINES)

/** "Skyhawk 738VT" -> prefix/suffix. "N738VT" -> November + 738VT. Suffix is upper case. */
export function splitCallsign(cs: string): CallsignParts {
  let s = cs.trim().replace(/\s+/g, ' '), tail = ''
  const t = /\s(heavy|super)$/i.exec(s)
  if (t) { tail = t[1].toLowerCase(); s = s.slice(0, t.index) }
  const n = /^N(\d[0-9A-Z]*)$/i.exec(s)
  if (n) return { prefix: 'November', suffix: n[1].toUpperCase(), tail, airline: false }
  const m = /^(.*?)\s*(\d[0-9A-Z]*(?:\s[A-Z0-9]{1,2})?)$/i.exec(s)
  if (!m) return { prefix: s, suffix: '', tail, airline: false }
  const prefix = m[1].trim().replace(/\bN$/, 'November'), suffix = m[2].replace(/\s/g, '').toUpperCase()
  return { prefix, suffix, tail, airline: /^\d{1,4}$/.test(suffix) && !GA.has(prefix.toLowerCase()) }
}

/** AIM 4-2-4: after ATC shortens it, type plus the last three characters. Airlines never shorten. */
export function shortCallsign(cs: string): string {
  const p = splitCallsign(cs)
  if (p.airline || p.suffix.length <= 3) return cs
  return `${p.prefix} ${p.suffix.slice(-3)}`
}

export function isValidNNumber(n: string): boolean {
  return /^N?(?:[1-9]\d{0,4}|[1-9]\d{0,3}[A-HJ-NP-Z]|[1-9]\d{0,2}[A-HJ-NP-Z]{2})$/i.test(n.trim())
}

/** Learner's own aeroplane: ("n738vt", "Skyhawk") -> Skyhawk 738VT / Skyhawk 8VT. Null when it isn't a possible US registration. */
export function customCallsign(nNumber: string, type = 'November'): Required<Callsign> | null {
  const n = nNumber.trim().toUpperCase().replace(/[\s-]/g, '')
  if (!isValidNNumber(n)) return null
  const callsign = `${type.trim() || 'November'} ${n.replace(/^N/, '')}`
  return { callsign, short: shortCallsign(callsign) }
}

export function fillCallsign(text: string, cs: Callsign): string {
  return text.replaceAll('{CS}', cs.callsign).replaceAll('{cs}', cs.short || shortCallsign(cs.callsign))
}

export const sayDigits = (s: string) => [...s].map(c => DIGIT_NAMES[+c] ?? c).join(' ')
export const sayChars = (s: string) => [...s.toUpperCase()].map(c => /\d/.test(c) ? DIGIT_NAMES[+c] : PHONETIC[c] ?? c).join(' ')

const two = (n: number) => n < 10 ? DIGIT_NAMES[n].replace('niner', 'nine') : n < 20 ? TEENS[n - 10] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + DIGIT_NAMES[n % 10].replace('niner', 'nine') : '')

/** Group form used for airline flight numbers and airways: 1482 "fourteen eighty two", 157 "one fifty seven", 105 "one zero five". */
export function sayGroup(s: string): string {
  if (/^0/.test(s) || s.length > 4) return sayDigits(s)
  const n = +s
  if (s.length === 1) return DIGIT_NAMES[n]
  if (s.length === 2) return two(n)
  const hi = Math.floor(n / 100), lo = n % 100
  if (n === 1000 || (n % 1000 === 0)) return `${two(n / 1000)} thousand`
  if (lo === 0) return `${two(hi)} hundred`
  return `${two(hi)} ${lo < 10 ? 'zero ' + DIGIT_NAMES[lo] : two(lo)}`
}

export function speakCallsign(cs: string): string {
  const p = splitCallsign(cs)
  if (!p.suffix) return cs
  return [p.prefix.replace(/^RV$/, 'R V'), p.airline ? sayGroup(p.suffix) : sayChars(p.suffix), p.tail].filter(Boolean).join(' ')
}

export const isAirline = (w: string) => AIR.has(w.toLowerCase())
export const isGaType = (w: string) => GA.has(w.toLowerCase())
