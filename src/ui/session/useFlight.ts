import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AircraftState, Element, GradeResult, HearStep, Scenario, Step, TalkStep } from '../../core/types'
import { addHeard, addResult, disputeHeard, withdrawResult, recordOf, SUPPORT_ORDER, useStore, type CallRecord, type SupportLevel } from '../../store'
import { setOnAir } from '../shell/busy'
import { audio, core, type Callsign, type Line, type ListenSession } from './deps'
import { defaultSupport } from './support'
import { level, listen, micProblem, micState } from './mic'

export type Phase = 'brief' | 'moving' | 'hearing' | 'ready' | 'sending' | 'grading' | 'result' | 'deciding' | 'decided' | 'done'
export type Placed = Step & { state: AircraftState; freq?: string }

/** Give every step its own position and frequency, so any subset can be replayed. */
export function place(s: Scenario): Placed[] {
  let state = s.steps.find((x) => x.state)?.state ?? { lat: 39, lon: -98, altFt: 0, hdg: 360, phase: 'ramp' as const }
  let freq = s.steps.find((x) => x.freq)?.freq
  return s.steps.map((x) => { state = x.state ?? state; freq = x.freq ?? freq; return { ...x, state, freq } })
}
/** The missed calls, each with what was said just before it. */
export function onlyCalls(steps: Placed[], ids: Set<string>): Placed[] {
  const out: Placed[] = []
  let lead: Placed[] = []
  for (const s of steps) {
    if (s.type === 'hear') lead.push(s)
    else { if (s.type === 'talk' && ids.has(s.id)) out.push(...lead, s); lead = [] }
  }
  return out
}

const READBACK = new Set<Element['kind']>(['runway', 'altitude', 'heading', 'speed', 'frequency', 'squawk', 'altimeter', 'taxiway', 'time'])
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Opts {
  aircraft: Scenario['aircraft']; cs: Callsign; steps: Placed[]
  /** Ids this call is remembered under, for review later */
  recordAs: (step: TalkStep) => { scenarioId: string; stepId: string }
  startAt?: number
  onStep?: (i: number) => void
  /** Sends the aeroplane to a step. If it returns a promise, the radio waits for it to get there. */
  onEnter?: (i: number) => Promise<void> | undefined
  onGraded?: (step: TalkStep, g: GradeResult, attempt: number) => void
  /** The learner says the last call was misheard */
  onMisheard?: (step: TalkStep, attempt: number) => void
  onDone?: (calls: CallRecord[]) => void
  /** Drills: skip the briefing screen */
  noBrief?: boolean
}

