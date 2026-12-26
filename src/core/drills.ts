/** Endless seeded readback practice. Same seed, same drill. ATC wording follows JO 7110.65. */
import type { Element, HearStep, Level, Ref, TalkStep } from './types.ts'
import { shortCallsign, type Callsign } from './callsign.ts'

export type DrillKind =
  | 'taxi' | 'hold-short' | 'takeoff' | 'line-up' | 'landing' | 'lahso' | 'altitude' | 'heading' | 'frequency'
  | 'squawk' | 'altimeter' | 'ifr-clearance' | 'approach' | 'holding' | 'crossing' | 'position-report'
export interface Drill { hear: HearStep; talk: TalkStep }

export const DRILL_KINDS: { kind: DrillKind; title: string; summary: string; level: Level }[] = [
  { kind: 'taxi', title: 'Taxi routes', summary: 'Runway, taxiways and the hold short, in one readback.', level: 'private' },
  { kind: 'hold-short', title: 'Hold short and cross', summary: 'The runway instructions that must be read back.', level: 'private' },
  { kind: 'takeoff', title: 'Takeoff clearance', summary: 'Runway, clearance, and a heading or altitude to remember.', level: 'private' },
  { kind: 'line-up', title: 'Line up and wait', summary: 'Entering the runway without a takeoff clearance.', level: 'private' },
  { kind: 'landing', title: 'Landing clearance', summary: 'Cleared to land, touch and go, or the option. They are not the same.', level: 'private' },
  { kind: 'lahso', title: 'Land and hold short', summary: 'Read it back in full, or turn it down.', level: 'private' },
  { kind: 'altitude', title: 'Altitudes', summary: 'Climbs and descents, thousands and hundreds.', level: 'private' },
  { kind: 'heading', title: 'Heading and altitude', summary: 'Two numbers at once, each in its own slot.', level: 'private' },
  { kind: 'frequency', title: 'Frequency changes', summary: 'Catch the facility and the frequency the first time.', level: 'private' },
  { kind: 'squawk', title: 'Squawk codes', summary: 'Four digits, in order.', level: 'private' },
  { kind: 'altimeter', title: 'Altimeter settings', summary: 'Often tucked behind an altitude.', level: 'private' },
  { kind: 'position-report', title: 'Position reports', summary: 'Self-announce in the pattern with no tower.', level: 'private' },
  { kind: 'ifr-clearance', title: 'IFR clearances', summary: 'Limit, route, altitude, frequency, squawk.', level: 'instrument' },
  { kind: 'approach', title: 'Approach clearances', summary: 'Turn, altitude until established, cleared approach.', level: 'instrument' },
  { kind: 'holding', title: 'Holding instructions', summary: 'Direction, fix, radial and when to expect more.', level: 'instrument' },
  { kind: 'crossing', title: 'Crossing restrictions', summary: 'Cross a fix at, above or below an altitude.', level: 'instrument' },
]

const AIM = 'https://www.faa.gov/air_traffic/publications/atpubs/aim_html/'
const REF = {
  taxi: { src: 'AIM', para: '4-3-18', title: 'Taxiing', url: AIM + 'chap4_section_3.html' },
  lahso: { src: 'AIM', para: '4-3-11', title: 'Land and hold short operations', url: AIM + 'chap4_section_3.html' },
  readback: { src: 'AIM', para: '4-4-7', title: 'Pilot responsibility upon clearance issuance', url: AIM + 'chap4_section_4.html' },
  contact: { src: 'AIM', para: '4-2-3', title: 'Contact procedures', url: AIM + 'chap4_section_2.html' },
  altitudes: { src: 'AIM', para: '4-2-9', title: 'Altitudes and flight levels', url: AIM + 'chap4_section_2.html' },
  ctaf: { src: 'AIM', para: '4-1-9', title: 'Traffic advisory practices without a tower', url: AIM + 'chap4_section_1.html' },
  squawk: { src: 'AIM', para: '4-1-20', title: 'Transponder and ADS-B Out operation', url: AIM + 'chap4_section_1.html' },
  clearance: { src: 'AIM', para: '5-2-6', title: 'Abbreviated IFR departure clearance', url: AIM + 'chap5_section_2.html' },
  approach: { src: 'AIM', para: '5-4-7', title: 'Instrument approach procedures', url: AIM + 'chap5_section_4.html' },
  holding: { src: 'AIM', para: '5-3-8', title: 'Holding', url: AIM + 'chap5_section_3.html' },
  crossing: { src: '7110.65', para: '4-5-7', title: 'Altitude information', url: 'https://www.faa.gov/air_traffic/publications/atpubs/atc_html/chap4_section_5.html' },
} satisfies Record<string, Ref>

