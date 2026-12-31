import { useEffect, useMemo, useState } from 'react'
import type { HearStep, LatLon, Scenario } from '../../core/types'
import { loadIndex, loadScenario, type ScenarioInfo } from '../../content'
import { averageOf, bestScore, callsignFor, useStore, type CallRecord } from '../../store'
import { Button, TextButton } from '../kit'
import { findAirport } from '../../map/data'
import { nextUp as pickNext } from '../progress/insight'
import { usePrefs } from '../settings/prefs'
import { Stage } from './Stage'
import { stationAt } from './stationAt'
import { zoomAlong, zoomToSee } from './zoom'
import { Radio } from './Radio'
import { Debrief } from './Debrief'
import { onlyCalls, place, useFlight, type Placed } from './useFlight'
import { useShip } from './useShip'

export default function Fly({ params }: { params: string[] }) {
  const id = params[0] ?? ''
  const [s, setS] = useState<Scenario | null | undefined>(undefined)
  const [failed, setFailed] = useState(0)
  const own = useStore((x) => x.flights.find((f) => f.id === id))
  useEffect(() => {
    let live = true
    setS(undefined)
    const get = own ? Promise.resolve(own) : import.meta.env.DEV && id === 'demo' ? import('./fixture').then((m) => m.demo) : loadScenario(id)
    get.then((x) => { if (live) setS(x ?? null) }, () => { if (live) setFailed((n) => n + 1) })
    return () => { live = false }
  }, [id, own])
  if (failed && s === undefined) return <div className="wait"><h1>This flight didn’t download</h1><p>Check your connection, then try again. Flights you’ve opened before work offline.</p><Button look="primary" onClick={() => location.reload()}>Try again</Button><TextButton href="#/scenarios">All scenarios</TextButton></div>
  if (s === undefined) return <div className="wait" aria-busy="true"><p>Opening the chart</p></div>
  if (s === null || !s.steps.length) return <div className="wait"><h1>No flight by that name</h1><p>It may have been renamed or deleted.</p><Button look="primary" href="#/scenarios">All scenarios</Button></div>
  return <Player key={s.id} s={s} planned={!!own} />
}


function Player({ s, planned }: { s: Scenario; planned: boolean }) {
  const st = useStore()
  const { tail, make } = st.settings
  const cs = useMemo(() => callsignFor(s.aircraft, { tail, make }), [s, tail, make])
  const all = useMemo(() => place(s), [s])
  const [steps, setSteps] = useState<Placed[]>(all)
  const [calls, setCalls] = useState<CallRecord[] | null>(null)
  const [nextUp, setNextUp] = useState<ScenarioInfo | null>(null)
  const [field, setField] = useState<LatLon>()
  const partial = steps !== all
  const resumeAt = st.resume?.scenarioId === s.id && st.resume.step > 0 && st.resume.step < all.length ? st.resume.step : 0
  const [startAt, setStartAt] = useState(resumeAt)

  useEffect(() => { findAirport(s.place.airport).then((a) => a && setField({ lat: a.lat, lon: a.lon }), () => {}) }, [s])

  // A flight you planned is flown in real time, start to finish
  const own = useShip({ aircraft: s.aircraft, steps, route: s.route, startAt, real: planned && !partial })
  const f = useFlight({
    aircraft: s.aircraft, cs, steps, startAt, onEnter: own.enter, recordAs: (t) => ({ scenarioId: s.id, stepId: t.id }),
    onStep: (i) => { if (!partial) st.setResume({ scenarioId: s.id, title: s.title, step: i, at: Date.now() }) },
    onDone: (c) => {
      setCalls(c)
      const score = averageOf(steps.filter((x) => x.type === 'talk').map((x) => x.id), c)
      // Picking up half way isn't a full flight, so it doesn't set a best score.
      if (c.length && score !== null) st.addAttempt({ scenarioId: s.id, title: s.title, at: Date.now(), score, calls: c, partial: partial || startAt > 0 || undefined })
      if (!partial) st.setResume(null)
      loadIndex().then((list) => setNextUp(pickNext(list.filter((x) => x.id !== s.id), useStore.getState().attempts, null, usePrefs.getState().goal || s.level)?.info ?? null), () => {})
    },
  })
  // New set of steps: fly it from the top once React has it.
  const [go, setGo] = useState(0)
  useEffect(() => { if (go) f.restart() }, [go]) // eslint-disable-line
  const again = (next: Placed[]) => { setCalls(null); setStartAt(0); setSteps(next); setGo((n) => n + 1) }

  const talking: HearStep | null = f.talking
  const them = talking ? stationAt(talking.role, talking.station, field) : undefined
  const best = bestScore(st.attempts, s.id)

  const brief = (
    <>
      <div className="radio-body">
        <h2 className="brief-title">{s.title}</h2>
        <p className="situation">{f.fill(s.brief)}</p>
        <dl className="brief-facts">
          <div><dt>You are</dt><dd>{cs.callsign}, {s.aircraft.type}</dd></div>
          <div><dt>At</dt><dd>{s.place.name} ({s.place.airport})</dd></div>
          <div><dt>Takes</dt><dd>about {s.minutes} {s.minutes === 1 ? 'minute' : 'minutes'}{best !== null ? `. Your best is ${best}` : ''}</dd></div>
        </dl>
        <p className="brief-small">Practice only. Frequencies and procedures checked {when(s.asOf)}; use current charts to fly.</p>
      </div>
      <footer className="debrief-foot">
        <Button look="primary" size="large" wide onClick={f.start}>{startAt ? 'Pick up where you left off' : 'Start'}</Button>
        <div className="debrief-more">
          {startAt > 0 && <TextButton onClick={() => { setStartAt(0); f.restart() }}>Start from the top</TextButton>}
          {f.micReason ? <span className="brief-small">{f.micReason}</span> : !st.settings.typing && <TextButton icon="keyboard" onClick={() => { st.set({ typing: true }); f.start() }}>I’d rather type</TextButton>}
        </div>
      </footer>
    </>
  )
  return (
    <Stage title={s.title} exit={{ label: 'Leave this flight', to: '/scenarios' }} tall={!!calls}
      info={{ state: own.seen.state, own: own.ship, route: s.route, chart: s.place.chart, zoom: own.real ? zoomAlong(s.place.zoom, own.seen.state, s.route) : zoomToSee(s.place.zoom, f.step.state, field), icon: s.aircraft.icon, who: f.phase === 'sending' ? 'you' : talking ? 'them' : null, from: them, traffic: { scenario: s, step: f.phase === 'moving' ? steps[Math.max(0, f.i - 1)].id : f.step.id, speaking: talking?.id } }}>
      {calls ? <Debrief scenario={s} steps={steps} calls={calls} nextUp={nextUp} fill={f.fill} missedOnly={partial} onAgain={() => again(all)}
        onMissed={() => again(onlyCalls(steps, new Set(steps.filter((x) => x.type === 'talk' && !calls.find((c) => c.stepId === x.id)?.pass).map((x) => x.id))))} />
        : <Radio f={f} trip={own} brief={brief} endLabel="Debrief" status={<Ticks n={steps.length} at={f.i} />} />}
    </Stage>
  )
}

function Ticks({ n, at }: { n: number; at: number }) {
  return <div className="ticks" role="progressbar" aria-label="Progress through the flight" aria-valuemin={1} aria-valuemax={n} aria-valuenow={at + 1} aria-valuetext={`Step ${at + 1} of ${n}`}>{Array.from({ length: n }, (_, k) => <i key={k} data-s={k < at ? 'past' : k === at ? 'now' : undefined} />)}</div>
}
const when = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m ? new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : ym }
