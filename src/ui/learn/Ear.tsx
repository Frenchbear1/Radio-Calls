import { useEffect, useMemo, useRef, useState } from 'react'
import { earRung } from '../../learn'
import { EAR_RUNGS, makeRound } from '../../learn/ear'
import { addResult } from '../../store/results'
import { Button, Icon } from '../kit'
import { audio } from '../session/deps'
import { Hearing } from './Copy'
import { AWAY, Choices, Foot, Frame, Title, useCallsign } from './parts'
import { useVoice } from './useVoice'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export function Ear() {
  const [on, setOn] = useState(false)
  const [round, setRound] = useState(0)
  const [seed] = useState(() => Math.floor(Date.now() % 1e9))
  const cs = useCallsign(), rung = earRung()
  const info = { state: AWAY, chart: 'sectional' as const, zoom: 10, icon: 'single' as const, who: null }
  if (!on) return (
    <Frame title="Pick out your callsign" info={info} foot={<Foot label="Start" onClick={() => { void audio.unlockAudio().catch(() => {}); setOn(true) }} />}>
      <Title>You are {cs.callsign}</Title>
      <p className="ln-text">Approach is talking to several aircraft. Tap the button when you hear your callsign, then say what they told you to do. Sometimes none of it is for you.</p>
      <p className="situation">You’re at step {rung + 1} of {EAR_RUNGS.length}: {EAR_RUNGS[rung].note.toLowerCase()}.</p>
    </Frame>
  )
  return <Round key={round} rung={rung} seed={seed + round} onNext={() => setRound(round + 1)} />
}

function Round({ rung: now, seed, onNext }: { rung: number; seed: number; onNext: () => void }) {
  const [rung] = useState(now)
  const cs = useCallsign()
  const r = useMemo(() => makeRound(rung, seed, cs), [rung, seed, cs])
  const voice = useVoice()
  const [n, setN] = useState(0)
  const [tap, setTap] = useState<number | null>(null)
  const [over, setOver] = useState(false)
  const [pick, setPick] = useState<number | null>(null)
  const now2 = useRef({ n, tap }); now2.current = { n, tap }
  const alive = useRef(true)
  const log = (heard: boolean, got: boolean | null) => addResult({
    scenarioId: `ear:${rung}`, stepId: 'round', at: Date.now(), score: heard && got !== false ? 100 : heard ? 50 : 0, pass: heard && got !== false,
    statuses: [heard ? 'hit' : 'wrong'], kinds: ['callsign'], support: 'none', hint: false, attempt: 1, typed: false,
  })
  useEffect(() => {
    alive.current = true
    void (async () => {
      await wait(600)
      for (let k = 0; k < r.lines.length; k++) {
        if (!alive.current) return
        setN(k); now2.current.n = k
        const l = r.lines[k]
        if (!(await voice.play({ text: l.text, role: l.role, station: l.station, cs: l.cs }, EAR_RUNGS[rung].rate))) return
        // A moment to react before it moves on. Tapping ends the round once that call is finished.
        await wait(700)
        if (!alive.current) return
        if (now2.current.tap !== null) break
      }
      setOver(true)
      if (now2.current.tap !== r.mine) log(false, null)
      else if (r.mine === null) log(true, null)
    })()
    return () => { alive.current = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const mine = () => { if (tap === null && !over) { setTap(n); now2.current.tap = n } }

  const info = { state: AWAY, chart: 'sectional' as const, zoom: 10, icon: 'single' as const, who: voice.on ? 'them' as const : null, from: { lat: 26.5362, lon: -81.7552 } /* Fort Myers Approach works from RSW */ }
  if (!over) return (
    <Frame title="Pick out your callsign" tall={false} info={info} foot={<Button look="primary" size="large" wide onClick={mine} disabled={tap !== null}>{tap !== null ? 'Got it' : 'That’s me'}</Button>}>
      <Title>You are {cs.callsign}</Title>
      <Hearing station="Fort Myers Approach" on={voice.on} passing={voice.passing} />
      <p className="sr-only" role="status">Call {n + 1} of {r.lines.length}</p>
      <div className="ticks" aria-hidden="true">{r.lines.map((_, k) => <i key={k} data-s={k < n ? 'past' : k === n ? 'now' : undefined} />)}</div>
    </Frame>
  )
  const right = tap === r.mine
  const said = (k: number) => r.lines[k].text.replaceAll('{CS}', r.lines[k].cs.callsign).replaceAll('{cs}', r.lines[k].cs.short ?? r.lines[k].cs.callsign)
  const needPick = right && r.mine !== null
  return (
    <Frame title="Pick out your callsign" info={info} foot={<Foot label="Next round" onClick={onNext} disabled={needPick && pick === null} quiet={{ label: 'Stop here', href: '#/learn' }} />}>
      <Title>{needPick ? 'What did they tell you?' : right ? 'Right, none of it was for you' : r.mine === null ? 'None of those was for you' : tap === null ? 'One of those was yours' : 'That one wasn’t yours'}</Title>
      {needPick && <Choices chosen={pick} onChoose={(k) => { setPick(k); log(true, r.choices[k] === r.answer) }}
        options={r.choices.map((t) => ({ text: t, correct: t === r.answer, why: t === r.answer ? '' : 'That was for someone else, or nobody.' }))} />}
      {voice.on && <Hearing station="Fort Myers Approach" on passing={voice.passing} />}
      {!right && tap !== null && <div className="line line-them"><b>You tapped on</b><p>{said(tap)}</p></div>}
      {!right && r.mine !== null && <div className="line line-them"><b>Yours was</b><p>{said(r.mine)}</p></div>}
      {right && r.mine === null && <p className="ln-text"><Icon name="check" className="c-good ln-tick" />Waiting is half the skill.</p>}
      {(!right || pick !== null) && r.mine !== null && <Button icon="replay" onClick={() => { const l = r.lines[r.mine!]; void voice.play({ text: l.text, role: l.role, station: l.station, cs: l.cs }) }}>Hear it again</Button>}
    </Frame>
  )
}
