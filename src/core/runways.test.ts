import { describe, expect, it } from 'vitest'
import { grade } from './index.ts'
import type { Element, TalkStep } from './types.ts'

/** Several runways in one call. Each number is judged only against the job it was given: use, hold short of, or cross. */
const A = { aircraft: { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'x', icon: 'single' as const, customisable: false } }
const c = 'critical' as const
const el = (runways: string[], ...phrases: string[][]): Element[] => [
  ...runways.map((v): Element => ({ kind: 'runway', value: v, label: 'r' + v, weight: c })),
  ...phrases.map((any): Element => ({ kind: 'phrase', any, label: any[0], weight: c })),
  { kind: 'callsign', label: 'cs', weight: c }]
const run = (ideal: string, elements: Element[], said: string) => {
  const step: TalkStep = { type: 'talk', id: 's', to: 'x', situation: 'x', hint: 'x', refs: [], ideal, elements, allowShortCallsign: true }
  return grade(said, step, A)
}
const go = (ideal: string, elements: Element[], said: string, want: boolean) => {
  for (const x of [said + ' skyhawk 8VT', 'skyhawk 738VT ' + said]) {
    const g = run(ideal, elements, x)
    expect(g.pass, `[${ideal}] ${x} ${JSON.stringify(g.elements.map(e => [e.element.label, e.status, e.heard]))}`).toBe(want)
  }
}
const H = ['hold short', 'holding short']
const ideals = ['Runway 5, taxi via A, hold short of runway 23, {cs}',
  'Runway 5 via A, hold short of runway 23, {cs}',
  'Taxi to runway 5 via A, hold short of runway 23, {cs}',
  'Hold short of runway 23, taxi to runway 5 via A, {cs}',
  '{cs}, runway 5, hold short of runway 23',
  'Runway 5, taxi via A, hold short 23, {cs}',
  'Taxi via A to runway 5, hold short of runway 23, {cs}']
const good = ['runway 5 taxi via alpha hold short of runway 23',
  'runway 5 via alpha hold short runway 23',
  'taxi to runway 5 via alpha hold short of runway 23',
  'hold short of runway 23 taxi runway 5 via alpha',
  'hold short runway 23 runway 5 via alpha',
  'runway 5 hold short 23',
  'runway five hold short two three',
  'taxi via alpha runway 5 hold short of runway 23',
  'hold short of runway 23 on the taxi to runway 5',
  'runway 5 taxi via alpha runway 23 hold short',
  'to runway 5 via alpha holding short 23',
  'runway 5 holding short of 23 at alpha',
  'taxi alpha to 5 hold short 23']
const bad = ['runway 23 taxi via alpha hold short of runway 5',
  'taxi to runway 23 via alpha hold short 5',
  'hold short of runway 5 taxi to runway 23 via alpha',
  'runway 23 hold short 5',
  'hold short runway 5 runway 23 via alpha',
  'runway 23 via alpha hold short of runway 5',
  'runway 5 taxi via alpha cross runway 23',
  'runway 23 holding short of runway 5',
  'runway 5 taxi via alpha hold short']
const status = (g: ReturnType<typeof grade>) => Object.fromEntries(g.elements.map(e => [e.element.label, e.status]))

describe('several runways in one call', () => {
  it('taxi and hold short, any order', () => { for (const i of ideals) for (const t of good) go(i, el(['5', '23'], H), t, true) })
  it('taxi and hold short swapped or dropped', () => { for (const i of ideals) for (const t of bad) go(i, el(['5', '23'], H), t, false) })
  it('a wrong hold short leaves the taxi runway alone', () => {
    expect(status(run(ideals[0], el(['5', '23'], H), 'runway 5 taxi via alpha hold short of runway 32 skyhawk 8VT'))).toMatchObject({ r5: 'hit', r23: 'wrong' })
    expect(status(run(ideals[0], el(['5', '23'], H), 'runway 6 taxi via alpha hold short of runway 23 skyhawk 8VT'))).toMatchObject({ r5: 'wrong', r23: 'hit' })
  })
  const X = ['cross','crossing']
  it('one crossing and one hold short', () => {
  const three=['Runway 5, taxi via A, cross runway 14, hold short of runway 23, {cs}','Taxi to runway 5 via A, hold short of runway 23, cross runway 14, {cs}']
    for(const i of three){const e=el(['5','14','23'],H,X)
     for(const t of ['runway 5 via alpha cross runway 14 hold short of runway 23','runway 5 taxi via alpha hold short of runway 23 cross runway 14','cross 14 hold short 23 taxi runway 5','taxi runway 5 cross runway 14 hold short runway 23'])go(i,e,t,true)
     for(const t of ['runway 5 via alpha cross runway 23 hold short of runway 14','runway 14 via alpha cross runway 5 hold short of runway 23','runway 23 cross 14 hold short 5','cross runway 5 hold short 14 runway 23'])go(i,e,t,false)}
  })
  it('two hold shorts and a crossing', () => {
  const two='Runway 5, taxi via A, hold short of runway 23, cross runway 14, hold short of runway 32, {cs}',e2=el(['5','23','14','32'],H,X)
    for(const t of ['runway 5 via alpha hold short of runway 23 cross runway 14 hold short runway 32','runway 5 hold short 23 and hold short 32 cross 14','runway 5 cross runway 14 hold short of runways 23 and 32'])go(two,e2,t,true)
    for(const t of ['runway 5 via alpha hold short of runway 14 cross runway 23 hold short runway 32','runway 32 via alpha hold short runway 23 cross runway 14 hold short runway 5'])go(two,e2,t,false)
  })
  it('land and hold short', () => {
  const L='Runway 5, cleared to land, hold short of runway 23, {cs}',eL=el(['5','23'],H,['cleared to land'])
    for(const t of ['runway 5 cleared to land hold short of runway 23','cleared to land runway 5 hold short runway 23','cleared to land 5 hold short 23','hold short runway 23 cleared to land runway 5'])go(L,eL,t,true)
    for(const t of ['runway 23 cleared to land hold short of runway 5','cleared to land 23 hold short 5','hold short runway 5 cleared to land runway 23'])go(L,eL,t,false)
  })
})
