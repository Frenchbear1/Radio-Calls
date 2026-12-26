import { describe, expect, it } from 'vitest'
import { grade, makeDrill, toSpoken } from './index.ts'
import type { Element, TalkStep } from './types.ts'

const A = { aircraft: { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'x', icon: 'single' as const, customisable: false } }
const c = 'critical' as const, std = 'standard' as const
const cs: Element = { kind: 'callsign', label: 'cs', weight: c }
const P = (label: string, any: string[], weight: 'critical' | 'standard' = c): Element => ({ kind: 'phrase', any, label, weight })
const N = (value: number): Element => ({ kind: 'number', value, label: String(value), weight: c })
const R = (value: string): Element => ({ kind: 'runway', value, label: 'r' + value, weight: c })
const run = (ideal: string, elements: Element[], said: string) => {
  const step: TalkStep = { type: 'talk', id: 's', to: 'x', situation: 'x', hint: 'x', refs: [], ideal, elements, allowShortCallsign: true }
  const g = grade(said + ' skyhawk 8VT', step, A)
  return { g, st: Object.fromEntries(g.elements.map(e => [e.element.label, e.status])), msg: JSON.stringify(g.elements.map(e => [e.element.label, e.status, e.heard])) }
}

describe('deviations are degrees, not runways', () => {
  const ideal = 'Request 20 degrees left for weather, {cs}', els = [N(20), P('left', ['left', 'to the left']), P('weather', ['weather', 'storms']), cs]
  it.each(['20 left for weather', 'request 20 left for weather', 'request two zero left for weather', 'request twenty left weather', 'request 20 degrees left for weather', 'deviate 20 to the left for weather', 'request 2 0 degrees left of course for weather'])('%s', t => { const x = run(ideal, els, t); expect(x.g.pass, x.msg).toBe(true) })
  it('wrong number is reported in degrees', () => { const x = run(ideal, els, 'request 30 left for weather'); expect(x.g.pass).toBe(false); expect(x.g.elements[0]).toMatchObject({ status: 'wrong', heard: '30 degrees' }) })
  it('wrong side fails', () => { const x = run(ideal, els, '20 right for weather'); expect(x.g.pass).toBe(false); expect(x.st.left).toBe('wrong') })
  it('a runway is still a runway when one is expected', () => {
    const e = [R('20L'), P('land', ['cleared to land']), cs]
    expect(run('Runway 20L, cleared to land, {cs}', e, 'cleared to land 20 left').g.pass).toBe(true)
    expect(run('Runway 20L, cleared to land, {cs}', e, 'cleared to land 20 right').g.pass).toBe(false)
  })
})

describe('what "unable" reaches, with no punctuation', () => {
  const ideal = 'Unable, terrain, flying the published missed, {cs}', els = [P('unable', ['unable']), P('why', ['terrain', 'high ground']), P('plan', ['published missed', 'flying the published', 'missed approach']), cs]
  it.each(['unable terrain flying the published missed', 'unable due to terrain flying the published missed', 'unable high ground published missed', 'unable runway heading terrain published missed', 'terrain unable flying the published missed'])('%s', t => { const x = run(ideal, els, t); expect(x.g.pass, x.msg).toBe(true) })
  it('the pilot\'s own plan survives', () => {
    const e = [P('unable', ['unable']), P('climb', ['climb', 'climbing']), P('ice', ['icing', 'ice']), cs]
    for (const t of ['unable icing climbing 5000', 'unable climbing 5000 due to ice', 'unable to maintain 3000 icing request climb']) { const x = run('Unable due to icing, climbing 5,000, {cs}', e, t); expect(x.g.pass, t + x.msg).toBe(true) }
  })
  it('a refused instruction is still refused', () => {
    const hold = [P('hold', ['hold short', 'holding short']), R('23'), cs]
    for (const t of ['unable hold short runway 23', 'unable to hold short of runway 23', 'unable land and hold short runway 23', 'hold short runway 23 unable']) { const x = run('Hold short of runway 23, {cs}', hold, t); expect(x.g.pass, t + x.msg).toBe(false) }
    for (const [i, e, t] of [
      ['Cross runway 23, {cs}', [P('cross', ['cross', 'crossing']), R('23'), cs], 'unable cross runway 23'],
      ['Cross runway 23, {cs}', [P('cross', ['cross', 'crossing']), R('23'), cs], 'unable crossing runway 23'],
      ['Climb and maintain 3,000, {cs}', [P('climb', ['climb']), cs], 'unable to climb and maintain 3000'],
      ['Direct Naples, {cs}', [P('direct', ['direct naples']), cs], 'unable direct naples'],
      ['Traffic in sight, {cs}', [P('sight', ['traffic in sight', 'in sight']), cs], 'traffic not in sight'],
    ] as [string, Element[], string][]) { const x = run(i, e, t); expect(x.g.pass, t + x.msg).toBe(false) }
  })
})

