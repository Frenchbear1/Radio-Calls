import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DRILL_KINDS, fillCallsign, makeDrill } from '../../core'

vi.stubGlobal('addEventListener', () => {})
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
let supportText: typeof import('./support').supportText
beforeAll(async () => { ({ supportText } = await import('./support')) })
const cs = { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT' }

describe('help on a readback', () => {
  it('never shows a number that was just heard, in any drill', () => {
    for (const { kind } of DRILL_KINDS) if (kind !== 'position-report') for (let n = 0; n < 60; n++) {
      const d = makeDrill(kind, n, cs), heard = fillCallsign(d.hear.text, cs), ideal = fillCallsign(d.talk.ideal, cs)
      for (const level of ['keywords', 'letters'] as const) {
        const t = supportText(level, ideal, d.talk.elements, cs, heard)
        expect(t.replaceAll(cs.callsign, '').replaceAll(cs.short, '').replace(/S [78][.,]?$/, ''), `${kind} ${level}: ${ideal} => ${t}`).not.toMatch(/\d/)
      }
    }
  })
  it('keeps the words, your callsign and the shape', () => {
    const d = makeDrill('squawk', 1, cs)
    expect(supportText('keywords', fillCallsign(d.talk.ideal, cs), d.talk.elements, cs, fillCallsign(d.hear.text, cs))).toMatch(/^Squawk ___ .*Skyhawk 738VT/)
  })
  it('leaves numbers only you know', () => {
    expect(supportText('keywords', 'Runway 5, 10 miles south', [{ kind: 'runway', value: '5', label: '', weight: 'critical' }, { kind: 'number', value: 10, label: '', weight: 'critical' }], cs, 'Skyhawk 8VT, runway 5')).toBe('Runway ___ … 10')
  })
})
