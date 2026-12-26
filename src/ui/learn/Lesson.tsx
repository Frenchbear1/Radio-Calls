import { useMemo, useRef, useState } from 'react'
import lessons from '../../../content/lessons/lessons.json'
import { fillCallsign, type Callsign } from '../../core'
import type { HearStep } from '../../core/types'
import type { Card, Lesson as LessonData, Segment } from '../../learn/lessons'
import { itemHref } from '../../learn/lessons'
import { Button, Icon, RefLink } from '../kit'
import { Radio } from '../session/Radio'
import { Stage } from '../session/Stage'
import { useFlight, type Placed } from '../session/useFlight'
import { itemTitle } from './items'
import { Choices, Foot, Frame, Line, Title, useCallsign } from './parts'
import { useLearn } from './useLearn'

export const LESSONS = lessons as unknown as LessonData[]

/** Spoken steps of a lesson as something the radio can play. */
export function lessonSteps(l: LessonData): Placed[] {
  return l.say.flatMap((s) => {
    const { hear = [], ...talk } = s
    const at = { state: l.place.state, freq: s.freq }
    return [...hear.map((h, n): Placed => ({ ...(h as Omit<HearStep, 'type' | 'id'>), type: 'hear', id: `${s.id}h${n}`, ...at })), { ...talk, ...at } as Placed]
  })
}

export function Lesson({ id }: { id: string }) {
  const l = LESSONS.find((x) => x.id === id)
  return l ? <Run key={id} l={l} /> : <div className="wait"><h1>No lesson by that name</h1><Button look="primary" href="#/learn">All lessons</Button></div>
}

function Run({ l }: { l: LessonData }) {
  const [at, setAt] = useState(0)
  const [ok, setOk] = useState(false)
  const [done, setDone] = useState<{ passed: number; of: number; helped: boolean } | null>(null)
  const { course } = useLearn()
  const cs = useCallsign(l.aircraft)
  const info = { state: l.place.state, chart: l.place.chart, zoom: l.place.zoom, icon: l.aircraft.icon, who: null }
  const go = (n: number) => { setOk(false); setAt(n) }
  const n = l.cards.length

  if (done) {
    const next = course.at.item
    const all = done.passed === done.of
    return (
      <Frame title={l.title} info={info} foot={all && next
        ? <Foot label={`Next: ${itemTitle(next)}`} href={itemHref(next)} quiet={{ label: 'Back to Learn', href: '#/learn' }} />
        : all ? <Foot label="Back to Learn" href="#/learn" /> : <Foot label="Say it again" onClick={() => { setDone(null); setAt(n) }} quiet={{ label: 'Back to Learn', href: '#/learn' }} />}>
        <Title>{all ? 'That’s the lesson' : 'Nearly there'}</Title>
        <p className="situation">{all ? (done.helped ? 'It comes back tomorrow with less on screen, so it sticks.' : 'You did it from memory, so it won’t come back unless you miss it later.') : `${done.passed} of ${done.of} calls passed. The ones you missed will come back in your reviews.`}</p>
        <Remember cards={l.cards} />
        <p className="refs">{l.refs.map((r) => <RefLink key={r.src + r.para} source={r} />)}</p>
      </Frame>
    )
  }
  if (at >= n) return <SayIt l={l} cs={cs} onDone={setDone} />
  const c = l.cards[at]
  const waits = c.type === 'pick' || c.type === 'order'
  return (
    <Frame title={l.title} info={info} at={at} of={n + 1}
      foot={<Foot label={at === n - 1 ? 'Now say it' : 'Next'} onClick={() => go(at + 1)} disabled={waits && !ok} quiet={at > 0 ? { label: 'Go back', onClick: () => go(at - 1) } : { label: 'Skip to saying it', onClick: () => go(n) }} />}>
      <CardView key={at} c={c} cs={cs} own={l.aircraft.callsign} onOk={() => setOk(true)} />
    </Frame>
  )
}

function Remember({ cards }: { cards: Card[] }) {
  const hooks = cards.flatMap((c) => (c.type === 'idea' && c.hook ? [c.hook] : []))
  return hooks.length ? <ul className="ln-hooks">{hooks.map((h) => <li key={h}>{h}</li>)}</ul> : null
}

