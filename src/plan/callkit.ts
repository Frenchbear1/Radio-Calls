/** Building blocks for generated calls: graded elements and small phrase helpers. */
import type { Element, ElementMeta, Forbidden } from '../core/types'
import { feet, hdg3, rwy } from './text'
import { REF } from './refs'
import type { Runway } from './types'

type Meta = Partial<Pick<ElementMeta, 'weight' | 'why' | 'ref'>>
export const el = {
  cs: (m: Meta = {}): Element => ({ kind: 'callsign', label: 'Your call sign', weight: 'critical', why: "Without it, the controller can't be sure who answered.", ...m }),
  fac: (value: string): Element => ({ kind: 'facility', value, label: `Who you're calling: ${value}`, weight: 'standard', why: "It confirms you're on the right frequency." }),
  rwy: (id: string, m: Meta = {}): Element => ({ kind: 'runway', value: rwy(id), label: `Runway ${rwy(id)}`, weight: 'critical', why: 'A mix-up over which runway is how people end up on the wrong one.', ...m }),
  twy: (value: string): Element => ({ kind: 'taxiway', value, label: `Taxiway ${value}`, weight: 'standard', why: 'Repeating the route shows you heard the whole thing.' }),
  short: (): Element => ({ kind: 'phrase', any: ['hold short', 'holding short', 'hold short of', 'holding short of'], label: 'Hold short', weight: 'critical', why: 'The controller must hear the hold short from you, runway included.' }),
  cross: (): Element => ({ kind: 'phrase', any: ['cross', 'crossing', 'cross runway', 'crossing runway'], label: 'Cross', weight: 'critical', why: 'Crossing a runway is a clearance, so read it back as one.' }),
  alt: (value: number, label = `${feet(value)} feet`, m: Meta = {}): Element => ({ kind: 'altitude', value, label, weight: 'critical', why: 'A wrong altitude is a loss of separation. The readback catches it.', ...m }),
  hdg: (value: number): Element => ({ kind: 'heading', value, label: `Heading ${hdg3(value)}`, weight: 'critical', why: 'The controller is counting on this exact heading.' }),
  freq: (value: string, m: Meta = {}): Element => ({ kind: 'frequency', value, label: value, weight: 'critical', why: 'Reading it back catches a wrong digit before you leave the frequency.', ...m }),
  sq: (value: string): Element => ({ kind: 'squawk', value, label: `Squawk ${value}`, weight: 'critical', why: 'With a wrong code you show up as someone else.' }),
  altim: (value: string, m: Meta = {}): Element => ({ kind: 'altimeter', value, label: `Altimeter ${value}`, weight: 'nice', ...m }),
  time: (value: string, label: string, m: Meta = {}): Element => ({ kind: 'time', value, label, weight: 'standard', ...m }),
  atis: (value: string, m: Meta = {}): Element => ({ kind: 'atis', value, label: `Information ${value}`, weight: 'standard', why: 'It tells ATC you already have the weather and runway.', ...m }),
  num: (value: number, label: string, m: Meta = {}): Element => ({ kind: 'number', value, label, weight: 'standard', ...m }),
  say: (label: string, any: string[], m: Meta = {}): Element => ({ kind: 'phrase', any: [...new Set(any)], label, weight: 'standard', ...m }),
}
export const must = { weight: 'critical' as const, why: 'It is the point of this call.' }, nice = { weight: 'nice' as const }

export const SAY = {
  flightFollowing: ['flight following', 'traffic advisories', 'radar advisories', 'vfr advisories'],
  squawkVfr: ['squawk vfr', 'squawking vfr', 'one two zero zero', 'twelve hundred'],
  inSight: ['airport in sight', 'field in sight', 'runway in sight', 'have the airport', 'in sight'],
  landing: ['landing', 'inbound', 'full stop', 'to land'],
  bravo: ['class bravo', 'bravo transition', 'bravo clearance', 'through the bravo', 'into the bravo'],
  remainOutside: ['remain outside', 'remaining outside', 'stay outside', 'staying outside', 'outside the bravo'],
  cancelIfr: ['cancel ifr', 'cancel my ifr', 'cancel our ifr', 'canceling ifr', 'cancelling ifr'],
  takeoff: ['cleared for takeoff', 'cleared for take off', 'cleared takeoff', 'clear for takeoff'],
  freqChange: ['frequency change', 'change frequency', 'switch frequencies', 'change frequencies'],
}
export const NO_ADVISE: Forbidden = { any: ['any traffic in the area please advise', 'traffic in the area please advise', 'any traffic please advise'], why: "The AIM says not to use this phrase. Listen first, then say where you are and what you're doing.", ref: REF.ctaf }
export const NO_ACTIVE: Forbidden = { any: ['active runway', 'the active'], why: `Say the runway number. "The active" doesn't tell anyone which runway you mean.`, ref: REF.ctaf }

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export const addMin = (hhmm: string, m: number) => { const t = (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2)) + m) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0') }

/** "ILS RWY 01L" -> "ILS runway 1L approach", "RNAV Y RWY 05" -> "RNAV Y runway 5 approach" */
export function approachWords(name: string, r: Runway): string {
  const kind = name.replace(/\s*RWY.*$/, '').replace(/^LOC\b/, 'localizer').replace(/-[A-Z]$/, '')
  return `${kind} runway ${rwy(r.id)} approach`
}
export function approachSay(words: string): string[] {
  const kind = /^(ils|rnav|gps|localizer|lda|sdf|tacan|vor|ndb)/i.exec(words)?.[1].toLowerCase() ?? 'visual'
  return kind === 'rnav' ? ['rnav', 'r nav', 'gps', 'rnav approach'] : [kind, `${kind} approach`, `the ${kind}`]
}
const DIG: Record<string, string> = { 172: 'one seventy two', 182: 'one eighty two', 152: 'one fifty two', 150: 'one fifty', 206: 'two oh six', 210: 'two ten' }
export function typeWords(type: string, callsign = ''): string[] {
  const w = type.toLowerCase(), nick = /^[a-z]{4,}/i.exec(callsign)?.[0].toLowerCase(), num = /(\d{3})/.exec(w)?.[1]
  return [...new Set([...(num ? [] : [w]), ...w.split(/\s+/).filter(p => p.length > 2 && !/^\d+$/.test(p)), ...(num && DIG[num] ? [DIG[num]] : []), ...(nick && nick !== 'november' ? [nick] : [])])]
}
export const suaWords = (n: string) => n.replace(/^R-(\d+)([A-Z]?).*$/, (_, a: string, b: string) => `Restricted Area ${a}${b}`).replace(/ (Low|High) MOA$/, ' MOA')
