import { useEffect, useMemo, useRef, useState } from 'react'
import type { LatLon, Scenario } from '../../core/types'
import { useStore, callsignFor } from '../../store'
import { Button, Empty, Row, Screen } from '../kit'
import { go } from '../shell/router'
import { core, type DrillInfo } from './deps'
import { drillPlace } from './drillPlace'
import { Radio } from './Radio'
import { Stage } from './Stage'
import { useFlight, type Placed } from './useFlight'

const PLANE: Scenario['aircraft'] = { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'Cessna 172S', icon: 'single', customisable: true }
const MADE_UP = 'Taxi routes, frequencies and codes in drills are made up.'
const MIXED: DrillInfo = { kind: 'mixed', title: 'Mixed', summary: 'Any of them, in any order', level: 'private' }

export default function Drills({ params }: { params: string[] }) {
  const stats = useStore((s) => s.drills)
  const kind = params[0]
  const info = kind === 'mixed' ? MIXED : core.DRILL_KINDS.find((k) => k.kind === kind)
  if (kind && info) return <Run key={kind} info={info} />
  // Least accurate first once there's something to go on.
  const weakest = [...core.DRILL_KINDS].filter((k) => stats[k.kind]?.tries >= 3).sort((a, b) => stats[a.kind].passes / stats[a.kind].tries - stats[b.kind].passes / stats[b.kind].tries)[0]
  return (
    <Screen title="Drills" intro="A controller talks, you read it back, and the next one comes. Good for five minutes a day."
      actions={core.DRILL_KINDS.length > 0 && <Button look="primary" href={`#/drills/${weakest?.kind ?? 'mixed'}`}>{weakest ? `Work on ${weakest.title.toLowerCase()}` : 'Start mixed drill'}</Button>}>
      {core.DRILL_KINDS.length === 0 ? <Empty title="Drills aren’t here yet" action={<Button href="#/scenarios">Fly a scenario</Button>} /> : (
        <ul className="k-rows">
          {[MIXED, ...core.DRILL_KINDS].map((k) => {
            const s = stats[k.kind]
            return <li key={k.kind}><Row href={`#/drills/${k.kind}`} title={k.title} detail={k.summary}
              trailing={s?.tries ? <span className="drill-stat"><b className="nums">{Math.round((100 * s.passes) / s.tries)}%</b><span>of {s.tries}, best run {s.best}</span></span> : <span>New</span>} /></li>
          })}
        </ul>
      )}
      <p className="drill-note">{MADE_UP}</p>
    </Screen>
  )
}

function Run({ info }: { info: DrillInfo }) {
  const { tail, make } = useStore((s) => s.settings)
  const addDrill = useStore((s) => s.addDrill), dropDrill = useStore((s) => s.dropDrill)
  const cs = useMemo(() => callsignFor(PLANE, { tail, make }), [tail, make])
  const seed = useRef(Math.floor(Date.now() % 1e9))
  const kinds = useRef(new Map<string, string>())
  const spots = useRef(new Map<string, { from?: LatLon; zoom: number }>())
  const pair = (n: number): Placed[] => {
    const k = info.kind === 'mixed' ? core.DRILL_KINDS[Math.floor(Math.random() * core.DRILL_KINDS.length)].kind : info.kind
    const d = core.makeDrill(k, seed.current++, cs)
    const { state, freq, from, zoom } = drillPlace(d)
    spots.current.set(`h${n}`, { from, zoom }); spots.current.set(`t${n}`, { from, zoom })
    kinds.current.set(`t${n}`, k)
    return [{ ...d.hear, id: `h${n}`, state, freq }, { ...d.talk, id: `t${n}`, state, freq }]
  }
  const [steps, setSteps] = useState<Placed[]>(() => [...pair(0), ...pair(1)])
  const [streak, setStreak] = useState(0)
  const [tally, setTally] = useState({ n: 0, ok: 0 })
  const run = useRef(0), before = useRef(0)
  const f = useFlight({
    aircraft: PLANE, cs, steps, noBrief: true, recordAs: (t) => ({ scenarioId: `drill:${kinds.current.get(t.id) ?? info.kind}`, stepId: 'readback' }),
    onStep: (i) => { if (i >= steps.length - 3) setSteps((s) => [...s, ...pair(s.length / 2)]) },
    // Only the first go at each one counts.
    onGraded: (step, g, attempt) => {
      if (attempt > 1) return
      before.current = run.current
      run.current = g.pass ? run.current + 1 : 0
      setStreak(run.current); setTally((t) => ({ n: t.n + 1, ok: t.ok + (g.pass ? 1 : 0) }))
      const k = kinds.current.get(step.id) ?? info.kind
      addDrill(k, g.pass, run.current)
      if (info.kind === 'mixed') addDrill('mixed', g.pass, run.current)
    },
    onMisheard: (step, attempt) => {
      if (attempt > 1) return
      run.current = before.current
      setStreak(run.current); setTally((t) => ({ ...t, n: t.n - 1 }))
      dropDrill(kinds.current.get(step.id) ?? info.kind)
      if (info.kind === 'mixed') dropDrill('mixed')
    },
  })
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) go('/drills') }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  return (
    <Stage title={info.title} exit={{ label: 'End this drill', to: '/drills' }}
      info={{ state: f.step.state, chart: 'sectional', zoom: spots.current.get(f.step.id)?.zoom ?? 10, icon: 'single', who: f.phase === 'sending' ? 'you' : f.talking ? 'them' : null, from: f.talking ? spots.current.get(f.step.id)?.from : undefined }}>
      <Radio f={f} endLabel="Next" status={<>
        <p className="tally nums"><span><b>{streak}</b> in a row</span>{tally.n > 0 && <span>{tally.ok} of {tally.n} right</span>}</p>
        {f.i < 2 && <p className="tally">{MADE_UP}</p>}
      </>} />
    </Stage>
  )
}
