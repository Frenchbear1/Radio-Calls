import { useMemo, useState } from 'react'
import data from '../../../content/lessons/mixups.json'
import { fillCallsign } from '../../core'
import type { Level, Ref } from '../../core/types'
import { RefLink } from '../kit'
import { usePrefs } from '../settings/prefs'
import { AWAY, Choices, Foot, Frame, Line, PLANE, Title, useCallsign } from './parts'

interface Mix { id: string; a: string; b: string; question: string; hear?: { station: string; text: string }; right: 'a' | 'b'; why: string; hook: string; ref: Ref; level: Level }
export const MIXUPS = data as Mix[]
const info = { state: AWAY, chart: 'sectional' as const, zoom: 9.5, icon: 'single' as const, who: null }

/** Two answers, one situation. A miss goes to the back of the pile until it's right. */
export function Mixups() {
  const goal = usePrefs((s) => s.goal), cs = useCallsign()
  const [queue, setQueue] = useState(() => MIXUPS.filter((m) => m.level === 'private' || (goal !== '' && goal !== 'private')).sort(() => Math.random() - 0.5))
  const [total] = useState(queue.length)
  const [pick, setPick] = useState<number | null>(null)
  const [missed, setMissed] = useState<string[]>([])
  const m = queue[0]
  const opts = useMemo(() => m && [{ text: m.a, k: 'a' }, { text: m.b, k: 'b' }].map((o) => ({ text: o.text, correct: o.k === m.right, why: '' })), [m])
  const fill = (t: string) => fillCallsign(t, cs).replaceAll(PLANE.callsign, cs.callsign).replaceAll('Skyhawk 8VT', cs.short ?? cs.callsign)
  if (!m || !opts) return (
    <Frame title="Easily mixed up" info={info} foot={<Foot label="Done" href="#/learn" />}>
      <Title>That’s all of them</Title>
      {missed.length > 0 ? <><p className="ln-text">The ones that caught you out:</p><ul className="ln-hooks">{MIXUPS.filter((x) => missed.includes(x.id)).map((x) => <li key={x.id}>{x.hook}</li>)}</ul></> : <p className="ln-text">All {total} right first time.</p>}
    </Frame>
  )
  const asks = m.question.endsWith('?')
  const next = () => { const right = opts[pick!].correct; setQueue(right ? queue.slice(1) : [...queue.slice(1), m]); setPick(null) }
  return (
    <Frame key={queue.length + m.id} title="Easily mixed up" info={info} at={total - queue.length} of={total} foot={<Foot label="Next" onClick={next} disabled={pick === null} />}>
      {!asks && <p className="situation">{m.question}</p>}
      {m.hear && <Line who="them" station={m.hear.station}>{fill(m.hear.text)}</Line>}
      <Title>{asks ? m.question : m.hear ? 'What does that mean for you?' : 'Which is it?'}</Title>
      <Choices options={opts} chosen={pick} onChoose={(n) => { setPick(n); if (!opts[n].correct && !missed.includes(m.id)) setMissed([...missed, m.id]) }} />
      {pick !== null && <div role="status" className="ln-why"><p className="ln-text">{m.why}</p><p className="ln-hook">{m.hook}</p><RefLink source={m.ref} /></div>}
    </Frame>
  )
}
