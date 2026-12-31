import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { HearStep, TalkStep } from '../../core/types'
import { Button, Icon, IconButton, Mark, RefLink, SegmentedControl, TextButton, toast, type IconName } from '../kit'
import { useStore } from '../../store'
import { Key } from './Key'
import { Result } from './Result'
import { level } from './mic'
import { supportText } from './support'
import type { Flight } from './useFlight'
import type { Ship, Speed } from './useShip'

/** A side slot beside the key: icon over a word, always in the same place. */
function Slot({ icon, label, onClick, strong, disabled }: { icon: IconName; label: string; onClick: () => void; strong?: boolean; disabled?: boolean }) {
  return <button type="button" className="slot" data-strong={strong || undefined} onClick={onClick} disabled={disabled}><Icon name={icon} size={24} /><span>{label}</span></button>
}

function Freqs({ f }: { f: Flight }) {
  const active = f.step.freq
  const other = f.steps.slice(f.i + 1).find((s) => s.freq && s.freq !== active)?.freq ?? [...f.steps.slice(0, f.i)].reverse().find((s) => s.freq && s.freq !== active)?.freq ?? '121.5'
  const [flipped, setFlipped] = useState(false)
  useEffect(() => setFlipped(false), [f.i])
  const bars = useRef<HTMLSpanElement>(null)
  useEffect(() => level.on((l) => bars.current?.style.setProperty('--l', l.toFixed(3))), [])
  const s = f.step
  const sending = f.phase === 'sending'
  const name = sending ? 'Transmitting' : f.talking ? f.talking.station : s.type === 'talk' ? s.to : f.forYou?.station ?? 'Listening'
  const a = flipped ? other : active ?? '', b = flipped ? active ?? '' : other
  if (!active) return <div className="freq freq-none" data-who={sending ? 'you' : f.talking ? 'them' : undefined}><span className="freq-name"><span ref={bars} className="bars" aria-hidden="true"><i /><i /><i /></span>{name}</span></div>
  return (
    <div className="freq" data-who={sending ? 'you' : f.talking ? 'them' : undefined}>
      <span className="freq-main"><span key={a} className="freq-num nums">{a}</span><span className="freq-name"><span ref={bars} className="bars" aria-hidden="true"><i /><i /><i /></span><span>{flipped ? 'Not this station' : name}</span></span></span>
      <button type="button" className="freq-flip" aria-label={`Swap to ${b}`} title="Swap active and standby" onClick={() => { setFlipped(!flipped); if (!flipped) toast(`${other} is active. Swap back to talk on ${active}.`) }}><Icon name="flip" size={24} /></button>
      <span className="freq-stby"><span key={b} className="nums">{b}</span><small>Standby</small></span>
    </div>
  )
}

function Caption({ f, s, last }: { f: Flight; s: HearStep; last: boolean }) {
  const mode = useStore((x) => x.settings.captions)
  const [peek, setPeek] = useState(false)
  const all = f.fill(s.text)
  const speaking = f.talking?.id === s.id
  const open = peek || mode === 'on' || f.silent === s.id || (mode === 'after' && (f.phase === 'result' || f.phase === 'decided'))
  const parts = all.split(/(\s+)/)
  return (
    <div className={`line line-them ${speaking ? 'is-live' : ''} ${last ? '' : 'line-old'}`}>
      <b>{s.station}</b>
      {open ? (
        <p>{speaking ? parts.map((w, n) => <span key={n} className={n / 2 < f.words ? '' : 'unsaid'}>{w}</span>) : all}</p>
      ) : (
        <p className="hidden-cap">{speaking ? 'Talking' : 'Heard'}<TextButton onClick={() => setPeek(true)}>Show the words</TextButton></p>
      )}
    </div>
  )
}

/** The learner's own line, as much of it as they asked for. Stays up while they talk. */
function Support({ f, step, heard }: { f: Flight; step: TalkStep; heard: string }) {
  const t = supportText(f.support, f.fill(step.ideal), step.elements, f.cs, heard)
  return <div className="line line-you support" data-level={f.support}><b>{{ script: 'Say this', keywords: 'Key words', letters: 'First letters', none: '' }[f.support]}</b><p aria-label={f.support === 'letters' ? 'First letters of the call' : undefined}>{t}</p></div>
}

