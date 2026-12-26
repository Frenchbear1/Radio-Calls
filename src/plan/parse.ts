/** Turns what a pilot types or pastes into tokens. No lookups here. */
import type { Rules } from './types'

export interface Parsed {
  tokens: string[]
  rules?: Rules; altitudeFt?: number; tas?: number; callsign?: string; type?: string
  /** Tokens deliberately skipped, worth telling the pilot about */
  ignored: string[]
}

const SKIP = new Set(['DCT', 'DIRECT', 'TO', 'VIA', 'THEN', 'FROM', 'AT', 'AND', 'FT', 'FEET', 'KTS', 'KT', 'KNOTS', 'TAS', 'ALT', 'ALTITUDE', 'ROUTE', 'MSL', 'FOR', 'THE'])
const level = (s: string) => Number(s) * 100

export function parseRoute(input: string): Parsed {
  const text = input.toUpperCase().replace(/[\u2010-\u2015]/g, '-').replace(/[\u2192>]+/g, ' ').replace(/\u00a0/g, ' ').trim()
  if (/\(?\s*FPL\s*-/.test(text)) return parseFpl(text)
  const out: Parsed = { tokens: [], ignored: [] }
  // KAPF-KFMY-KSRQ is a route; -81.77 is a longitude
  const s = text.replace(/(\d),(\d{3})\b/g, '$1$2').replace(/([A-Z0-9])\s*-+\s*(?=[A-Z])/g, '$1 ').replace(/\.{2,}/g, ' ')
  scan(s.split(/[\s,;]+/), out)
  return out
}

function scan(words: string[], out: Parsed) {
  words = words.flatMap(w => (/^-?\d+\.\d+/.test(w) ? [w] : w.split('.'))).filter(Boolean)
  words.forEach((w, i) => {
    let m: RegExpExecArray | null
    if (SKIP.has(w)) return
    if (w === 'VFR' || w === 'IFR') { out.rules = w; return }
    if ((m = /^([NKM])(\d{3,4})(?:F(\d{3})|A(\d{3})|VFR)$/.exec(w))) {
      if (m[1] === 'N') out.tas = Number(m[2])
      if (m[3] || m[4]) out.altitudeFt = level(m[3] ?? m[4]); else out.rules ??= 'VFR'
      return
    }
    if ((m = /^FL(\d{2,3})$/.exec(w))) { out.altitudeFt = level(m[1]); return }
    if ((m = /^A(\d{3})$/.exec(w)) && !out.altitudeFt && i === words.length - 1) { out.altitudeFt = level(m[1]); return }
    if ((m = /^(\d{2,3})KTS?$/.exec(w))) { out.tas = Number(m[1]); return }
    if ((m = /^(\d{3,5})(?:FT|')?$/.exec(w))) {
      const n = Number(m[1])
      if (/^(KTS?|KNOTS)$/.test(words[i + 1] ?? '') || words[i - 1] === 'TAS') out.tas = n
      else if (n >= 500) out.altitudeFt = n
      else out.ignored.push(w)
      return
    }
    // N07, N12 and friends are airports; no registration that short is worth the clash
    if (/^N[1-9]\d{0,4}[A-Z]{0,2}$/.test(w) && w.length >= 4) { out.callsign = w; return }
    if ((m = /^([A-Z0-9]{2,5})\/[NKM]\d{3,4}[AFSM]\d{3,4}$/.exec(w))) w = m[1] // LAL/N0120F080
    out.tokens.push(w)
  })
}

function parseFpl(text: string): Parsed {
  const out: Parsed = { tokens: [], ignored: [] }
  // Fields start with a hyphen; inside a field, line breaks and doubled spaces mean nothing
  const body = text.slice(text.search(/FPL\s*-/)).replace(/^FPL\s*-/, '').replace(/\)[^)]*$/, '').replace(/\s+/g, ' ')
  const f = body.split(/\s*-\s*/).map(s => s.trim()).filter(Boolean)
  const cs = f[0]?.replace(/\s/g, '')
  if (cs) out.callsign = cs
  const rules = /^([IVYZ])\s*[SNGMX]?$/.exec(f[1] ?? '')
  if (rules) out.rules = rules[1] === 'V' || rules[1] === 'Z' ? 'VFR' : 'IFR'
  if (rules && /[YZ]/.test(rules[1])) out.ignored.push(rules[1] === 'Y' ? 'IFR then VFR' : 'VFR then IFR')
  const type = f.map(x => /^\d{0,2}\s?([A-Z][A-Z0-9]{1,3})\s?\/\s?[LMHJ]\b/.exec(x)).find(Boolean)
  if (type) out.type = type[1]
  const at = f.findIndex(x => /^[NKM]\s?\d{3,4}\s?(F\d{3}|A\d{3}|S\d{4}|M\d{4}|VFR)\b/.test(x))
  const ident = (x?: string) => /^([A-Z][A-Z0-9]{3})\s?\d{0,4}\b/.exec(x ?? '')?.[1]
  const dep = ident(f[at - 1]), dest = ident(f[at + 1])
  const other = f.slice(at + 2).join(' ')
  const real = (id: string | undefined, key: string) => (id === 'ZZZZ' ? new RegExp(`${key}\\/\\s?([A-Z0-9]{3,4})\\b`).exec(other)?.[1] : id)
  const inner: Parsed = { tokens: [], ignored: [] }
  if (at >= 0) scan(f[at].replace(/^([NKM])\s?(\d{3,4})\s?(F\d{3}|A\d{3}|VFR)/, '$1$2$3').split(' '), inner)
  out.altitudeFt = inner.altitudeFt; out.tas = inner.tas; out.rules ??= inner.rules
  out.ignored.push(...inner.ignored)
  out.tokens = [real(dep, 'DEP'), ...inner.tokens, real(dest, 'DEST')].filter((x): x is string => !!x)
  // Some apps repeat the airports inside the route
  out.tokens = out.tokens.filter((t, i, a) => t !== a[i - 1])
  return out
}