export function useFlight({ aircraft, cs, steps, recordAs, startAt = 0, onStep, onEnter, onGraded, onMisheard, onDone, noBrief }: Opts) {
  const cfg = useStore((s) => s.settings)
  const [i, setI] = useState(startAt)
  const [phase, setPhase] = useState<Phase>('brief')
  const [talking, setTalking] = useState<HearStep | null>(null)     // whose voice is on the air right now
  const [fetching, setFetching] = useState(false)                    // the voice is still downloading
  const [silent, setSilent] = useState('')                           // id of a line that has no voice, so its words must show
  const [words, setWords] = useState(0)                              // caption words shown so far
  const [live, setLive] = useState('')                               // what you've said so far
  const [grade, setGrade] = useState<GradeResult | null>(null)
  const [reissue, setReissue] = useState<{ station: string; text: string; again: HearStep } | null>(null)
  const [recording, setRecording] = useState<Blob | undefined>()
  const [choice, setChoice] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [micDown, setMicDown] = useState('')
  const [typed, setTyped] = useState(false)
  const [tries, setTries] = useState(0)
  const [support, setSupport] = useState<SupportLevel>('none')
  const [hint, setHint] = useState(false)
  const [open, setOpen] = useState(false)                            // the microphone is really listening
  const chosen = useRef<SupportLevel | null>(null)                   // once you pick a level it stays for this flight
  const seen = useRef<{ support: SupportLevel; hint: boolean }>({ support: 'none', hint: false })

  const run = useRef(0)                       // bumping it orphans whatever async work is in flight
  const mic = useRef<{ s: ListenSession | null; released: boolean } | null>(null)
  const lastMiss = useRef<{ at: number; before?: CallRecord } | null>(null)   // set only for a spoken call that didn't pass
  const best = useRef(new Map<string, CallRecord>())
  const now = useRef({ i, phase, steps, cfg, tries }); now.current = { i, phase, steps, cfg, tries }
  const cbs = useRef({ onStep, onEnter, onGraded, onMisheard, onDone, recordAs }); cbs.current = { onStep, onEnter, onGraded, onMisheard, onDone, recordAs }
  const step = steps[Math.min(i, steps.length - 1)]

  const fill = useCallback((t: string) => core.fillCallsign(t, cs), [cs])
  const line = useCallback((s: HearStep): Line => ({ text: s.text, say: s.say, role: s.role, station: s.station, cs }), [cs])
  const quiet = useCallback(() => { run.current++; audio.stopSpeaking(); level.set(0); setTalking(null); setFetching(false) }, [])

  /** One transmission: voice if there is one, otherwise the caption comes in at speaking pace. */
  const transmit = useCallback(async (s: HearStep, text = s.text) => {
    const mine = run.current
    const total = fill(text).split(/\s+/).length
    const pace = 330 / (now.current.cfg.rate || 1)
    setTalking(s); setWords(1)
    let n = 1
    let tick: ReturnType<typeof setInterval> | undefined, began = false
    // The caption waits for the voice, so the two run together.
    const begin = () => { if (began) return; began = true; clearTimeout(slow); if (run.current !== mine) return; setFetching(false); tick = setInterval(() => { if (run.current === mine && n < total) setWords(++n) }, pace) }
    const slow = setTimeout(() => { if (run.current === mine && !began) setFetching(true) }, 700)
    let voiced = false
    try {
      const r = await Promise.race([
        audio.speak({ ...line(s), text, say: text === s.text ? s.say : undefined }, { rate: now.current.cfg.rate, onStart: begin, onLevel: (l) => { if (run.current === mine) level.set(l) } }),
        wait(60_000).then(() => (began ? new Promise<never>(() => {}) : { voiced: false })),
      ])
      voiced = r.voiced
    } catch { /* no voice: the caption carries it */ }
    if (!voiced && run.current === mine) {
      begin(); setSilent(s.id)
      const t0 = performance.now()
      const sim = setInterval(() => { if (run.current === mine) level.set(0.3 + 0.35 * Math.abs(Math.sin(performance.now() / 170))) }, 50)
      while (run.current === mine && performance.now() - t0 < total * pace) await wait(50)
      clearInterval(sim)
    }
    clearTimeout(slow); clearInterval(tick)
    if (run.current !== mine) return false
    level.set(0); setWords(9999); setTalking(null)
    return true
  }, [fill, line])

  const enter = useCallback(async (to: number) => {
    quiet()
    const { steps } = now.current
    setGrade(null); setReissue(null); setChoice(null); setLive(''); setNote(''); setRecording(undefined); setTyped(false); setTries(0)
    if (to >= steps.length) { setPhase('done'); cbs.current.onDone?.([...best.current.values()]); return }
    setI(to); cbs.current.onStep?.(to)
    const s = steps[to]
    void audio.preload(steps.slice(to, to + 4).filter((x) => x.type === 'hear').map((x) => line(x)))
    setHint(false)
    const mine = run.current, trip = cbs.current.onEnter?.(to)
    if (trip) { setPhase('moving'); await trip; if (run.current !== mine) return }
    if (s.type === 'talk') {
      const r = cbs.current.recordAs(s), lvl = chosen.current ?? defaultSupport(`${r.scenarioId}/${r.stepId}`)
      setSupport(lvl); seen.current = { support: lvl, hint: false }
      setPhase('ready'); return
    }
    if (s.type === 'decide') { setPhase('deciding'); return }
    setPhase('hearing')
    await wait(to ? 350 : 700)
    if (run.current !== mine || !(await transmit(s))) return
    await wait(420)
    if (run.current !== mine) return
    // A closing transmission stays up until you move on.
    if (to + 1 < now.current.steps.length || now.current.cfg.handsFree) void enter(to + 1)
  }, [quiet, transmit, line])

  // Have the first voices ready by the time you press Start.
  useEffect(() => {
    if (phase === 'brief') void audio.preload(steps.slice(startAt, startAt + 3).filter((x) => x.type === 'hear').map((x) => line(x)))
  }, [phase, steps, startAt, line])

  const start = useCallback(() => { void audio.unlockAudio().catch(() => {}); void enter(now.current.i) }, [enter])
  const next = useCallback(() => enter(now.current.i + 1), [enter])
  /** Fly a new set of steps from the top. */
  const restart = useCallback(() => { best.current.clear(); void enter(0) }, [enter])

  const sayAgain = useCallback(async (s: HearStep) => {
    if (['sending', 'grading', 'hearing'].includes(now.current.phase)) return
    quiet(); void audio.unlockAudio().catch(() => {}); await transmit(s)
  }, [quiet, transmit])

  const heardBefore = useMemo(() => {
    const out: HearStep[] = []
    for (let k = step?.type === 'hear' ? i : i - 1; k >= 0; k--) { const s = steps[k]; if (s?.type !== 'hear') break; out.unshift(s) }
    return out
  }, [steps, step, i])
  const forYou = [...heardBefore].reverse().find((s) => s.role !== 'traffic') ?? heardBefore[heardBefore.length - 1]

  const showSupport = useCallback((l: SupportLevel) => {
    chosen.current = l; setSupport(l)
    if (SUPPORT_ORDER.indexOf(l) > SUPPORT_ORDER.indexOf(seen.current.support)) seen.current.support = l
  }, [])
  const showHint = useCallback(() => { setHint(true); seen.current.hint = true }, [])

  const judge = useCallback((transcript: string, alternatives: string[], durationMs?: number, blob?: Blob, typed = false) => {
    const { steps, i } = now.current
    const s = steps[i]
    if (s.type !== 'talk') return
    const who = { aircraft: { ...aircraft, ...cs } }
    // Recognition offers near-ties; take the reading that fits the call best.
    const g = core.gradeBest([transcript, ...alternatives], s, who, { durationMs })
    const rec = recordOf(s.id, g), prev = best.current.get(s.id)
    if (!prev || rec.score >= prev.score) best.current.set(s.id, rec)
    const ids = cbs.current.recordAs(s), at = Date.now()
    lastMiss.current = !g.pass && !typed ? { at, before: prev } : null
    if (lastMiss.current) addHeard({ ...ids, at, said: [...new Set([transcript, ...alternatives])], ideal: fill(s.ideal), missed: rec.missed, disputed: false })
    addResult({ ...ids, at, score: g.score, pass: g.pass, statuses: g.elements.map((e) => e.status), kinds: g.elements.map((e) => e.element.kind), ...seen.current, attempt: now.current.tries + 1, typed })
    setGrade(g); setRecording(blob); setPhase('result'); setTries((n) => n + 1)
    cbs.current.onGraded?.(s, g, now.current.tries + 1)
    const mine = run.current
    if (g.pass) {
      if (now.current.cfg.handsFree) void wait(3200).then(() => { if (run.current === mine && now.current.phase === 'result') void next() })
      return
    }
    // A wrong or missing readback gets what it would get in the air: the controller says it again.
    const slip = g.elements.find((e) => e.status === 'wrong' && e.element.weight === 'critical' && READBACK.has(e.element.kind))
      ?? g.elements.find((e) => e.status === 'missing' && e.element.weight === 'critical' && READBACK.has(e.element.kind))
    const src = [...steps.slice(0, i)].reverse().find((x) => x.type === 'hear' && x.role !== 'traffic')
    const direct = steps[i - 1]?.type === 'hear'
    if (!slip || !direct || src?.type !== 'hear' || ['atis', 'traffic', 'crew', 'company'].includes(src.role)) return
    const rest = src.text.replace(/^\{cs\},?\s*/i, '').replace(new RegExp(`^${src.station},?\\s*`, 'i'), '')
    setReissue({ station: src.station, text: slip.status === 'wrong' ? `{cs}, negative. I say again, ${rest}` : `{cs}, I say again, ${rest}`, again: src })
    const again: HearStep = { ...src, say: undefined, text: slip.status === 'wrong' ? `{cs}, negative. I say again, ${rest}` : `{cs}, I say again, ${rest}` }
    // Use the re-issue if there's a voice for it, otherwise replay the original.
    void Promise.all([audio.isVoiced(line(again)), wait(900)]).then(([voiced]) => { if (run.current === mine && now.current.phase === 'result') void transmit(voiced ? again : src) })
  }, [aircraft, cs, fill, line, next, transmit])

  /** "I said it right": the try is taken back and the flight goes on. */
  const misheard = useCallback(() => {
    const s = now.current.steps[now.current.i], m = lastMiss.current
    if (!m || s.type !== 'talk') return
    const ids = cbs.current.recordAs(s)
    withdrawResult(m.at, ids.scenarioId, ids.stepId); disputeHeard(m.at); lastMiss.current = null
    best.current.set(s.id, m.before?.pass ? m.before : { stepId: s.id, score: 100, pass: true, missed: [], kinds: [], misheard: true })
    cbs.current.onMisheard?.(s, now.current.tries)
    void next()
  }, [next])

  /* ---------- the key ---------- */
  const keyDown = useCallback(async () => {
    const p = now.current.phase
    if (now.current.steps[now.current.i]?.type !== 'talk' || (p !== 'ready' && p !== 'result') || mic.current) return
    const m = micState()
    if (!m.ok) { setMicDown(m.reason ?? ''); setTyped(true); setPhase('ready'); return }
    quiet(); void audio.unlockAudio().catch(() => {})
    const h: { s: ListenSession | null; released: boolean } = { s: null, released: false }
    mic.current = h
    setGrade(null); setReissue(null); setNote(''); setLive(''); setOpen(false); setPhase('sending')
    try {
      const s = await listen({ onLevel: (l) => { if (mic.current === h) level.set(l) }, onPartial: (t) => { if (mic.current === h) setLive(t) } })
      if (mic.current !== h) { s.cancel(); return }
      if (h.released) { s.cancel(); mic.current = null; level.set(0); setPhase('ready'); setNote('The microphone is on now. Hold the key and talk.'); return }
      h.s = s; setOpen(true); setMicDown('')
    } catch (e) {
      if (mic.current === h) mic.current = null
      level.set(0); setPhase('ready'); setMicDown(micProblem(e)); setTyped(true)
    }
  }, [quiet])

  const keyUp = useCallback(async (cancel = false) => {
    const h = mic.current
    if (!h) return
    if (!h.s) { h.released = true; return }
    mic.current = null
    if (cancel) { h.s.cancel(); level.set(0); setPhase('ready'); return }
    setPhase('grading'); level.set(0)
    const mine = run.current
    try {
      const r = await h.s.stop()
      if (run.current !== mine) return
      if (!r.transcript.trim()) { setPhase('ready'); setNote(r.message ?? 'Nothing came through. Keep the key down until you finish talking.') }
      else { setLive(r.transcript); judge(r.transcript, r.alternatives ?? [], r.durationMs, r.recording) }
    } catch { if (run.current === mine) { setPhase('ready'); setNote('That one didn’t come through. Try it again, or type it.') } }
  }, [judge])

  const sendTyped = useCallback((t: string) => { if (t.trim()) { quiet(); setLive(t); judge(t.trim(), [], undefined, undefined, true) } }, [judge, quiet])
  const retry = useCallback(() => { quiet(); setGrade(null); setReissue(null); setLive(''); setNote(''); setPhase('ready') }, [quiet])
  const choose = useCallback((n: number) => { if (now.current.phase === 'deciding') { setChoice(n); setPhase('decided') } }, [])

  useEffect(() => {
    if (noBrief) start()
    return () => { run.current++; mic.current?.s?.cancel(); mic.current = null; audio.stopSpeaking(); level.set(0); setOnAir(false) }
  }, []) // eslint-disable-line

  // Updates wait while anyone is talking.
  useEffect(() => { setOnAir(!!talking || phase === 'sending' || phase === 'grading' || phase === 'hearing') }, [talking, phase])

  // Leaving the app mid-call closes the mic rather than leaving it open.
  useEffect(() => {
    const f = () => { if (document.hidden && mic.current) void keyUp(true) }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [keyUp])

  const m = micState()
  return {
    i, step, phase, talking, fetching, silent, words, live, grade, reissue, recording, choice, note, tries, support, showSupport, hint, showHint, open, cs, steps, fill, heardBefore, forYou,
    typing: typed || cfg.typing || !m.ok, canTalk: m.fixable, setTyped: (on: boolean) => { if (!on) { setMicDown(''); audio.resetMic() } setTyped(on) }, micReason: micDown || (m.ok ? '' : m.reason ?? ''),
    start, next, restart, sayAgain, keyDown, keyUp, canDispute: phase === 'result' && !!lastMiss.current, misheard, sendTyped, retry, choose, quiet,
  }
}
export type Flight = ReturnType<typeof useFlight>
