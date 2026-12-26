import { describe, expect, it } from 'vitest'
import { DRILL_KINDS, fillCallsign, grade, gradeBest, makeDrill, toSpoken } from './index.ts'
import type { Element, TalkStep } from './types.ts'

const plane = (callsign: string, short?: string) => ({ aircraft: { callsign, short, type: 'x', icon: 'single' as const, customisable: false } })
const SKY = plane('Skyhawk 738VT', 'Skyhawk 8VT')
const AIR = plane('Citrus 482')
const C = 'critical' as const
const cs: Element = { kind: 'callsign', label: 'callsign', weight: C }
const rw = (value: string): Element => ({ kind: 'runway', value, label: `rwy ${value}`, weight: C })
const alt = (value: number): Element => ({ kind: 'altitude', value, label: `alt ${value}`, weight: C })
const hdg = (value: number): Element => ({ kind: 'heading', value, label: `hdg ${value}`, weight: C })
const freq = (value: string): Element => ({ kind: 'frequency', value, label: value, weight: C })
const sq = (value: string): Element => ({ kind: 'squawk', value, label: value, weight: C })
const ph = (...any: string[]): Element => ({ kind: 'phrase', any, label: any[0], weight: C })
const fac = (value: string): Element => ({ kind: 'facility', value, label: value, weight: C })
const twy = (value: string): Element => ({ kind: 'taxiway', value, label: value, weight: C })
const num = (value: number): Element => ({ kind: 'number', value, label: String(value), weight: C })
const step = (ideal: string, elements: Element[], more: Partial<TalkStep> = {}): TalkStep =>
  ({ type: 'talk', id: 's1', to: 'x', situation: 'x', hint: 'x', refs: [], ideal, elements, allowShortCallsign: true, ...more })
const HOLD = ph('hold short', 'holding short')

const S = {
  ready: step('Naples Tower, {CS}, holding short runway 23, ready for departure', [fac('Naples Tower'), cs, rw('23'), ph('ready for departure', 'ready for takeoff', 'ready to go')]),
  hold: step('Hold short of runway 23, {cs}', [HOLD, rw('23'), cs]),
  cross: step('Cross runway 23, {cs}', [ph('cross', 'crossing'), rw('23'), cs]),
  taxi: step('Runway 5, taxi via A, B3, hold short of runway 23, {CS}', [rw('5'), twy('A'), twy('B3'), HOLD, rw('23'), cs]),
  land: step('Runway 23, cleared to land, {cs}', [rw('23'), ph('cleared to land'), cs]),
  land5L: step('Runway 5L, cleared to land, {cs}', [rw('5L'), ph('cleared to land'), cs]),
  option: step('Runway 23, cleared for the option, {cs}', [rw('23'), ph('cleared for the option', 'cleared option'), cs]),
  takeoff: step('Runway 24, cleared for takeoff, {cs}', [rw('24'), ph('cleared for takeoff'), cs]),
  luaw: step('Runway 23, line up and wait, {cs}', [rw('23'), ph('line up and wait'), cs]),
  climb: step('Climb and maintain 3,000, {cs}', [ph('climb', 'climbing', 'climb and maintain'), alt(3000), cs]),
  climb12: step('Climb and maintain 12,500, {cs}', [ph('climb', 'climbing'), alt(12500), cs]),
  fl230: step('Climb and maintain FL230, {CS}', [ph('climb', 'climbing'), alt(23000), cs], { allowShortCallsign: false }),
  mda: step('Descending to 3,960, {cs}', [alt(3960), cs]),
  vector: step('Left heading 270, descend and maintain 2,000, {cs}', [ph('left'), hdg(270), alt(2000), cs]),
  h050: step('Fly heading 050, {cs}', [hdg(50), cs]),
  freq: step('124.75, {cs}', [freq('124.75'), cs]),
  gnd: step('Ground 121.9, {cs}', [freq('121.9'), cs]),
  f3: step('Miami Center 135.275, {cs}', [freq('135.275'), cs]),
  squawk: step('Squawk 4271, {CS}', [sq('4271'), cs], { allowShortCallsign: false }),
  altim: step('Altimeter 30.02, {cs}', [{ kind: 'altimeter', value: '30.02', label: 'a', weight: C }, cs]),
  inbound: step('Naples Tower, {CS}, 8 miles north, 2,500, information B, full stop', [fac('Naples Tower'), cs, num(8), alt(2500), { kind: 'atis', value: 'B', label: 'B', weight: C }], { allowShortCallsign: false }),
  unable: step('Unable, {cs}', [ph('unable'), cs]),
  unableDirect: step('Unable direct, request heading 270, {cs}', [ph('unable'), ph('request', 'requesting'), hdg(270), cs]),
  sight: step('Traffic in sight, {cs}', [ph('traffic in sight', 'in sight'), cs]),
  mayday: step('Mayday, Mayday, Mayday, Miami Center, {CS}, engine failure, 3 souls, 2 hours fuel', [ph('mayday mayday mayday', 'mayday'), cs, num(3), num(2)]),
  craft: step('Cleared to Tampa, maintain 3,000, expect 7,000 10 minutes after departure, departure 124.75, squawk 4271, {CS}', [ph('cleared to tampa', 'cleared tampa'), alt(3000), alt(7000), freq('124.75'), sq('4271'), cs]),
  speed: step('Maintain 170 knots, {cs}', [{ kind: 'speed', value: 170, label: '170', weight: C }, cs]),
  v3: step('Hold east on V3, 5 mile legs, maintain 6,000, {cs}', [ph('hold east'), ph('victor three', 'v3'), num(5), alt(6000), cs]),
} satisfies Record<string, TalkStep>
type K = keyof typeof S

