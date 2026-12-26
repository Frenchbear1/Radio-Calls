import type { Scenario, TalkStep } from '../../core/types'
import { averageOf, type CallRecord } from '../../store'
import type { ScenarioInfo } from '../../content'
import { Button, Mark, RefLink, TextButton } from '../kit'
import type { Placed } from './useFlight'

export function Debrief({ scenario, steps, calls, nextUp, fill, onMissed, onAgain, missedOnly }: {
  scenario: Scenario; steps: Placed[]; calls: CallRecord[]; nextUp: ScenarioInfo | null; fill: (t: string) => string; onMissed: () => void; onAgain: () => void; missedOnly: boolean
}) {
  const talks = steps.filter((s): s is Placed & TalkStep => s.type === 'talk')
  const rec = new Map(calls.map((c) => [c.stepId, c]))
  const passed = calls.filter((c) => c.pass).length
  const missed = talks.filter((t) => !rec.get(t.id)?.pass).length
  const avg = averageOf(talks.map((t) => t.id), calls)
  return (
    <section className="radio radio-debrief" aria-label="Debrief">
      <div className="radio-body" tabIndex={0} aria-label="Your calls and takeaways">
        <h2 className="debrief-title">{missed === 0 ? (talks.length === 1 ? 'You made the call' : `All ${talks.length} calls passed`) : `${passed} of ${talks.length} calls passed`}</h2>
        <p className="situation">{missedOnly ? 'Repeat of the calls you missed.' : `${scenario.title}.${avg === null ? '' : ` Average ${avg} out of 100.`}`}</p>
        <ol className="calls">
          {talks.map((t) => {
            const r = rec.get(t.id)
            return (
              <li key={t.id}>
                <span className="calls-score nums">{r && !r.misheard ? r.score : '–'}</span>
                <span><span className="calls-to">To {t.to}</span><span className="calls-text">{fill(t.ideal)}</span>
                  <Mark status={r?.pass ? 'hit' : r ? 'wrong' : 'missing'}>{r?.misheard ? 'You said it right' : r?.pass ? 'Passed' : r ? (r.missed.length ? `Work on: ${r.missed.join(', ')}` : 'Not passed') : 'Skipped'}</Mark></span>
              </li>
            )
          })}
        </ol>
        {!missedOnly && scenario.debrief.length > 0 && <>
          <h3>Take away</h3>
          <ul className="takeaways">{scenario.debrief.map((d, n) => <li key={n}><p>{fill(d.point)}</p>{d.ref && <RefLink source={d.ref} />}</li>)}</ul>
        </>}
      </div>
      <footer className="debrief-foot">
        {missed > 0 ? <Button look="primary" size="large" wide onClick={onMissed}>{missed === 1 ? 'Repeat the missed call' : `Repeat the ${missed} missed calls`}</Button>
          : nextUp && <Button look="primary" size="large" wide href={`#/fly/${nextUp.id}`}>Next: {nextUp.title}</Button>}
        <div className="debrief-more">
          <TextButton onClick={onAgain}>Fly it again</TextButton>
          {missed > 0 && nextUp && <TextButton href={`#/fly/${nextUp.id}`}>Next scenario</TextButton>}
          {missed === 0 && <TextButton href="#/scenarios">All scenarios</TextButton>}
        </div>
      </footer>
    </section>
  )
}
