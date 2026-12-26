import { useEffect, useMemo, useRef, useState } from 'react'
import type { LatLon, Scenario } from '../../core/types'
import { loadScenario } from '../../content'
import { due, forget, ready, warmupFor, type DueItem } from '../../learn'
import { useStore } from '../../store'
import { Button, Mark } from '../kit'
import { core } from '../session/deps'
import { drillPlace } from '../session/drillPlace'
import { Radio } from '../session/Radio'
import { Stage } from '../session/Stage'
import { stationAt } from '../session/stationAt'
import { findAirport } from '../../map/data'
import { onlyCalls, place, useFlight, type Placed } from '../session/useFlight'
import { lessonSteps, LESSONS } from './Lesson'
import { AWAY, Foot, Frame, PLANE, Title, useCallsign } from './parts'
import { useLearn } from './useLearn'

interface Go { key: string; from: string; aircraft: Scenario['aircraft']; steps: Placed[]; id: { scenarioId: string; stepId: string }; chart: Scenario['place']['chart']; zoom: number; station?: LatLon; airport?: string }

/** Turns a due item into something the radio can play, or null if what it came from is gone. */
async function build(i: DueItem, n: number, cs: { callsign: string; short?: string }): Promise<Go | null> {
  const key = `${n}`
  if (i.type === 'skill') {
    const d = core.makeDrill(i.drill as Parameters<typeof core.makeDrill>[0], Math.floor(Math.random() * 1e9), cs)
    const { state, from, freq, zoom } = drillPlace(d)
    const at = { state, freq }
    return { key, from: `${i.label}, new numbers`, aircraft: PLANE, steps: [{ ...d.hear, ...at, id: 'h' }, { ...d.talk, ...at, id: 't' }], id: { scenarioId: `drill:${i.drill}`, stepId: 'readback' }, chart: 'sectional', zoom, station: from }
  }
  const id = { scenarioId: i.scenarioId, stepId: i.stepId }
  if (i.scenarioId.startsWith('lesson:')) {
    const l = LESSONS.find((x) => `lesson:${x.id}` === i.scenarioId)
    const steps = l && onlyCalls(lessonSteps(l), new Set([i.stepId]))
    if (!steps?.length) forget(i.callId)
    return l && steps?.length ? { key, from: l.title, aircraft: l.aircraft, steps, id, chart: l.place.chart, zoom: l.place.zoom } : null
  }
  const s = useStore.getState().flights.find((f) => f.id === i.scenarioId) ?? (await loadScenario(i.scenarioId).catch(() => null))
  const steps = s && onlyCalls(place(s), new Set([i.stepId]))
  // null = it didn't download, which is not the same as gone
  if (s === undefined || (s && !steps?.length)) forget(i.callId)
  return s && steps?.length ? { key, from: s.title, aircraft: s.aircraft, steps, id, chart: s.place.chart, zoom: s.place.zoom, airport: s.place.airport } : null
}

/** One call after another from different places. `flight` = the ones to say before that flight. */
export function Review({ mode, flight }: { mode: 'due' | 'before'; flight?: string }) {
  const cs = useCallsign()
  const [list, setList] = useState<Go[] | null>(null)
  const [at, setAt] = useState(0)
  const [got, setGot] = useState<{ from: string; pass: boolean; help: boolean; n: number }[]>([])
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    setList(null); setAt(0); setGot([])
    void ready().catch(() => {}).then(async () => {
      const own = flight ? useStore.getState().flights.find((f) => f.id === flight) : undefined
      const items = mode === 'due' ? due() : warmupFor(own)
      const built = (await Promise.all(items.map((i, n) => build(i, n, cs)))).filter((x): x is Go => !!x)
      if (live) setList(built)
    })
    return () => { live = false }
  }, [mode, flight, round]) // eslint-disable-line react-hooks/exhaustive-deps

  const title = mode === 'due' ? 'Review' : 'Before you fly'
  if (!list) return <div className="wait" aria-busy="true"><p>Getting your calls</p></div>
  if (!list.length) return <Finished title={title} got={[]} again={() => {}} more={() => {}} />
  if (at >= list.length) return <Finished title={title} got={got} more={() => setRound(round + 1)}
    again={() => { setList(got.filter((x) => !x.pass).map((x, k) => ({ ...list[x.n], key: `${list[x.n].key}+${k}` }))); setAt(0); setGot([]) }} />
  return <One key={`${round}-${list[at].key}`} g={list[at]} n={at} of={list.length} title={title} onDone={(pass, help) => { setGot([...got, { from: list[at].from, pass, help, n: at }]); setAt(at + 1) }} />
}

