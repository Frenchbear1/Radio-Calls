/**
 * Turns a messy speech-recognition transcript into labelled mentions: "runway to three" is a runway mention
 * reading 23, "three thousand" an altitude reading 3000. Every number keeps the slot it was said in, so an
 * altitude can never satisfy a heading. Where a sound is truly ambiguous (to/two, for/four) a mention carries
 * more than one reading, best first.
 */
import { DIGIT_WORDS, FILLERS, KNOWN, LETTER_WORDS, MAYBE_DIGIT, PHONETIC, REPAIRS, TEENS, TENS, UNITS } from './lexicon.ts'
import { isAirline, isGaType, splitCallsign } from './callsign.ts'

export interface Tok {
  k: 'w' | 'd' | 'u' | 'p' | 'l' | 'x'   // word, digits, "thousand", point, letter, consumed callsign
  w: string                               // text as heard (repaired)
  s: string                               // digits, or the letter
  alt?: string                            // digit this word might be
  glued?: boolean                         // letter written against the previous digits: "5L", "738VT"
  grouped?: boolean                       // said as "twenty three" / "fourteen"
  hun?: boolean
  comma?: boolean                         // written 3,960
  tail?: string                           // "52nd": could be an ordinal, or a registration ending ND
  brk?: boolean                           // punctuation came just before it
  owner?: Mention
}
export type Slot = 'runway' | 'altitude' | 'heading' | 'speed' | 'mach' | 'frequency' | 'squawk' | 'altimeter' | 'wind' | 'letter' | 'atis' | 'airway' | 'time' | 'clock' | 'code'
export interface Mention {
  slot?: Slot
  vals: string[]
  i: number; j: number                    // token span [i, j)
  unit?: string
  big?: boolean                           // thousands/hundreds
  fl?: boolean
  dec?: boolean
  grouped?: boolean
  soft?: boolean
  pieces?: string[]                       // "one thousand eight hundred" may be 1,000 and 800 (RVR)
  sayTo?: boolean                         // a "to" that is a preposition sits right before it
  kw?: boolean                            // slot came from its keyword
}

const TEEN = new Map(TEENS.map((w, i) => [w, String(10 + i)]))
const TEN = new Map(TENS.map((w, i) => [w, i ? String(i * 10) : '']).filter(([w]) => w) as [string, string][])
const SHORT_WORDS = new Set('to at on in is of we go by up no or so as an us me my it if he be do ok er uh um am oh rv'.split(' '))
export const SIDES: Record<string, string> = { left: 'L', right: 'R', center: 'C' }
/** After "runway 23 left", these mean "left" belongs to what follows. */
const SIDE_STEALERS = new Set('downwind base turn traffic closed crosswind pattern hand at on onto turnout side upwind of heading'.split(' '))

const ordinal = (n: string) => /1[1-3]$/.test(n) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<string, string>)[n.slice(-1)] ?? 'th'

