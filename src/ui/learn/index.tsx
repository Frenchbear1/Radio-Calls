import { useEffect, useState } from 'react'
import { LEVELS, loadIndex } from '../../content'
import { itemHref, itemKey, type PathItem } from '../../learn/lessons'
import { useStore } from '../../store'
import { Button, Icon, Row, Screen, SegmentedControl } from '../kit'
import { setPrefs, usePrefs } from '../settings/prefs'
import { Copy } from './Copy'
import { Ear } from './Ear'
import { First } from './First'
import { itemDetail, itemTitle, setTitles, TRAINERS } from './items'
import { Lesson } from './Lesson'
import { Mixups } from './Mixups'
import { Review, when } from './Review'
import { howLong, useLearn } from './useLearn'
import './learn.css'

/** #/learn, then /lesson/:id, /review, /before[/:flightId], /first, /copy, /ear, /mixups */
export default function Learn({ params }: { params: string[] }) {
  const [a, b] = params
  if (a === 'lesson' && b) return <Lesson id={b} />
  if (a === 'review') return <Review mode="due" />
  if (a === 'before') return <Review key={b} mode="before" flight={b} />
  if (a === 'first') return <First />
  if (a === 'copy') return <Copy />
  if (a === 'ear') return <Ear />
  if (a === 'mixups') return <Mixups />
  return <Course />
}

function Course() {
  const { due, nextDue, course, weak } = useLearn()
  const goal = usePrefs((s) => s.goal) || 'private'
  const flights = useStore((s) => s.flights)
  const [, named] = useState(0)
  useEffect(() => { loadIndex().then((l) => { setTitles(l); named(1) }, () => {}) }, [])
  const { path, done, at } = course
  const item = at.item
  return (
    <Screen title="Learn" intro={path.intro} aside={
      <section className="ln-sec">
        <h2>Practice on its own</h2>
        <ul className="k-rows">
          {(Object.keys(TRAINERS) as (keyof typeof TRAINERS)[]).map((k) => <li key={k}><Row href={`#/learn/${k}`} title={TRAINERS[k].title} detail={TRAINERS[k].detail} trailing={<Icon name="forward" />} /></li>)}
          <li><Row href={`#/learn/before${flights[0] ? `/${flights[0].id}` : ''}`} title="Before you fly" detail={flights[0] ? `Six calls from ${flights[0].title}` : weak.length ? `Six calls, starting with ${weak[0].label.toLowerCase()}` : 'Six quick calls to warm up'} trailing={<Icon name="forward" />} /></li>
        </ul>
      </section>}>
      {item && (
        <section className="ln-next">
          <div><h2>{itemTitle(item)}</h2><p>{itemDetail(item)}</p></div>
          <Button look="primary" size="large" href={itemHref(item)}>{at.done ? 'Carry on' : 'Start here'}</Button>
        </section>
      )}
      {!item && <section className="ln-next"><div><h2>You’ve finished this course</h2><p>Reviews keep it fresh. Pick another certificate below, or fly any scenario.</p></div></section>}
      <section className="ln-sec">
        {due.length > 0
          ? <ul className="k-rows"><li><Row href="#/learn/review" leading={<Icon name="replay" size={24} />} title={due.length === 1 ? '1 call to review' : `${due.length} calls to review`} detail={`${howLong(due.length)}. Ones you missed or needed help with.`} trailing={<Icon name="forward" />} /></li></ul>
          : nextDue && <p className="ln-quiet">Nothing to review now. The next call comes back {when(nextDue)}.</p>}
      </section>
      <section className="ln-sec">
        <h2>{path.title}</h2>
        <SegmentedControl hideLabel label="Course" value={goal} onChange={(v) => setPrefs({ goal: v })} options={LEVELS.map((l) => ({ value: l.id, label: l.id === 'atp' ? 'Airline' : l.short }))} />
        {path.stages.map((s, n) => <StageRows key={path.level + s.id} title={s.title} aim={s.aim} items={s.items} done={done} open={n === at.stage} next={item} />)}
      </section>
    </Screen>
  )
}

function StageRows({ title, aim, items, done, open, next }: { title: string; aim: string; items: PathItem[]; done: Set<string>; open: boolean; next: PathItem | null }) {
  const n = items.filter((i) => done.has(itemKey(i))).length
  return (
    <details className="ln-stage" open={open}>
      <summary><span><b>{title}</b><small>{aim}</small></span><span className="ln-count nums">{n === items.length ? <Icon name="check" className="c-good" label="Done" /> : `${n} of ${items.length}`}</span><Icon name="down" className="ln-chev" /></summary>
      <ul className="k-rows">{items.map((i) => {
        const ok = done.has(itemKey(i)), now = next === i
        return <li key={itemKey(i)}><Row href={itemHref(i)} current={now} leading={ok ? <Icon name="check" className="c-good" label="Done" /> : <Icon name={i.type === 'lesson' ? 'reference' : i.type === 'drill' ? 'drills' : i.type === 'scenario' ? 'plane' : 'mic'} className="ln-dim" />} title={itemTitle(i)} detail={itemDetail(i)} trailing={now ? <span>Next</span> : undefined} /></li>
      })}</ul>
    </details>
  )
}
