/** Pure helpers shared by the app and the render scripts, so both compute the same clip names. No DOM. */
import { toSpoken } from '../core/index.ts'
import type { Role } from '../core/types.ts'

export interface Cs { callsign: string; short?: string }
export interface Line { text: string; say?: string; role: Role; station: string; cs?: Cs }

/** Bump when the sound of every clip should change. */
export const REV = 1

/** cyrb53: small, stable, good enough to name a few thousand clips. */
export function hash(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0')
}

const FULL = 'Zqfull', SHORT = 'Zqshort'
export const hasCallsign = (l: Line) => /\{CS\}|\{cs\}/.test(l.say || l.text)

/** Exactly what is said, callsign included. */
export const spokenLine = (l: Line) => tidy(toSpoken(l.say || l.text, l.cs))

export type Part = { say: string } | { cs: 'full' | 'short' }
/** The line cut where the callsign goes, so another callsign can be dropped in. */
export function parts(l: Line): Part[] {
  const s = toSpoken(l.say || l.text, { callsign: FULL, short: SHORT })
  const out: Part[] = []
  for (const p of s.split(new RegExp(`(${FULL}|${SHORT})`))) {
    if (p === FULL) out.push({ cs: 'full' })
    else if (p === SHORT) out.push({ cs: 'short' })
    else { const t = tidy(p); if (/[a-z0-9]/i.test(t)) out.push({ say: t }) }
  }
  return out
}
export const spokenCallsign = (cs: Cs, which: 'full' | 'short') => tidy(toSpoken(which === 'full' ? '{CS}' : '{cs}', cs))

/** Same words, same clip: spacing and leading punctuation never matter. */
export function tidy(s: string): string {
  return s.replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, '...').replace(/\s+/g, ' ').replace(/^[\s,.;:!?)-]+/, '').trim()
}

/** Two stations transmitting at once: one shared effect clip (public/voice/fx/blocked.mp3), never the word. */
export const isBlocked = (l: Pick<Line, 'text' | 'station'>) =>
  l.station === 'Two at once' || /^\W*(?:blocked|garbled|static|squeal)\W*$/i.test(l.text)

export const clipId = (voice: string, rate: number, spoken: string) => hash(`${REV}|${voice}|${rate.toFixed(2)}|${spoken}`)
/** Recordings made by a person belong to the station and the words, not to a cast voice. */
export const boothKey = (l: Line) => hash(`booth|${l.station}|${spokenLine(l)}`)

/* ---------- who sounds like what ---------- */

export interface Voice {
  engine: 'kokoro' | 'piper'
  /** speaker number, or the Piper voice name */
  sid: number | string
  sex: 'm' | 'f'
  pool: 'atc' | 'air' | 'intl' | 'atis' | 'you'
  /** natural speed: under 1 is unhurried, over 1 is clipped */
  pace: number
  /** voices with the same letter sound related, so they never meet in one scenario */
  kin: string
  /** has the whole word bank, so it can say lines nobody rendered */
  bank?: boolean
}
/** Every voice here read number-heavy test calls back correctly through the radio filter (scripts/voice/check.py). */
export const VOICES: Record<string, Voice> = {
  mason: { engine: 'kokoro', sid: 16, sex: 'm', pool: 'atc', pace: 0.95, kin: 'a', bank: true }, // calm
  hollis: { engine: 'kokoro', sid: 3, sex: 'f', pool: 'atc', pace: 1, kin: 'b', bank: true }, // warm, clear
  frost: { engine: 'kokoro', sid: 14, sex: 'm', pool: 'atc', pace: 1.05, kin: 'c' }, // clipped
  sloan: { engine: 'kokoro', sid: 9, sex: 'f', pool: 'atc', pace: 1.03, kin: 'd' }, // brisk
  oaks: { engine: 'kokoro', sid: 34, sex: 'm', pool: 'atc', pace: 0.9, kin: 'c' }, // deep, end of a night shift
  quinn: { engine: 'kokoro', sid: 4, sex: 'f', pool: 'atc', pace: 1.07, kin: 'e' }, // young, quick
  parker: { engine: 'kokoro', sid: 31, sex: 'm', pool: 'atc', pace: 1.04, kin: 'a' },
  skye: { engine: 'kokoro', sid: 10, sex: 'f', pool: 'atc', pace: 0.94, kin: 'f' }, // low, steady
  dane: { engine: 'kokoro', sid: 30, sex: 'm', pool: 'atc', pace: 1, kin: 'g' },
  reed: { engine: 'kokoro', sid: 8, sex: 'f', pool: 'atc', pace: 1, kin: 'h' },
  bryce: { engine: 'piper', sid: 'en_US-bryce-medium', sex: 'm', pool: 'air', pace: 1.02, kin: 'i' },
  kristin: { engine: 'piper', sid: 'en_US-kristin-medium', sex: 'f', pool: 'air', pace: 0.95, kin: 'j' },
  lee: { engine: 'kokoro', sid: 15, sex: 'm', pool: 'air', pace: 1.03, kin: 'k' },
  linda: { engine: 'piper', sid: 'en_US-ljspeech-high', sex: 'f', pool: 'air', pace: 0.94, kin: 'l' }, // older
  fox: { engine: 'kokoro', sid: 35, sex: 'm', pool: 'air', pace: 0.97, kin: 'm' },
  nora: { engine: 'kokoro', sid: 7, sex: 'f', pool: 'air', pace: 1, kin: 'n' },
  dunn: { engine: 'kokoro', sid: 24, sex: 'm', pool: 'intl', pace: 1, kin: 'o' },
  emery: { engine: 'kokoro', sid: 36, sex: 'f', pool: 'intl', pace: 1, kin: 'p' },
  alder: { engine: 'kokoro', sid: 0, sex: 'f', pool: 'atis', pace: 1, kin: 'q' },
  marsh: { engine: 'kokoro', sid: 37, sex: 'm', pool: 'atis', pace: 0.98, kin: 'a' },
  /** Reserved: the learner's own earlier call, played back. Nobody else ever has this voice. */
  you: { engine: 'kokoro', sid: 11, sex: 'm', pool: 'you', pace: 1, kin: 'z' },
}
export const BANK_VOICES = Object.keys(VOICES).filter(v => VOICES[v].bank)

export const RATE: Record<Role, number> = {
  atis: 1, clearance: 1.16, ground: 1.2, tower: 1.22, departure: 1.24, approach: 1.26, center: 1.1, fss: 1.04, unicom: 1.06,
  traffic: 1.14, ramp: 1.12, company: 1.1, oceanic: 1.02, guard: 1.1, crew: 1.08, pilot: 1.1,
}
export const poolFor = (role: Role, station: string): Voice['pool'] =>
  station === 'You' ? 'you' : role === 'atis' ? 'atis'
    : /speedbird|shamrock|virgin|qantas|emirates|gander|shanwick|santa maria|london|heathrow|scottish/i.test(station) ? 'intl'
      : ['traffic', 'pilot', 'crew', 'company', 'ramp', 'unicom'].includes(role) ? 'air' : 'atc'

export const castKey = (role: Role, station: string) => `${role}|${station}`
/** The job sets the pace, the person bends it, and New York is New York. */
export function rateFor(role: Role, station: string, voice: string): number {
  const rush = ['tower', 'ground', 'approach', 'departure', 'clearance'].includes(role) && /new york|kennedy|la ?guardia|newark|teterboro/i.test(station) ? 0.08 : 0
  return Math.round(Math.min(1.36, Math.max(0.92, (RATE[role] + rush) * (VOICES[voice]?.pace ?? 1))) * 100) / 100
}