describe('pattern side', () => {
  const els = (w: 'critical' | 'standard') => [P('leg', ['right downwind', 'downwind'], w), R('24'), P('stop', ['full stop'], std), cs]
  const ideal = 'Sullivan traffic, {cs}, right downwind runway 24, full stop, Sullivan'
  it('the wrong side is wrong at any weight', () => {
    for (const w of [c, std]) for (const t of ['left downwind runway 24 full stop', 'left hand downwind runway 24 full stop', 'runway 24 left downwind full stop', 'left traffic downwind runway 24 full stop', 'downwind on the left runway 24 full stop']) {
      const x = run(ideal, els(w), t); expect(x.g.pass, t + x.msg).toBe(false); expect(x.st.leg, t).toBe('wrong'); expect(x.g.notes.join()).toMatch(/right pattern/)
    }
  })
  it('the right side and the bare leg score as before', () => {
    for (const t of ['right downwind runway 24 full stop', 'right hand downwind runway 24 full stop', 'downwind runway 24 full stop', 'right downwind runway 24 following the cessna on left base full stop']) { const x = run(ideal, els(c), t); expect(x.g.score, t + x.msg).toBe(100) }
  })
  it('blocks even when no element grades the leg', () => { const x = run(ideal, [R('24'), cs], 'left downwind runway 24'); expect(x.g.pass).toBe(false); expect(x.g.notes.join()).toMatch(/right pattern/) })
  it('a runway side is not a pattern side', () => {
    const x = run('Right downwind runway 5L, traffic in sight, {cs}', [P('leg', ['right downwind', 'downwind']), R('5L'), cs], 'downwind runway five left traffic in sight'); expect(x.st.leg, x.msg).toBe('hit')
  })
  it('catches it in every position drill', () => {
    let n = 0
    for (let seed = 0; seed < 200; seed++) {
      const d = makeDrill('position-report', seed, A.aircraft), flipped = d.talk.ideal.replace(/\b(left|right)\b/, s => s === 'left' ? 'right' : 'left')
      if (flipped === d.talk.ideal) continue
      n++
      expect(grade(toSpoken(flipped, A.aircraft).replace(/[,.]/g, ''), d.talk, A).pass, flipped).toBe(false)
    }
    expect(n).toBeGreaterThan(50)
  })
})

describe('runway 17, Center', () => {
  const F: Element = { kind: 'facility', value: 'Fort Worth Center', label: 'fac', weight: c }
  const land = P('land', ['cleared to land'])
  const ends = 'Going missed runway 17, Center, {cs}', bare = [R('17'), P('missed', ['going missed']), cs]
  it('is the facility where the step has one there', () => { for (const t of ['going missed runway 17 center', 'going missed runway one seven, center,', 'going missed runway 17 centre']) { const x = run(ends, bare, t); expect(x.g.pass, t + x.msg).toBe(true) } })
  it('is the facility after a pause when Center is being called', () => { const x = run('Fort Worth Center, {cs}, runway 17 in sight', [F, R('17'), cs], 'runway 17, center,'); expect(x.st.r17, x.msg).toBe('hit') })
  it('is 17C when Center was already called, or is not in the step', () => {
    for (const t of ['fort worth center runway 17 center in sight', 'runway 17 center in sight']) { const x = run('Fort Worth Center, {cs}, runway 17 in sight', [F, R('17'), cs], t); expect(x.st.r17, t + x.msg).toBe('wrong') }
    for (const t of ['runway 17 center cleared to land', 'runway 17, center, cleared to land', 'cleared to land 17 center', 'cleared to land runway 17C']) { const x = run('Runway 17, cleared to land, {cs}', [R('17'), land, cs], t); expect(x.st.r17, t + x.msg).toBe('wrong') }
  })
  it('17C still reads as 17C', () => {
    for (const t of ['runway 17 center cleared to land', 'runway 17, center, cleared to land', 'runway 17C cleared to land', 'cleared to land one seven center']) { const x = run('Runway 17C, cleared to land, {cs}', [R('17C'), land, cs], t); expect(x.g.pass, t + x.msg).toBe(true) }
    expect(run('Runway 17C, cleared to land, {cs}', [R('17C'), land, cs], 'runway 17 cleared to land').st.r17C).toBe('wrong')
  })
})
