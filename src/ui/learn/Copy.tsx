import { useEffect, useMemo, useRef, useState } from 'react'
import { copyRung } from '../../learn'
import { RUNGS } from '../../learn/ladder'
import { Button, Icon, TextButton } from '../kit'
import { audio, core } from '../session/deps'
import { cityAt, drillPlace } from '../session/drillPlace'
import { Radio } from '../session/Radio'
import { Stage } from '../session/Stage'
import { useFlight, type Placed } from '../session/useFlight'
import { AWAY, Foot, Frame, Title, useCallsign } from './parts'
import { useVoice } from './useVoice'

const SHORT = [
  ['Climb, descend', 'An arrow up or down'], ['Cleared', 'C'], ['As filed', 'AF'], ['Radar vectors', 'RV'], ['Maintain', 'M, or just the number'], ['Expect', 'EX'],
  ['Direct', 'D with an arrow through it'], ['Hold short', 'HS, underlined'], ['Runway 23 left', '23L'], ['Heading', 'H, then three digits'], ['Squawk', 'SQ'], ['Expect further clearance', 'EFC'],
]
/** Hear it, write it, read it back. */
export function Copy() {
  const [on, setOn] = useState(false)
  const [round, setRound] = useState(0)
  const [guide, setGuide] = useState(false)
  const [seed] = useState(() => Math.floor(Date.now() % 1e9))
  const rung = copyRung()
  const info = { state: AWAY, chart: 'sectional' as const, zoom: 10, icon: 'single' as const, who: null }
  if (!on) return (
    <Frame title="Copy and read back" info={info} foot={<Foot label="Start" onClick={() => { void audio.unlockAudio().catch(() => {}); setOn(true) }} quiet={{ label: guide ? 'Hide the shorthand' : 'Show me some shorthand', onClick: () => setGuide(!guide) }} />}>
      <Title>Paper and pencil ready?</Title>
      <p className="ln-text">You’ll hear a clearance once, without the words. Write down what you need, then read it back. Two right in a row and the next one is longer or faster.</p>
      <p className="situation">You’re at step {rung + 1}: {RUNGS[rung].items.toLowerCase().replace('ifr', 'IFR')}.</p>
      {guide && <><p className="ln-text">There’s no official set. Use whatever you can still read a minute later.</p>
        <dl className="ln-short">{SHORT.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></>}
    </Frame>
  )
  return <Round key={round} rung={rung} seed={seed + round} onNext={() => setRound(round + 1)} />
}

function Round({ rung: now, seed, onNext }: { rung: number; seed: number; onNext: () => void }) {
  const [rung] = useState(now)                  // grading this one may move the rung; it stays put until the next
  const cs = useCallsign()
  const spec = RUNGS[rung]
  const d = useMemo(() => core.makeDrill(spec.kinds[seed % spec.kinds.length], seed, cs), [spec, seed, cs])
  const at = useMemo(() => drillPlace(d), [d])
  const steps = useMemo<Placed[]>(() => [{ ...d.talk, id: 'readback', state: at.state, freq: at.freq }], [d, at])
  const [heard, setHeard] = useState(false)
  const voice = useVoice()
  const play = async () => { if (await voice.play({ text: d.hear.text, say: d.hear.say, role: d.hear.role, station: d.hear.station, cs }, spec.rate)) setHeard(true) }
  const first = useRef(play); first.current = play
  useEffect(() => { const t = setTimeout(() => void first.current(), 700); return () => clearTimeout(t) }, [])
  const info = { state: at.state, from: at.from, chart: 'sectional' as const, zoom: at.zoom, icon: 'single' as const, who: voice.on ? 'them' as const : null }
  if (heard) return <ReadBack steps={steps} cs={cs} rung={rung} station={d.hear.station} text={d.hear.text} replay={() => void voice.play({ text: d.hear.text, say: d.hear.say, role: d.hear.role, station: d.hear.station, cs }, spec.rate)} passing={voice.passing} talking={voice.on} quiet={voice.stop} onNext={onNext} />
  return (
    <Frame title="Copy and read back" tall={false} info={info} foot={<div className="ln-row"><Button onClick={() => void play()} icon="replay">Start it over</Button><Button look="primary" onClick={() => { voice.stop(); setHeard(true) }}>Got it</Button></div>}>
      <Title>{spec.items}</Title>
      <Hearing station={d.hear.station} on={voice.on} passing={voice.passing} />
      <p className="situation">{d.talk.situation}</p>
    </Frame>
  )
}
/** Who's talking, and the words going past when there's no recording. */
export function Hearing({ station, on, passing }: { station: string; on: boolean; passing: string }) {
  return <div className="line line-them ln-pass" aria-live="off"><b>{station}</b><p>{passing || <span className="unsaid-dim">{on ? 'Talking' : 'Stand by'}</span>}</p></div>
}
function ReadBack({ steps, cs, rung, station, text, replay, passing, talking, quiet, onNext }: { steps: Placed[]; cs: { callsign: string; short?: string }; rung: number; station: string; text: string; replay: () => void; passing: string; talking: boolean; quiet: () => void; onNext: () => void }) {
  const f = useFlight({ aircraft: { callsign: cs.callsign, short: cs.short, type: 'Cessna 172S', icon: 'single', customisable: true }, cs, steps, noBrief: true, recordAs: () => ({ scenarioId: `copy:${rung}`, stepId: 'readback' }), onDone: onNext })
  useEffect(() => { if (f.phase === 'sending') quiet() }, [f.phase, quiet])
  return (
    <Stage title="Copy and read back" exit={{ label: 'Stop here', to: '/learn' }} info={{ state: f.step.state, from: cityAt(station), chart: 'sectional', zoom: 10, icon: 'single', who: f.phase === 'sending' ? 'you' : talking ? 'them' : null }}>
      <Radio f={f} endLabel="Next one" answering={text} status={f.phase === 'result' ? undefined : <div className="ln-replay">{talking ? <Hearing station={station} on passing={passing} /> : <TextButton onClick={replay} disabled={f.phase !== 'ready'}><Icon name="replay" size={20} className="ln-inline" />Hear it again</TextButton>}</div>} />
    </Stage>
  )
}