function CardView({ c, cs, own, onOk }: { c: Card; cs: Callsign; own: string; onOk: () => void }) {
  const [pick, setPick] = useState<number | null>(null)
  // Lessons are written with the stock callsign; a learner's own replaces it. The one about look-alike callsigns stays as written.
  const short = own.replace(/ .*?(...)$/, ' $1')
  const mine = (t: string) => (t.includes('638VT') ? t : fillCallsign(t, cs).replaceAll(own, cs.callsign).replaceAll(short, cs.short ?? cs.callsign))
  if (c.type === 'idea') return (
    <>
      <Title>{c.title}</Title>
      <p className="ln-text">{c.body}</p>
      {c.example && <div className="lines">{c.example.map((e, n) => <Line key={n} who={e.by} station={e.station}>{mine(e.text)}</Line>)}</div>}
      {c.hook && <p className="ln-hook">{c.hook}</p>}
      {c.ref && <p className="refs"><RefLink source={c.ref} /></p>}
    </>
  )
  if (c.type === 'shape') return <><Title>{c.title}</Title><p className="ln-text">{c.body}</p><Shape segments={c.segments} fill={mine} who={c.to === 'Naples Clearance' ? 'them' : 'you'} />{c.ref && <p className="refs"><RefLink source={c.ref} /></p>}</>
  if (c.type === 'order') return <Order c={c} fill={mine} onOk={onOk} />
  const show = c.options.map((o) => ({ ...o, text: mine(o.text) }))
  return (
    <>
      {c.situation && <p className="situation">{c.situation}</p>}
      {c.hear && <Line who={c.hear.station === 'You' ? 'you' : 'them'} station={c.hear.station}>{mine(c.hear.text)}</Line>}
      <Title>{c.title}</Title>
      <Choices options={show} chosen={pick} onChoose={(n) => { setPick(n); onOk() }} />
      {pick !== null && c.ref && <p className="refs"><RefLink source={c.ref} /></p>}
    </>
  )
}

const PART: Record<Segment['part'], string> = { who: 'Who you’re calling', you: 'Who you are', where: 'Where you are', want: 'What you want', info: 'Extra detail', what: 'What it says' }
/** The call with its pieces apart. Tap one for what it's for. */
function Shape({ segments, fill, who }: { segments: Segment[]; fill: (t: string) => string; who: 'you' | 'them' }) {
  const [on, setOn] = useState(0)
  return (
    <div className="shape" data-who={who}>
      <div className="shape-call" role="tablist" aria-label="Pieces of the call">
        {segments.map((s, n) => <button key={n} type="button" role="tab" id={`seg${n}`} aria-controls="segnote" aria-selected={n === on} tabIndex={n === on ? 0 : -1} onClick={() => setOn(n)}
          onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; const to = (n + d + segments.length) % segments.length; setOn(to); (e.currentTarget.parentElement!.children[to] as HTMLElement).focus() }}>{fill(s.text)}</button>)}
      </div>
      <div className="shape-note" id="segnote" role="tabpanel" aria-labelledby={`seg${on}`}>
        {segments.map((s, n) => <p key={n} data-on={n === on || undefined} aria-hidden={n !== on}>{who === 'you' && <b>{PART[s.part]}</b>}{s.note}</p>)}
      </div>
    </div>
  )
}

function Order({ c, fill, onOk }: { c: Extract<Card, { type: 'order' }>; fill: (t: string) => string; onOk: () => void }) {
  const [placed, setPlaced] = useState<number[]>([])
  const [wrong, setWrong] = useState<number | null>(null)
  // A fixed shuffle that never starts in the right order.
  const mixed = useMemo(() => c.segments.map((_, n) => n).sort((a, b) => ((a * 7 + 3) % 5) - ((b * 7 + 3) % 5) || b - a), [c])
  const full = placed.length === c.segments.length
  const tap = (n: number) => {
    if (n !== placed.length) { setWrong(n); return }
    setWrong(null); const p = [...placed, n]; setPlaced(p)
    if (p.length === c.segments.length) onOk()
  }
  return (
    <>
      <Title>{c.title}</Title>
      <div className="line line-you ln-slot" aria-live="polite"><b>You</b><p>{placed.length ? placed.map((n) => fill(c.segments[n].text)).join(' ') : <span className="unsaid-dim">Tap the first piece</span>}</p></div>
      {!full && <ul className="choices">{mixed.filter((n) => !placed.includes(n)).map((n) => (
        <li key={n}><button type="button" className="choice" data-state={wrong === n ? 'wrong' : undefined} onClick={() => tap(n)}><span>{fill(c.segments[n].text).replace(/,$/, '')}</span>
          {wrong === n && <span className="choice-why" role="status">Not yet. {['Who are you calling?', 'Who are you?', 'What comes after that?'][Math.min(2, placed.length)]}</span>}</button></li>
      ))}</ul>}
      {full && <p className="ln-text"><Icon name="check" className="c-good ln-tick" />{c.why}</p>}
    </>
  )
}

function SayIt({ l, cs, onDone }: { l: LessonData; cs: Callsign; onDone: (r: { passed: number; of: number; helped: boolean }) => void }) {
  const steps = useMemo(() => lessonSteps(l), [l])
  const helped = useRef(false)
  const f = useFlight({
    aircraft: l.aircraft, cs, steps, noBrief: true, onGraded: () => { if (now.current.support !== 'none' || now.current.hint) helped.current = true }, recordAs: (t) => ({ scenarioId: `lesson:${l.id}`, stepId: t.id }),
    onDone: (calls) => onDone({ passed: calls.filter((c) => c.pass).length, of: l.say.length, helped: helped.current }),
  })
  const now = useRef(f); now.current = f
  return (
    <Stage title={l.title} exit={{ label: 'Back to Learn', to: '/learn' }} info={{ state: f.step.state, chart: l.place.chart, zoom: l.place.zoom, icon: l.aircraft.icon, who: f.phase === 'sending' ? 'you' : f.talking ? 'them' : null }}>
      <Radio f={f} endLabel="Finish" />
    </Stage>
  )
}
