import { useEffect, useRef, useState } from 'react'
import type { GradeResult, Level, TalkStep } from '../../core/types'
import { useStore, callsignFor, validTail } from '../../store'
import { findAirport } from '../../map/data'
import { Button, Field, Icon, Mark, TextButton } from '../kit'
import { audio, core, type ListenSession } from '../session/deps'
import { listen, micProblem, micState } from '../session/mic'
import { setPrefs, usePrefs } from '../settings/prefs'
import { go } from '../shell/router'
import './welcome.css'

const GOALS: { id: Level; label: string; about: string }[] = [
  { id: 'private', label: 'Private', about: 'Taxi, pattern, airspace, flight following' },
  { id: 'instrument', label: 'Instrument', about: 'Clearances, holds, approaches' },
  { id: 'commercial', label: 'Commercial or instructor', about: 'Survey, tow, multi-engine, teaching flights' },
  { id: 'atp', label: 'Airline transport', about: 'Ramp to gate, RNAV arrivals, oceanic' },
]

export default function Welcome() {
  const [at, setAt] = useState(0)
  const finish = useStore((s) => s.finishWelcome)
  const title = useRef<HTMLDivElement>(null)
  const done = () => { finish(); go('/') }
  const next = () => (at < 2 ? setAt(at + 1) : done())
  useEffect(() => { if (at) title.current?.querySelector<HTMLElement>('h1')?.focus() }, [at])
  return (
    <div className="wl" ref={title}>
      <header className="wl-top"><b>Radio Calls</b><TextButton onClick={done}>Skip setup</TextButton></header>
      {at === 0 ? <Goal onNext={next} /> : at === 1 ? <Aircraft onNext={next} onBack={() => setAt(0)} /> : <Mic onNext={next} onBack={() => setAt(1)} />}
    </div>
  )
}

function Goal({ onNext }: { onNext: () => void }) {
  const goal = usePrefs((s) => s.goal) || 'private'
  return <>
    <div className="wl-body">
      <h1 tabIndex={-1}>Practice radio calls out loud</h1>
      <p>A controller talks, you answer, and you see what was right and what was missing. What are you working on?</p>
      <div className="wl-goals" role="radiogroup" aria-label="What you’re working on">
        {GOALS.map((g) => <label key={g.id} data-on={g.id === goal || undefined}><input className="sr-only" type="radio" name="goal" checked={g.id === goal} onChange={() => setPrefs({ goal: g.id })} /><i aria-hidden="true" /><span><b>{g.label}</b><small>{g.about}</small></span></label>)}
      </div>
    </div>
    <footer className="wl-foot"><Button look="primary" size="large" onClick={() => { setPrefs({ goal }); onNext() }}>Next</Button></footer>
  </>
}

function Aircraft({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const { settings, set } = useStore()
  const home = usePrefs((s) => s.home)
  const [tail, setTail] = useState(settings.tail), [make, setMake] = useState(settings.make), [field, setField] = useState(home)
  const [bad, setBad] = useState<{ tail?: string; home?: string }>({})
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = tail.trim().toUpperCase(), h = field.trim().toUpperCase(), err: typeof bad = {}
    if (t && !validTail(t)) err.tail = 'That isn’t a US N-number. It looks like N738VT: up to five characters after the N, never I or O.'
    let id = h
    if (h) {
      setBusy(true)
      try { const a = await findAirport(h); if (a) id = a.id; else err.home = `No US airport called ${h}. Use its code, such as KAPF or X01.` } catch { /* can't check offline: keep what was typed */ }
      setBusy(false)
    }
    setBad(err)
    if (err.tail || err.home) return
    set({ tail: t && !t.startsWith('N') ? `N${t}` : t, make: make.trim() }); setPrefs({ home: id }); onNext()
  }
  return <form style={{ display: 'contents' }} onSubmit={(e) => void save(e)} noValidate>
    <div className="wl-body">
      <h1 tabIndex={-1}>What do you fly?</h1>
      <p>All optional. Scenarios will use your callsign, and route planning will start from your airport.</p>
      <div className="wl-fields">
        <div className="wl-pair">
          <Field label="N-number" placeholder="N738VT" value={tail} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={7} error={bad.tail} onChange={(e) => setTail(e.target.value.toUpperCase())} />
          <Field label="Said as" placeholder="Skyhawk" value={make} autoCapitalize="words" autoComplete="off" maxLength={20} help="The type you say before it" onChange={(e) => setMake(e.target.value)} />
        </div>
        <Field label="Home airport" placeholder="KAPF" value={field} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={5} error={bad.home} onChange={(e) => setField(e.target.value.toUpperCase())} />
      </div>
    </div>
    <footer className="wl-foot"><TextButton onClick={onBack}>Back</TextButton><Button look="primary" size="large" type="submit" disabled={busy}>{tail || make || field ? 'Next' : 'Next, leave blank'}</Button></footer>
  </form>
}

