import { useEffect, useMemo, useState } from 'react'
import type { Ref, Scenario } from '../../core/types'
import { categoryLabel, kindInline, levelLabel, loadScenario } from '../../content'
import { callsignFor, useStore } from '../../store'
import { Button, Empty, RefLink, Screen } from '../kit'
import { Chart, type View } from '../home/ChartPage'
import { core } from '../session/deps'
import { bestScores, passedIds, when } from '../progress/insight'

const month = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m ? new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : ym }
const back = { label: 'All scenarios', to: '/scenarios' }

export default function Detail({ id }: { id: string }) {
  const [s, setS] = useState<Scenario | null | undefined>()
  const [failed, setFailed] = useState(false)
  const load = () => { setFailed(false); loadScenario(id).then((x) => setS(x ?? null), () => setFailed(true)) }
  useEffect(load, [id])
  const { attempts, resume, settings } = useStore()

  const view = useMemo((): View | null => {
    const state = s?.steps.find((x) => x.state)?.state
    return s && state ? { state, route: s.route, chart: s.place.chart, zoom: s.place.zoom, icon: s.aircraft.icon } : null
  }, [s])
  if (failed) return <Screen title="This scenario didn’t download" back={back}><Empty title="Check your connection" action={<Button look="primary" onClick={load}>Try again</Button>}>Scenarios you’ve opened before work offline.</Empty></Screen>
  if (s === undefined) return <Screen title="" back={back}><div aria-busy="true" /></Screen>
  if (s === null) return <Screen title="No scenario by that name" back={back}><Empty title="It may have been renamed" action={<Button href="#/scenarios">All scenarios</Button>} /></Screen>

  const cs = callsignFor(s.aircraft, settings)
  const talks = s.steps.filter((x) => x.type === 'talk')
  const refs = new Map<string, Ref>()
  for (const r of [...s.refs, ...s.steps.flatMap((x) => ('refs' in x ? x.refs : []))]) if (!refs.has(`${r.src} ${r.para}`)) refs.set(`${r.src} ${r.para}`, r)
  const best = bestScores(attempts).get(s.id)
  const last = [...attempts].reverse().find((a) => a.scenarioId === s.id && !a.partial)
  const open = resume?.scenarioId === s.id && resume.step > 0
  return (
    <Screen title={s.title} back={back} wide>
      <div className="sd">
        {view && <div className="sd-chart"><Chart view={view} /></div>}
        <div className="sd-main">
        <p className="sd-lead">{core.fillCallsign(s.brief, cs)}</p>
        <div className="sd-go"><Button look="primary" size="large" href={`#/fly/${s.id}`}>{open ? 'Continue' : last ? 'Fly it again' : 'Start'}</Button></div>
        <dl className="sd-facts">
          <div><dt>You are</dt><dd>{cs.callsign}, {s.aircraft.type}</dd></div>
          <div><dt>Where</dt><dd>{s.place.name} ({s.place.airport})</dd></div>
          <div><dt>Level</dt><dd>{levelLabel(s.level)}, {categoryLabel(s.category).toLowerCase()}</dd></div>
          <div><dt>Takes</dt><dd>About {s.minutes} {s.minutes === 1 ? 'minute' : 'minutes'}</dd></div>
          {last && <div><dt>Your best</dt><dd>{best} out of 100{passedIds(attempts).has(s.id) ? ', passed' : ', not passed yet'}. Last flown {when(last.at).replace(/^[TY]/, (c) => (/^(Today|Yesterday)/.test(when(last.at)) ? c.toLowerCase() : c))}.</dd></div>}
        </dl>
        <h2>{talks.length === 1 ? 'The call you’ll make' : `The ${talks.length} calls you’ll make`}</h2>
        <ol className="sd-calls">{talks.map((t) => {
          const kinds = [...new Set(t.elements.filter((e) => e.weight !== 'nice' && e.kind !== 'phrase').map((e) => kindInline(e.kind)))]
          return <li key={t.id}><div><b>To {t.to}</b><span>{kinds.length ? `Needs: ${kinds.join(', ')}` : 'In your own words'}</span></div></li>
        })}</ol>
        <h2>Where the rules come from</h2>
        <ul className="sd-src">{[...refs.values()].map((r) => <li key={r.src + r.para}><RefLink source={r} />{r.title && <span>{r.title}</span>}</li>)}</ul>
        <p className="sd-note">Weather, traffic and squawk codes are made up for practice. Frequencies and procedures were checked in {month(s.asOf)}; use current charts to fly.</p>
        </div>
      </div>
    </Screen>
  )
}