/** Correct calls, clean or mangled by a recogniser. Every one must pass with nothing wrong. */
const GOOD: [K, string][] = [
  ['ready', 'Naples Tower skyhawk 7 3 8 Victor tango holding short runway to three ready for departure'],
  ['ready', 'Naples Tower Skyhawk 738VT holding short runway 23 ready for departure'],
  ['ready', 'naples tower skyhawk seven three eight victor tango holding short of runway two three ready for takeoff'],
  ['ready', 'maples tower sky hawk 738 Victor Tango whole short runway 2 3 ready to go'],
  ['ready', 'Naples tower Cessna 738 VT holding short run way 23 ready for departure'],
  ['ready', 'Naples Tower November 738 Victor Tango holding short 23 ready for departure'],
  ['ready', 'uh Naples Tower um skyhawk 738 victor tango short of runway 23 uh ready for departure'],
  ['ready', 'Naples Tower skyhawk 738 victor tango holding short runway 23 ready 4 departure'],
  ['ready', 'Naples Tower skyhawk 738VT runway 234 departure ready for departure'],
  ['hold', 'hold short of runway 23 skyhawk 8 victor tango'],
  ['hold', 'holding short runway two three skyhawk eight victor tango'],
  ['hold', 'old short runway 23 skyhawk 8VT'],
  ['hold', 'whole short of runway to three skyhawk ate victor tango'],
  ['hold', 'skyhawk 738VT will hold short of runway 2 3'],
  ['hold', 'roger hold short of runway twenty three skyhawk 8 victor tango'],
  ['hold', 'negative we will hold short runway 23 8VT'],
  ['hold', 'hold short two three eight victor tango'],
  ['hold', 'hold sure runway 23 sky hawk 8 VT'],
  ['hold', 'hold short of runway too tree skyhawk 8 victor tango'],
  ['hold', 'hold short runway 32 correction 23 skyhawk 8VT'],
  ['hold', 'we will not cross runway 23 hold short runway 23 skyhawk 8VT'],
  ['cross', 'cross runway 23 skyhawk 8 victor tango'],
  ['cross', 'crossing runway two three skyhawk 8VT'],
  ['cross', 'cleared to cross runway 23 skyhawk 738VT'],
  ['taxi', 'runway 5 taxi via alpha bravo 3 hold short of runway 23 skyhawk 738 victor tango'],
  ['taxi', 'runway five via alfa bravo three holding short runway two three skyhawk 738VT'],
  ['taxi', 'taxi runway 5 via A B3 hold short 23 skyhawk 738VT'],
  ['taxi', 'skyhawk 738VT runway 5 via alpha b3 hold short runway to three'],
  ['taxi', 'taxi to runway 5 via alpha bravo tree whole short runway 23 skyhawk 738VT'],
  ['land', 'cleared to land runway 23 skyhawk 8VT'],
  ['land', 'clear to land 23 skyhawk 8 victor tango'],
  ['land', 'runway 23 cleared 2 land skyhawk 8VT'],
  ['land', 'runway two three clear the land skyhawk eight victor tango'],
  ['land', 'number two cleared to land runway 23 traffic in sight skyhawk 8VT'],
  ['land', 'runway 23 cleared to land 738VT'],
  ['land', 'cleared to land 2 3 8 victor tango'],
  ['land', 'runway 23 cleared to land skyhawk 8 victory tango'],
  ['land', 'cleared to land runway 23rd skyhawk 8VT'],
  ['land', 'unable land and hold short cleared to land runway 23 skyhawk 8VT'],
  ['land5L', 'runway 5 left cleared to land skyhawk 8VT'],
  ['land5L', 'cleared to land runway five left skyhawk 8 victor tango'],
  ['land5L', 'cleared to land 5L skyhawk 8VT'],
  ['land5L', 'runway 5l cleared to land skyhawk 8VT'],
  ['land5L', 'runway fife left clear to land skyhawk ate victor tango'],
  ['land5L', 'cleared to land runway 05 left skyhawk 8VT'],
  ['option', 'cleared for the option runway 23 skyhawk 8VT'],
  ['option', 'runway 23 cleared option skyhawk 8VT'],
  ['takeoff', 'runway 24 cleared for takeoff skyhawk 8VT'],
  ['takeoff', 'cleared for take off runway two four skyhawk 8VT'],
  ['takeoff', 'runway to for cleared for takeoff skyhawk 8VT'],
  ['takeoff', 'cleared for takeoff two four skyhawk eight victor tango'],
  ['luaw', 'line up and wait runway 23 skyhawk 8VT'],
  ['luaw', 'lineup and weight runway 2 3 skyhawk 8 victor tango'],
  ['luaw', 'runway 23 line up in wait skyhawk 8VT'],
  ['climb', 'climb and maintain three thousand skyhawk 8VT'],
  ['climb', 'climb maintain 3000 skyhawk 8 victor tango'],
  ['climb', 'climbing to three thousand skyhawk 8VT'],
  ['climb', 'climb to 3,000 skyhawk 8VT'],
  ['climb', 'climb 2 3000 skyhawk 8VT'],
  ['climb', 'leaving 2000 climbing 3000 skyhawk 8VT'],
  ['climb', 'two thousand climbing three thousand skyhawk 8VT'],
  ['climb', 'climate maintain tree thousand skyhawk 8VT'],
  ['climb', 'up to 3000 climbing skyhawk 8VT'],
  ['climb', 'climb and maintain three thousand 738 victor tango'],
  ['climb12', 'climb and maintain one two thousand five hundred skyhawk 8VT'],
  ['climb12', 'climb and maintain 12,500 skyhawk 8VT'],
  ['climb12', 'climb maintain twelve thousand five hundred skyhawk 8VT'],
  ['climb12', 'climb and maintain 12 500 skyhawk 8VT'],
  ['climb12', 'climb and maintain 1 2 thousand 5 hundred skyhawk 8VT'],
  ['climb12', 'climb and maintain 12005 hundred skyhawk 8VT'],
  ['climb12', 'climbing to one two thousand five hundred skyhawk 8VT'],
  ['fl230', 'climb and maintain flight level two three zero skyhawk 738VT'],
  ['fl230', 'climb maintain flight level 230 skyhawk 738VT'],
  ['fl230', 'climb and maintain FL230 skyhawk 738VT'],
  ['fl230', 'climb flight level to three zero skyhawk 738VT'],
  ['fl230', 'climbing flight level to 230 skyhawk 738VT'],
  ['mda', 'descending to three thousand nine hundred sixty skyhawk 8VT'],
  ['mda', 'descending three thousand nine hundred six zero skyhawk 8VT'],
  ['mda', 'descending three niner six zero skyhawk 8VT'],
  ['mda', 'descend 3,960 skyhawk 8VT'],
  ['mda', 'descend 3960 skyhawk 8VT'],
  ['mda', 'down to 3 9 6 0 skyhawk 8VT'],
  ['mda', 'descend 3 thousand 960 skyhawk 8VT'],
  ['mda', 'three thousand nine hundred and sixty feet skyhawk 8VT'],
  ['vector', 'left heading 270 descend and maintain 2000 skyhawk 8VT'],
  ['vector', 'turn left heading to seven zero descend maintain two thousand skyhawk 8VT'],
  ['vector', 'left to 270 down to 2000 descending skyhawk 8VT'],
  ['vector', 'left heading two seven zero descending two thousand skyhawk eight victor tango'],
  ['vector', 'left 270 decent and maintain 2,000 skyhawk 8VT'],
  ['vector', 'left heating 2 70 descend to to thousand skyhawk 8VT'],
  ['vector', 'left heading two seven zero two thousand skyhawk 8VT'],
  ['h050', 'fly heading zero five zero skyhawk 8VT'],
  ['h050', 'heading oh five oh skyhawk 8VT'],
  ['h050', 'heading 50 skyhawk 8VT'],
  ['h050', 'heading 050 skyhawk 8VT'],
  ['freq', '124.75 skyhawk 8VT'],
  ['freq', 'one two four point seven five skyhawk 8VT'],
  ['freq', '124 point 75 skyhawk 8VT'],
  ['freq', 'one twenty four seventy five skyhawk 8VT'],
  ['freq', '124 75 skyhawk 8VT'],
  ['freq', '12475 skyhawk 8VT'],
  ['freq', 'over to approach on 1 to 4 point 7 5 skyhawk 8VT'],
  ['freq', 'one two four decimal seven five skyhawk 8VT'],
  ['freq', 'one two four point seven five seven three eight victor tango'],
  ['freq', '124.75 for skyhawk 8VT'],
  ['freq', 'one two for point seven five skyhawk 8VT'],
  ['freq', 'twenty four seventy five skyhawk 8VT'],
  ['gnd', 'ground 121.9 skyhawk 8VT'],
  ['gnd', 'ground point niner skyhawk 8VT'],
  ['gnd', 'one two one point nine skyhawk 8VT'],
  ['gnd', '121.90 skyhawk 8VT'],
  ['gnd', 'one two one point 9er skyhawk 8VT'],
  ['f3', '135.275 skyhawk 8VT'],
  ['f3', 'one three five point two seven skyhawk 8VT'],
  ['f3', '135.27 skyhawk 8VT'],
  ['squawk', 'squawk 4271 skyhawk 738VT'],
  ['squawk', 'squad 4271 skyhawk 738VT'],
  ['squawk', 'squawk four two seven one seven three eight victor tango'],
  ['squawk', 'squawking forty two seventy one skyhawk 738VT'],
  ['squawk', 'squawk 4,271 skyhawk 738VT'],
  ['squawk', 'squawk for 271 skyhawk 738VT'],
  ['squawk', 'squak 4 to 7 1 skyhawk 738VT'],
  ['squawk', '4271 skyhawk 738VT'],
  ['squawk', 'squawk 427 1 skyhawk 738VT'],
  ['squawk', 'squat fower too seven won cesna 738VT'],
  ['squawk', 'squawk 4271738 VT'],
  ['altim', 'altimeter 30.02 skyhawk 8VT'],
  ['altim', 'altimeter 3002 skyhawk 8VT'],
  ['altim', 'altimeter thirty oh two skyhawk 8VT'],
  ['altim', 'altimeter three zero zero two skyhawk 8VT'],
  ['altim', '30.02 skyhawk 8VT'],
  ['altim', 'all timer 3 0 0 2 skyhawk 8VT'],
  ['inbound', 'Naples Tower skyhawk 738VT 8 miles north 2500 information bravo full stop'],
  ['inbound', 'Naples Tower skyhawk 738VT eight miles north two thousand five hundred with bravo full stop'],
  ['inbound', 'Naples Tower Skyhawk 738VT eight miles to the north at 2,500 with information B landing'],
  ['inbound', 'Naples Tower Skyhawk 738VT ate miles north to thousand five hundred information be'],
  ['inbound', 'Naples Tower Skyhawk 738VT 8 mi north 2005 hundred we have bravo'],
  ['unable', 'unable skyhawk 8VT'],
  ['unable', 'not able skyhawk 8VT'],
  ['unable', "skyhawk 8VT unable that's too short"],
  ['unableDirect', 'unable direct, request heading 270, skyhawk 8VT'],
  ['unableDirect', 'unable direct request heading 270 skyhawk 8VT'],
  ['unableDirect', 'unable direct requesting heading two seven zero skyhawk 8VT'],
  ['unableDirect', 'skyhawk 8VT unable request heading 270'],
  ['sight', 'traffic in sight skyhawk 8VT'],
  ['sight', 'we have the traffic insight skyhawk 8VT'],
  ['sight', 'traffic is in sight skyhawk 8VT'],
  ['mayday', 'may day may day may day Miami Center skyhawk 738VT engine failure three souls on board two hours fuel'],
  ['mayday', 'mayday mayday mayday skyhawk 738VT engine failure 3 people on board 2 hours of fuel'],
  ['mayday', 'mayday mayday mayday skyhawk 738VT 2 hours fuel remaining souls on board 3'],
  ['craft', 'cleared to Tampa maintain 3000 expect 7000 10 minutes after departure departure 124.75 squawk 4271 skyhawk 738VT'],
  ['craft', 'cleared to tampa climb and maintain three thousand expect seven thousand one zero minutes after departure departure frequency one two four point seven five squawk four two seven one skyhawk 738VT'],
  ['speed', 'maintain 170 knots skyhawk 8VT'],
  ['speed', 'one seven zero knots skyhawk 8VT'],
  ['speed', 'speed 170 skyhawk 8VT'],
  ['v3', 'hold east on V3, 5 mile legs, maintain 6,000, skyhawk 8VT'],
  ['v3', 'hold east on victor three five mile legs maintain six thousand skyhawk 8VT'],
  ['v3', 'hold east on victor 3 5 mile legs maintain 6000 skyhawk 8VT'],
  ['v3', 'hold east on victor 35 mile legs maintain 6000 skyhawk 8VT'],
]