function One({ g, n, of, title, onDone }: { g: Go; n: number; of: number; title: string; onDone: (pass: boolean, help: boolean) => void }) {
  const cs = useCallsign(g.aircraft)
  const [near, setNear] = useState<LatLon>()
  useEffect(() => { let live = true; if (g.airport) findAirport(g.airport).then((a) => { if (live && a) setNear({ lat: a.lat, lon: a.lon }) }, () => {}); return () => { live = false } }, [g.airport])
  const first = useRef<{ pass: boolean; help: boolean } | null>(null)
  const f = useFlight({
    aircraft: g.aircraft, cs, steps: g.steps, noBrief: true, recordAs: () => g.id,
    onGraded: (_, r, attempt) => { if (attempt === 1) first.current = { pass: r.pass, help: now.current.support !== 'none' || now.current.hint } },
    onMisheard: () => { first.current = { pass: true, help: now.current.support !== 'none' || now.current.hint } },
    onDone: () => onDone(first.current?.pass ?? false, first.current?.help ?? false),
  })
  const now = useRef(f); now.current = f
  return (
    <Stage title={title} exit={{ label: 'Stop here', to: '/learn' }} info={{ state: f.step.state, chart: g.chart, zoom: g.zoom, icon: g.aircraft.icon, who: f.phase === 'sending' ? 'you' : f.talking ? 'them' : null, from: f.talking ? g.station ?? stationAt(f.talking.role, f.talking.station, near) : undefined }}>
      <Radio f={f} endLabel={n + 1 < of ? 'Next' : 'Finish'} status={<><p className="tally nums"><span className="ln-from">{g.from}</span><span>{n + 1} of {of}</span></p>{g.station && n === 0 && <p className="tally">Taxi routes, frequencies and codes here are made up.</p>}</>} />
    </Stage>
  )
}

function Finished({ title, got, again, more }: { title: string; got: { from: string; pass: boolean; help: boolean }[]; /** Only the ones just missed */ again: () => void; more: () => void }) {
  const { due: left, nextDue } = useLearn()
  const own = got.filter((g) => g.pass && !g.help).length, missed = got.filter((g) => !g.pass)
  const info = useMemo(() => ({ state: AWAY, chart: 'sectional' as const, zoom: 9.5, icon: 'single' as const, who: null }), [])
  const later = nextDue && nextDue > Date.now() ? when(nextDue) : ''
  if (!got.length) return (
    <Frame title={title} info={info} foot={<Foot label="Back to Learn" href="#/learn" />}>
      <Title>Nothing to review</Title>
      <p className="ln-text">Calls you miss, or need help with, come back here. {later ? `The next one is ready ${later}.` : 'Fly a scenario or do a lesson to get started.'}</p>
    </Frame>
  )
  return (
    <Frame title={title} info={info} foot={title === 'Review' && left.length > 0
      ? <Foot label={`Review ${left.length} more`} onClick={more} quiet={{ label: 'That’s enough for now', href: '#/learn' }} />
      : <Foot label="Done" href="#/learn" />}>
      <Title>{own === got.length ? `All ${got.length} from memory` : `${own} of ${got.length} from memory`}</Title>
      <p className="ln-text">{missed.length ? 'The ones you missed come back soon. The rest wait longer each time you get them.' : 'Each of these now waits longer before it comes back.'}</p>
      <ul className="calls ln-got">{got.map((g, n) => <li key={n}><span>{g.from}</span><Mark status={g.pass ? 'hit' : 'wrong'}>{g.pass ? (g.help ? 'With help' : 'From memory') : 'Missed'}</Mark></li>)}</ul>
      {missed.length > 0 && <Button onClick={again} className="ln-again">{missed.length === 1 ? 'Try the missed one again' : `Try the ${missed.length} missed ones again`}</Button>}
    </Frame>
  )
}
export function when(t: number, now = Date.now()): string {
  const h = (t - now) / 36e5
  if (h < 1) return 'in a few minutes'
  const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5)
  return d <= 0 ? 'later today' : d === 1 ? 'tomorrow' : `in ${d} days`
}