function TypeBox({ f }: { f: Flight }) {
  const [t, setT] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const touch = matchMedia('(pointer: coarse)').matches
  useEffect(() => { if (!touch) ref.current?.focus() }, [touch])
  return (
    <form className="typebox" onSubmit={(e) => { e.preventDefault(); f.sendTyped(t) }}>
      <textarea ref={ref} rows={2} value={t} aria-label="Type your call" placeholder="Type your call as you’d say it" enterKeyHint="send" autoCapitalize="sentences" autoCorrect="off" spellCheck={false}
        onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.sendTyped(t) } }} />
      <Button type="submit" look="primary" disabled={!t.trim()}>Send</Button>
    </form>
  )
}

/** Between calls on a planned flight: where you are, what's next, and how fast to get there. */
function Underway({ f, t }: { f: Flight; t: Ship }) {
  const s = f.step, v = t.seen, who = s.type === 'hear' ? s.station : s.type === 'talk' ? s.to : ''
  const title = v.to.phase === 'taxi' || v.to.phase === 'ramp' ? 'Taxiing' : v.to.phase === 'runway' ? (v.ground ? 'Lining up' : 'Landing') : v.ground ? 'Taking off' : v.to.phase === 'final' || v.to.phase === 'pattern' ? 'Joining the pattern' : v.to.altFt - v.state.altFt > 200 ? 'Climbing' : v.state.altFt - v.to.altFt > 200 ? 'Descending' : 'On course'
  const min = v.seconds / 60 / t.speed, far = v.nm >= 1 ? `${Math.round(v.nm)} ${Math.round(v.nm) === 1 ? 'mile' : 'miles'}` : ''
  const when = min < 0.75 ? 'less than a minute' : `about ${Math.round(min)} ${Math.round(min) === 1 ? 'minute' : 'minutes'}`
  return (
    <div className="underway">
      <h2 className="turn">{title}</h2>
      <p className="situation">{who ? `Next on the radio: ${who}` : 'Next: a decision'}, in {far ? `${far}, ` : ''}{when}{t.speed > 1 ? ` at ${t.speed} times speed` : ''}.</p>
      <dl className="gauges nums"><div><dt>Altitude</dt><dd>{v.state.altFt.toLocaleString('en-US')} ft</dd></div><div><dt>Heading</dt><dd>{String(v.state.hdg).padStart(3, '0')}</dd></div><div><dt>Speed</dt><dd>{v.kt} kt</dd></div></dl>
      <SegmentedControl label="Time" value={String(t.speed)} onChange={(x) => t.setSpeed(Number(x) as Speed)} options={[{ value: '1', label: 'Real time' }, { value: '5', label: '5×' }, { value: '20', label: '20×' }]} />
    </div>
  )
}