/** Calls with a real error. None may pass. The third item, when given, must be reported wrong (not just missing). */
const BAD: [K, string, string?][] = [
  ['ready', 'Naples Tower skyhawk 738VT holding short runway 32 ready for departure', 'rwy 23'],
  ['ready', 'Naples Ground skyhawk 738VT holding short runway 23 ready for departure', 'Naples Tower'],
  ['ready', 'Miami Tower skyhawk 738VT holding short runway 23 ready for departure', 'Naples Tower'],
  ['ready', 'Naples Tower holding short runway 23 ready for departure'],
  ['ready', 'Naples Tower skyhawk 783VT holding short runway 23 ready for departure', 'callsign'],
  ['hold', 'hold short runway 32 skyhawk 8VT', 'rwy 23'],
  ['hold', 'hold short of runway 2 skyhawk 8VT', 'rwy 23'],
  ['hold', 'hold short runway 22 skyhawk 8VT', 'rwy 23'],
  ['hold', 'cross runway 23 skyhawk 8VT', 'hold short'],
  ['hold', 'crossing 23 skyhawk 8VT', 'hold short'],
  ['hold', 'cleared to cross runway 23 skyhawk 8VT', 'hold short'],
  ['hold', 'unable to hold short runway 23 skyhawk 8VT'],
  ['hold', 'unable land and hold short runway 23 skyhawk 8VT'],
  ['hold', 'roger skyhawk 8VT'],
  ['hold', 'runway 23 skyhawk 8VT'],
  ['hold', 'hold short skyhawk 8VT'],
  ['hold', 'hold short of runway 23'],
  ['hold', 'hold short runway 23 cross runway 23 skyhawk 8VT', 'hold short'],
  ['hold', 'hold short runway 23 skyhawk 9VT', 'callsign'],
  ['hold', "can't hold short runway 23 skyhawk 8VT"],
  ['hold', 'hold short of runway 23 left skyhawk 8VT', 'rwy 23'],
  ['hold', 'hold short runway 235 skyhawk 8VT', 'rwy 23'],
  ['hold', 'hold short of runway 23 correction 32 skyhawk 8VT', 'rwy 23'],
  ['hold', 'hold short of runway 23 runway 32 skyhawk 8VT', 'rwy 23'],
  ['cross', 'hold short runway 23 skyhawk 8VT', 'cross'],
  ['cross', 'cross runway 24 skyhawk 8VT', 'rwy 23'],
  ['cross', 'unable to cross runway 23 skyhawk 8VT'],
  ['cross', 'do not cross runway 23 skyhawk 8VT'],
  ['taxi', 'runway 23 taxi via alpha bravo 3 hold short of runway 5 skyhawk 738VT', 'rwy 23'],
  ['taxi', 'runway 5 taxi via alpha bravo 3 skyhawk 738VT'],
  ['taxi', 'runway 5 taxi via alpha bravo 4 hold short runway 23 skyhawk 738VT', 'B3'],
  ['taxi', 'runway 5 taxi via charlie bravo 3 hold short runway 23 skyhawk 738VT', 'A'],
  ['taxi', 'runway 5 via alpha bravo 3 cross runway 23 skyhawk 738VT', 'hold short'],
  ['taxi', 'runway 5 taxi via alpha bravo 3 hold short of runway 32 skyhawk 738VT', 'rwy 23'],
  ['taxi', 'runway 5 via alpha bravo 3 hold short skyhawk 738VT'],
  ['land', 'cleared to land runway 5 skyhawk 8VT', 'rwy 23'],
  ['land', 'cleared for the option runway 23 skyhawk 8VT', 'cleared to land'],
  ['land', 'cleared for takeoff runway 23 skyhawk 8VT', 'cleared to land'],
  ['land', 'runway 23 skyhawk 8VT'],
  ['land', 'not cleared to land runway 23 skyhawk 8VT'],
  ['land', 'landing runway 23 skyhawk 8VT'],
  ['land', 'cleared to land runway 23 cherokee 41R', 'callsign'],
  ['land', 'cleared to land 32 skyhawk 8VT', 'rwy 23'],
  ['land', 'cleared for takeoff runway 23 landing traffic in sight skyhawk 8VT', 'cleared to land'],
  ['land5L', 'cleared to land runway 5 right skyhawk 8VT', 'rwy 5L'],
  ['land5L', 'cleared to land runway 5 skyhawk 8VT', 'rwy 5L'],
  ['land5L', 'runway 23 left cleared to land skyhawk 8VT', 'rwy 5L'],
  ['land5L', 'cleared to land 5R skyhawk 8VT', 'rwy 5L'],
  ['land5L', 'runway 5 cleared to land left base skyhawk 8VT', 'rwy 5L'],
  ['option', 'cleared to land runway 23 skyhawk 8VT', 'cleared for the option'],
  ['option', 'cleared for the option 32 skyhawk 8VT', 'rwy 23'],
  ['takeoff', 'line up and wait runway 24 skyhawk 8VT', 'cleared for takeoff'],
  ['takeoff', 'cleared for takeoff runway 23 skyhawk 8VT', 'rwy 24'],
  ['takeoff', 'ready for takeoff runway 24 skyhawk 8VT'],
  ['luaw', 'cleared for takeoff runway 23 skyhawk 8VT', 'line up and wait'],
  ['luaw', 'position and hold runway 23 skyhawk 8VT', 'line up and wait'],
  ['luaw', 'line up and wait runway 23 cleared for takeoff skyhawk 8VT', 'line up and wait'],
  ['climb', 'climb and maintain 4000 skyhawk 8VT', 'alt 3000'],
  ['climb', 'climb and maintain three thousand five hundred skyhawk 8VT', 'alt 3000'],
  ['climb', 'climb and maintain two three thousand skyhawk 8VT', 'alt 3000'],
  ['climb', 'climb and maintain 13000 skyhawk 8VT', 'alt 3000'],
  ['climb', 'descend and maintain 3000 skyhawk 8VT', 'climb'],
  ['climb', 'climb heading 300 skyhawk 8VT'],
  ['climb', 'climb and maintain 300 skyhawk 8VT', 'alt 3000'],
  ['climb', 'climb and maintain flight level 300 skyhawk 8VT', 'alt 3000'],
  ['climb', 'climb and maintain skyhawk 8VT'],
  ['climb', 'unable to climb 3000 skyhawk 8VT'],
  ['climb', 'climb and maintain 3000 no 4000 skyhawk 8VT', 'alt 3000'],
  ['climb', 'leaving 3000 climbing 4000 skyhawk 8VT', 'alt 3000'],
  ['climb', 'squawk 3000 climbing skyhawk 8VT'],
  ['climb', ''],
  ['climb', 'um uh'],
  ['climb12', 'climb and maintain 12000 skyhawk 8VT', 'alt 12500'],
  ['climb12', 'climb and maintain 2,500 skyhawk 8VT', 'alt 12500'],
  ['climb12', 'climb and maintain 11500 skyhawk 8VT', 'alt 12500'],
  ['climb12', 'climb and maintain one five thousand two hundred skyhawk 8VT', 'alt 12500'],
  ['fl230', 'climb and maintain flight level 320 skyhawk 738VT', 'alt 23000'],
  ['fl230', 'climb and maintain flight level 240 skyhawk 738VT', 'alt 23000'],
  ['fl230', 'climb heading 230 skyhawk 738VT'],
  ['fl230', 'climb and maintain 2300 skyhawk 738VT', 'alt 23000'],
  ['mda', 'descend three thousand nine hundred skyhawk 8VT', 'alt 3960'],
  ['mda', 'descend 3860 skyhawk 8VT', 'alt 3960'],
  ['mda', 'descend three thousand eight hundred sixty skyhawk 8VT', 'alt 3960'],
  ['mda', 'descend four niner six zero skyhawk 8VT', 'alt 3960'],
  ['mda', 'descend 3690 skyhawk 8VT', 'alt 3960'],
  ['vector', 'left heading 200 descend and maintain 2700 skyhawk 8VT', 'hdg 270'],
  ['vector', 'left heading 207 descend and maintain 2000 skyhawk 8VT', 'hdg 270'],
  ['vector', 'right heading 270 descend and maintain 2000 skyhawk 8VT', 'left'],
  ['vector', 'left heading 270 descend and maintain 2000 skyhawk 9VT', 'callsign'],
  ['vector', 'left heading 270 descend and maintain 3000 skyhawk 8VT', 'alt 2000'],
  ['vector', 'left heading 270 skyhawk 8VT'],
  ['vector', 'left descend and maintain 2000 speed 270 skyhawk 8VT'],
  ['vector', 'left heading 2700 descend and maintain 2000 skyhawk 8VT', 'hdg 270'],
  ['h050', 'fly heading 150 skyhawk 8VT', 'hdg 50'],
  ['h050', 'heading 005 skyhawk 8VT', 'hdg 50'],
  ['h050', 'heading 500 skyhawk 8VT', 'hdg 50'],
  ['freq', '124.57 skyhawk 8VT', '124.75'],
  ['freq', '127.45 skyhawk 8VT', '124.75'],
  ['freq', '124.7 skyhawk 8VT', '124.75'],
  ['freq', '124.725 skyhawk 8VT', '124.75'],
  ['freq', '125.75 skyhawk 8VT', '124.75'],
  ['freq', 'switching skyhawk 8VT'],
  ['freq', 'one twenty four fifty seven skyhawk 8VT', '124.75'],
  ['freq', '12457 skyhawk 8VT', '124.75'],
  ['freq', 'squawk 1247 skyhawk 8VT'],
  ['freq', '124.75 or 124.25 skyhawk 8VT', '124.75'],
  ['gnd', 'ground point eight skyhawk 8VT', '121.9'],
  ['gnd', '121.7 skyhawk 8VT', '121.9'],
  ['gnd', '129.1 skyhawk 8VT', '121.9'],
  ['f3', '135.725 skyhawk 8VT', '135.275'],
  ['f3', '135.2 skyhawk 8VT', '135.275'],
  ['squawk', 'squawk 4217 skyhawk 738VT', '4271'],
  ['squawk', 'squawk 4721 skyhawk 738VT', '4271'],
  ['squawk', 'squawk 2471 skyhawk 738VT', '4271'],
  ['squawk', 'squawk 427 skyhawk 738VT', '4271'],
  ['squawk', 'squawk 42711 skyhawk 738VT', '4271'],
  ['squawk', 'squawk 4 3 7 1 skyhawk 738VT', '4271'],
  ['squawk', 'squawk 4271 skyhawk 8VT', 'callsign'],
  ['squawk', 'squawk 4271'],
  ['squawk', 'squawk 4271 skyhawk 738BT', 'callsign'],
  ['squawk', 'squawk 4271 skyhawk 9738VT', 'callsign'],
  ['altim', 'altimeter 30.20 skyhawk 8VT', 'a'],
  ['altim', 'altimeter 2902 skyhawk 8VT', 'a'],
  ['altim', 'altimeter 3012 skyhawk 8VT', 'a'],
  ['inbound', 'Naples Tower skyhawk 738VT 8 miles north 2500 information charlie full stop', 'B'],
  ['inbound', 'Naples Tower skyhawk 738VT 18 miles north 2500 information bravo', '8'],
  ['inbound', 'Naples Tower skyhawk 738VT 8 miles north 3500 information bravo', 'alt 2500'],
  ['inbound', 'Naples Tower skyhawk 738VT 8 miles north 2500'],
  ['unable', 'wilco skyhawk 8VT', 'unable'],
  ['unable', 'we are able skyhawk 8VT'],
  ['unable', 'affirmative skyhawk 8VT', 'unable'],
  ['unableDirect', 'unable heading 270 skyhawk 8VT'],
  ['sight', 'traffic not in sight skyhawk 8VT'],
  ['sight', 'negative contact skyhawk 8VT', 'traffic in sight'],
  ['sight', 'looking for traffic skyhawk 8VT', 'traffic in sight'],
  ['sight', 'no traffic in sight skyhawk 8VT'],
  ['sight', 'negative traffic in sight skyhawk 8VT'],
  ['mayday', 'mayday mayday mayday skyhawk 738VT engine failure 2 souls 3 hours fuel', '3'],
  ['mayday', 'pan pan pan pan pan pan skyhawk 738VT 3 souls 2 hours fuel'],
  ['craft', 'cleared to Tampa maintain 7000 expect 3000 10 minutes after departure departure 124.75 squawk 4271 skyhawk 738VT', 'alt 3000'],
  ['craft', 'cleared to Tampa maintain 3000 expect 7000 10 minutes after departure departure 124.75 squawk 4721 skyhawk 738VT', '4271'],
  ['craft', 'cleared to Tampa maintain 3000 expect 7000 departure 127.45 squawk 4271 skyhawk 738VT', '124.75'],
  ['speed', 'maintain heading 170 skyhawk 8VT'],
  ['speed', 'speed 180 skyhawk 8VT', '170'],
  ['speed', 'maintain 1700 skyhawk 8VT'],
  ['v3', 'hold east on victor five three mile legs maintain six thousand skyhawk 8VT'],
  ['v3', 'hold east on V3, 10 mile legs, maintain 6,000, skyhawk 8VT', '5'],
  ['v3', 'hold west on V3, 5 mile legs, maintain 6,000, skyhawk 8VT'],
]
const show = (r: ReturnType<typeof grade>) => `${r.score} ${r.elements.map(e => `${e.element.label}:${e.status}${e.heard ? `(${e.heard})` : ''}`).join(' ')}`