const SKYHAWK = { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'Cessna 172S', icon: 'single' as const, customisable: true }
const CHECK: TalkStep = {
  id: 'check', type: 'talk', to: 'Naples Ground', situation: 'You want to know that your radio works.', ideal: 'Naples Ground, {CS}, radio check.', hint: '', refs: [],
  elements: [
    { kind: 'facility', value: 'Naples Ground', label: 'Who you’re calling', weight: 'standard' },
    { kind: 'callsign', label: 'Your callsign', weight: 'critical' },
    { kind: 'phrase', any: ['radio check', 'mic check', 'how do you hear', 'how do you read'], label: 'Radio check', weight: 'critical' },
  ],
}

function Mic({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const { settings, set } = useStore()
  const cs = callsignFor(SKYHAWK, settings)
  const [phase, setPhase] = useState<'ready' | 'on' | 'reading'>('ready')
  const [result, setResult] = useState<GradeResult | null>(null)
  const [note, setNote] = useState('')
  const m = micState()
  const bar = useRef<HTMLElement>(null)
  const held = useRef<{ s: ListenSession | null; at: number; end: boolean } | null>(null)
  const meter = (l: number) => { if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, l)})` }
  useEffect(() => () => { held.current?.s?.cancel(); held.current = null }, [])

  const finish = async () => {
    const h = held.current
    if (!h) return
    if (!h.s) { h.end = true; return }
    held.current = null; setPhase('reading'); meter(0)
    try {
      const r = await h.s.stop()
      if (!r.transcript.trim()) setNote('Nothing came through. Hold the key the whole time you’re talking.')
      else setResult([r.transcript, ...(r.alternatives ?? [])].map((t) => core.grade(t, CHECK, { aircraft: { ...SKYHAWK, ...cs } }, { durationMs: r.durationMs })).reduce((a, b) => (b.score > a.score ? b : a)))
    } catch { setNote('That one didn’t come through. Try it again.') }
    setPhase('ready')
  }
  const start = async () => {
    if (held.current || phase !== 'ready') return
    const h = { s: null as ListenSession | null, at: performance.now(), end: false }
    held.current = h; setResult(null); setNote(''); setPhase('on')
    void audio.unlockAudio().catch(() => {})
    try {
      const s = await listen({ onLevel: meter })
      if (held.current !== h) { s.cancel(); return }
      if (h.end) { s.cancel(); held.current = null; meter(0); setPhase('ready'); setNote('The microphone is on now. Hold the key and say the call.'); return }
      h.s = s
    } catch (e) { if (held.current === h) held.current = null; meter(0); setPhase('ready'); setNote(micProblem(e)) }
  }
  // A quick tap keeps it open until the next tap, as the radio itself does.
  const down = () => { if (held.current) void finish(); else void start() }
  const up = () => { const h = held.current; if (h && performance.now() - h.at > 350) void finish() }
  return <>
    <div className="wl-body">
      <h1 tabIndex={-1}>Check your microphone</h1>
      {m.ok ? <>
        <p>Hold the key and say this:</p>
        <p className="wl-call">{core.fillCallsign(CHECK.ideal, cs)}</p>
        <div className="wl-key">
          <button type="button" aria-label={phase === 'on' ? 'Stop talking' : 'Hold to talk'} data-on={phase === 'on' || undefined} disabled={phase === 'reading'}
            onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); down() } }} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); down() } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); up() } }}><Icon name="mic" size={34} /></button>
          <div className="wl-level"><p>{phase === 'on' ? 'Listening. Let go when you’ve finished.' : phase === 'reading' ? 'Checking your call' : result ? 'Hold to try again' : 'Hold to talk, or tap once to start and once to stop'}</p><div className="wl-bar" aria-hidden="true"><i ref={bar} /></div></div>
        </div>
        <div role="status">
          {note && <p className="wl-warn"><Icon name="caution" />{note}</p>}
          {result && <div className="wl-res"><h2>{result.pass ? 'That works. The call was complete.' : 'The microphone works. The call was missing something.'}</h2>
            <ul>{result.elements.map((e) => <li key={e.element.label}><Mark status={e.status}>{e.status === 'hit' ? e.element.label : e.status === 'wrong' ? `Wrong: ${e.element.label.toLowerCase()}` : `Missing: ${e.element.label.toLowerCase()}`}</Mark></li>)}</ul></div>}
        </div>
      </> : <><p>You can still practice by typing your calls.</p><p className="wl-warn"><Icon name="micOff" />{m.reason}</p></>}
    </div>
    <footer className="wl-foot"><TextButton onClick={onBack}>Back</TextButton>
      <Button look={result || !m.ok ? 'primary' : 'plain'} size="large" onClick={() => { if (!m.ok) set({ typing: true }); onNext() }}>{result ? 'Go to your first scenario' : m.ok ? 'Skip the check' : 'Continue and type'}</Button></footer>
  </>
}
