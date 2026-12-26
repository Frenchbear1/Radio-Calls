import { useEffect, useRef, type ReactNode } from 'react'
import type { AircraftState, Scenario } from '../../core/types'
import { useStore, callsignFor } from '../../store'
import { Button, Mark, TextButton } from '../kit'
import { Stage, type ChartInfo } from '../session/Stage'
import type { Lesson } from '../../learn/lessons'

export const FIELD = { lat: 26.1526, lon: -81.7753 }
export const AWAY: AircraftState = { lat: 26.03, lon: -81.86, altFt: 2500, hdg: 45, phase: 'cruise' }
export const PLANE: Lesson['aircraft'] = { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'Cessna 172S', icon: 'single', customisable: true }
export function useCallsign(aircraft: Scenario['aircraft'] = PLANE) {
  const tail = useStore((s) => s.settings.tail), make = useStore((s) => s.settings.make)
  return callsignFor(aircraft, { tail, make })
}

/** Same chart and same radio panel as a flight, holding a lesson instead. */
export function Frame({ title, info, at, of, foot, children, tall = true }: { title: string; info: ChartInfo; at?: number; of?: number; foot: ReactNode; children: ReactNode; tall?: boolean }) {
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => { if (body.current) body.current.scrollTop = 0; body.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }) }, [at])
  return (
    <Stage title={title} exit={{ label: 'Back to Learn', to: '/learn' }} info={info} tall={tall}>
      <section className="radio ln" aria-label={title}>
        {of !== undefined && of > 1 && at !== undefined && (
          <div className="ticks" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={of} aria-valuenow={at + 1}>
            {Array.from({ length: of }, (_, k) => <i key={k} data-s={k < at ? 'past' : k === at ? 'now' : undefined} />)}
          </div>
        )}
        <div ref={body} className="radio-body">{children}</div>
        <footer className="debrief-foot">{foot}</footer>
      </section>
    </Stage>
  )
}
/** Focus lands here when a screen changes, so a screen reader reads the new one. */
export const Title = ({ children }: { children: ReactNode }) => <h2 className="ln-title" tabIndex={-1}>{children}</h2>

export function Line({ who, station, children }: { who: 'them' | 'you'; station: string; children: ReactNode }) {
  return <div className={`line line-${who}`}><b>{station}</b><p>{children}</p></div>
}
export interface Choice { text: string; correct: boolean; why: string }
export function Choices({ options, chosen, onChoose }: { options: Choice[]; chosen: number | null; onChoose: (n: number) => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (chosen === null && !e.metaKey && !e.ctrlKey && !e.altKey && /^[1-4]$/.test(e.key) && options[+e.key - 1]) onChoose(+e.key - 1) }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })
  return (
    <ul className="choices">{options.map((o, n) => {
      const show = chosen !== null && (o.correct || n === chosen)
      return <li key={n}><button type="button" className="choice" data-state={show ? (o.correct ? 'right' : 'wrong') : undefined} aria-disabled={chosen !== null} onClick={() => { if (chosen === null) onChoose(n) }}>
        <span>{o.text}</span>
        {show && <span className="choice-why" role={n === chosen ? 'status' : undefined}><Mark status={o.correct ? 'hit' : 'wrong'}>{o.correct ? 'Right' : 'Not this one'}</Mark>{o.why}</span>}
      </button></li>
    })}</ul>
  )
}
export const Foot = ({ label, onClick, href, disabled, quiet }: { label: string; onClick?: () => void; href?: string; disabled?: boolean; quiet?: { label: string; onClick?: () => void; href?: string } }) => (
  <>
    <Button look="primary" size="large" wide onClick={onClick} href={href} disabled={disabled}>{label}</Button>
    {quiet && <div className="debrief-more"><TextButton onClick={quiet.onClick} href={quiet.href}>{quiet.label}</TextButton></div>}
  </>
)