describe('correct calls pass', () => {
  it.each(GOOD)('%s: %s', (k, t) => { const g = grade(t, S[k], SKY); expect(g.pass && g.elements.every(e => e.status === 'hit'), show(g)).toBe(true) })
})
describe('wrong calls never pass', () => {
  it.each(BAD)('%s: %s', (k, t, label) => {
    const g = grade(t, S[k], SKY)
    expect(g.pass, show(g)).toBe(false)
    if (label) { const e = g.elements.find(x => x.element.label === label)!; expect(e.status, show(g)).toBe('wrong'); expect(e.heard).toBeTruthy() }
  })
})

describe('callsigns', () => {
  const s = step('Runway 23, cleared to land, {CS}', [rw('23'), ph('cleared to land'), cs], { allowShortCallsign: false })
  const ok: [string, string][] = [
    ['Citrus 482', 'citrus four eighty two'], ['Citrus 482', 'citrus 482'], ['Citrus 482', 'citrus four eight two'], ['Citrus 482', 'citris for 82'],
    ['Delta 1482', 'delta fourteen eighty two'], ['Delta 1482', 'delta 1482'], ['United 100', 'united one hundred'],
    ['Medevac 21K', 'medevac two one kilo'], ['Medevac 21K', 'med evac 21K'], ['N52136', 'november 52136'], ['N52136', 'november five two one three six'],
    ['Baron 814ND', 'baron 814ND'], ['Baron 814ND', 'baron 814 november delta'], ['Baron 814ND', 'baron eight one four november delta'], ['Baron 814ND', 'baron 814 nd'],
    ['Cirrus 52ND', 'cirrus 52nd'], ['Cirrus 21ST', 'cirrus 21st'], ['Cirrus 43RD', 'cirrus 43rd'], ['Cirrus 814TH', 'cirrus 814th'],
    ['Cirrus 43RD', 'cirrus 43 romeo delta'], ['Cirrus 814TH', 'cirrus 814 tango hotel'], ['Skyhawk 52PK', 'skyhawk 52 papa kilo'], ['Cessna 5TA', 'cessna 5 tango alpha'],
  ]
  it.each(ok)('%s from "%s"', (c, said) => { const g = grade(`runway 23 cleared to land ${said}`, s, plane(c)); expect(g.score, show(g)).toBe(100) })
  const no: [string, string][] = [
    ['Citrus 482', 'citrus 842'], ['Citrus 482', 'delta 482'], ['Citrus 482', '482'], ['Citrus 482', 'citrus 4825'], ['Delta 1482', 'delta 1428'],
    ['Baron 814ND', 'baron 814'], ['Baron 814ND', 'baron 814MD'], ['Cirrus 52ND', 'cirrus 52'], ['N52136', 'november 52163'], ['Medevac 21K', 'medevac 12 kilo'],
  ]
  it.each(no)('%s is not "%s"', (c, said) => { const g = grade(`runway 23 cleared to land ${said}`, s, plane(c)); expect(g.pass, show(g)).toBe(false) })
  it('short form of a registration ending ND', () => {
    const g = grade('runway 23 cleared to land baron 4ND', { ...s, allowShortCallsign: true }, plane('Baron 814ND')); expect(g.score, show(g)).toBe(100)
  })
})

