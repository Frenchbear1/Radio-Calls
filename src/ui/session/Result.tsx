import { useEffect, useRef, useState } from 'react'
import type { ElementResult, TalkStep } from '../../core/types'
import { Icon, Mark, RefLink, TextButton, toast } from '../kit'
import { audio } from './deps'
import { locate } from './support'
import type { Flight } from './useFlight'

const WORD = { hit: 'said', wrong: 'wrong', missing: 'missing' }

/** The model call with every graded part marked in place. */
export function Strip({ text, results, cs }: { text: string; results: ElementResult[]; cs: { callsign: string; short?: string } }) {
  const spans: { a: number; b: number; r: ElementResult }[] = []
  for (const r of results) { const at = locate(text, r.element, cs, spans.map((s) => [s.a, s.b])); if (at) spans.push({ a: at[0], b: at[1], r }) }
  spans.sort((x, y) => x.a - y.a)
  const out = []
  let p = 0
  for (const s of spans) {
    if (s.a > p) out.push(text.slice(p, s.a))
    out.push(
      <span key={s.a} className={`strip-part strip-${s.r.status} ${s.b - s.a < 20 ? 'strip-short' : ''}`}>
        <Icon name={s.r.status === 'hit' ? 'check' : s.r.status === 'wrong' ? 'cross' : 'gap'} size={14} />{text.slice(s.a, s.b)}<span className="sr-only"> ({WORD[s.r.status]})</span>
      </span>)
    p = s.b
  }
  if (p < text.length) out.push(text.slice(p))
  return <p className="strip">{out}</p>
}

export function headline(f: Flight): string {
  const g = f.grade!
  const crit = g.elements.filter((e) => e.status !== 'hit' && e.element.weight === 'critical')
  if (g.pass) return g.score >= 98 ? 'That’s the call' : 'That works'
  const wrong = crit.filter((e) => e.status === 'wrong').length
  if (wrong && wrong < crit.length) return `${crit.length} parts to fix`
  if (wrong) return wrong === 1 ? 'One part was wrong' : `${wrong} parts were wrong`
  if (crit.length) return crit.length === 1 ? 'One important part missing' : `${crit.length} important parts missing`
  return 'Most of the way there'
}

export function Result({ f }: { f: Flight }) {
  const g = f.grade!, step = f.step as TalkStep & Flight['step']
  const misses = g.elements.filter((e) => e.status !== 'hit')
  const order = { critical: 0, standard: 1, nice: 2 }
  misses.sort((a, b) => order[a.element.weight] - order[b.element.weight])
  const hits = g.elements.filter((e) => e.status === 'hit')
  const ideal = f.fill(step.ideal)
  const [playing, setPlaying] = useState<'ideal' | 'mine' | null>(null)
  const player = useRef<HTMLAudioElement | null>(null)
  const stop = () => { player.current?.pause(); player.current = null }
  useEffect(() => stop, [])

  const hearIdeal = async () => {
    stop(); f.quiet(); setPlaying('ideal')
    const r = await audio.speak({ text: step.ideal, role: 'pilot', station: 'You', cs: f.cs }).catch(() => ({ voiced: false }))
    setPlaying((p) => (p === 'ideal' ? null : p))
    if (!r.voiced) toast('This call has no recording yet. Read it from the strip.')
  }
  const hearMine = () => {
    stop(); f.quiet()
    const url = URL.createObjectURL(f.recording!), a = new Audio(url)
    player.current = a; setPlaying('mine')
    const end = () => { URL.revokeObjectURL(url); setPlaying((p) => (p === 'mine' ? null : p)) }
    a.onended = end; a.onpause = end
    a.play().catch(() => { end(); toast('Your recording didn’t play on this device.') })
  }

  return (
    <div className="result">
      <div className="result-head" role="status">
        <h2><Icon name={g.pass ? 'check' : 'caution'} size={24} className={g.pass ? 'c-good' : ''} />{headline(f)}</h2>
        <span className="result-score nums" aria-label={`Score ${g.score} out of 100`}>{g.score}</span>
      </div>
      <Strip text={ideal} results={g.elements} cs={f.cs} />
      {misses.length > 0 && (
        <ul className="misses">
          {misses.map((m, n) => (
            <li key={n} data-status={m.status}>
              <div className="miss-top"><h3>{m.element.label}</h3><Mark status={m.status}>{m.status === 'wrong' ? 'Wrong' : m.element.weight === 'nice' ? 'Worth adding' : 'Missing'}</Mark></div>
              {m.status === 'wrong' && m.heard && <p>Heard “{m.heard}”.</p>}
              {m.element.why && <p>{m.element.why}</p>}
              {m.element.ref && <RefLink source={m.element.ref} />}
            </li>
          ))}
        </ul>
      )}
      {g.forbidden.map((x, n) => (
        <div key={n} className="forbid"><div className="miss-top"><h3>“{x.any.find((a) => (g.transcript || f.live).toLowerCase().includes(a)) ?? x.any[0]}”</h3><Mark status="wrong">Leave out</Mark></div><p>{x.why}</p>{x.ref && <RefLink source={x.ref} />}</div>
      ))}
      {f.reissue && <div className="line line-them"><b>{f.reissue.station}</b><p>{f.fill(f.reissue.text)}</p></div>}
      <div className="line line-you"><b>You said</b><p>{g.transcript || f.live}</p></div>
      <div className="result-play">
        <TextButton icon="speaker" onClick={() => void hearIdeal()} disabled={playing === 'ideal'}>Hear the call</TextButton>
        {f.recording && <TextButton icon="play" onClick={hearMine} disabled={playing === 'mine'}>Play mine</TextButton>}
        {f.canDispute && <TextButton onClick={() => { f.misheard(); toast('Not counted. What the app heard is kept on this device; you can export it in Settings.') }}>I said it right</TextButton>}
      </div>
      {hits.length > 0 && misses.length > 0 && <ul className="hits">{hits.map((h, n) => <li key={n}><Mark status="hit">{h.element.label}</Mark></li>)}</ul>}
      {(g.notes.length > 0 || g.wordsPerMinute || step.tip) && (
        <div className="notes">
          <h3>Delivery</h3>
          {g.notes.map((x, n) => <p key={n}>{x}</p>)}
          {!!g.wordsPerMinute && <p>{Math.round(g.wordsPerMinute)} words a minute{g.fillers ? `, ${g.fillers} filler ${g.fillers === 1 ? 'word' : 'words'}` : ''}.</p>}
          {step.tip && <p>{step.tip}</p>}
        </div>
      )}
      {step.refs.length > 0 && <p className="refs">{step.refs.map((r, n) => <RefLink key={n} source={r} />)}</p>}
    </div>
  )
}
