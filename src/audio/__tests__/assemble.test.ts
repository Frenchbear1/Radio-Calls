import { describe, expect, it } from 'vitest'
import { assemble, normPhrase, words } from '../assemble'
import { edges, join, stretch } from '../dsp'
import { boothKey, clipId, isBlocked, parts, spokenLine, spokenCallsign, type Line } from '../ids'
import { combine } from '../mic'
import { makeDrill, DRILL_KINDS } from '../../core/index'
import { packs } from '../../../scripts/voice/bank'

const bank = new Map<string, { mid: boolean; end: boolean }>()
const all = packs()
for (const [p, t] of [...all.core, ...all.names]) { const k = normPhrase(p), s = bank.get(k) ?? { mid: false, end: false }; s[t] = true; bank.set(k, s) }
const build = (s: string, last: 'mid' | 'end' = 'end') => { const a = assemble(s, w => bank.get(w), last); if (!a.ok) throw new Error('missing ' + a.missing); return a.pieces }

describe('joining phrases', () => {
  it('prefers whole phrases to single words', () => {
    expect(build('Climb and maintain five thousand.').map(p => p.phrase)).toEqual(['climb and maintain', 'five thousand'])
  })
  it('drops the voice at a full stop and carries on at a comma', () => {
    const p = build('Runway two three, cleared to land. Altimeter three zero zero two.')
    expect(p[0]).toMatchObject({ phrase: 'runway two three', tone: 'mid', gap: 95 })
    expect(p[1]).toMatchObject({ phrase: 'cleared to land', tone: 'end', gap: 210 })
    expect(p.at(-1)).toMatchObject({ phrase: 'zero two', tone: 'end', gap: 0 })
  })
  it('never runs a phrase over a full stop', () => {
    expect(build('Runway two. Three miles.').map(p => p.phrase)[0]).toBe('runway two')
  })
  it('says what it is missing instead of guessing', () => {
    expect(assemble('Contact Xyzzy Tower.', w => bank.get(w))).toEqual({ ok: false, missing: ['xyzzy'] })
    expect(assemble('', w => bank.get(w)).ok).toBe(false)
  })
  it('keeps the voice up when more follows', () => { expect(build('Skyhawk eight victor tango', 'mid').at(-1)?.tone).toBe('mid') })
  it('splits x-ray like the bank does', () => { expect(words('x-ray, one').map(w => w.w)).toEqual(['x', 'ray', 'one']); expect(build('information x-ray')).toHaveLength(1) })
  it('covers every drill', () => {
    const miss = new Set<string>()
    for (const k of DRILL_KINDS) for (let s = 1; s < 60; s++) {
      const a = assemble(spokenLine({ ...makeDrill(k.kind, s, { callsign: 'Skyhawk 738VT' }).hear, cs: { callsign: 'Skyhawk 738VT' } }), w => bank.get(w))
      if (!a.ok) a.missing.forEach(m => miss.add(m))
    }
    expect([...miss]).toEqual([])
  })
})

describe('lines', () => {
  const l: Line = { role: 'tower', station: 'Naples Tower', text: '{CS}, Naples Tower, runway 23, cleared to land.', cs: { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT' } }
  it('cuts at the callsign and nowhere else', () => {
    expect(parts(l)).toEqual([{ cs: 'full' }, { say: 'Naples Tower, runway two three, cleared to land.' }])
    expect(parts({ ...l, text: 'Roger, {cs}.' })).toEqual([{ say: 'Roger,' }, { cs: 'short' }])
  })
  it('has the same parts whatever the callsign, so custom ones reuse the recordings', () => {
    expect(parts({ ...l, cs: { callsign: 'N12345' } })).toEqual(parts(l))
    expect(spokenCallsign({ callsign: 'N12345' }, 'full')).toBe('November one two three four five')
  })
  it('names clips the same way every time', () => {
    expect(clipId('mason', 1.2, 'Roger.')).toBe(clipId('mason', 1.2, 'Roger.'))
    expect(clipId('mason', 1.2, 'Roger.')).not.toBe(clipId('hollis', 1.2, 'Roger.'))
    expect(boothKey(l)).toMatch(/^[0-9a-z]{10,16}$/)
  })
  it('knows a stepped-on transmission', () => {
    expect(isBlocked({ station: 'Two at once', text: '... blocked ...' })).toBe(true)
    expect(isBlocked({ station: 'Naples Tower', text: 'Last transmission was blocked, say again.' })).toBe(false)
  })
})

describe('samples', () => {
  const tone = (n: number, pad: number) => { const x = new Float32Array(n + pad * 2); for (let i = 0; i < n; i++) x[pad + i] = Math.sin(i / 9) * 0.5; return x }
  it('trims encoder padding', () => { const [a, b] = edges(tone(8000, 2000), 16000); expect(a).toBeGreaterThan(1800); expect(b).toBeLessThan(10400) })
  it('leaves only the gap asked for', () => {
    const x = tone(8000, 2000), y = join([{ data: x, gap: 100 }, { data: x, gap: 0 }], 16000)
    expect(y.length).toBeGreaterThan(17600); expect(y.length).toBeLessThan(18700)
  })
  it('slows down without changing pitch', () => {
    const x = tone(32000, 0), y = stretch(x, 16000, 0.8), cross = (a: Float32Array) => { let n = 0; for (let i = 4001; i < a.length - 4000; i++) if (a[i - 1] < 0 && a[i] >= 0) n++; return n / (a.length - 8000) }
    expect(y.length / x.length).toBeCloseTo(1.25, 1); expect(cross(y) / cross(x)).toBeCloseTo(1, 1)
  })
})

it('offers runner-up wordings of a call', () => {
  expect(combine([['runway two three', 'runway 23'], ['cleared to land', 'clear to land']])).toEqual(['runway two three cleared to land', 'runway 23 cleared to land', 'runway two three clear to land'])
  expect(combine([])).toEqual([])
})