describe('altitudes', () => {
  const make = (v: number) => step(`Descend and maintain ${v.toLocaleString('en-US')}, {cs}`, [alt(v), cs])
  const forms = (v: number) => {
    const w = v.toLocaleString('en-US')
    return [`descend and maintain ${v} skyhawk 8VT`, `descend and maintain ${w} skyhawk 8VT`, `down to ${w} skyhawk 8VT`, toSpoken(`Maintain ${w}, {cs}`, SKY.aircraft), toSpoken(`${w}, {cs}`, SKY.aircraft),
      ...(v > 1000 && v % 1000 ? [`maintain ${[...String(v)].join(' ')} skyhawk 8VT`] : [])]
  }
  const values = [800, 960, 1240, 1300, 1900, 2000, 2049, 2500, 3000, 3040, 3960, 4100, 5525, 9999, 10000, 11000, 12340, 13500, 17000]
  it('reads its own value in every form', () => { for (const v of values) for (const f of forms(v)) { const g = grade(f, make(v), SKY); expect(g.score, `${v}: "${f}" ${show(g)}`).toBe(100) } })
  it('100 ft or more off is wrong, never a hit', () => {
    for (const v of values) for (const d of [-1000, -500, -200, -100, 100, 200, 500, 1000, 10000]) {
      const x = v + d
      if (x < 100 || x >= 18000) continue
      for (const f of forms(x)) { const g = grade(f, make(v), SKY); expect(g.elements[0].status, `want ${v}, said "${f}" ${show(g)}`).toBe('wrong') }
    }
  })
  it('small errors are not hits either', () => {
    for (const [v, x] of [[3960, 3900], [3900, 3960], [1240, 1200], [1200, 1240], [2049, 2040], [2049, 2000]]) for (const f of forms(x)) expect(grade(f, make(v), SKY).elements[0].status, `want ${v}, said "${f}"`).toBe('wrong')
  })
})

