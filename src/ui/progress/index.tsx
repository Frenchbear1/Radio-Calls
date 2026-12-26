import { useEffect, useMemo, useRef, useState } from 'react'
import { LEVELS, loadIndex, type ScenarioInfo } from '../../content'
import { setResults, useResults, useStore } from '../../store'
import { Button, Icon, Row, Screen, Sheet, TextButton, toast } from '../kit'
import { cleanPrefs, setPrefs, usePrefs } from '../settings/prefs'
import { ready, weakSkills } from '../../learn'
import { nextUp, passedIds, skillBars, when } from './insight'
import './progress.css'

const ENOUGH = 4
export default function Progress() {
  const st = useStore()
  const goal = usePrefs((s) => s.goal)
  const [index, setIndex] = useState<ScenarioInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [all, setAll] = useState(false)
  useEffect(() => { Promise.all([loadIndex(), ready()]).then(([l]) => setIndex(l), () => setFailed(true)) }, [])
  const { attempts } = st
  const results = useResults((s) => s.results)
  const stats = useMemo(() => skillBars(index ?? [], results), [index, results])
  const passed = useMemo(() => passedIds(attempts), [attempts])
  const sure = stats.filter((k) => k.asked >= ENOUGH && k.missed > 0), clean = stats.filter((k) => k.asked >= ENOUGH && !k.missed), thin = stats.filter((k) => k.asked < ENOUGH)
  const weak = useMemo(() => weakSkills().slice(0, 3), [index, results]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = index && nextUp(index, attempts, st.resume, goal)
  const recent = [...attempts].reverse()

  const passedBars = (
      <section>
        <h2>Passed</h2>
        {failed ? <p>The scenario list didn’t download, so this can’t be counted right now.</p> : <ul className="pg-bars">{index && LEVELS.map((l) => {
          const list = index.filter((s) => s.level === l.id), n = list.filter((s) => passed.has(s.id)).length
          return list.length > 0 && <li key={l.id}><b>{l.short}</b><span className="pg-track" data-full={n === list.length || undefined} aria-hidden="true"><i style={{ width: `${(100 * n) / list.length}%` }} /></span><span>{n} of {list.length}</span></li>
        })}</ul>}
      </section>
  )
  if (!attempts.length && !results.length) return (
    <Screen title="Progress" aside={<div className="pg"><Files empty /></div>}>
      <div className="pg">
        <section className="pg-start"><h2>Nothing to show yet</h2><p>After a scenario you’ll see which parts of a call you leave out or get wrong, and what to practice for them.</p><Button look="primary" href="#/">Go to your first scenario</Button></section>
        {passedBars}
      </div>
    </Screen>
  )
  return (
    <Screen title="Progress" aside={<div className="pg">
      <section>
        <h2>Practice next</h2>
        <ul className="k-rows">
          {weak.map((k) => <li key={k.skill}><Row href={`#/drills/${k.drill}`} title={k.label} detail="Drill" trailing={<Icon name="forward" />} /></li>)}
          {next && <li><Row href={`#/scenarios/${next.info.id}`} title={next.info.title} detail={next.why === 'retry' ? 'Not passed last time' : next.why === 'resume' ? 'Part way through' : 'Next scenario'} trailing={<Icon name="forward" />} /></li>}
        </ul>
      </section>
      {passedBars}
    </div>}>
      <div className="pg">
        <section>
          <h2>What you miss</h2>
          <p>How often each part of a call was wrong or left out on your first try.</p>
          {sure.length > 0 ? <ul className="pg-bars">{sure.map((k) => (
            <li key={k.skill} title={`${Math.round((100 * k.missed) / k.asked)}% missed`}><b>{k.label}</b><span className="pg-track" aria-hidden="true"><i style={{ width: `${(100 * k.missed) / k.asked}%` }} /></span><span>{k.missed} of {k.asked}</span></li>
          ))}</ul> : index && <p className="pg-aside">{clean.length ? 'Nothing missed so far.' : 'Not enough calls yet to say. A few more scenarios will fill this in.'}</p>}
          {clean.length > 0 && <p className="pg-aside">Never missed: {clean.map((k) => k.label.toLowerCase()).join(', ')}.</p>}
          {sure.length > 0 && thin.length > 0 && <p className="pg-aside">Too few tries to judge: {thin.map((k) => k.label.toLowerCase()).join(', ')}.</p>}
        </section>
        <section>
          <h2>Recent scenarios</h2>
          {recent.length === 0 && <p>None yet. Drills and lessons count toward what you miss.</p>}
          <ul className="k-rows">{recent.slice(0, all ? 60 : 8).map((a) => {
            const bad = a.calls.filter((c) => !c.pass).length, miss = [...new Set(a.calls.flatMap((c) => c.missed))]
            return <li key={a.at}><Row href={st.flights.some((f) => f.id === a.scenarioId) ? `#/fly/${a.scenarioId}` : `#/scenarios/${a.scenarioId}`} title={a.title} trailing={<span className="pg-score">{a.score}</span>}
              detail={`${when(a.at)}. ${a.partial ? 'Part of the scenario. ' : ''}${bad === 0 ? 'Every call passed.' : `${bad} of ${a.calls.length} calls didn’t pass.`}${miss.length ? ` Missed: ${miss.slice(0, 3).join(', ')}${miss.length > 3 ? ` and ${miss.length - 3} more` : ''}.` : ''}`} /></li>
          })}</ul>
          {!all && recent.length > 8 && <TextButton onClick={() => setAll(true)}>Show more</TextButton>}
        </section>
        <Files />
      </div>
    </Screen>
  )
}

/** Everything lives on this device, so moving it or clearing it is up to the learner. */
function Files({ empty }: { empty?: boolean }) {
  const st = useStore()
  const pick = useRef<HTMLInputElement>(null)
  const [incoming, setIncoming] = useState<{ text: string; runs: number } | null>(null)
  const [ask, setAsk] = useState(false)
  const save = () => {
    const data = { ...JSON.parse(st.exportData()), prefs: usePrefs.getState() }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = `radio-calls-${new Date().toLocaleDateString('en-CA')}.json`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const read = async (f?: File) => {
    if (!f) return
    try {
      const text = await f.text(), d = JSON.parse(text)
      if (d?.app !== JSON.parse(st.exportData()).app) throw new Error('not ours')
      setIncoming({ text, runs: Array.isArray(d.attempts) ? d.attempts.length : 0 })
    } catch { toast('That isn’t a Radio Calls file. Choose one saved from this page.') }
    if (pick.current) pick.current.value = ''
  }
  const bring = () => {
    if (!incoming) return
    if (st.importData(incoming.text)) { const p = JSON.parse(incoming.text).prefs; if (p) setPrefs(cleanPrefs(p)); toast('Progress restored') } else toast('That file couldn’t be read, so nothing changed.')
    setIncoming(null)
  }
  const reset = () => {
    const { attempts, drills, resume } = st
    const { results } = useResults.getState()
    st.clearProgress(); setAsk(false)
    toast('Progress cleared', { label: 'Undo', run: () => { useStore.setState({ attempts, drills, resume }); setResults(results) } })
  }
  return (
    <section>
      <h2>Your data</h2>
      <p>It’s kept only in this browser. Save a file to back it up or move it to another device.</p>
      <div className="pg-files">
        {!empty && <Button onClick={save}>Save to a file</Button>}
        <Button onClick={() => pick.current?.click()}>Restore from a file</Button>
        {!empty && <TextButton onClick={() => setAsk(true)}>Clear progress</TextButton>}
        <input ref={pick} type="file" accept="application/json,.json" hidden onChange={(e) => void read(e.target.files?.[0])} />
      </div>
      <Sheet open={ask} onClose={() => setAsk(false)} title="Clear your progress?" footer={<div className="pg-ask"><Button look="primary" onClick={reset}>Clear progress</Button><Button onClick={() => setAsk(false)}>Keep it</Button></div>}>
        <p>This removes every score, drill result and review from this device. Settings and planned routes stay.</p>
      </Sheet>
      <Sheet open={!!incoming} onClose={() => setIncoming(null)} title="Replace what’s here?" footer={<div className="pg-ask"><Button look="primary" onClick={bring}>Replace</Button><Button onClick={() => setIncoming(null)}>Cancel</Button></div>}>
        <p>The file holds {incoming?.runs} {incoming?.runs === 1 ? 'run' : 'runs'}. It replaces the {st.attempts.length} on this device, along with your settings.</p>
      </Sheet>
    </section>
  )
}
