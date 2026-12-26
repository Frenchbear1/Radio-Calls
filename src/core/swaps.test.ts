import { describe, expect, it } from 'vitest'
import { grade } from './index.ts'
import type { Element, TalkStep } from './types.ts'

/** Two-instruction calls, where swapping the numbers is the dangerous mistake. true = must pass, false = must not. */
const A = { aircraft: { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'x', icon: 'single' as const, customisable: false } }
const c = 'critical' as const
const cs: Element = { kind: 'callsign', label: 'cs', weight: c }
const R = (v: string): Element => ({ kind: 'runway', value: v, label: 'r' + v, weight: c })
const P = (...any: string[]): Element => ({ kind: 'phrase', any, label: any[0], weight: c })
const T = (ideal: string, elements: Element[], ...t: [boolean, string][]) => describe(ideal, () => {
  const step: TalkStep = { type: 'talk', id: 's', to: 'x', situation: 'x', hint: 'x', refs: [], ideal, elements, allowShortCallsign: true }
  it.each(t)('%s: %s', (want, said) => { const g = grade(said, step, A); expect(g.pass, JSON.stringify(g.elements.map(e => [e.element.label, e.status, e.heard]))).toBe(want) })
})

T('Runway 5, cleared to land, hold short of runway 23, {cs}',[R('5'),P('cleared to land'),P('hold short','holding short'),R('23'),cs],
  [true,'cleared to land runway 5 hold short of runway 23 skyhawk 8VT'],
  [true,'runway 5 cleared to land will hold short runway 23 skyhawk 8vt'],
  [false,'cleared to land runway 23 hold short of runway 5 skyhawk 8VT'],
  [false,'unable to hold short of runway 23 cleared to land runway 5 skyhawk 8VT'],
  [false,'runway 5 cleared to land skyhawk 8vt'])
T('Cross runway 5, hold short of runway 23, {cs}',[P('cross','crossing'),R('5'),P('hold short','holding short'),R('23'),cs],
  [true,'cross runway 5 hold short runway 23 skyhawk 8VT'],
  [true,'crossing 5 holding short of 23 skyhawk 8 victor tango'],
  [false,'cross runway 23 hold short runway 5 skyhawk 8VT'],
  [false,'hold short runway 5 cross runway 23 skyhawk 8VT'])
T('Go around, runway heading, climb and maintain 2,000, {cs}',[P('going around','go around'),{kind: 'altitude',value: 2000,label: 'a',weight: c},cs],
  [true,'going around skyhawk 8VT climb to 2000'],
  [true,'go around runway heading two thousand skyhawk 8 victor tango'],
  [false,'going around 3000 skyhawk 8VT'])
T('Information B, runway 5, {cs}',[{kind: 'atis',value: 'B',label: 'atis',weight: c},R('5'),cs],
  [true,'we have information bravo runway 5 skyhawk 8VT'],
  [true,'with bravo runway 5 skyhawk 8VT'],
  [false,'information alpha runway 5 skyhawk 8VT'])
T('Affirmative, {cs}',[P('affirmative','affirm'),cs],
  [true,'affirm skyhawk 8VT'],
  [false,'negative skyhawk 8VT'])
T('Descend and maintain 4,000 until established, {cs}',[P('descend','descending'),{kind: 'altitude',value: 4000,label: 'a',weight: c},cs],
  [true,'down to 4000 descending until established skyhawk 8VT'],
  [true,'descend for thousand skyhawk 8VT'],
  [false,'climb 4000 skyhawk 8VT'],
  [false,'descend 14000 skyhawk 8VT'])
T('Heading 360, {cs}',[{kind: 'heading',value: 360,label: 'h',weight: c},cs],
  [true,'heading three six zero skyhawk 8VT'],
  [true,'north heading 360 skyhawk 8VT'],
  [false,'heading 036 skyhawk 8VT'])
T('Squawk 0342, altimeter 30.11, {cs}',[{kind: 'squawk',value: '0342',label: 's',weight: c},{kind: 'altimeter',value: '30.11',label: 'a',weight: c},cs],
  [true,'squawk oh three four two altimeter three zero one one skyhawk 8VT'],
  [true,'0342 3011 skyhawk 8VT'],
  [false,'squawk 342 altimeter 3011 skyhawk 8VT'],
  [false,'squawk 3011 altimeter 0342 skyhawk 8VT'])
T('Runway 36R, line up and wait, {cs}',[R('36R'),P('line up and wait'),cs],
  [true,'line up and wait three six right skyhawk 8VT'],
  [true,'runway 36 write line up and wait skyhawk 8VT'],
  [false,'line up and wait 36 left skyhawk 8VT'])
T('Reduce speed to 170, maintain 3,000, {cs}',[{kind: 'speed',value: 170,label: 's',weight: c},{kind: 'altitude',value: 3000,label: 'a',weight: c},cs],
  [true,'170 knots 3000 skyhawk 8VT'],
  [true,'reduce speed one seven zero maintain three thousand skyhawk 8VT'],
  [true,'slowing to 170 maintain 3000 skyhawk 8VT'],
  [false,'heading 170 maintain 3000 skyhawk 8VT'],
  [false,'speed 3000 maintain 170 skyhawk 8VT'])
T('Departure 125.35, {cs}',[{kind: 'frequency',value: '125.35',label: 'f',weight: c},cs],
  [true,'over to departure one two five point three five so long skyhawk 8VT'],
  [true,'one two five three five skyhawk 8VT'],
  [true,'twenty five thirty five skyhawk 8VT'],
  [false,'one two five point five three skyhawk 8VT'])