/* ---------- random but realistic ---------- */

class Rng {
  private a: number
  constructor(seed: number) { this.a = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0 }
  next(): number { this.a = (this.a + 0x6d2b79f5) | 0; let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  int(lo: number, hi: number) { return lo + Math.floor(this.next() * (hi - lo + 1)) }
  pick<T>(a: readonly T[]): T { return a[this.int(0, a.length - 1)] }
  chance(p: number) { return this.next() < p }
}
const pad3 = (n: number) => String(n).padStart(3, '0')
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const alt = (n: number) => n >= 18000 ? `FL${n / 100}` : n.toLocaleString('en-US')
const NEVER = new Set(['1200', '1202', '1255', '1277', '7500', '7600', '7700', '7777', '0000'])
function squawk(r: Rng): string { for (;;) { const c = Array.from({ length: 4 }, () => r.int(0, 7)).join(''); if (!NEVER.has(c) && !c.endsWith('00')) return c } }
/** 25 kHz steps inside the band. Skips guard, ground control, and the unicom and flight service blocks. */
function frequency(r: Rng, lo = 118, hi = 136.975): string {
  for (;;) {
    const k = r.int(Math.round(lo * 40), Math.round(hi * 40)) * 25
    if ((k >= 121400 && k <= 121975) || (k >= 122000 && k <= 123675) || (k >= 128800 && k <= 132025)) continue
    return `${Math.floor(k / 1000)}.${String(k % 1000).padStart(3, '0').replace(/0{1,2}$/, '')}`
  }
}
const groundFreq = (r: Rng) => r.pick(['121.6', '121.65', '121.7', '121.75', '121.8', '121.85', '121.9'])
const altimeter = (r: Rng) => { const n = r.int(2965, 3045); return `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}` }
const lowAlt = (r: Rng) => r.chance(0.3) ? r.int(2, 9) * 1000 + 500 : r.int(2, 17) * 1000
const heading = (r: Rng) => r.int(1, 36) * 10
const TAXI = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'M', 'N', 'P', 'S', 'T']
/** Each drill airport's real runways, one row per strip (OurAirports, 2026-12). Center runways are left out so "center" always means the facility. */
export const DRILL_RUNWAYS: Record<string, string[][]> = {
  Miami: [['8L', '26R'], ['8R', '26L'], ['9', '27'], ['12', '30']], Tampa: [['1L', '19R'], ['1R', '19L'], ['10', '28']],
  Orlando: [['17L', '35R'], ['17R', '35L'], ['18L', '36R'], ['18R', '36L']], Savannah: [['1', '19'], ['10', '28']], Charleston: [['3', '21'], ['15', '33']],
  Jacksonville: [['8', '26'], ['14', '32']], Atlanta: [['8L', '26R'], ['8R', '26L'], ['9L', '27R'], ['9R', '27L'], ['10', '28']],
  Memphis: [['9', '27'], ['18L', '36R'], ['18R', '36L']], Nashville: [['2L', '20R'], ['2R', '20L'], ['13', '31']], Houston: [['8L', '26R'], ['8R', '26L'], ['9', '27'], ['15L', '33R'], ['15R', '33L']],
}
/** Airports whose runways really cross, for land and hold short. */
const CROSSING = ['Savannah', 'Charleston']
/** The center that really works each city's airspace. */
const CENTER: Record<string, string> = { Miami: 'Miami', Tampa: 'Miami', Orlando: 'Jacksonville', Savannah: 'Jacksonville', Charleston: 'Jacksonville', Jacksonville: 'Jacksonville', Atlanta: 'Atlanta', Memphis: 'Memphis', Nashville: 'Memphis', Houston: 'Houston' }
/** Neighbors, so a handoff from one to the next makes sense. */
const NEXT_CENTER: Record<string, string> = { Miami: 'Jacksonville', Jacksonville: 'Atlanta', Atlanta: 'Memphis', Memphis: 'Atlanta', Houston: 'Memphis' }
const CITIES = ['Miami', 'Tampa', 'Orlando', 'Savannah', 'Charleston', 'Jacksonville', 'Atlanta', 'Memphis', 'Nashville', 'Houston']
const VORS = ['Lakeland', 'Ocala', 'Orlando', 'Melbourne', 'Sarasota', 'Pahokee', 'Savannah', 'Charleston']
const FIELDS: [string, number[]][] = [['Immokalee', [9, 27, 18, 36]], ['Okeechobee', [5, 23, 14, 32]], ['Arcadia', [6, 24, 14, 32]], ['La Belle', [14, 32]], ['Airglades', [13, 31]]]

