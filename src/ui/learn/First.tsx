import { useCallback, useEffect, useRef, useState } from 'react'
import { fillCallsign } from '../../core'
import { addResult } from '../../store/results'
import { setOnAir } from '../shell/busy'
import { Icon, TextButton } from '../kit'
import { audio, type ListenSession } from '../session/deps'
import { Key } from '../session/Key'
import { level, listen, micProblem, micState } from '../session/mic'
import { Foot, Frame, Title, useCallsign, AWAY } from './parts'
import { useVoice } from './useVoice'

const LINES = [
  { say: 'Radio check.', to: 'Two words to start' },
  { say: '{CS}.', to: 'Your callsign, a character at a time' },
  { say: 'Naples Ground, {CS}.', to: 'Who you’re calling, then who you are' },
  { say: 'Naples Ground, {CS}, ready to taxi.', to: 'Add what you want' },
  { say: 'Naples Ground, {CS}, student pilot, at the general aviation ramp, ready to taxi.', to: 'A whole call. Reading it is fine' },
]
/** For anyone who dreads the microphone: hear it, say the same thing, no marks. */
export function First() {
  const cs = useCallsign()
  const [at, setAt] = useState(-1)
  const [heard, setHeard] = useState<string | null>(null)
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const voice = useVoice()
  const mic = useRef<{ s: ListenSession | null } | null>(null)
  const m = micState()
  const line = LINES[at], text = line ? fillCallsign(line.say, cs) : ''

  const play = useCallback((n: number) => { void voice.play({ text: LINES[n].say, role: 'pilot', station: 'You', cs }, 0.9) }, [voice.play, cs]) // eslint-disable-line
  const go = (n: number) => { setHeard(null); setNote(''); setAt(n); if (n < LINES.length) play(n); else { voice.stop(); addResult({ scenarioId: 'warmup:first', stepId: 'all', at: Date.now(), score: 100, pass: true, statuses: [], kinds: [], support: 'script', hint: false, attempt: 1, typed: false }) } }
  useEffect(() => () => { mic.current?.s?.cancel(); mic.current = null; level.set(0); setOnAir(false) }, [])

  const down = async () => {
    voice.stop(); void audio.unlockAudio().catch(() => {})
    const h: { s: ListenSession | null } = { s: null }
    mic.current = h; setOn(true); setHeard(null); setNote(''); setOnAir(true)
    try {
      const s = await listen({ onLevel: (l) => { if (mic.current === h) level.set(l) } })
      if (mic.current !== h) s.cancel(); else h.s = s
    } catch (e) { if (mic.current === h) mic.current = null; setOn(false); setOnAir(false); level.set(0); setNote(micProblem(e)) }
  }
  const up = async (cancel = false) => {
    const h = mic.current; mic.current = null
    setOn(false); level.set(0); setOnAir(false)
    if (!h?.s) { if (h) setNote('The microphone is on now. Hold the key and talk.'); return }
    if (cancel) { h.s.cancel(); return }
    setBusy(true)
    try { const r = await h.s.stop(); if (r.transcript.trim()) setHeard(r.transcript); else setNote('Nothing came through. Keep the key down until you finish talking.') } catch { setNote('That one didn’t come through. Try it again.') } finally { setBusy(false) }
  }
  const info = { state: { ...AWAY, lat: 26.1525, lon: -81.7797, altFt: 8, phase: 'ramp' as const }, chart: 'sectional' as const, zoom: 13, icon: 'single' as const, who: on ? 'you' as const : null }

  if (at < 0) return (
    <Frame title="Say it with them" info={info} foot={<Foot label="Start" onClick={() => { void audio.unlockAudio().catch(() => {}); go(0) }} />}>
      <Title>Five short calls, no marks</Title>
      <p className="ln-text">Most people dread the mic at first. You’ll hear a call, then you say the same thing. Nobody is listening, nothing is scored, and the words stay on screen.</p>
      {!m.ok && <p className="note">{m.reason} You can still do this one: say each call out loud and tap Next.</p>}
    </Frame>
  )
  if (at >= LINES.length) return (
    <Frame title="Say it with them" info={info} foot={<Foot label="Next: Before you press the key" href="#/learn/lesson/key" quiet={{ label: 'Go through them again', onClick: () => go(0) }} />}>
      <Title>That last one was a real call</Title>
      <p className="ln-text">It’s what you’d say to ground on a first lesson. Come back here any time you want to settle in before a flight.</p>
    </Frame>
  )
  const said = heard !== null
  return (
    <Frame title="Say it with them" info={info} at={at} of={LINES.length} foot={
      <div className="foot-row ln-key">
        <button type="button" className="slot" onClick={() => play(at)} disabled={on || busy}><Icon name="replay" size={24} /><span>Hear it</span></button>
        {m.ok ? <Key on={on} busy={busy} enabled={!busy} label={on ? 'Stop transmitting' : 'Transmit'} onDown={() => void down()} onUp={(c) => void up(c)} /> : <span className="ln-nokey" />}
        <button type="button" className="slot" data-strong={said || !m.ok || undefined} onClick={() => go(at + 1)} disabled={on || busy}><Icon name="forward" size={24} /><span>{said || !m.ok ? 'Next' : 'Skip'}</span></button>
      </div>}>
      <Title>{line.to}</Title>
      <div className="line line-you ln-big"><b>{voice.on ? 'Listen first' : on ? 'You’re on the air' : 'Now you'}</b><p>{text}</p></div>
      {said && <div className="ln-heard" role="status"><p><Icon name="check" size={18} className="c-good" /> That went out. It came through as:</p><p className="ln-text">{heard}</p></div>}
      {note && <p className="note" role="status">{note}</p>}
      {said && <TextButton onClick={() => { setHeard(null); play(at) }}>Hear it and say it again</TextButton>}
    </Frame>
  )
}
