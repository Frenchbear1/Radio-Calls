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

export interface Voice { sid: number; sex: 'm' | 'f'; pool: 'atc' | 'air' | 'intl' | 'atis' | 'you'; bank?: boolean }
export const VOICES: Record<string, Voice> = {
  mason: { sid: 16, sex: 'm', pool: 'atc', bank: true },
  frost: { sid: 14, sex: 'm', pool: 'atc', bank: true },
  hollis: { sid: 3, sex: 'f', pool: 'atc', bank: true },
  gray: { sid: 28, sex: 'm', pool: 'atc' },
  parker: { sid: 31, sex: 'm', pool: 'atc' },
  oaks: { sid: 34, sex: 'm', pool: 'atc' },
  sloan: { sid: 9, sex: 'f', pool: 'atc' },
  avery: { sid: 1, sex: 'f', pool: 'atc' },
  blake: { sid: 33, sex: 'f', pool: 'atc' },
  dane: { sid: 30, sex: 'm', pool: 'atc' },
  lee: { sid: 15, sex: 'm', pool: 'air' },
  ellis: { sid: 12, sex: 'm', pool: 'air' },
  fox: { sid: 35, sex: 'm', pool: 'air' },
  nora: { sid: 7, sex: 'f', pool: 'air' },
  reed: { sid: 8, sex: 'f', pool: 'air' },
  dunn: { sid: 24, sex: 'm', pool: 'intl' },
  emery: { sid: 36, sex: 'f', pool: 'intl' },
  alder: { sid: 0, sex: 'f', pool: 'atis' },
  marsh: { sid: 37, sex: 'm', pool: 'atis' },
  /** Reserved: the learner's own earlier call, played back. Nobody else ever has this voice. */
  you: { sid: 11, sex: 'm', pool: 'you' },
}
export const BANK_VOICES = Object.keys(VOICES).filter(v => VOICES[v].bank)

export const RATE: Record<Role, number> = {
  atis: 1, clearance: 1.18, ground: 1.2, tower: 1.2, departure: 1.26, approach: 1.28, center: 1.14, fss: 1.05, unicom: 1.1,
  traffic: 1.2, ramp: 1.18, company: 1.15, oceanic: 1.02, guard: 1.1, crew: 1.1, pilot: 1.15,
}
export const poolFor = (role: Role, station: string): Voice['pool'] =>
  station === 'You' ? 'you' : role === 'atis' ? 'atis'
    : /speedbird|shamrock|virgin|qantas|emirates|gander|shanwick|santa maria|london|heathrow|scottish/i.test(station) ? 'intl'
      : role === 'traffic' || role === 'pilot' || role === 'crew' || role === 'company' ? 'air' : 'atc'

export const castKey = (role: Role, station: string) => `${role}|${station}`
/** Small steady difference in pace between people doing the same job. */
export const rateFor = (role: Role, station: string) => Math.round((RATE[role] + ((parseInt(hash(station).slice(-4), 36) % 7) - 3) * .012) * 100) / 100
