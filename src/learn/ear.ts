/** Busy frequency: several aircraft, one of them might be you. Catch your callsign, then what they want. */
import { DRILL_KINDS, makeDrill, type DrillKind } from '../core/drills.ts'
import { fillCallsign, shortCallsign, type Callsign } from '../core/callsign.ts'
import type { Role } from '../core/types.ts'

export interface EarLine { role: Role; station: string; text: string; cs: Callsign; mine: boolean }
export interface EarRound { lines: EarLine[]; /** Index of your call, or null when none is for you */ mine: number | null; answer: string; choices: string[] }
export interface EarRung { rate: number; lines: number; /** Others whose callsign nearly matches yours */ alike: number; note: string }
export const EAR_RUNGS: EarRung[] = [
  { rate: 0.8, lines: 3, alike: 0, note: 'Slow, three calls' },
  { rate: 0.9, lines: 4, alike: 0, note: 'Four calls' },
  { rate: 1, lines: 4, alike: 1, note: 'Normal pace, one callsign like yours' },
  { rate: 1.1, lines: 5, alike: 1, note: 'Quicker, five calls' },
  { rate: 1.2, lines: 5, alike: 2, note: 'Busy, two callsigns like yours' },
  { rate: 1.3, lines: 6, alike: 2, note: 'As fast as it gets' },
]
const KINDS: DrillKind[] = ['altitude', 'heading', 'frequency', 'altimeter']
const OTHERS: Callsign[] = [
  { callsign: 'Cessna 52B' }, { callsign: 'Cherokee 4417R', short: 'Cherokee 17R' }, { callsign: 'Bonanza 903CD', short: 'Bonanza 3CD' }, { callsign: 'Citation 5TX' },
  { callsign: 'Cirrus 621MW', short: 'Cirrus 1MW' }, { callsign: 'Archer 8164K', short: 'Archer 64K' }, { callsign: 'Baron 77GL', short: 'Baron 7GL' },
]
const rng = (seed: number) => { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/** Same type and all but one character the same, the way real mix-ups happen. */
export function alike(cs: Callsign, r: () => number): Callsign {
  const s = cs.short || shortCallsign(cs.callsign), chars = [...cs.callsign]
  const at = chars.length - 1 - Math.floor(r() * Math.min(3, s.replace(/^.* /, '').length))
  const pool = /\d/.test(chars[at]) ? '123456789' : 'BCDEGPTVMN'
  let c = chars[at]
  while (c === chars[at]) c = pool[Math.floor(r() * pool.length)]
  chars[at] = c
  const callsign = chars.join('')
  return { callsign, short: shortCallsign(callsign) }
}

/** Drills name a random city. On this frequency everyone hears the local altimeter and the next controller along. */
const local = (t: string) => t.replace(/[A-Z][a-z]+(?= altimeter)/, 'Fort Myers').replace(/contact [A-Z][a-z]+ (Approach|Departure|Center|Tower|Ground)/, 'contact Miami Center')

/** The instruction alone, without callsign or station: "Climb and maintain 4,000". */
const gist = (text: string, cs: Callsign) => {
  const t = fillCallsign(text, cs).replace(cs.callsign, '').replace(cs.short || shortCallsign(cs.callsign), '').replace(/^[,\s]+|\.$/g, '')
  return t[0].toUpperCase() + t.slice(1)
}

export function makeRound(rung: number, seed: number, cs: Callsign): EarRound {
  const r = rng(seed + rung * 7919), spec = EAR_RUNGS[Math.max(0, Math.min(rung, EAR_RUNGS.length - 1))]
  // One round in five holds nothing for you, so you have to listen rather than wait for the tap.
  const mine = r() < 0.2 ? null : Math.floor(r() * spec.lines)
  const kind = () => KINDS[Math.floor(r() * KINDS.length)]
  const ground = [...OTHERS].filter((o) => o.callsign !== cs.callsign).sort(() => r() - 0.5)
  const near = new Set<number>()
  while (near.size < Math.min(spec.alike, spec.lines - 1)) { const n = Math.floor(r() * spec.lines); if (n !== mine) near.add(n) }
  const station = 'Fort Myers Approach'
  const lines = Array.from({ length: spec.lines }, (_, n): EarLine => {
    const who = n === mine ? cs : near.has(n) ? alike(cs, r) : ground[n % ground.length]
    const d = makeDrill(kind(), Math.floor(r() * 1e9), who)
    return { role: 'approach', station, text: local(d.hear.text), cs: who, mine: n === mine }
  })
  const answer = mine === null ? '' : gist(lines[mine].text, cs)
  const choices = new Set<string>(answer ? [answer] : [])
  // Wrong choices come from what others were told, then from the same kind of instruction with other numbers.
  for (const l of lines) if (choices.size < 3 && !l.mine) choices.add(gist(l.text, l.cs))
  while (choices.size < 3) choices.add(gist(local(makeDrill(kind(), Math.floor(r() * 1e9), cs).hear.text), cs))
  return { lines, mine, answer, choices: [...choices].sort(() => r() - 0.5) }
}
export const drillTitle = (kind: string) => DRILL_KINDS.find((d) => d.kind === kind)?.title ?? kind