describe('frequencies', () => {
  const f = (want: string, said: string) => grade(`${said} skyhawk 8VT`, step(`${want}, {cs}`, [freq(want), cs]), SKY).elements[0].status
  it.each([['124.675', '124.67'], ['124.67', '124.675'], ['133.075', 'one three three point zero seven'], ['133.07', '133.075'], ['132.805', '132.805'], ['132.805', 'one three two point eight zero five'], ['124.7', '124.70'], ['124.7', '124.700']])('%s = %s', (a, b) => expect(f(a, b)).toBe('hit'))
  it.each([['124.675', '124.670'], ['124.675', '124.625'], ['124.675', '124.678'], ['132.805', '132.80'], ['132.805', '132.8'], ['132.805', '132.815'], ['132.80', '132.805'], ['124.7', '124.725'], ['124.75', 'one two four point seven five five']])('%s is not %s', (a, b) => expect(f(a, b)).toBe('wrong'))
})

describe('weights', () => {
  const s = step('Runway 23, cleared to land, wind check, 170 knots, {cs}', [rw('23'), ph('cleared to land'), cs, { ...alt(2000), weight: 'nice' }, { kind: 'speed', value: 170, label: '170', weight: 'nice' }])
  it('a wrong number blocks a pass even when it is only nice to have', () => {
    expect(grade('runway 23 cleared to land 180 knots skyhawk 8VT', s, SKY)).toMatchObject({ pass: false })
    expect(grade('runway 23 cleared to land maintain 3000 skyhawk 8VT', s, SKY)).toMatchObject({ pass: false })
  })
  it('leaving it out does not', () => expect(grade('runway 23 cleared to land skyhawk 8VT', s, SKY)).toMatchObject({ pass: true }))
})