export function Radio({ f, trip, brief, endLabel, status, answering }: { f: Flight; trip?: Ship; brief?: ReactNode; endLabel: string; status?: ReactNode; /** What this call answers, when it was played outside these steps */ answering?: string }) {
  const { step, phase } = f
  const cfg = useStore((s) => s.settings)
  const set = useStore((s) => s.set)
  const [help, setHelp] = useState(false)
  const [earlier, setEarlier] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => { setHelp(false); setEarlier(false) }, [f.i])
  const toHelp = () => requestAnimationFrame(() => {
    const el = body.current, h = el?.querySelector<HTMLElement>('.help')
    if (!el || !h) return
    const a = h.getBoundingClientRect(), b = el.getBoundingClientRect()
    if (a.bottom > b.bottom - 14) el.scrollTop += Math.min(a.top - b.top - 14, a.bottom - b.bottom + 18)
  })
  const openHelp = () => { setHelp(!help); if (!help) { f.showHint(); toHelp() } }
  useEffect(() => {
    const el = body.current
    if (!el || phase === 'decided') return
    el.scrollTop = phase === 'hearing' ? el.scrollHeight : 0
  }, [f.i, phase])

  const last = f.i >= f.steps.length - 1
  const typing = f.typing && step.type === 'talk' && phase === 'ready'
  const canNext = phase === 'result' || phase === 'decided' || (phase === 'hearing' && last && !f.talking)
  const hears = f.heardBefore
  const heard = answering ?? (step.type === 'talk' && f.forYou?.station === step.to ? f.forYou.text : '')
  // On your turn, the line you're answering comes first and the rest is a tap away.
  const older = step.type === 'talk' && hears.length > 1 && !earlier

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input, textarea, select') || document.querySelector('dialog[open]')) return
      if (e.key === 'Enter' && !t.closest('button, a')) { if (phase === 'brief') f.start(); else if (phase === 'moving') trip?.skip(); else if (canNext) f.next(); else return }
      else if (e.key === 'r' && f.forYou) void f.sayAgain(f.forYou)
      else if (e.key === 'h' && phase === 'ready') openHelp()
      else if (e.key === 't' && phase === 'ready') f.setTyped(true)
      else if (phase === 'deciding' && step.type === 'decide' && /^[1-4]$/.test(e.key) && step.options[+e.key - 1]) f.choose(+e.key - 1)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  })

  if (phase === 'brief') return <section className="radio radio-brief" aria-label="Before you start">{brief}</section>

  const missed = phase === 'result' && !f.grade?.pass
  const keyLabel = phase === 'sending' ? 'Stop transmitting' : 'Transmit'
  const under = phase === 'sending' ? 'Release when you’re done' : phase === 'grading' ? 'Checking' : phase === 'hearing' && f.fetching ? 'Getting this voice. It’s a one-time download' : phase === 'hearing' && f.talking && f.silent === f.talking.id ? 'No voice for this one, so read along' : phase === 'hearing' && f.talking ? 'Wait for them to finish' 
    : phase === 'result' ? 'Hold to try again' : phase === 'ready' ? 'Hold to talk' : 'Listen'
  const again = f.forYou && <IconButton icon="replay" label="Say again" onClick={() => void f.sayAgain(f.forYou!)} disabled={!!f.talking || phase === 'sending' || phase === 'grading'} />

  return (
    <section className="radio" data-phase={phase} aria-label="Radio" onClickCapture={(e) => { if (e.detail > 0 && !(e.target as HTMLElement).closest('textarea, a')) (document.activeElement as HTMLElement | null)?.blur?.() }}>
      <Freqs f={f} />
      {status}
      <div ref={body} className="radio-body" tabIndex={-1}>
        {phase === 'moving' && trip ? <Underway f={f} t={trip} /> : phase === 'result' && f.grade ? <Result f={f} /> : (
          <>
            {step.type === 'hear' && step.situation && <p className="situation">{f.fill(step.situation)}</p>}
            {hears.length > 0 && (step.type !== 'decide' || earlier) && <div className="lines">
              {(older ? [f.forYou!] : hears).map((s, n, a) => <Caption key={s.id + n} f={f} s={s} last={n === a.length - 1} />)}
              {phase !== 'hearing' && again}
            </div>}
            {step.type === 'talk' && phase === 'ready' && (
              <div className="ask">
                <h2 className="turn">{heard ? 'Answer' : 'Call'} {step.to}</h2>
                <p className="situation">{f.fill(step.situation)}</p>
                {(help || f.support !== 'none') && <div className="help">
                  {f.support !== 'none' && <Support f={f} step={step} heard={f.fill(heard)} />}
                  {help && <SegmentedControl hideLabel label="How much of the call to show" value={f.support} onChange={(l) => { f.showSupport(l); toHelp() }} options={[{ value: 'none', label: 'Just a hint' }, { value: 'letters', label: 'First letters' }, { value: 'keywords', label: 'Key words' }, { value: 'script', label: 'Whole call' }]} />}
                  {help && <p className="hint"><Icon name="hint" size={20} /><span>{f.fill(step.hint)}</span></p>}
                </div>}
                {f.note && <p className="note" role="status">{f.note}</p>}
                {typing && f.micReason && <p className="note">{f.micReason}</p>}
                {older && <TextButton className="earlier" onClick={() => setEarlier(true)}>What else was said</TextButton>}
              </div>
            )}
            {(phase === 'sending' || phase === 'grading') && <div className="line line-you is-live" aria-live="off"><b>You</b><p>{f.live || <span className="unsaid-dim">{f.open ? 'Go ahead' : 'Opening the microphone'}</span>}</p></div>}
            {phase === 'sending' && step.type === 'talk' && f.support !== 'none' && <Support f={f} step={step} heard={f.fill(heard)} />}
            {step.type === 'decide' && (
              <div className="ask">
                <p className="situation">{f.fill(step.situation)}</p>
                <h2 className="question">{f.fill(step.question)}</h2>
                <ul className="choices">
                  {step.options.map((o, n) => {
                    const show = phase === 'decided' && (o.correct || n === f.choice)
                    return <li key={n}><button type="button" className="choice" data-state={show ? (o.correct ? 'right' : 'wrong') : undefined} aria-disabled={phase === 'decided'} onClick={() => f.choose(n)}>
                      <span>{f.fill(o.text)}</span>
                      {show && <span className="choice-why"><Mark status={o.correct ? 'hit' : 'wrong'}>{o.correct ? 'Right' : 'Not this one'}</Mark>{f.fill(o.why)}</span>}
                    </button></li>
                  })}
                </ul>
                {hears.length > 0 && !earlier && phase === 'deciding' && <TextButton className="earlier" onClick={() => setEarlier(true)}>What was said</TextButton>}
                {phase === 'decided' && <p className="refs">{step.refs.map((r, n) => <RefLink key={n} source={r} />)}</p>}
              </div>
            )}
          </>
        )}
      </div>
      {phase === 'moving' ? (
        <footer className="radio-foot radio-foot-next"><Button size="large" wide onClick={() => trip?.skip()}>Go to the next call</Button></footer>
      ) : typing ? (
        <footer className="radio-foot radio-foot-type">
          <TypeBox key={f.i} f={f} />
          <div className="type-under">
            <TextButton icon="mic" onClick={() => { set({ typing: false }); f.setTyped(false) }} disabled={!f.canTalk}>Talk instead</TextButton>
            <TextButton icon="hint" aria-expanded={help} onClick={openHelp}>Help</TextButton>
          </div>
        </footer>
      ) : step.type === 'decide' ? (
        phase === 'decided' && <footer className="radio-foot radio-foot-next"><Button look="primary" size="large" wide onClick={() => void f.next()}>{last ? endLabel : 'Next'}</Button></footer>
      ) : (
        <footer className="radio-foot">
          <div className="foot-row">
            {phase === 'result' ? <Slot icon="undo" label="Try again" strong={missed} onClick={f.retry} />
              : <Slot icon="keyboard" label="Type" onClick={() => f.setTyped(true)} disabled={phase !== 'ready'} />}
            <Key on={phase === 'sending'} busy={phase === 'grading'} enabled={step.type === 'talk' && (phase === 'ready' || phase === 'result')} label={keyLabel} onDown={() => void f.keyDown()} onUp={(c) => void f.keyUp(c)} />
            {canNext ? <Slot icon="forward" label={last ? endLabel : 'Next'} strong={!missed} onClick={() => void f.next()} />
              : phase === 'hearing' ? <Slot icon="skip" label="Skip" onClick={() => void f.next()} />
              : <Slot icon="hint" label="Help" onClick={openHelp} disabled={phase !== 'ready'} />}
          </div>
          <p className="foot-word">{under}{phase === 'ready' && <span className="only-keys">, or hold the space bar</span>}</p>
        </footer>
      )}
      <p className="sr-only" aria-live="polite">{phase === 'ready' ? `Your turn. ${step.type === 'talk' ? f.fill(step.situation) : ''}` : phase === 'sending' ? 'Transmitting' : f.talking && cfg.captions === 'on' ? '' : ''}</p>
    </section>
  )
}
