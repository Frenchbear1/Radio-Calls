import { useEffect, useMemo, useState } from 'react'
import { levelLabel, loadIndex, loadScenario, type ScenarioInfo } from '../../content'
import type { Scenario } from '../../core/types'
import { useResults, useStore } from '../../store'
import { Button, Icon, Row, TextButton } from '../kit'
import { due, ready, weakSkills } from '../../learn'
import { nextUp } from '../progress/insight'
import { usePrefs } from '../settings/prefs'
import { ChartPage, type View } from './ChartPage'

/** One thing to do next, on the chart where it happens. */
export default function Home() {
  const attempts = useStore((s) => s.attempts), resume = useStore((s) => s.resume), flights = useStore((s) => s.flights)
  const goal = usePrefs((s) => s.goal)
  const [index, setIndex] = useState<ScenarioInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [full, setFull] = useState<Scenario | null>(null)
  const load = () => { setFailed(false); Promise.all([loadIndex(), ready()]).then(([l]) => setIndex(l), () => setFailed(true)) }
  useEffect(load, [])

  // A planned flight can be the thing that was left open; it lives in the store, not the library.
  const ownOpen = resume && flights.find((f) => f.id === resume.scenarioId)
  const next = useMemo(() => (index ? nextUp(index, attempts, resume, goal) : null), [index, attempts, resume, goal])
  const results = useResults((s) => s.results)
  const [review, weak] = useMemo(() => (index ? [due().length, weakSkills()] as const : [0, []] as const), [index, results]) // eslint-disable-line react-hooks/exhaustive-deps
  const id = ownOpen ? ownOpen.id : next?.info.id
  useEffect(() => {
    if (!id) return
    if (ownOpen) { setFull(ownOpen); return }
    let live = true
    loadScenario(id).then((s) => { if (live) setFull(s ?? null) }, () => {})
    return () => { live = false }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!ownOpen || next?.why === 'resume'
  const step = resume?.step ?? 0
  const view: View | null = useMemo(() => {
    const s = full?.id === id ? full : null
    if (s) {
      const upto = open ? s.steps.slice(0, step + 1) : s.steps
      const state = (open ? [...upto].reverse() : upto).find((x) => x.state)?.state ?? s.steps.find((x) => x.state)?.state
      if (state) return { state, route: s.route, chart: s.place.chart, zoom: Math.min(s.place.zoom, 12.5), icon: s.aircraft.icon }
    }
    const at = next?.info.at
    return at ? { state: { lat: at[0], lon: at[1], altFt: 0, hdg: 360, phase: 'ramp' }, chart: 'sectional', zoom: 10 } : null
  }, [full, id, open, step, next])

  const title = ownOpen?.title ?? next?.info.title
  const lead = open ? `You stopped at step ${step + 1}${full?.id === id ? ` of ${full!.steps.length}` : ''}.`
    : next?.why === 'retry' ? 'You flew this last and at least one call didn’t pass. Try it again.'
    : next?.why === 'again' ? 'You’ve passed every scenario. This is one you flew longest ago.' : next?.info.summary
  return (
    <ChartPage view={view} share={['38%', '46%']}>
      {failed ? <>
        <h1 className="hm-title" tabIndex={-1}>The scenarios didn’t download</h1>
        <p className="hm-sum">{navigator.onLine ? 'Something interrupted it. Your progress is safe on this device.' : 'You’re offline. Connect once and they’ll be saved on this device.'}</p>
        <div className="hm-go"><Button look="primary" size="large" onClick={load}>Try again</Button></div>
      </> : !index ? <div className="hm-wait" aria-busy="true"><h1 className="sr-only" tabIndex={-1}>Radio Calls</h1></div>
      : title && id ? <>
        <h1 className="hm-title" tabIndex={-1}>{title}</h1>
        <p className="hm-sum">{lead}</p>
        {!ownOpen && next && <p className="hm-where">{next.info.place} ({next.info.airport}), {levelLabel(next.info.level).toLowerCase()}, about {next.info.minutes} minutes</p>}
        <div className="hm-go">
          <Button look="primary" size="large" href={`#/fly/${id}`}>{open ? 'Continue' : next?.why === 'retry' ? 'Try it again' : 'Start'}</Button>
          <TextButton href="#/scenarios">Choose another</TextButton>
        </div>
      </> : <>
        <h1 className="hm-title" tabIndex={-1}>Practice your radio calls out loud</h1>
        <p className="hm-sum">Hear an instruction, press the key and read it back. You’ll see what was right and what was missing.</p>
        <div className="hm-go"><Button look="primary" size="large" href="#/drills">Start a drill</Button></div>
      </>}
      {index && !failed && (
        <section className="hm-more">
          <h2>Today’s practice</h2>
          <ul className="k-rows">
            {review > 0 && <li><Row href="#/learn/review" title={review === 1 ? '1 call to review' : `${review} calls to review`} detail="You’ve said these before. Say them again before they fade." trailing={<Icon name="forward" />} /></li>}
            {weak.slice(0, review ? 2 : 3).map((k) => <li key={k.skill}><Row href={`#/drills/${k.drill}`} title={k.label} detail={`Wrong or missing in ${k.missed} of ${k.asked} calls`} trailing={<Icon name="forward" />} /></li>)}
            {weak.length === 0 && <li><Row href="#/drills/mixed" title="Mixed readbacks" detail="Short instructions, one after another" trailing={<Icon name="forward" />} /></li>}
            <li><Row href="#/drills" title="All drills" detail="Pick one kind of call and repeat it" trailing={<Icon name="forward" />} /></li>
            {flights[0] && flights[0].id !== id && <li><Row href={`#/fly/${flights[0].id}`} title={flights[0].title} detail="The last route you planned" trailing={<Icon name="forward" />} /></li>}
            <li><Row href="#/plan" title="Fly your own route" detail="Enter a route and practice the calls it needs" trailing={<Icon name="forward" />} /></li>
          </ul>
        </section>
      )}
    </ChartPage>
  )
}