describe('recogniser alternatives', () => {
  it('uses a lower guess that fills a gap', () => expect(gradeBest(['hold short of runway skyhawk 8VT', 'hold short of runway 23 skyhawk 8VT'], S.hold, SKY).pass).toBe(true))
  it('will not wash out a wrong value', () => expect(gradeBest(['hold short runway 32 skyhawk 8VT', 'hold short runway 23 skyhawk 8VT'], S.hold, SKY).pass).toBe(false))
  it('will not wash out a reversed instruction', () => expect(gradeBest(['cross runway 23 skyhawk 8VT', 'hold short runway 23 skyhawk 8VT'], S.hold, SKY).pass).toBe(false))
  it('forgives five for niner', () => expect(gradeBest(['ground 121.5 skyhawk 8VT', 'ground 121.9 skyhawk 8VT'], S.gnd, SKY).pass).toBe(true))
  it('copes with nothing', () => expect(gradeBest([], S.hold, SKY).pass).toBe(false))
})

describe('notes and forbidden phrases', () => {
  const n = (t: string, k: K = 'climb', durationMs?: number) => grade(t, S[k], SKY, { durationMs }).notes.join(' ')
  it('missing callsign', () => expect(n('climb and maintain 3000')).toMatch(/No callsign/))
  it('"to" before an altitude', () => { expect(n('climb to 3000 skyhawk 8VT')).toMatch(/Drop the "to"/); expect(n('climb and maintain 3000 skyhawk 8VT')).toBe('') })
  it('bare roger', () => expect(n('roger skyhawk 8VT', 'hold')).toMatch(/not a readback/))
  it('grouped digits', () => expect(n('hold short of runway twenty three skyhawk 8VT', 'hold')).toMatch(/one digit at a time/))
  it('speed of speech', () => { const g = grade('climb and maintain 3000 skyhawk 8VT', S.climb, SKY, { durationMs: 1000 }); expect(g.wordsPerMinute).toBeGreaterThan(210); expect(g.notes.join()).toMatch(/Slow down/) })
  it('fillers', () => expect(grade('um uh climb and maintain 3000 um skyhawk 8VT', S.climb, SKY).fillers).toBe(3))
  it('a clean call earns no notes', () => expect(n('hold short of runway two three skyhawk eight victor tango', 'hold', 5000)).toBe(''))
  it('forbidden costs points', () => {
    const s = { ...S.land, forbidden: [{ any: ['any traffic in the area please advise'], why: 'x' }] }
    const g = grade('runway 23 cleared to land skyhawk 8VT any traffic in the area please advise', s, SKY)
    expect(g.forbidden).toHaveLength(1); expect(g.score).toBe(90)
    expect(grade('runway 23 cleared to land traffic in sight skyhawk 8VT', s, SKY).forbidden).toHaveLength(0)
  })
})

