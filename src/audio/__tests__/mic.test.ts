import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Alt = { transcript: string; confidence: number }
class FakeRec {
  static made: FakeRec[] = []
  static mode: 'ok' | 'not-allowed' | 'service-not-allowed' | 'network' = 'ok'
  continuous = false; interimResults = false; maxAlternatives = 1; lang = ''
  onresult: ((e: unknown) => void) | null = null; onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null; onstart: (() => void) | null = null; onspeechstart = null; onspeechend = null
  constructor() { FakeRec.made.push(this) }
  start() { setTimeout(() => { if (FakeRec.mode === 'ok') this.onstart?.(); else { this.onerror?.({ error: FakeRec.mode }); this.onend?.() } }, 5) }
  stop() { setTimeout(() => this.onend?.(), 5) }
  abort() { /* silent */ }
  hear(words: string[], final: boolean) { const a = words.map((transcript): Alt => ({ transcript, confidence: 1 })); this.onresult?.({ results: [Object.assign(a, { isFinal: final })] }) }
}
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0'
const gum = vi.fn(async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }) })

function device(userAgent: string, o: { engine?: boolean; secure?: boolean } = {}) {
  vi.stubGlobal('window', { isSecureContext: o.secure ?? true, ...(o.engine === false ? {} : { webkitSpeechRecognition: FakeRec }) })
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5, mediaDevices: { getUserMedia: gum } })
  vi.stubGlobal('MediaRecorder', class {})
  vi.stubGlobal('requestAnimationFrame', () => 0); vi.stubGlobal('cancelAnimationFrame', () => {})
}
let mic: typeof import('../mic')
beforeEach(async () => { FakeRec.made = []; FakeRec.mode = 'ok'; gum.mockClear(); vi.resetModules(); device(IPHONE); mic = await import('../mic') })
afterEach(() => vi.unstubAllGlobals())
const last = () => FakeRec.made.at(-1)!
const nap = (ms: number) => new Promise(r => setTimeout(r, ms))

describe('on an iPhone', () => {
  it('leaves the microphone to the recogniser, so the meter cannot starve it', async () => {
    const s = await mic.listen({ onLevel: () => {} })
    expect(gum).not.toHaveBeenCalled(); expect(mic.micSupport()).toMatchObject({ recognition: 'live', recording: false, meter: false })
    s.cancel()
  })
  it('starts again when it gives up mid-call, and keeps what it had', async () => {
    const seen: string[] = [], s = await mic.listen({ onLevel: () => {}, onPartial: t => seen.push(t) })
    last().hear(['naples tower'], true); last().onend!(); await nap(80)
    expect(FakeRec.made).toHaveLength(2)
    last().hear(['holding short runway 23', 'holding short runway 2 3'], true)
    const h = await s.stop()
    expect(h.transcript).toBe('naples tower holding short runway 23'); expect(h.alternatives).toHaveLength(2)
    expect(seen.at(-1)).toBe(h.transcript); expect(h.problem).toBeUndefined()
  })
  it('waits for the last words after release, and keeps unsettled ones', async () => {
    const s = await mic.listen({ onLevel: () => {} }), r = last()
    r.hear(['cleared to'], false)
    const done = s.stop(); await nap(120); r.hear(['cleared to land'], true)
    expect((await done).transcript).toBe('cleared to land')
    const again = await mic.listen({ onLevel: () => {} }); last().hear(['going around'], false)
    expect((await again.stop()).transcript).toBe('going around')
  })
  it('says what to do when permission is refused, then lets a new press try again', async () => {
    FakeRec.mode = 'not-allowed'
    await expect(mic.listen({ onLevel: () => {} })).rejects.toMatchObject({ code: 'denied', message: expect.stringContaining('type your calls') })
    expect(mic.micSupport()).toMatchObject({ recognition: 'none', problem: 'denied' })
    FakeRec.mode = 'ok'; const s = await mic.listen({ onLevel: () => {} }); expect(mic.micSupport().recognition).toBe('live'); s.cancel()
  })
  it('points at Dictation when speech recognition is off', async () => {
    FakeRec.mode = 'service-not-allowed'
    await expect(mic.listen({ onLevel: () => {} })).rejects.toMatchObject({ code: 'service', message: expect.stringContaining('Dictation') })
  })
  it('explains silence when offline', async () => {
    const s = await mic.listen({ onLevel: () => {} }); last().onerror!({ error: 'network' }); last().onend!()
    expect(await s.stop()).toMatchObject({ transcript: '', problem: 'network' })
  })
})

describe('where talking is not possible', () => {
  it('gives a reason for Firefox, plain http and in-app browsers', () => {
    device(FIREFOX, { engine: false }); expect(mic.micSupport()).toMatchObject({ recognition: 'none', problem: 'unsupported', recording: true })
    device(IPHONE, { secure: false }); expect(mic.micSupport().problem).toBe('insecure')
    device(IPHONE + ' Instagram 300.0', { engine: false }); expect(mic.micSupport().problem).toBe('in-app')
    for (const p of [mic.micSupport()]) expect(p.reason).toMatch(/type your calls/)
  })
})