export function tokenize(raw: string): Tok[] {
  let s = ` ${raw.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'")} `
  s = s.replace(/(\d{1,2}):00(?= *o'?clock)/g, '$1').replace(/\b(\d{1,2}):00\b(?! *(?:z|zulu))/g, '$1 oclock').replace(/(\d{1,2}):(\d\d)/g, '$1$2')
  s = s.replace(/\b(\d{1,3}),(\d{3})(?!\d)/g, '$1$2#').replace(/(\d)\.(?=\d)/g, '$1 point ').replace(/(^|\s)\.(?=\d)/g, '$1 point ')
  s = s.replace(/\b9er\b/g, '9').replace(/[-–—/&]/g, m => m === '&' ? ' and ' : ' ')
  s = s.replace(/[,.;:?!]+(?=\s)/g, ' | ').replace(/[^a-z0-9'|# ]+/g, ' ').replace(/ +/g, ' ')
  for (const [re, to] of REPAIRS) s = s.replace(re, to)
  s = s.replace(/'/g, '')
  const out: Tok[] = []
  const prev = () => out[out.length - 1]
  let brk = false
  for (const word of s.split(' ')) if (word === '|') brk = true; else if (word) for (const [n, piece] of (word.match(/\d+#?|[a-z]+/g) ?? []).entries()) {
    const had = out.length
    push(piece, n > 0)
    if (out.length > had) { if (brk) out[had].brk = true; brk = false }
  }
  function letter(c: string, w: string, glued = false) { out.push({ k: 'l', w, s: c.toUpperCase(), glued }) }
  function push(w: string, glued: boolean) {
    if (FILLERS.has(w)) return
    if (/^\d/.test(w)) { const n = w.replace('#', ''); out.push({ k: 'd', w: n, s: n, comma: w.endsWith('#') || undefined }); return }
    const p = prev()
    if (glued && p?.k === 'd' && /^(st|nd|rd|th)$/.test(w) && w === ordinal(p.s)) { p.tail = w.toUpperCase(); return }
    const d = DIGIT_WORDS[w]
    if (d !== undefined) {
      if (p?.k === 'd' && p.grouped && /^[2-9]0$/.test(p.s) && TEN.has(p.w) && d !== '0') { p.s = p.s[0] + d; p.w += ' ' + w; return }
      out.push({ k: 'd', w, s: d }); return
    }
    if (TEEN.has(w) || TEN.has(w)) { out.push({ k: 'd', w, s: (TEEN.get(w) ?? TEN.get(w))!, grouped: true }); return }
    if (w === 'hundred' || w === 'hundreds') { if (p?.k === 'd' && p.s.length <= 2) { p.s += '00'; p.w += ' hundred'; p.hun = true } else if (p?.k === 'd' && /00[1-9]$/.test(p.s)) { p.s = p.s.slice(0, -3) + p.s.slice(-1) + '00' } return }
    if (w === 'thousand' || w === 'thousands') { out.push({ k: 'u', w: 'thousand', s: '' }); return }
    if (w === 'point' || w === 'decimal' || w === 'dot') { out.push({ k: 'p', w, s: '.' }); return }
    if (LETTER_WORDS[w]) { letter(LETTER_WORDS[w], w); return }
    if (w in MAYBE_DIGIT && !(w === 'o' && glued)) { out.push({ k: 'w', w: w === 'o' ? 'oh' : w, s: '', alt: MAYBE_DIGIT[w] }); return }
    if (w.length === 1) { letter(w, w, glued); return }
    if (w.length <= 3 && (glued ? !UNITS[w] && !KNOWN.has(w) : w.length === 2 && p?.k === 'd' && !brk && !/[aeiou]/.test(w) && !SHORT_WORDS.has(w) && !UNITS[w])) {
      if (w === 'z') { letter('Z', 'zulu'); return }
      for (const c of w) letter(c, c, true)
      return
    }
    if (/^([a-z])\1$/.test(w)) { letter(w[0], w[0]); letter(w[0], w[0], true); return }
    out.push({ k: 'w', w, s: '' })
  }
  // "one hundred twenty" -> 120, "one hundred and five"
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i], b = out[i + 1]
    if (a.hun && b.w === 'and' && out[i + 2]?.k === 'd' && out[i + 2].grouped && !b.brk) { out.splice(i + 1, 1); i--; continue }
    if (a.hun && a.s.length === 3 && b.k === 'd' && b.grouped && b.s.length === 2 && !b.hun && !b.brk && !(COUNTED.has(UNITS[out[i + 2]?.w ?? '']) && out[i - 1]?.k === 'u')) { a.s = a.s[0] + b.s; a.w += ' ' + b.w; a.hun = false; out.splice(i + 1, 1) }
  }
  return out
}

/* ---------- callsigns ---------- */

export interface CallsignHit { i: number; j: number; form: 'full' | 'short'; prefix: 'ok' | 'none' | 'other'; prefixWord?: string }

const isTypeWord = (t?: Tok) => !!t && (isGaType(t.w) || isAirline(t.w))
/** Names that are also ordinary words: only a callsign when what follows really looks like one. */
const EVERYDAY = new Set('southwest pilot lead fire guard options horizon global polar extra tiger rescue commander arrow swift frontier rocket premier police'.split(' '))

const MODEL = /^(1[05]0|152|17[27]|18[025]|20[678]|210|310|340|40[24]|41[04]|42[15])/

/** Match a suffix like 738VT from token i. startAt lets it begin inside a glued number ("4271738" + "VT"). */
function matchSuffix(toks: Tok[], i: number, suffix: string): { j: number; cut: number } | null {
  const run = (k: number, rest: string, first: boolean): { j: number; cut: number } | null => {
    if (!rest) return { j: k, cut: 0 }
    const t = toks[k]
    if (!t) return null
    if (t.k === 'd') {
      if (t.tail && rest.startsWith(t.s + t.tail)) { const r = run(k + 1, rest.slice(t.s.length + 2), false); if (r) return r }
      if (rest.startsWith(t.s)) { const r = run(k + 1, rest.slice(t.s.length), false); if (r) return r }
      if (toks[k + 1]?.k === 'u' && rest === t.s + '000') return { j: k + 2, cut: 0 }
      if (first && !t.grouped) for (let c = 1; c < t.s.length; c++) if (rest.startsWith(t.s.slice(c)) && /[A-Z]/.test(rest)) {
        const r = run(k + 1, rest.slice(t.s.length - c), false)
        if (r) return { j: r.j, cut: c }
      }
      return null
    }
    if (t.k === 'l') return rest[0] === t.s ? run(k + 1, rest.slice(1), false) : null
    if (t.k === 'w') {
      if (t.alt && rest[0] === t.alt) { const r = run(k + 1, rest.slice(1), false); if (r) return r }
      if (t.w === 'oh' && rest[0] === 'O') return run(k + 1, rest.slice(1), false)
      if (t.w.length <= 3 && !first && rest.startsWith(t.w.toUpperCase())) return run(k + 1, rest.slice(t.w.length), false)
      const word = PHONETIC[rest[0]]?.replace('-', '')
      if (!first && word && !KNOWN.has(t.w) && lev(t.w, word) <= (word.length > 5 ? 2 : 1)) return run(k + 1, rest.slice(1), false)
    }
    return null
  }
  return run(i, suffix, true)
}

export function lev(a: string, b: string): number {
  if (a === b) return 0
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}
export const sim = (a: string, b: string) => 1 - lev(a, b) / Math.max(a.length, b.length, 1)

/** Find our own callsign, then blank it out so its digits can't be read as anything else. */
export function takeCallsign(toks: Tok[], callsign: string): { hits: CallsignHit[]; near?: string } {
  const p = splitCallsign(callsign)
  const hits: CallsignHit[] = []
  const pw = p.prefix.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean)
  const joined = pw.join('')
  const forms: ['full' | 'short', string][] = [['full', p.suffix]]
  if (!p.airline && p.suffix.length > 3) forms.push(['short', p.suffix.slice(-3)])
  if (!p.suffix) return { hits }

  /** How many tokens before k are the type/telephony word? 0 = none. */
  const prefixAt = (k: number): { n: number; kind: CallsignHit['prefix']; word?: string } => {
    for (const exact of [true, false]) for (let n = 1; n <= Math.min(pw.length + 1, k); n++) {
      const seg = toks.slice(k - n, k)
      if (seg.some(t => t.k !== 'w' && t.k !== 'l')) continue
      const said = seg.map(t => t.w).join('')
      if (exact ? said === joined : joined.length >= 4 && sim(said, joined) >= 0.7 && !seg.some(t => KNOWN.has(t.w) || t.w.length === 1)) return { n, kind: 'ok' }
    }
    const one = toks[k - 1]
    if (!one || one.k === 'd') return { n: 0, kind: 'none' }
    const pair = k >= 2 ? `${toks[k - 2].w} ${one.w}` : ''
    if (pair && (isGaType(pair) || isAirline(pair))) return { n: 2, kind: 'other', word: pair }
    if (one.k === 'l' && one.s === 'N' && !p.airline) return { n: 1, kind: 'ok' }
    if (isTypeWord(one)) return { n: 1, kind: 'other', word: one.w }
    return { n: 0, kind: 'none' }
  }

  let near: string | undefined
  for (const [form, suffix] of forms) {
    for (let i = 0; i < toks.length; i++) {
      const m = matchSuffix(toks, i, suffix)
      if (!m) continue
      const pre = m.cut ? { n: 0, kind: 'none' as const, word: undefined } : prefixAt(i)
      // A number with no letters and no name in front is not a callsign ("482" alone could be anything).
      if (!/[A-Z]/.test(suffix) && pre.kind !== 'ok') { if (pre.kind === 'other' && toks[i].k !== 'x') near ??= `${pre.word} ${suffix}`; continue }
      // Digits stuck straight on the front or back belong to a different callsign when a name leads them.
      if (!m.cut && toks[i - 1]?.k === 'd') { let b = i - 1; while (toks[b - 1]?.k === 'd') b--; if (prefixAt(b).kind !== 'none') continue }
      if (m.cut) { if (prefixAt(i).kind !== 'none') continue }
      const after = toks[m.j]
      if (/\d$/.test(suffix) && after?.k === 'd' && after.s.length === 1 && !UNITS[toks[m.j + 1]?.w ?? ''] && !['d', 'u', 'p'].includes(toks[m.j + 1]?.k ?? '')) continue
      if (/[A-Z]$/.test(suffix) && after?.k === 'l' && after.glued) continue
      if (pre.kind === 'other' && p.airline) { near ??= `${pre.word} ${suffix}`; continue }
      let j = m.j
      if (p.tail && toks[j]?.w === p.tail) j++
      if (m.cut) { toks[i].s = toks[i].s.slice(0, m.cut); i++; }
      const start = i - pre.n
      hits.push({ i: start, j, form, prefix: pre.kind, prefixWord: pre.word })
      for (let k = start; k < j; k++) toks[k] = { k: 'x', w: '', s: '' }
      i = j - 1
    }
  }
  // Something shaped like a callsign that isn't ours
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].k !== 'd' && !(toks[i].alt && toks[i + 1]?.k === 'd')) continue
    if (toks[i - 1]?.k === 'd' && !toks[i].brk) continue
    const pre = prefixAt(i)
    let j = i, digits = 0, letters = 0
    while (toks[j] && (toks[j].k === 'd' || toks[j].k === 'l' || (toks[j].alt && j > i && (toks[j + 1]?.k === 'd' || toks[j + 1]?.k === 'l') && letters === 0 && pre.kind !== 'none'))) {
      if (toks[j].brk && digits >= 2) break
      if (toks[j].k === 'l') { if (letters === 2) break; letters++ } else { if (letters) break; digits += (toks[j].s || toks[j].alt)!.length }
      j++
    }
    const prevWord = toks[i - 1]?.w
    const slotWord = ['runway', 'heading', 'squawk', 'altimeter', 'level', 'speed', 'wind', 'mach'].includes(prevWord ?? '')
    if (pre.kind === 'none' && !(letters === 2 && digits <= 4 && !slotWord && toks[i - 1]?.k !== 'l' /* taxiways B1, B, B5 */ && toks[j - 1].k === 'l' && toks[j - 2].k === 'l' && !['via', 'at'].includes(prevWord ?? ''))) continue
    if (pre.kind !== 'none' && !letters && digits < 2) continue
    if (EVERYDAY.has(prevWord ?? '') && !letters && pre.kind === 'other' && (digits < 3 || UNITS[toks[j]?.w ?? ''] || toks[j]?.k === 'u' || /00$/.test(toks[j - 1].s) || ['miles', 'the', 'mile', 'from', 'to'].includes(toks[i - 2]?.w ?? ''))) continue
    // "Cessna 182" is a model, not a callsign
    const said = toks.slice(i, j).map(t => t.s || t.alt).join('')
    const model = !letters && isGaType(prevWord ?? '') && (digits <= 3 || (MODEL.test(said) && !!UNITS[toks[j]?.w ?? '']))
    if (model && (hits.length || pre.kind === 'other')) continue
    const text = [...(pre.n ? toks.slice(i - pre.n, i).map(t => t.w) : []), toks.slice(i, j).map(t => t.s || t.alt).join('')].join(' ')
    const edge = i - pre.n === 0 || j === toks.length
    if (pre.kind === 'ok' || pre.kind === 'none' || (letters && edge)) near ??= text
    if (model) continue
    for (let k = i - pre.n; k < j; k++) toks[k] = { k: 'x', w: '', s: '' }
    i = j - 1
  }
  return { hits, near }
}

/* ---------- numbers ---------- */

const COUNTED = new Set(['mile', 'souls', 'hour', 'minute', 'passenger', 'dme', 'aircraft'])
const NEEDS = { heading: 3, squawk: 4, altimeter: 4, wind: 3, fl: 3 } as const

export function findMentions(toks: Tok[]): Mention[] {
  const out: Mention[] = []
  const add = (m: Mention) => {
    m.j = Math.min(m.j, toks.length)
    for (let k = m.i; k < m.j; k++) toks[k].owner ??= m
    if (toks[m.i]?.grouped) m.grouped = true
    const p = toks[m.i - 1]
    if (p?.w === 'to' && !p.owner) m.sayTo = true
    out.push(m)
    return m
  }
  const T = (i: number) => toks[i]
  const isUnit = (i: number) => T(i)?.k === 'w' && !!UNITS[T(i).w]
  const numeric = (i: number) => T(i)?.k === 'd' || !!T(i)?.alt
  const split = (i: number, at: number) => { const t = toks[i]; toks.splice(i, 1, { ...t, s: t.s.slice(0, at) }, { ...t, s: t.s.slice(at), grouped: false }) }

  /** Exactly n digits after a keyword. */
  function fixed(i: number, n: number, slot: Slot, fl = false): number {
    let lead = i
    while (T(lead)?.alt && T(lead)?.k === 'w') lead++
    const starts: number[] = []
    for (let s = lead; s >= i; s--) starts.push(s)
    const valid = (v: string) => slot === 'heading' ? +v <= 360 : slot === 'squawk' ? /^[0-7]*$/.test(v) : slot === 'altimeter' ? /^(2[89]|3[01])/.test(v) : true
    let best: { s: string; end: number; from: number } | null = null
    const extra: string[] = []
    for (const s of starts) {
      let str = '', k = s
      while (str.length < n && numeric(k)) {
        const t = T(k), piece = t.s || t.alt!
        // A trailing to/for only counts as a digit when more digits follow or we are still short.
        if (str.length + piece.length > n) {
          if (piece.length - (n - str.length) >= 2 || T(k + 1)?.k === 'd' || T(k + 1)?.k === 'u') { if (T(k + 1)?.k !== 'u') { split(k, n - str.length); continue } }
          str += piece; k++; break
        }
        if (T(k + 1)?.k === 'u' && str) break
        str += piece; k++
      }
      if (!str) continue
      if (!best || (str.length === n && (best.s.length !== n || (!valid(best.s) && valid(str))))) { if (best && str.length !== n) extra.push(str); else { if (best) extra.push(best.s); best = { s: str, end: k, from: s } } }
      else if (str.length === n) extra.push(str)
    }
    if (!best) return i
    let { s: str, end } = best
    if (T(end - 1)?.k === 'w' && end - 1 > best.from) extra.push(str.slice(0, -1))
    // One stray digit straight after a complete value: they said a longer, wrong number.
    const o = T(end)
    if (str.length === n && o?.k === 'd' && !o.brk && o.s.length === 1 && !/[24]/.test(o.s) && !numeric(end + 1) && !['u', 'p', 'l'].includes(T(end + 1)?.k ?? '') && !isUnit(end + 1)) { str += o.s; end++ }
    // "altimeter 30.02", "squawk 4 2 point 7 1" is not a thing
    if (slot === 'altimeter' && T(end)?.k === 'p') {
      let k = end + 1
      while (str.length < n && T(k)?.k === 'd') { str += T(k).s; k++ }
      end = k
    }
    const vals = [str, ...extra].map(v => fl ? String(+v * 100) : v)
    add({ slot, vals: [...new Set(vals)], i: best.from, j: end, fl: fl || undefined, big: fl || undefined, kw: true })
    return end
  }

  function runway(i: number): number {
    let k = i
    const vals: string[] = []
    const chars: { c: string; amb: boolean; tok: number }[] = []
    let end = i
    while (numeric(k) && chars.length < 2) {
      const t = T(k), piece = t.s || t.alt!
      if (chars.length && T(k + 1)?.k === 'u') break
      if (t.k === 'd' && piece.length > 2 - chars.length && piece.length > 1) {
        if (chars.length && chars[chars.length - 1].amb) { chars.length = 0; continue }
        if (chars.length) break
        const nextWord = T(k + 1)?.w ?? ''
        const ok = +piece.slice(0, 2) >= 1 && +piece.slice(0, 2) <= 36
        if (ok && piece.length > 2 && (T(k + 1)?.k === 'd' || T(k + 1)?.k === 'u' || piece.length > 3 || (/4$/.test(piece) && /^(departure|takeoff|landing|the|touch|full)$/.test(nextWord)))) { split(k, 2); continue }
        const m = add({ slot: 'runway', vals: [piece], i: k, j: k + 1, kw: true })
        return m.j
      }
      for (const c of piece) chars.push({ c, amb: t.k === 'w', tok: k })
      k++; end = k
    }
    if (!chars.length) return i
    const str = chars.map(c => c.c).join('')
    const ok = (v: string) => +v >= 1 && +v <= 36
    // "runway to 2 3": the leading "to" is a preposition
    if (chars.length === 2 && chars[0].amb && T(end)?.k === 'd' && !isUnit(end + 1) && ok(chars[1].c + T(end).s) && T(end).s.length === 1) {
      vals.push(chars[1].c + T(end).s); end++
    } else if (chars.length === 2 && chars[1].amb) {
      vals.push(chars[0].c); if (ok(str)) vals.push(str)
      const sure = chars[1].tok
      const nx = T(sure + 1)
      if (nx && (nx.k === 'l' || SIDES[nx.w]) ) vals.reverse()
      end = sure   // leave the word free for phrase matching; the reading is kept
    } else if (chars.length === 2 && isUnit(end) && chars[0].tok !== chars[1].tok) {
      vals.push(str, chars[0].c); end = chars[1].tok
      const m = add({ slot: 'runway', vals: ok(str) ? vals : [chars[0].c], i: chars[0].tok, j: end, kw: true })
      return m.j
    } else if (chars.length === 2 && !ok(str) && chars[0].tok !== chars[1].tok && (T(end)?.k === 'd' || T(end)?.k === 'u')) {
      vals.push(chars[0].c); end = chars[1].tok
    } else vals.push(str)
    if (chars.length === 1 && chars[0].amb && (!T(end) || !SIDES[T(end).w]) && T(end) && !['w', 'x'].includes(T(end).k)) return i
    // Third stray digit: "runway 2 3 5"
    const o = T(end)
    if (chars.length === 2 && !chars[1].amb && o?.k === 'd' && !o.brk && o.s.length === 1 && !/[24]/.test(o.s) && !numeric(end + 1) && !isUnit(end + 1) && !['u', 'p', 'l'].includes(T(end + 1)?.k ?? '')) { vals.length = 0; vals.push(str + o.s); end++ }
    let list = vals.map(v => v.replace(/^0(?=\d)/, ''))
    const sideTok = T(end) && T(end).alt && chars[1]?.amb ? T(end + 1) : T(end)
    const at = toks.indexOf(sideTok!)
    if (sideTok) {
      if (sideTok.k === 'w' && SIDES[sideTok.w] && !(sideTok.brk && sideTok.w === 'center')) {
        const nx = T(at + 1)
        const stolen = nx && SIDE_STEALERS.has(nx.w)
        const sided = list.map(v => v + SIDES[sideTok.w])
        list = stolen ? [...list, ...sided] : sided
        if (!stolen) end = at + 1
      } else if (sideTok.k === 'l' && /[LRC]/.test(sideTok.s) && sideTok.w.length === 1) {
        list = sideTok.glued ? list.map(v => v + sideTok.s) : [...list.map(v => v + sideTok.s), ...list]
        end = at + 1
      }
    }
    add({ slot: 'runway', vals: list, i: chars[0].tok, j: end, kw: true })
    return end
  }

  /** Tens and units after "three thousand nine hundred": "sixty", "six zero" or "60". Returns [value, next token]. */
  function low(e: number): [number, number] {
    const a = T(e), b = T(e + 1)
    if (a?.k !== 'd' || a.brk || a.tail) return [0, e]
    const free = (k: number) => !T(k) || T(k).brk || T(k).k === 'x' || (T(k).k === 'w' && !SIDES[T(k).w] && !COUNTED.has(UNITS[T(k).w] ?? '') && !['degree', 'knots', 'oclock'].includes(UNITS[T(k).w] ?? ''))
    if (a.s.length === 2 && free(e + 1)) return [+a.s, e + 1]
    if (a.s.length === 1 && b?.k === 'd' && b.s.length === 1 && !b.brk && free(e + 2)) return [+(a.s + b.s), e + 2]
    if (a.s.length === 1 && !/^[024]$/.test(a.w) && free(e + 1)) return [+a.s, e + 1]
    return [0, e]
  }
  /** What follows the word "thousand": 500, 960, "zero four niner", "forty nine". */
  function belowThousand(e: number): [number, number] {
    const a = T(e)
    if (a?.k !== 'd' || a.brk) return [0, e]
    if (/^[1-9]00$/.test(a.s)) { const [v, z] = low(e + 1); return [+a.s + v, z] }
    const next = T(e + 1)
    const loose = next && !next.brk && (next.k === 'd' || next.k === 'l' || next.k === 'p' || next.k === 'u' || ['degree', 'knots', 'radial'].includes(UNITS[next.w] ?? '') || COUNTED.has(UNITS[next.w] ?? ''))
    if (a.s.length === 3 && !loose) return [+a.s, e + 1]
    if (a.grouped && a.s.length === 2 && !loose) return [+a.s, e + 1]
    if (a.s === '0' && next?.k === 'd' && next.s.length <= 2) {
      if (next.s.length === 2) return [+next.s, e + 2]
      const c = T(e + 2)
      if (c?.k === 'd' && c.s.length === 1) return [+(next.s + c.s), e + 3]
    }
    return [0, e]
  }

  /** A number with no fixed-length keyword in front. */
  function generic(i: number, slot?: Slot): number {
    let k = i
    let lead = ''
    while (T(k)?.alt && T(k).k === 'w') { lead = T(k).alt!; k++ }
    const first = k
    if (T(k)?.k !== 'd' && T(k)?.k !== 'p') {
      if (lead && (T(k)?.k === 'u' || isUnit(k))) {
        if (T(k).k === 'u') { let v = +lead * 1000, e = k + 1; const [x, z] = belowThousand(e); v += x; e = z; add({ slot, vals: [String(v)], i: k - 1, j: e, big: true }); return e }
        add({ slot, vals: [lead], i: k - 1, j: k, unit: UNITS[T(k).w] }); return k
      }
      return Math.max(k, i + 1)
    }
    const unitAhead = (z: number) => { while (T(z)?.k === 'd') z++; return isUnit(z) }
    const bigTok = (t?: Tok) => t?.k === 'd' && t.s.length >= 4 && (/00$/.test(t.s) || !!t.comma) && !/^0/.test(t.s)
    let str = '', parts = 0
    while (T(k) && (T(k).k === 'd' || (T(k).alt && str && T(k + 1)?.k === 'd' && T(k + 1).s.length < 3 && T(k + 2)?.k !== 'u' && !unitAhead(k + 1) && !bigTok(T(k - 1))) || (T(k).alt && str.length === 2 && T(k + 1)?.k === 'p'))) {
      const t = T(k), piece = t.s || t.alt!
      if (t.brk && str.length >= 2) break
      if (bigTok(t)) {
        if (!str || (str.length === 1 && t.s.length === 4 && parts === 1)) {
          let v = +(str + t.s), e = k + 1
          let soft = 0
          if (/000$/.test(t.s) && T(e)?.k === 'd' && /^[1-9]00$/.test(T(e).s) && T(e + 1)?.k !== 'u') { if (T(e).brk) soft = v + +T(e).s; else { const [x, z] = belowThousand(e); v += x; e = z } }
          const vals = [String(v)]
          if (soft) vals.push(String(soft))
          if (/^[24]$/.test(str)) vals.unshift(t.s)
          if (lead && !str && t.s.length === 4 && lead === '1') vals.push(lead + t.s)
          add({ slot, vals, i: first, j: e, big: true, unit: isUnit(e) ? UNITS[T(e).w] : undefined }); return e
        }
        break
      }
      if (str && piece.length >= 3 && !(str.length <= 2 && t.s === '500')) break
      if (str.length >= 3 && parts === 1 && !(piece.length <= 3 && +str >= 108 && +str <= 136 && T(k + 1)?.k !== 'u' && !isUnit(k + 1) && !(T(k + 1)?.k === 'd'))) break
      str += piece; parts++; k++
      if (parts === 1 && t.s.length >= 4) break
    }
    if (T(k)?.k === 'u' && str) {
      const n2 = +str.slice(-2)
      const take = str.length > 2 ? (n2 >= 10 && n2 <= 17 ? 2 : 1) : str.length
      const before = str.slice(0, str.length - take)
      let hi = str.slice(-take), e = k + 1, add2 = 0
      let soft = 0
      if (T(e)?.k === 'd' && (/^[1-9]00$/.test(T(e).s) || T(e).hun)) { if (T(e).brk) soft = +T(e).s }
      if (!soft) [add2, e] = belowThousand(e)
      const vals = [String(+hi * 1000 + add2)]
      if (soft) vals.push(String(+hi * 1000 + soft))
      if (take === 2 && before) vals.push(String(+hi[1] * 1000 + add2))
      if (!before && str.length === 2 && first + 2 === k && /^[24]/.test(str) && T(first).w === str[0]) vals.unshift(String(+str[1] * 1000 + add2))
      if (before) add({ vals: [before], i: first, j: first + 1 })
      add({ slot, vals, pieces: add2 >= 100 ? [String(+hi * 1000), String(add2)] : undefined, i: before ? k - 1 : first, j: e, big: true, unit: isUnit(e) ? UNITS[T(e).w] : undefined })
      return e
    }
    if (T(k)?.k === 'p' && (T(k + 1)?.k === 'd' || T(k + 1)?.alt)) {
      if (str.length > 3) { add({ vals: [str.slice(0, -3)], i: first, j: first + 1 }); str = str.slice(-3) }
      let e = k + 1, b = ''
      // "point four, four eight miles": some trailing digits belong to the miles
      let run = '', z = e
      while (T(z)?.k === 'd' && T(z).s.length === 1 && !(T(z).brk && run)) run += T(z++).s
      if (run.length >= 2 && isUnit(z) && +str >= 108 && +str <= 137) {
        const cuts = [3, 2, 1].filter(c => run.length - c >= 1 && run.length - c <= 2 && (c === 1 || /^\d(0|2|5|7)$|^\d(00|25|50|75)$/.test(run.slice(0, c))))
        if (cuts.length) {
          const c0 = Math.min(...cuts)
          add({ slot: 'frequency', vals: cuts.map(c => `${str}.${run.slice(0, c)}`), i: first, j: k + 1 + c0, dec: true })
          add({ vals: cuts.map(c => run.slice(c)), i: k + 1 + c0, j: z, unit: UNITS[T(z).w] })
          return z
        }
      }
      while (T(e) && b.length < 3 && (T(e).k === 'd' || (T(e).alt && (T(e + 1)?.k === 'd' || !b)))) {
        const piece = T(e).s || T(e).alt!
        if (b && T(e).brk) break
        if (b && (b.length + piece.length > 3 || T(e + 1)?.k === 'u' || isUnit(e + 1))) break
        if (b.length === 2 && !['00', '25', '50', '75'].includes((b + piece).slice(1)) && (T(e + 1)?.k === 'd' || isUnit(e + 1))) break
        if (b && T(e).s.length === 3) break
        b += piece; e++
      }
      if (b.length > 3) b = b.slice(0, 3)
      const vals = [`${str}.${b}`]
      const n = +str
      let sl = slot
      if (!sl && ((n >= 108 && n <= 137) || (n >= 225 && n < 400)) && !isUnit(e)) sl = 'frequency'
      if (!sl && str === '') sl = 'frequency'
      if (!sl && n >= 18 && n <= 36 && b.length >= 2 && !isUnit(e) && !(n >= 28 && n <= 31)) { sl = 'frequency'; vals[0] = '1' + vals[0].padStart(2, '0') }
      if (!sl && n >= 28 && n <= 31 && b.length === 2) { sl = 'altimeter'; vals[0] = str + b }
      add({ slot: sl, vals, i: first, j: e, dec: true, unit: isUnit(e) ? UNITS[T(e).w] : undefined })
      return e
    }
    if (!str) return i + 1
    let unit = isUnit(k) ? UNITS[T(k).w] : undefined
    if (T(k)?.k === 'l' && T(k).s === 'Z' && str.length === 4) unit = 'zulu'
    if (unit && COUNTED.has(unit) && !slot) {
      // "one five one two, four passengers": the last digits belong to the unit, the rest is its own number
      if (str.length >= 4 && parts > 1) {
        add({ vals: [str, ...(str.length > 4 ? [str.slice(0, 4), str.slice(0, 3)] : [str.slice(0, 3)])], i: first, j: k - 1 })
        add({ vals: str[str.length - 2] === '0' ? [str.slice(-1)] : [str.slice(-1), str.slice(-2)], i: k - 1, j: k, unit })
        return k
      }
      if (str.length === 4 && parts === 1) unit = undefined
    }
    const vals = [str]
    if (T(k)?.w === 'and' && T(k + 1)?.w === 'a' && T(k + 2)?.w === 'half') { vals[0] = str + '.5'; k += 3; unit = isUnit(k) ? UNITS[T(k).w] : undefined }
    else if (T(k)?.w === 'and' && T(k + 1)?.w === 'half') { vals[0] = str + '.5'; k += 2 }
    if (lead) vals.push(lead + str)
    const n = +str
    // "thirty nine hundred sixty"
    if (/00$/.test(str) && str.length >= 3 && T(k - 1).hun && !unit) { const [x, z] = low(k); if (x) { add({ slot, vals: [String(n + x)], i: first, j: z, big: true }); return z } }
    const big = /00$/.test(str) && n >= 500 && !/^0/.test(str) && str.length >= 3 ? true : undefined
    const climbing = !unit && [1, 2, 3].some(b => /^(maintain|climb|climbing|descend|descending|down|up)$/.test(T(first - b)?.w ?? ''))
    if (climbing && str.length >= 4 && str.length <= 5 && !slot && str[0] !== '0') { add({ vals, i: first, j: k, big: true }); return k }
    if (/^1(0[89]|[12]\d|3[0-6])\d{2,3}$/.test(str) && !big && !slot) { add({ slot: 'frequency', vals: [str.slice(0, 3) + '.' + str.slice(3)], i: first, j: k, dec: true }); return k }
    if (str.length === 8 && !unit && !slot) {
      add({ vals: [str.slice(0, 4)], i: first, j: first + 1 }); add({ vals: [str.slice(4)], i: k - 1, j: k }); return k
    }
    // "for 28L", "land two three left": a side makes it a runway even without the word
    const sideAt = T(k), nr = String(+str)
    if (!slot && !unit && +str >= 1 && +str <= 36 && str.length <= 2 && sideAt && !sideAt.brk) {
      const side = sideAt.k === 'l' && sideAt.glued && /[LRC]/.test(sideAt.s) ? sideAt.s : sideAt.k === 'w' && !SIDE_STEALERS.has(T(k + 1)?.w ?? '') ? SIDES[sideAt.w] : undefined
      if (side) { add({ slot: 'runway', vals: [nr + side, ...(lead && +(lead + str) <= 36 ? [lead + str + side] : [])], i: first, j: k + 1 }); return k + 1 }
    }
    if (!unit && !slot && !big && parts >= 5 && str.length >= 5) {
      if (parts === str.length && str.length >= 6 && k - first === parts) { add({ vals: [str, str.slice(0, 4)], i: first, j: first + 4 }); add({ vals: [str.slice(4)], i: first + 4, j: k }); return k }
      vals.push(str.slice(0, 4), str.slice(4))
    }
    let sl = slot
    if (unit === 'knots') sl = 'speed'
    if (unit === 'oclock') sl = 'clock'
    if (unit === 'zulu') sl = 'time'
    add({ slot: sl, vals, i: first, j: Math.max(k, first + 1), unit, big })
    return Math.max(k, first + 1)
  }

  for (let i = 0; i < toks.length;) {
    const t = T(i)
    if (t.k === 'w') {
      let n = i + 1
      const skip = (...ws: string[]) => { while (T(n)?.k === 'w' && ws.includes(T(n).w)) n++ }
      let e = -1
      if (t.w === 'runway') { skip('is', 'number'); if (numeric(n) && !(T(n).s.length > 2 && (T(n).brk || T(n).comma || /00$/.test(T(n).s))) && T(n + 1)?.k !== 'u') e = runway(n) }
      else if (t.w === 'heading' && T(i - 1)?.w !== 'runway') { skip('is', 'of', 'the'); if (numeric(n)) e = fixed(n, NEEDS.heading, 'heading') }
      else if (t.w === 'squawk' || t.w === 'transponder') {
        skip('code', 'is', 'and', 'ident'); if (T(n)?.w === 'vfr') { add({ slot: 'squawk', vals: ['1200'], i: n, j: n + 1, kw: true }); e = n + 1 }
        else if (numeric(n)) e = fixed(n, NEEDS.squawk, 'squawk')
      }
      else if (t.w === 'altimeter' || t.w === 'qnh') { skip('is', 'setting'); if (numeric(n)) e = fixed(n, NEEDS.altimeter, 'altimeter') }
      else if (t.w === 'flight' && T(n)?.w === 'level') { n++; if (numeric(n)) e = fixed(n, NEEDS.fl, 'altitude', true) }
      else if (t.w === 'wind' || t.w === 'winds') {
        skip('is'); if (numeric(n)) { e = fixed(n, NEEDS.wind, 'wind'); if (T(e)?.w === 'at' && numeric(e + 1)) e = generic(e + 1, 'wind') }
      }
      else if (/^gust/.test(t.w) && numeric(n)) e = generic(n, 'wind')
      else if ((t.w === 'speed' || t.w === 'airspeed')) { skip('is', 'of', 'to', 'at'); if (numeric(n)) e = generic(n, 'speed') }
      else if (t.w === 'mach') { if (numeric(n) || T(n)?.k === 'p') e = generic(n, 'mach') }
      if (e > i) { i = e; continue }
      if (t.alt && (T(i + 1)?.k === 'd' || T(i + 1)?.k === 'u' || isUnit(i + 1) || T(i + 1)?.alt)) { i = generic(i); continue }
      i++; continue
    }
    if (t.k === 'l') { i = letters(i); continue }
    if (t.k === 'd' || t.k === 'p') { i = generic(i); continue }
    i++
  }

  function letters(i: number): number {
    const t = T(i), p = T(i - 1)
    const soft = t.w.length === 1 && /[AIO]/.test(t.s)
    let e = i + 1
    let vals = [t.s]
    const d = T(e)
    if (d?.k === 'd' && (!isUnit(e + 1) || (/[VJQT]/.test(t.s) && d.s.length >= 2)) && T(e + 1)?.k !== 'u' && T(e + 1)?.k !== 'p') {
      if (/[VJQT]/.test(t.s) && (d.s.length >= 2 || T(e + 1)?.k === 'd')) {
        let s = '', k = e
        while (T(k)?.k === 'd' && s.length + T(k).s.length <= 3 && !(s && T(k).brk)) { s += T(k).s; k++ }
        if (isUnit(k) && s.length >= 2) {
          // "victor three five mile legs": V3 + 5 miles, or V35 and a stray unit. Keep both readings of each.
          const cut = s.length - 1
          if (k - e === 1) { split(e, cut); k++ }
          add({ slot: 'airway', vals: [t.s + s.slice(0, cut), t.s + s, t.s], i, j: k - 1 })
          add({ vals: s.length === 3 ? [s.slice(cut), s.slice(1)] : s[cut] === '0' ? [s] : [s.slice(cut), s], i: k - 1, j: k, unit: UNITS[T(k).w] })
          return k
        }
        if (s.length === 1) { add({ vals: [t.s + s], slot: 'letter', i, j: k }); return k }
        if (s.length >= 2) { add({ slot: 'airway', vals: [t.s + s], i, j: k }); return k }
      }
      if (d.s.length === 1 && T(e + 1)?.k !== 'd') { vals = [t.s + d.s]; e++ }
      else if (d.s.length <= 2) vals = [t.s, t.s + (d.s.length === 2 ? d.s : d.s + (T(e + 1)?.s ?? ''))]
    }
    let slot: Slot = 'letter'
    if (p && /^(information|info|atis)$/.test(p.w)) slot = 'atis'
    else if (p && /^(with|have|has|got|we have)$/.test(p.w) && !soft) slot = 'atis'
    else if (p?.w === 'class') slot = 'code'
    add({ slot, vals, i, j: e, soft: soft && !(p && (/^(via|on|at|taxiway|short|of|cross|and|or|with|information|to)$/.test(p.w) || p.k === 'l' || p.owner?.slot === 'letter')) })
    return e
  }
  // "information see" / "information be"
  for (let i = 1; i < toks.length; i++) if (/^(information|info|atis)$/.test(toks[i - 1].w)) {
    const m = { be: 'B', bee: 'B', see: 'C', sea: 'C', de: 'D', gee: 'G', jay: 'J', kay: 'K', el: 'L', em: 'M', en: 'N', oh: 'O', pee: 'P', are: 'R', tea: 'T', you: 'U', why: 'Y' }[toks[i].w]
    if (m) add({ slot: 'atis', vals: [m], i, j: i + 1 })
  }
  return dropCorrected(toks, out.sort((a, b) => a.i - b.i))
}

/** "runway three two, correction, two three": the value before the word is withdrawn. */
function dropCorrected(toks: Tok[], ms: Mention[]): Mention[] {
  const gone = new Set<Mention>()
  toks.forEach((t, at) => {
    if (t.w !== 'correction' && !(t.w === 'scratch' && toks[at + 1]?.w === 'that')) return
    const after = ms.find(m => m.i > at), before = [...ms].reverse().find(m => m.j <= at && !gone.has(m) && sameKind(m, after))
    if (after && before) { gone.add(before); if (before.slot && !after.slot) { after.slot = before.slot; if (before.slot === 'runway') { const s = toks[after.j]; if (s && SIDES[s.w]) after.vals = after.vals.map(v => v + SIDES[s.w]) } } }
  })
  return ms.filter(m => !gone.has(m))
}
const sameKind = (a: Mention, b?: Mention) => !!b && (a.slot === b.slot || ((!a.slot || !b.slot) && !!a.big === !!b.big && Math.abs(a.vals[0].length - b.vals[0].length) <= (a.big ? 9 : 1)))

/** Public form: one string per word or value. */
export function normalize(transcript: string): string[] {
  const toks = tokenize(transcript)
  const ms = findMentions(toks)
  const out: string[] = []
  const seen = new Set<Mention>()
  for (const t of toks) {
    const m = t.owner
    if (m && ms.includes(m)) { if (!seen.has(m)) { seen.add(m); out.push(m.slot === 'letter' || m.slot === 'atis' ? m.vals[0].replace(/^[A-Z]/, c => PHONETIC[c].replace('-', '') + ' ').trim() : m.fl ? String(+m.vals[0] / 100) : m.vals[0]) } continue }
    out.push(t.k === 'd' ? t.s : t.w)
  }
  return out
}
