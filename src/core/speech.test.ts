import { describe, expect, it } from 'vitest'
import { customCallsign, fillCallsign, normalize, shortCallsign, toSpoken } from './index.ts'

const cs = { callsign: 'Skyhawk 738VT' }
const T: [string, string][] = [
  ['{CS}, runway 5L, cleared to land', 'Skyhawk seven three eight victor tango, runway five left, cleared to land'],
  ['{cs}, go around', 'Skyhawk eight victor tango, go around'],
  ['runway 23', 'runway two three'], ['runways 27L and 27R', 'runways two seven left and two seven right'], ['runway 9', 'runway niner'],
  ['climb and maintain 12,500', 'climb and maintain one two thousand five hundred'], ['maintain 3,000', 'maintain three thousand'], ['2,049', 'two thousand zero four niner'],
  ['maintain FL230', 'maintain flight level two three zero'], ['flight level 180', 'flight level one eight zero'],
  ['heading 050', 'heading zero five zero'], ['wind 240 at 12 gust 20', 'wind two four zero at one two gust two zero'],
  ['124.75', 'one two four point seven five'], ['135.275', 'one three five point two seven'], ['121.9', 'one two one point niner'], ['132.805', 'one three two point eight zero five'],
  ['squawk 4271', 'squawk four two seven one'], ['altimeter 30.02', 'altimeter three zero zero two'], ['squawk 7500', 'squawk seven five zero zero'],
  ['Delta 1482', 'Delta fourteen eighty two'], ['Citrus 482', 'Citrus four eighty two'], ['Delta 105', 'Delta one zero five'], ['United 100', 'United one hundred'],
  ['Cessna 52B', 'Cessna five two bravo'], ['Medevac 21K', 'Medevac two one kilo'], ['N52136', 'November five two one three six'], ['Baron 814ND', 'Baron eight one four november delta'],
  ["traffic, 2 o'clock, 3 miles", "traffic, two o'clock, three miles"], ["11 o'clock, 10 miles", "eleven o'clock, one zero miles"],
  ['speed 200', 'speed two zero zero'], ['170 knots', 'one seven zero knots'], ['Mach .78', 'mach point seven eight'], ['1530 Zulu', 'one five three zero zulu'],
  ['cleared V157 J75 Q104', 'cleared Victor one fifty seven J seventy five Q one zero four'], ['on V3, 5 mile legs', 'on Victor three, five mile legs'], ['10 DME', 'one zero DME'],
  ['cleared ILS runway 23 approach', 'cleared ILS runway two three approach'], ['RNAV runway 5', 'R nav runway five'],
  ['taxi via A, B3, hold short of runway 14', 'taxi via alpha, bravo three, hold short of runway one four'], ['information B', 'information bravo'], ['information I', 'information india'],
  ['I hear you', 'I hear you'], ['{cs}, I wish to report', 'Skyhawk eight victor tango, I wish to report'], ['Roger, I have the field', 'Roger, I have the field'], ["I'm on base", "I'm on base"], ['short of runway 1, I think', 'short of runway one, I think'],
  ["O'Hare Ground, {CS}", "O'Hare Ground, Skyhawk seven three eight victor tango"], ['O\u2019Hare Tower', "O'Hare Tower"], ['O\u02bcHare Tower', "O'Hare Tower"], ['O`Hare Tower', "O'Hare Tower"], ['O&#39;Hare Tower', "O'Hare Tower"], ['O Hare Tower', "O'Hare Tower"],
  ["direct O'Neill, then L'Anse and Coeur d'Alene", "direct O'Neill, then L'Anse and Coeur d'Alene"], ["information O, O'Hare", "information oscar, O'Hare"], ['taxi via O', 'taxi via oscar'],
  ['A Cessna is ahead', 'A Cessna is ahead'], ['Ready. A truck is on B', 'Ready. A truck is on bravo'], ['Taxi via A. Monitor tower', 'Taxi via alpha. Monitor tower'], ['on A at the hold line', 'on alpha at the hold line'], ['A, B', 'alpha, bravo'],
  ['a 62 year old passenger', 'a sixty two year old passenger'], ['7500 set', 'seven five zero zero set'], ['146 on board', 'one hundred forty six on board'], ['2 souls on board', 'two souls on board'], ['3,000 gallons', 'three thousand gallons'],
  ['on the 45 for left downwind', 'on the forty five for left downwind'], ['a Boeing 737', 'a Boeing seven thirty seven'], ['737 in sight', 'seven thirty seven in sight'], ['an Airbus A320', 'an Airbus A three twenty'], ['a C-17 on final', 'a C seventeen on final'],
  ['U-A-S activity', 'U A S activity'], ['Type IV', 'Type four'], ['SIGMET 47E', 'SIGMET four seven echo'],
]
describe('toSpoken', () => { it.each(T)('%s', (a, b) => expect(toSpoken(a, cs)).toBe(b)) })

describe('normalize', () => {
  const N: [string, string][] = [
    ['whole short run way to 3', 'hold short runway 23'], ['one twenty four seventy five', '124.75'], ['squad 4 to 7 1', 'squawk 4271'], ['climb 1 2005 hundred', 'climb 12500'],
    ['12,500', '12500'], ['three thousand', '3000'], ['124 point 75', '124.75'], ['may day', 'mayday'], ['pan-pan', 'pan pan'], ['niner', '9'], ['Alfa', 'alpha'], ['three thousand nine hundred sixty', '3960'],
  ]
  it.each(N)('%s', (a, b) => expect(normalize(a).join(' ')).toBe(b))
})

describe('callsigns', () => {
  it('shortens registrations, not airlines', () => {
    expect(shortCallsign('Skyhawk 738VT')).toBe('Skyhawk 8VT'); expect(shortCallsign('Citrus 482')).toBe('Citrus 482'); expect(shortCallsign('Medevac 21K')).toBe('Medevac 21K')
    expect(fillCallsign('{CS} {cs}', { callsign: 'N738VT' })).toBe('N738VT November 8VT')
  })
  it('takes a learner N-number', () => {
    expect(customCallsign('n738vt', 'Skyhawk')).toEqual({ callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT' })
    for (const bad of ['N0123', '738VTX', 'N738IO', '1234567', '', 'NVT']) expect(customCallsign(bad, 'Skyhawk')).toBeNull()
  })
})

it('says a middle initial in a place name as the letter', () => {
  expect(toSpoken('Laurence G. Hanscom Field')).toBe('Laurence G Hanscom Field')
  expect(toSpoken('William P Hobby Airport')).toBe('William P Hobby Airport')
  expect(toSpoken('Taxiway A Naples Airport')).toBe('Taxiway alpha Naples Airport')
  expect(toSpoken('Information C Naples Municipal Airport')).toBe('Information charlie Naples Municipal Airport')
})
