/** Phrase matching: forgiving about filler and small mis-hearings, never about meaning. */
import { KNOWN, STOP } from './lexicon.ts'
import { lev, tokenize, type Tok } from './parse.ts'

const NEG = new Set(['unable', 'not', 'never', 'without'])
/** Words that change what a clearance is. One of these sitting inside a match spoils it. */
const PIVOT = new Set(['unable', 'not', 'cross', 'land', 'takeoff', 'option', 'hold', 'climb', 'descend', 'cancel', 'negative', 'expect'])
/** What "unable" can refuse: an instruction or clearance. Anything else said after it is the reason or the next plan. */
const REFUSABLE = new Set(('hold cross climb descend maintain land cleared takeoff line taxi turn follow comply accept continue make direct reduce increase expedite contact remain report extend option touch ' +
  'approach visual ils rnav localizer enter exit proceed go fly circle join intercept depart left right heading speed runway stop low short').split(' '))
/** Once a reason has been given, "unable" has done its work: "unable terrain direct Naples". */
const REASON = new Set('due because terrain weather mountains fuel oxygen icing ice tailwind crosswind wind turbulence clouds cloud thunderstorm thunderstorms storms performance equipment passengers maintenance'.split(' '))
const CLAUSE = new Set(['cleared', 'will', 'request', 'need', 'want', 'like', 'can', 'roger', 'wilco', 'then', 'but', 'instead', 'turn', 'runway'])

const STEMS: Record<string, string> = {
  holding: 'hold', holds: 'hold', crossing: 'cross', climbing: 'climb', descending: 'descend', maintaining: 'maintain', landing: 'land', turning: 'turn',
  requesting: 'request', requests: 'request', reporting: 'report', looking: 'look', following: 'follow', monitoring: 'monitor', contacting: 'contact',
  entering: 'enter', exiting: 'exit', expecting: 'expect', diverting: 'divert', declaring: 'declare', squawking: 'squawk', joining: 'join', extending: 'extend',
  canceling: 'cancel', cancelling: 'cancel', cancelled: 'cancel', executing: 'execute', proceeding: 'proceed', leaving: 'leave', standing: 'stand', waiting: 'wait',
  going: 'go', remaining: 'remain', clearing: 'clear', continuing: 'continue', tracking: 'track', intercepting: 'intercept', making: 'make', flying: 'fly',
  flights: 'flight', approaches: 'approach', takeoffs: 'takeoff', lights: 'light', persons: 'person', passengers: 'passenger', vectors: 'vector', copied: 'copy', visually: 'visual',
}
const stem = (w: string) => STEMS[w] ?? w

const bare = (t: Tok) => t.k === 'x' ? '' : t.k === 'd' ? t.s : t.k === 'l' ? t.s.toLowerCase() + '*' : stem(t.w)
const fuzzable = (w: string) => /^[a-z]+$/.test(w)

function same(heard: string, want: string): boolean {
  if (heard === want) return true
  if (!fuzzable(heard) || !fuzzable(want) || KNOWN.has(heard) || want.length < 4 || heard.length < 3) return false
  if (NEG.has(want) || heard[0] !== want[0] && want.length < 6) return false
  const d = lev(heard, want)
  if (want === 'unable' || heard === 'inbound' || heard === 'outbound') return false
  return d <= (want.length >= 8 ? 2 : 1)
}

export interface PhraseHit { from: number; to: number }

const cache = new Map<string, string[]>()
function words(phrase: string): string[] {
  let c = cache.get(phrase)
  if (!c) {
    const all = tokenize(phrase).flatMap(t => t.k === 'd' ? [...t.s] : [bare(t)]).filter(Boolean)
    const content = all.filter(w => !STOP.has(w))
    c = content.length ? content : all
    cache.set(phrase, c)
  }
  return c
}

export function findPhrase(toks: Tok[], phrase: string, strict = false, allowNegated = false): PhraseHit | null {
  const want = words(phrase)
  if (!want.length) return null
  // One entry per word, and one per digit, so "182" and "one eighty two" line up.
  const src = toks
  const heard: string[] = [], at: number[] = []
  src.forEach((t, i) => { const b = bare(t); for (const c of t.k === 'd' ? [...b] : [b]) { heard.push(c); at.push(i) } })
  toks = at.map(i => src[i])
  const wantNeg = want.some(w => NEG.has(w) || w === 'negative' || w === 'no')
  const contentful = want.some(w => !STOP.has(w))
  const spare = strict ? 1 : want.length >= 5 ? 1 : 0
  const slack = strict ? 1 : want.length === 1 ? 0 : 3
  for (let start = 0; start < heard.length; start++) {
    if (!same(heard[start], want[0]) && !(!strict && spare && same(heard[start], want[1]))) continue
    let w = 0, k = start, gap = 0, missed = 0, last = start, bad = false
    while (w < want.length && k < heard.length) {
      const h = heard[k]
      if (strict && !fuzzable(want[w]) ? h === want[w] : same(h, want[w])) { w++; last = k; k++; continue }
      if (missed < spare && !strict && w + 1 < want.length && same(h, want[w + 1]) && !PIVOT.has(want[w]) && !NEG.has(want[w])) { missed++; w += 2; last = k; k++; continue }
      const t = toks[k]
      if (contentful && STOP.has(h) || t.k === 'x' || (t.owner && k > 0 && toks[k - 1].owner === t.owner) || (t.owner && t.owner.slot === 'runway')) { k++; if (contentful) continue }
      if (h === 'runway' && !want.includes('runway')) { k++; continue }
      if (PIVOT.has(h) && !want.includes(h) || (h === 'no' && !wantNeg)) { bad = true; break }
      if (++gap > slack) break
      k++
    }
    if (!bad && missed < spare && !strict && w === want.length - 1 && !PIVOT.has(want[w])) { missed++; w++ }
    if (bad || w < want.length) continue
    if (!wantNeg && !allowNegated && negated(toks, heard, start, last)) continue
    return { from: at[start], to: at[last] + 1 }
  }
  // Same words, different order, side by side ("departure ready")
  if (!strict && want.length === 2 && !want.some(w => PIVOT.has(w))) for (let i = 0; i + 1 < heard.length; i++) {
    if (same(heard[i], want[1]) && same(heard[i + 1], want[0]) && !negated(toks, heard, i, i + 1)) return { from: at[i], to: at[i + 1] + 1 }
  }
  return null
}

