import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'
import type { Category, Level } from '../../core/types'
import { CATEGORIES, LEVELS, categoryLabel, levelLabel, loadIndex, searchScenarios, type ScenarioInfo } from '../../content'
import { useStore } from '../../store'
import { Button, Empty, Icon, Row, Screen, SearchField, SegmentedControl, TextButton } from '../kit'
import { bestScores, inOrder, passedIds } from '../progress/insight'
import { usePrefs } from '../settings/prefs'
import Detail from './Detail'
import './library.css'

/* Kept outside the component so coming back from a scenario finds the list as you left it. */
const useView = create<{ q: string; level: Level | null; phase: Category | ''; left: boolean; top: number }>(() => ({ q: '', level: null, phase: '', left: false, top: 0 }))
const PAGE = 60

export default function Library({ params }: { params: string[] }) {
  return params[0] ? <Detail id={params[0]} /> : <List />
}

function List() {
  const v = useView()
  const goal = usePrefs((s) => s.goal)
  const attempts = useStore((s) => s.attempts), resume = useStore((s) => s.resume)
  const [index, setIndex] = useState<ScenarioInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => { setFailed(false); loadIndex().then(setIndex, () => setFailed(true)) }
  useEffect(load, [])

  const level = v.level ?? (goal || 'private')
  const passed = useMemo(() => passedIds(attempts), [attempts])
  const best = useMemo(() => bestScores(attempts), [attempts])
  const q = useDeferredValue(v.q.trim())
  const inScope = useMemo(() => (index ?? []).filter((s) => (!v.phase || s.category === v.phase) && (!v.left || !passed.has(s.id))), [index, v.phase, v.left, passed])
  // Typing looks through every certificate; the certificate tabs are for browsing.
  const found = useMemo(() => (q ? searchScenarios(inScope, q) : null), [inScope, q])
  const [shown, setShown] = useState(PAGE)
  useEffect(() => setShown(PAGE), [q])
  const groups = useMemo(() => {
    const list = inOrder(inScope.filter((s) => s.level === level))
    return CATEGORIES.map((c) => ({ ...c, items: list.filter((s) => s.category === c.id) })).filter((g) => g.items.length)
  }, [inScope, level])
  const phases = useMemo(() => new Set((index ?? []).filter((s) => q || s.level === level).map((s) => s.category)), [index, level, q])

  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current?.closest('.k-screen')
    if (!el || !index) return
    el.scrollTop = useView.getState().top
    const f = () => { useView.setState({ top: el.scrollTop }) }
    el.addEventListener('scroll', f, { passive: true })
    return () => el.removeEventListener('scroll', f)
  }, [index])
  const change = (p: Partial<ReturnType<typeof useView.getState>>) => useView.setState({ ...p, top: 0 })

  const row = (s: ScenarioInfo, where: boolean) => {
    const b = best.get(s.id)
    const state = passed.has(s.id) ? <span className="lib-state" data-s="passed"><Icon name="check" size={18} />Passed <b>{b}</b></span>
      : resume?.scenarioId === s.id ? <span className="lib-state">Part way</span>
      : b !== undefined ? <span className="lib-state">Best <b>{b}</b></span> : null
    return <li key={s.id}><Row href={`#/scenarios/${s.id}`} title={s.title} trailing={state}
      detail={where ? `${s.airport}, ${levelLabel(s.level)}, ${categoryLabel(s.category).toLowerCase()}` : `${s.place} (${s.airport}), ${s.minutes} min`} /></li>
  }
  const clear = <Button onClick={() => change({ q: '', phase: '', left: false })}>Clear search and filters</Button>
  return (
    <Screen title="Scenarios">
      <div ref={root}>
        {failed ? <Empty title="The list didn’t download" action={<Button look="primary" onClick={load}>Try again</Button>}>{navigator.onLine ? 'Something interrupted it. Nothing is lost.' : 'You’re offline. Connect once and the list will be saved on this device.'}</Empty> : <>
          <div className="lib-find">
            <SearchField label="Search scenarios" placeholder="Hold short, KAPF, go around" value={v.q} onChange={(x) => change({ q: x })} />
            {!v.q.trim() && <SegmentedControl hideLabel label="Certificate" value={level} onChange={(l) => change({ level: l, phase: '' })} options={LEVELS.map((l) => ({ value: l.id, label: l.short }))} />}
            <div className="lib-narrow">
              <label className="lib-select"><span className="sr-only">Phase of flight</span>
                <select value={v.phase} onChange={(e) => change({ phase: e.target.value as Category | '' })}>
                  <option value="">All phases</option>
                  {CATEGORIES.filter((c) => phases.has(c.id) || c.id === v.phase).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select><Icon name="down" size={18} />
              </label>
              <button type="button" className="lib-check" aria-pressed={v.left} onClick={() => change({ left: !v.left })}><i><Icon name="check" size={16} /></i>Not yet passed</button>
            </div>
          </div>
          {!index ? <div style={{ minHeight: 400 }} aria-busy="true" /> : index.length === 0 ? <Empty title="No scenarios on this device yet" action={<Button href="#/drills">Go to drills</Button>}>Drills work in the meantime.</Empty>
          : found ? <>
            <p className="lib-count" role="status">{found.length === 0 ? '' : `${found.length} ${found.length === 1 ? 'match' : 'matches'} across all certificates`}</p>
            {found.length === 0 ? <Empty title={`Nothing matches “${q}”`} action={clear}>Try an airport, a phase of flight, or words you’d say on the radio.</Empty>
              : <ul className="k-rows">{found.slice(0, shown).map((s) => row(s, true))}</ul>}
            {found.length > shown && <TextButton onClick={() => setShown(shown + PAGE)}>Show more</TextButton>}
          </> : groups.length === 0 ? <Empty title={v.left ? 'Nothing left to pass here' : 'Nothing here yet'} action={clear}>{v.left ? 'You’ve passed every scenario that fits these filters.' : 'Choose another certificate or phase.'}</Empty>
          : groups.map((g) => {
            const done = g.items.filter((s) => passed.has(s.id)).length
            return <section key={g.id} className="lib-phase"><h2>{g.label}<span className="nums">{done ? `${done} of ${g.items.length} passed` : g.items.length}</span></h2><ul className="k-rows">{g.items.map((s) => row(s, false))}</ul></section>
          })}
        </>}
      </div>
    </Screen>
  )
}