/* ---------- element shorthands ---------- */

type P = Partial<Pick<Element, 'weight' | 'why' | 'ref'>>
const crit = 'critical' as const
const me = (): Element => ({ kind: 'callsign', label: 'Your callsign', weight: crit, why: 'It tells the controller the right aircraft took the instruction.', ref: REF.readback })
const rwy = (value: string, label = `Runway ${value}`, p: P = {}): Element => ({ kind: 'runway', value, label, weight: crit, why: 'A readback names the runway, including left or right.', ref: REF.readback, ...p })
const altEl = (value: number, label = alt(value), p: P = {}): Element => ({ kind: 'altitude', value, label, weight: crit, why: 'Reading back the altitude lets the controller catch a misheard number.', ref: REF.readback, ...p })
const say = (label: string, any: string[], why: string, p: P = {}): Element => ({ kind: 'phrase', any, label, weight: crit, why, ...p })
const HOLD = ['hold short', 'holding short', 'will hold short']
const CLIMB = ['climb and maintain', 'climbing', 'climb', 'up to']
const DESCEND = ['descend and maintain', 'descending', 'descend', 'down to']

export function makeDrill(kind: DrillKind, seed: number, cs: Callsign): Drill {
  const r = new Rng(seed * 31 + DRILL_KINDS.findIndex(k => k.kind === kind) * 7919)
  const short = (cs.short || shortCallsign(cs.callsign)) !== cs.callsign
  const city = r.pick(kind === 'lahso' ? CROSSING : CITIES)
  const make = (h: Pick<HearStep, 'role' | 'station' | 'text'>, t: Pick<TalkStep, 'ideal' | 'elements' | 'refs' | 'situation' | 'hint'> & Partial<TalkStep>): Drill => {
    const id = `drill-${kind}-${seed}`
    return {
      hear: { type: 'hear', id: `${id}-hear`, ...h },
      talk: { type: 'talk', id: `${id}-talk`, to: h.station, ...(short && h.text.includes('{cs}') ? { allowShortCallsign: true } : {}), ...t },
    }
  }
  const strips = DRILL_RUNWAYS[city], strip = r.pick(strips), runway = r.pick(strip), n = parseInt(runway, 10), other = r.pick(r.pick(strips.filter(x => x !== strip)))

  switch (kind) {
    case 'taxi': {
      const route = [r.pick(TAXI)], len = r.int(1, 3)
      while (route.length < len) { const t = r.pick(TAXI); if (!route.includes(t)) route.push(t) }
      if (r.chance(0.3)) route[route.length - 1] += r.int(1, 9)
      const via = route.join(', '), hold = r.chance(0.65)
      return make(
        { role: 'ground', station: `${city} Ground`, text: `{CS}, runway ${runway}, taxi via ${via}${hold ? `, hold short of runway ${other}` : ''}.` },
        {
          situation: 'You asked to taxi and ground has answered. Read back what matters.', hint: hold ? 'Runway, route, and the place you must stop.' : 'Runway, route, callsign.',
          ideal: `Runway ${runway}, taxi via ${via}${hold ? `, hold short of runway ${other}` : ''}, {CS}.`,
          alternates: [`{CS}, runway ${runway} via ${via}${hold ? `, holding short of runway ${other}` : ''}.`],
          elements: [rwy(runway, `Taxi to runway ${runway}`, { ref: REF.taxi }), ...route.map((t): Element => ({ kind: 'taxiway', value: t, label: `Taxiway ${t}`, weight: 'standard', why: 'Saying the route shows you heard the same path.' })),
            ...(hold ? [say('Hold short', HOLD, 'Controllers must hear the hold short said back.', { ref: REF.taxi }), rwy(other, `Hold short of runway ${other}`, { ref: REF.taxi })] : []), me()],
          refs: [REF.taxi],
        })
    }
    case 'hold-short': {
      const cross = r.chance(0.45), at = r.pick(TAXI)
      return make(
        { role: 'ground', station: `${city} Ground`, text: cross ? `{cs}, cross runway ${runway} at ${at}.` : `{cs}, hold short of runway ${runway} at ${at}${r.chance(0.5) ? ', traffic landing' : ''}.` },
        {
          situation: `You are taxiing on ${at} toward a runway.`, hint: 'Repeat the action and the runway.',
          ideal: cross ? `Cross runway ${runway} at ${at}, {cs}.` : `Hold short of runway ${runway} at ${at}, {cs}.`,
          alternates: [cross ? `{cs}, crossing runway ${runway} at ${at}.` : `{cs}, holding short of runway ${runway} at ${at}.`],
          elements: [cross ? say('Cross', ['cross', 'crossing', 'cleared to cross'], 'Crossing needs its own clearance, runway by runway.', { ref: REF.taxi }) : say('Hold short', HOLD, 'Controllers must hear the hold short said back.', { ref: REF.taxi }),
            rwy(runway, undefined, { ref: REF.taxi }), { kind: 'taxiway', value: at, label: `At ${at}`, weight: 'nice' }, me()],
          refs: [REF.taxi],
        })
    }
    case 'takeoff': {
      const mode = r.int(0, 2), side = r.pick(['left', 'right'])
      const h = mode === 2 ? ((n * 10 + (side === 'left' ? -1 : 1) * r.int(3, 15) * 10 + 719) % 360) + 1 : ((n * 10 + r.int(-2, 2) * 10 + 359) % 360) + 1, a = r.int(2, 5) * 1000
      const extra = mode === 0 ? '' : mode === 1 ? `fly heading ${pad3(h)}, ` : `turn ${side} heading ${pad3(h)}, climb and maintain ${alt(a)}, `
      return make(
        { role: 'tower', station: `${city} Tower`, text: `{cs}, ${extra}runway ${runway}, cleared for takeoff.` },
        {
          situation: 'You are holding short, ready to go.', hint: 'Everything after your callsign, then your callsign.',
          ideal: `${cap(`${extra}runway`)} ${runway}, cleared for takeoff, {cs}.`,
          alternates: [`{cs}, cleared for takeoff runway ${runway}${extra ? ', ' + extra.replace(/, $/, '') : ''}.`],
          elements: [say('Cleared for takeoff', ['cleared for takeoff', 'cleared takeoff', 'cleared for immediate takeoff'], 'The clearance itself has to be said back.', { ref: REF.readback }), rwy(runway),
            ...(mode ? [{ kind: 'heading', value: h, label: `Heading ${pad3(h)}`, weight: crit, why: 'Vectors are read back.', ref: REF.readback } as Element] : []),
            ...(mode === 2 ? [say(`Turn ${side}`, [`turn ${side}`, `${side} turn`, side], 'The turn direction is part of the vector.', { weight: 'standard' }), altEl(a)] : []), me()],
          refs: [REF.readback],
        })
    }
    case 'line-up':
      return make(
        { role: 'tower', station: `${city} Tower`, text: `{cs}, runway ${runway}, line up and wait${r.pick(['', '', ', traffic crossing downfield', `, traffic landing runway ${other}`])}.` },
        {
          situation: 'You are number one at the hold line.', hint: 'You may enter the runway. You may not go.',
          ideal: `Runway ${runway}, line up and wait, {cs}.`, alternates: [`{cs}, line up and wait runway ${runway}.`],
          elements: [say('Line up and wait', ['line up and wait', 'lining up and waiting', 'line up wait'], 'It is on the short list of instructions pilots read back.', { ref: REF.taxi }), rwy(runway, undefined, { ref: REF.taxi }), me()],
          forbidden: [{ any: ['position and hold'], why: 'The US phrase is "line up and wait".', ref: REF.taxi }], refs: [REF.taxi],
        })
    case 'landing': {
      const what = r.pick(['land', 'land', 'land', 'option', 'touch'] as const)
      const words = { land: 'cleared to land', option: 'cleared for the option', touch: 'cleared touch and go' }[what]
      const lead = r.pick(['', '', 'number two, follow the Cessna on base, ', `wind ${pad3(((n * 10 + r.int(-3, 3) * 10 + 359) % 360) + 1)} at ${r.int(4, 15)}, `])
      const any = { land: ['cleared to land', 'clear to land', 'cleared for landing'], option: ['cleared for the option', 'cleared the option', 'cleared option'], touch: ['cleared touch and go', 'cleared for touch and go', 'cleared for a touch and go'] }[what]
      return make(
        { role: 'tower', station: `${city} Tower`, text: `{cs}, ${lead}runway ${runway}, ${words}.` },
        {
          situation: `You are on ${lead.startsWith('number') ? 'downwind' : r.pick(['downwind', 'base', 'final'])} and tower calls.`, hint: 'The runway and exactly what you were cleared to do.',
          ideal: `Runway ${runway}, ${words}, {cs}.`, alternates: [`{cs}, ${words} runway ${runway}.`],
          elements: [say(cap(words), any, 'Land, touch and go and the option are different clearances.', { ref: REF.readback }), rwy(runway), me()], refs: [REF.readback],
        })
    }
    case 'lahso': {
      const hear = { role: 'tower' as const, station: `${city} Tower`, text: `{cs}, runway ${runway}, cleared to land, hold short of runway ${other} for landing traffic.` }
      return r.chance(0.5) ? make(hear, {
        situation: 'You are on final. You checked the available landing distance and it is comfortable.', hint: 'Accepting means saying all of it, including where you stop.',
        ideal: `Runway ${runway}, cleared to land, hold short of runway ${other}, {cs}.`, alternates: [`{cs}, cleared to land runway ${runway}, holding short of runway ${other}.`],
        elements: [say('Cleared to land', ['cleared to land', 'clear to land', 'cleared for landing'], 'The clearance itself.', { ref: REF.readback }), rwy(runway, `Land runway ${runway}`), say('Hold short', HOLD, 'A LAHSO readback includes the words hold short of.', { ref: REF.lahso }), rwy(other, `Hold short of runway ${other}`, { ref: REF.lahso }), me()], refs: [REF.lahso],
      }) : make(hear, {
        situation: `You are on final. The landing distance before runway ${other} is shorter than you need.`, hint: 'You can always turn this one down. One word does it.',
        ideal: 'Unable land and hold short, {cs}.', alternates: ['{cs}, unable to hold short.', 'Unable LAHSO, {cs}.', `Unable, {cs}, request full length runway ${runway}.`],
        elements: [say('Unable', ['unable', 'not able', 'negative'], 'The pilot has the final say on land and hold short.', { ref: REF.lahso }), me()], refs: [REF.lahso],
      })
    }
    case 'altitude': {
      const high = r.chance(0.25), up = r.chance(0.5), a = high ? r.int(9, 13) * 1000 : lowAlt(r), verb = up ? 'climb and maintain' : 'descend and maintain'
      const station = high ? `${CENTER[city]} Center` : `${city} Approach`
      return make({ role: high ? 'center' : 'approach', station, text: `{cs}, ${verb} ${alt(a)}.` }, {
        situation: 'You are level and the controller has a new altitude for you.', hint: 'Which way, how high, who you are.',
        ideal: `${cap(verb)} ${alt(a)}, {cs}.`, alternates: [`{cs}, ${up ? 'climbing' : 'descending'} ${alt(a)}.`],
        elements: [say(up ? 'Climb' : 'Descend', up ? CLIMB : DESCEND, 'Direction and number together catch most errors.', { weight: 'standard', ref: REF.readback }), altEl(a), me()], refs: [REF.readback, REF.altitudes],
      })
    }
    case 'heading': {
      const h = heading(r), a = lowAlt(r), up = r.chance(0.5), side = r.pick(['left', 'right']), verb = up ? 'climb and maintain' : 'descend and maintain'
      return make({ role: 'departure', station: `${city} Departure`, text: `{cs}, turn ${side} heading ${pad3(h)}, ${verb} ${alt(a)}.` }, {
        situation: 'You are in radar contact and being vectored.', hint: 'Heading first, then altitude, in the order given.',
        ideal: `${cap(side)} heading ${pad3(h)}, ${verb} ${alt(a)}, {cs}.`, alternates: [`{cs}, turning ${side} heading ${pad3(h)}, ${up ? 'climbing' : 'descending'} ${alt(a)}.`],
        elements: [say(`Turn ${side}`, [`turn ${side}`, `turning ${side}`, side], 'The turn direction is part of the vector.', { weight: 'standard' }), { kind: 'heading', value: h, label: `Heading ${pad3(h)}`, weight: crit, why: 'Vectors are read back.', ref: REF.readback },
          say(up ? 'Climb' : 'Descend', up ? CLIMB : DESCEND, 'Direction and number together catch most errors.', { weight: 'standard' }), altEl(a), me()], refs: [REF.readback],
      })
    }
    case 'frequency': {
      const type = r.pick(['Approach', 'Departure', 'Center', 'Tower', 'Ground'] as const)
      const f = type === 'Ground' ? groundFreq(r) : type === 'Tower' ? frequency(r, 118, 120.95) : frequency(r)
      const [role, station] = type === 'Ground' ? ['tower', `${city} Tower`] as const : type === 'Tower' ? ['approach', `${city} Approach`] as const : type === 'Departure' ? ['tower', `${city} Tower`] as const : ['center', `${CENTER[city]} Center`] as const
      // a center hands you to its approach control or to the next center; approach hands you to its own
      const to = type === 'Center' ? `${NEXT_CENTER[CENTER[city]]} Center` : `${city} ${type}`
      return make({ role, station, text: `{cs}, contact ${to} ${f}.` }, {
        situation: type === 'Ground' ? 'You have landed and turned off the runway.' : 'You are being handed off.', hint: 'Who and what frequency.',
        ideal: `${to} ${f}, {cs}.`, alternates: [`${f} for ${to}, {cs}.`],
        elements: [{ kind: 'frequency', value: f, label: f, weight: crit, why: 'A wrong digit leaves you talking to nobody.', ref: REF.contact }, { kind: 'facility', value: to, label: to, weight: 'nice' }, me()], refs: [REF.contact],
      })
    }
    case 'squawk': {
      const c = squawk(r), ident = r.chance(0.35)
      return make({ role: 'approach', station: `${city} Approach`, text: `{CS}, ${city} Approach, squawk ${c}${ident ? ' and ident' : ''}.` }, {
        situation: 'You have just checked in and asked for flight following.', hint: 'Four digits, then your callsign.',
        ideal: `Squawk ${c}${ident ? ' and ident' : ''}, {CS}.`, alternates: [`{CS}, squawking ${c}${ident ? ' with ident' : ''}.`],
        elements: [{ kind: 'squawk', value: c, label: `Squawk ${c}`, weight: crit, why: 'The code ties your target to your name.', ref: REF.squawk }, ...(ident ? [say('Ident', ['ident', 'identing', 'and ident'], 'It confirms you caught the second request.', { weight: 'standard' })] : []), me()], refs: [REF.squawk],
      })
    }
    case 'altimeter': {
      const q = altimeter(r), a = lowAlt(r), withAlt = r.chance(0.6), up = r.chance(0.4), verb = up ? 'climb and maintain' : 'descend and maintain'
      return make({ role: 'approach', station: `${city} Approach`, text: `{cs}, ${withAlt ? `${verb} ${alt(a)}, ` : ''}${city} altimeter ${q}.` }, {
        situation: 'You are talking to approach.', hint: withAlt ? 'Altitude, then altimeter.' : 'Four digits.',
        ideal: `${withAlt ? `${cap(verb)} ${alt(a)}, altimeter` : 'Altimeter'} ${q}, {cs}.`, alternates: [`{cs}, ${withAlt ? `${up ? 'climbing' : 'descending'} ${alt(a)}, ` : ''}altimeter ${q}.`],
        elements: [...(withAlt ? [altEl(a)] : []), { kind: 'altimeter', value: q, label: `Altimeter ${q}`, weight: crit, why: 'One inch is about a thousand feet.' }, me()], refs: [REF.readback],
      })
    }
    case 'ifr-clearance': {
      const limit = r.pick(CITIES.filter(c => c !== city)), fix = r.pick(VORS.filter(v => v !== limit && v !== city)), a = r.int(2, 5) * 1000, x = r.int(6, 15) * 1000, f = frequency(r, 118.1, 128.7), c = squawk(r)
      return make({ role: 'clearance', station: `${city} Clearance`, text: `{CS}, cleared to ${limit} airport via radar vectors ${fix}, direct. Climb and maintain ${alt(a)}, expect ${alt(x)} 10 minutes after departure. Departure frequency ${f}, squawk ${c}.` }, {
        situation: 'You called for your IFR clearance and have a pencil ready.', hint: 'Limit, route, altitude, frequency, transponder.',
        ideal: `Cleared to ${limit} airport via radar vectors ${fix}, direct. Climb and maintain ${alt(a)}, expect ${alt(x)} 10 minutes after departure. Departure frequency ${f}, squawk ${c}, {CS}.`,
        alternates: [`{CS}, cleared to ${limit}, radar vectors ${fix}, direct, maintain ${alt(a)}, expect ${alt(x)} 10 minutes after, departure ${f}, squawk ${c}.`],
        elements: [say(`Cleared to ${limit}`, [`cleared to ${limit.toLowerCase()}`, `cleared ${limit.toLowerCase()}`, `cleared to the ${limit.toLowerCase()} airport`], 'The clearance limit is where the clearance ends.', { weight: 'standard', ref: REF.clearance }),
          say('Radar vectors', ['radar vectors', 'vectors', `vectors to ${fix.toLowerCase()}`], 'The first piece of the route.', { weight: 'standard' }),
          altEl(a, `Maintain ${alt(a)}`), altEl(x, `Expect ${alt(x)}`, { weight: 'standard', why: 'It matters if the radio quits.' }),
          { kind: 'frequency', value: f, label: `Departure ${f}`, weight: crit, why: 'You need it a minute after takeoff.' }, { kind: 'squawk', value: c, label: `Squawk ${c}`, weight: crit, why: 'The code ties your target to your flight plan.', ref: REF.squawk }, me()],
        refs: [REF.clearance, REF.readback],
      })
    }
    case 'approach': {
      const type = r.pick(['ILS', 'RNAV', 'localizer'] as const), side = r.pick(['left', 'right'])
      const h = ((n * 10 + (side === 'left' ? 30 : -30) + 359) % 360) + 1, a = r.int(2, 4) * 1000 + r.pick([0, 0, 500]), d = r.int(3, 8)
      const any = { ILS: ['ils', 'ils approach', 'cleared ils approach'], RNAV: ['rnav', 'rnav approach', 'gps approach'], localizer: ['localizer', 'localizer approach', 'cleared localizer approach'] }[type]
      return make({ role: 'approach', station: `${city} Approach`, text: `{cs}, ${d} miles from the final approach fix, turn ${side} heading ${pad3(h)}, maintain ${alt(a)} until established on the ${type === 'RNAV' ? 'final approach course' : 'localizer'}, cleared ${type} runway ${runway} approach.` }, {
        situation: 'You are on a vector to final.', hint: 'Position is for you. Read back turn, altitude, clearance.',
        ideal: `${cap(side)} heading ${pad3(h)}, maintain ${alt(a)} until established, cleared ${type} runway ${runway} approach, {cs}.`,
        alternates: [`{cs}, heading ${pad3(h)}, ${alt(a)} until established, cleared ${type} runway ${runway}.`],
        elements: [{ kind: 'heading', value: h, label: `Heading ${pad3(h)}`, weight: crit, why: 'It is your intercept.', ref: REF.readback }, altEl(a, `${alt(a)} until established`, { ref: REF.approach }),
          say('Until established', ['until established', 'till established', 'established'], 'You hold the altitude until on a published part of the approach.', { weight: 'standard', ref: REF.approach }),
          say('Cleared', ['cleared', 'clear for', 'cleared for'], 'Without it you only have a vector.', { ref: REF.approach }), say(`${type} approach`, any, 'Confirms which approach.', { ref: REF.approach }), rwy(runway), me()],
        refs: [REF.approach, REF.readback],
      })
    }
    case 'holding': {
      const [dir, mid] = r.pick([['north', 360], ['northeast', 45], ['east', 90], ['southeast', 135], ['south', 180], ['southwest', 225], ['west', 270], ['northwest', 315]] as const)
      const radial = ((mid + r.int(-20, 20) + 359) % 360) + 1, fix = r.pick(VORS), left = r.chance(0.4), a = r.int(4, 11) * 1000
      const mins = r.int(0, 23) * 60 + r.int(0, 11) * 5, z = String(Math.floor(mins / 60)).padStart(2, '0') + String(mins % 60).padStart(2, '0')
      const tail = `on the ${pad3(radial)} radial${left ? ', left turns' : ''}`
      return make({ role: 'center', station: `${CENTER[city]} Center`, text: `{cs}, cleared to the ${fix} VOR, hold ${dir} ${tail}. Maintain ${alt(a)}, expect further clearance ${z} Zulu.` }, {
        situation: 'You are en route and arrivals are backed up. Copy the hold.', hint: 'Fix, direction, radial, turns if stated, altitude, time.',
        ideal: `Cleared to the ${fix} VOR, hold ${dir} ${tail}, maintain ${alt(a)}, expect further clearance ${z} Zulu, {cs}.`,
        alternates: [`{cs}, hold ${dir} of ${fix} ${tail}, ${alt(a)}, expect further clearance ${z} Zulu.`],
        elements: [say(`Hold ${dir}`, [`hold ${dir}`, `holding ${dir}`, `hold to the ${dir}`], 'The side of the fix you hold on.', { ref: REF.holding }), say(fix, [fix.toLowerCase()], 'The holding fix.', { weight: 'standard' }),
          { kind: 'number', value: radial, label: `${pad3(radial)} radial`, weight: crit, why: 'It sets your inbound course.', ref: REF.holding }, ...(left ? [say('Left turns', ['left turns', 'left turn', 'left hand turns'], 'Left turns are always stated.', { ref: REF.holding })] : []),
          altEl(a), { kind: 'time', value: z, label: `Expect further clearance ${z}`, weight: crit, why: 'It matters if the radio fails in the hold.', ref: REF.holding }, me()],
        refs: [REF.holding],
      })
    }
    case 'crossing': {
      const fix = r.pick(VORS), a = r.int(4, 14) * 1000, how = r.pick(['at', 'at or above', 'at or below'] as const), miles = r.chance(0.4) ? r.int(1, 6) * 5 : 0, dir = r.pick(['north', 'south', 'east', 'west'])
      const where = miles ? `${miles} miles ${dir} of ${fix}` : fix
      return make({ role: 'center', station: `${CENTER[city]} Center`, text: `{cs}, cross ${where} ${how} ${alt(a)}.` }, {
        situation: 'You are en route and the controller needs you at an altitude by a point.', hint: 'Where, what altitude, and whether it is a floor or a ceiling.',
        ideal: `Cross ${where} ${how} ${alt(a)}, {cs}.`, alternates: [`{cs}, crossing ${where} ${how} ${alt(a)}.`],
        elements: [say('Cross', ['cross', 'crossing', 'will cross'], 'It is a restriction, not just an altitude.', { weight: 'standard', ref: REF.crossing }), say(fix, [fix.toLowerCase()], 'Where it applies.', { weight: 'standard' }),
          ...(miles ? [{ kind: 'number', value: miles, label: `${miles} miles ${dir}`, weight: crit, why: 'The restriction applies before the fix.', ref: REF.crossing } as Element, say(cap(dir), [dir], 'Which side of the fix.', { weight: 'standard' })] : []),
          ...(how === 'at' ? [] : [say(cap(how), [how, how.replace('at ', '')], 'Above and below are opposite restrictions.', { ref: REF.crossing })]), altEl(a), me()],
        refs: [REF.crossing, REF.readback],
      })
    }
    case 'position-report': {
      const [field, runs] = r.pick(FIELDS), rw = String(r.pick(runs)), leg = r.pick(['downwind', 'base', 'final', 'inbound'] as const), hand = r.pick(['left', 'left', 'right'])
      const d = r.int(3, 10), dir = r.pick(['north', 'south', 'east', 'west'])
      const pos = leg === 'inbound' ? `${d} miles ${dir}, inbound, landing runway ${rw}` : leg === 'final' ? `final runway ${rw}, full stop` : `${hand} ${leg} runway ${rw}, full stop`
      const where = leg === 'inbound' ? `${d} miles ${dir} of ${field}, inbound for runway ${rw}` : leg === 'final' ? `turning final for runway ${rw}, to a full stop` : `turning ${hand} ${leg} for runway ${rw}, to a full stop`
      const el: Element[] = [{ kind: 'facility', value: `${field} Traffic`, label: `${field} traffic`, weight: crit, why: 'Several fields can share one frequency.', ref: REF.ctaf }, { ...me(), why: 'Others need to know who is calling.', ref: REF.ctaf }, rwy(rw, undefined, { why: 'Others need to know which runway you mean.', ref: REF.ctaf })]
      if (leg === 'inbound') el.push({ kind: 'number', value: d, label: `${d} miles`, weight: 'standard', why: 'How far out you are.' }, say(cap(dir), [dir, `to the ${dir}`, `${dir} of`], 'Which way to look.', { weight: 'standard' }))
      else el.push(say(leg === 'final' ? 'Final' : `${cap(hand)} ${leg}`, leg === 'final' ? ['final', 'on final', 'turning final'] : [`${hand} ${leg}`, `${hand} hand ${leg}`, `turning ${hand} ${leg}`], 'Where to look for you.', { ref: REF.ctaf }), say('Full stop', ['full stop', 'landing', 'to land'], 'Others can plan around it.', { weight: 'nice' }))
      return make({ role: 'traffic', station: 'Piper 41R', text: `${field} traffic, Piper 41R, clear of runway ${rw}, ${field}.` }, {
        to: `${field} Traffic`, situation: `You are ${where}. There is no tower.`, hint: 'Who you are calling, who you are, where, what next, then the field again.',
        ideal: `${field} traffic, {CS}, ${pos}, ${field}.`, elements: el,
        forbidden: [{ any: ['any traffic in the area please advise', 'traffic in the area please advise', 'any traffic please advise'], why: 'The AIM asks pilots not to use it. Listen, then say where you are.', ref: REF.ctaf }], refs: [REF.ctaf],
      })
    }
  }
}