function negated(toks: Tok[], heard: string[], from: number, last: number): boolean {
  // A verb that opens a clause of its own can't be under someone else's "unable"
  const opens = CLAUSE.has(heard[from]) && heard[from] !== 'cleared' && heard[from] !== 'turn'
  // "Unable ..., climbing 5,000": an -ing word starts the pilot's own plan. Not for hold, cross and land, where it could still be the refusal.
  const plan = /ing$/.test(toks[from].w) && !['hold', 'cross', 'land'].includes(heard[from])
  const refusable = !opens && !plan && REFUSABLE.has(heard[from])
  for (let k = from - 1, n = 0; k >= 0 && n < 4; k--) {
    if (toks[k + 1].brk) break
    const h = heard[k]
    if (h === 'unable') return refusable
    if (REASON.has(h)) break
    if (NEG.has(h)) return true
    const near = n === 0 || (heard[from] === 'sight' && heard[k + 1] === 'traffic')
    if (h === 'no' && near) return true
    if (h === 'negative' && near && /^(contact|traffic|radar|radio|transponder|sight)/.test(heard[from])) return true
    if (toks[k].k === 'x' || CLAUSE.has(h) || toks[k].owner) break
    if (PIVOT.has(h) && !(h === 'land' && heard[from] === 'hold')) break
    if (!STOP.has(h)) n++
  }
  // "hold short runway 23, unable": the refusal can trail the whole instruction
  let z = last + 1
  while (z < heard.length && (heard[z] === 'runway' || STOP.has(heard[z]) || toks[z].k === 'd' || toks[z].owner)) z++
  return refusable && heard[z] === 'unable' && (z + 1 >= heard.length || toks[z + 1].k === 'x')
}

/** Saying one of these instead turns a miss into a wrong answer. Keys are matched against the wanted phrase. */
const OPPOSITES: [RegExp, string[]][] = [
  [/\bhold(ing)? short\b/, ['cross', 'cleared for takeoff', 'line up and wait', 'cleared to land']],
  [/^cross(ing)?\b|\bto cross\b/, ['hold short', 'unable']],
  [/\bclimb/, ['descend']], [/\bdescend/, ['climb']],
  [/\bcleared to land\b|\bcleared land\b/, ['cleared for the option', 'cleared touch and go', 'cleared for takeoff', 'hold short']],
  [/\bcleared for the option\b|\boption\b/, ['cleared to land', 'cleared for takeoff']],
  [/\bcleared.*touch and go\b/, ['cleared to land', 'cleared for the option']],
  [/\bcleared for (?:immediate )?takeoff\b/, ['line up and wait', 'hold short', 'cleared to land']],
  [/\bline up and wait\b/, ['cleared for takeoff', 'hold short', 'position and hold']],
  [/\bleft\b/, ['right']], [/\bright\b(?! away)/, ['left']],
  [/^(?!.*negative).*\bin sight\b/, ['negative contact', 'not in sight', 'looking', 'no contact']],
  [/^negative contact|^looking/, ['traffic in sight', 'in sight']],
  [/^unable\b|^negative\b/, ['wilco', 'affirmative', 'will comply']],
  [/^affirmative|^wilco|^will comply/, ['negative', 'unable']],
  [/\binbound\b/, ['outbound']], [/\boutbound\b/, ['inbound']],
  [/\bupwind\b/, ['downwind', 'crosswind', 'base', 'final']], [/\bdownwind\b/, ['upwind', 'crosswind', 'base', 'final']],
  [/\bcrosswind\b/, ['downwind', 'upwind', 'base', 'final']], [/\bbase\b/, ['downwind', 'crosswind', 'final']], [/\bfinal\b/, ['downwind', 'base']],
  [/\bat or above\b/, ['at or below']], [/\bat or below\b/, ['at or above']],
  [/\bvfr\b/, ['ifr']], [/\bifr\b/, ['vfr']],
  [/\bfull stop\b/, ['touch and go', 'the option']], [/\btouch and go\b/, ['full stop']],
]
/** Pairs that can't both be true of one clearance, so hearing the second spoils the first. */
const CLASH: [RegExp, string[]][] = [
  [/\bhold(ing)? short\b/, ['cross']],
  [/\bline up and wait\b/, ['cleared for takeoff']],
  [/\bcleared to land\b/, ['cleared for the option', 'cleared for takeoff']],
  [/\bclimb/, ['descend']], [/\bdescend/, ['climb']],
]
export const oppositeSaid = (toks: Tok[], any: string[]) => scan(toks, any, OPPOSITES)
export const clashSaid = (toks: Tok[], any: string[]) => scan(toks, any, CLASH)
function scan(toks: Tok[], any: string[], table: [RegExp, string[]][]): string | null {
  for (const [re, opp] of table) if (re.test(any[0])) for (const o of opp) {
    if (any.some(a => a.includes(o))) continue
    if (findPhrase(toks, o)) return o
  }
  return null
}