describe('drills', () => {
  const planes = [SKY, AIR, plane('November 52136'), plane('Medevac 21K'), plane('Baron 814ND', 'Baron 4ND')]
  it('are repeatable', () => expect(makeDrill('ifr-clearance', 7, SKY.aircraft)).toEqual(makeDrill('ifr-clearance', 7, SKY.aircraft)))
  it('grade 100 written, spoken and unpunctuated', () => {
    for (const { kind } of DRILL_KINDS) for (let seed = 0; seed < 60; seed++) for (const p of planes) {
      const d = makeDrill(kind, seed, p.aircraft)
      for (const t of [d.talk.ideal, ...(d.talk.alternates ?? [])]) for (const f of [fillCallsign(t, p.aircraft), toSpoken(t, p.aircraft), toSpoken(t, p.aircraft).replace(/[,.]/g, '').toLowerCase()]) {
        const g = grade(f, d.talk, p)
        expect(g.pass && g.score >= (t === d.talk.ideal ? 100 : 90), `${kind} ${seed} "${f}" ${show(g)}`).toBe(true)
      }
      expect(toSpoken(d.hear.text, p.aircraft)).not.toMatch(/\d|\{/)
    }
  }, 60000)
  it('stay inside real-world limits', () => {
    for (const { kind } of DRILL_KINDS) for (let seed = 0; seed < 300; seed++) for (const e of makeDrill(kind, seed, SKY.aircraft).talk.elements) {
      if (e.kind === 'squawk') { expect(e.value).toMatch(/^[0-7]{4}$/); expect(['1200', '7500', '7600', '7700']).not.toContain(e.value) }
      if (e.kind === 'frequency') { const k = Math.round(+e.value * 1000); expect(k >= 118000 && k <= 136975 && k % 25 === 0 && k !== 121500, e.value).toBe(true) }
      if (e.kind === 'runway') { const r = parseInt(e.value); expect(r >= 1 && r <= 36).toBe(true) }
      if (e.kind === 'heading') expect(e.value >= 1 && e.value <= 360).toBe(true)
      if (e.kind === 'altitude') expect(e.value % 500).toBe(0)
    }
  })
  it('catch any single changed number', () => {
    const bump = (s: string, seed: number) => { const at = [...s].map((c, i) => /\d/.test(c) ? i : -1).filter(i => i >= 0); const i = at[seed % at.length]; return s.slice(0, i) + ((+s[i] + 1 + (seed % 7)) % 8) + s.slice(i + 1) }
    let tried = 0
    for (const { kind } of DRILL_KINDS) for (let seed = 0; seed < 120; seed++) {
      const d = makeDrill(kind, seed, SKY.aircraft)
      for (const e of d.talk.elements) {
        if (!['runway', 'altitude', 'heading', 'frequency', 'squawk', 'altimeter', 'time'].includes(e.kind) || e.weight !== C || !('value' in e)) continue
        const was = e.kind === 'altitude' ? (e.value >= 18000 ? `FL${e.value / 100}` : e.value.toLocaleString('en-US')) : e.kind === 'heading' ? String(e.value).padStart(3, '0') : String(e.value)
        const now = bump(was, seed)
        if (now === was || (e.kind === 'runway' && !/^([1-9]|[12]\d|3[0-6])[LRC]?$/.test(now))) continue
        const said = d.talk.ideal.replace(new RegExp(`(?<![\\dA-Z.,])${was.replace('.', '\\.')}(?![\\d]|[.,]\\d)`), now)
        if (said === d.talk.ideal || (d.talk.ideal.match(new RegExp(`(?<![\\d.,])${was.replace('.', '\\.')}(?![\\d.,]\\d|\\d)`, 'g')) ?? []).length > 1) continue
        if (toSpoken(now) === toSpoken(was)) continue
        tried++
        for (const f of [fillCallsign(said, SKY.aircraft), toSpoken(said, SKY.aircraft).replace(/[,.]/g, '').toLowerCase()]) { const g = grade(f, d.talk, SKY); expect(g.pass, `${kind} ${seed} want ${was}: "${f}" ${show(g)}`).toBe(false) }
      }
    }
    expect(tried).toBeGreaterThan(1000)
  }, 60000)
})
