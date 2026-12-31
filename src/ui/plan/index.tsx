import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import type { AircraftState } from '../../core/types'
import type { FlightPlan, Note, PlanInput, PlanIssue, Rules, RunwayChoice } from '../../plan/types'
import { callsignFor, useStore } from '../../store'
import { findAirport } from '../../map/data'
import { Button, Field, Icon, IconButton, Row, SegmentedControl, Sheet, TextButton, toast } from '../kit'
import { go } from '../shell/router'
import { core } from '../session/deps'
import { rememberRoute, usePrefs } from '../settings/prefs'
import { ChartPage, type Marker, type View } from '../home/ChartPage'
import { Hear } from './Hear'
import { EXAMPLES_NOTE, SPACE, along, altitude, buildStrip, cap, cardText, fitZoom, middle, spaceName, spanTime, type Stop } from './strip'
import '../library/library.css'
import './plan.css'

interface Draft { route: string; rules: Rules | ''; alt: string }
type Adjust = Pick<PlanInput, 'runways' | 'approach'>
/* Outlives the screen, so flying the route and coming back finds it still worked out. */
const usePlan = create<{ draft: Draft; plan: FlightPlan | null; adjust: Adjust; editing: boolean }>(() => ({ draft: { route: '', rules: '', alt: '' }, plan: null, adjust: {}, editing: true }))
const setDraft = (p: Partial<Draft>) => usePlan.setState((s) => ({ draft: { ...s.draft, ...p } }))

const EXAMPLES = [
  { route: 'KAPF KSRQ VFR 4500', about: 'Naples to Sarasota, VFR' },
  { route: 'KBED KPWM VFR 5500', about: 'Hanscom to Portland, Maine, VFR' },
  { route: 'KAPF RSW KLAL IFR 6000', about: 'Naples to Lakeland, IFR' },
]
const issuesOf = (e: unknown): PlanIssue[] => {
  const list = (e as { issues?: PlanIssue[] })?.issues
  if (Array.isArray(list) && list.length) return list
  return navigator.onLine ? [{ message: 'The airport and airspace data didn’t load.', suggestion: 'Try again. Your route is still here.' }]
    : [{ message: 'You’re offline, and the airport data isn’t saved on this device yet.', suggestion: 'Connect once, then planning works offline too, without live weather.' }]
}

/** Somewhere to look until there's a home airport or a route: the first example's departure. */
const NAPLES: AircraftState = { lat: 26.1525, lon: -81.7797, altFt: 8, hdg: 50, phase: 'ramp' }

export default function Plan() {
  const { draft, plan, adjust, editing } = usePlan()
  const settings = useStore((s) => s.settings), saveFlight = useStore((s) => s.saveFlight)
  const { home, routes } = usePrefs()
  const [busy, setBusy] = useState<{ step: string; done: number; of: number } | null>(null)
  const [issues, setIssues] = useState<PlanIssue[]>([])
  const [near, setNear] = useState<AircraftState | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [card, setCard] = useState(false)
  const [parking, setParking] = useState(false)   // choosing a ramp
  const run = useRef(0)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => () => { run.current++ }, [])
  useEffect(() => {
    if (!home) return
    let live = true
    findAirport(home).then((a) => { if (live && a) setNear({ lat: a.lat, lon: a.lon, altFt: a.elevFt, hdg: 360, phase: 'ramp' }) }, () => {})
    return () => { live = false }
  }, [home])

  const work = async (d: Draft, adj: Adjust) => {
    const mine = ++run.current
    setIssues([])
    if (!d.route.trim()) { setIssues([{ message: 'Enter a route first.', suggestion: 'Two airports are enough, such as KAPF KSRQ.' }]); return }
    const ft = Number(d.alt.replace(/[^\d]/g, ''))
    setBusy({ step: 'Reading the route', done: 0, of: 1 })
    try {
      const { buildPlan } = await import('../../plan')
      const cs = callsignFor({ callsign: '', type: '', icon: 'single', customisable: true }, settings).callsign
      const p = await buildPlan({ route: d.route, rules: d.rules || undefined, altitudeFt: ft ? (/^\s*FL/i.test(d.alt) ? ft * 100 : ft) : undefined, callsign: cs || undefined, ...adj },
        (x) => { if (run.current === mine) setBusy(x) })
      if (run.current !== mine) return
      usePlan.setState({ plan: p, adjust: adj, editing: false, draft: { ...d, rules: p.rules, alt: String(p.altitudeFt) } })
      setOpen(null)
      rememberRoute(d.route.trim(), `${p.departure.ident} to ${p.destination.ident}`)
      if (editing) requestAnimationFrame(() => { top.current?.closest('.cp-scroll')?.scrollTo(0, 0); top.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }) })
    } catch (e) { if (run.current === mine) { if (!(e as { issues?: unknown }).issues) console.error(e); setIssues(issuesOf(e)) } }
    finally { if (run.current === mine) setBusy(null) }
  }
  const start = (route: string) => { const d = { route, rules: '' as const, alt: '' }; usePlan.setState({ draft: d }); void work(d, {}) }

  const stops = useMemo(() => (plan ? buildStrip(plan) : []), [plan])
  const say = (t: string) => core.fillCallsign(t, plan!.scenario.aircraft)
  const view = useMemo((): View | null => {
    if (!plan || editing) return { state: near ?? NAPLES, plane: false, chart: 'sectional', zoom: 9 }
    if (parking) {
      const all = plan.ramps.departure, at = all.find((r) => r.id === plan.ramps.from) ?? all[0]
      const parked = plan.scenario.steps.find((x) => x.state?.phase === 'ramp')?.state
      return { state: { lat: at.lat, lon: at.lon, altFt: plan.departure.elevFt, hdg: parked?.hdg ?? 360, phase: 'ramp' }, chart: 'sectional', zoom: 14.1, icon: plan.scenario.aircraft.icon,
        markers: all.filter((r) => r !== at).map((r): Marker => ({ id: r.id, lat: r.lat, lon: r.lon, label: r.name, kind: 'ramp' })) }
    }
    const s = stops.find((x) => x.id === open)
    const own = s?.kind === 'talk' ? s.steps.find((x) => x.state)?.state : undefined
    const side = innerWidth > innerHeight, wide = innerWidth >= 1000 && innerHeight >= 480
    const [w, h] = wide ? [innerWidth - 680, innerHeight] : side ? [innerWidth * 0.42, innerHeight] : [innerWidth, innerHeight * 0.27]
    const markers = plan.points.map((p, i): Marker => ({ id: `${p.ident}${i}`, lat: p.lat, lon: p.lon, label: p.ident, kind: p.kind === 'airport' ? 'airport' : p.kind === 'vor' || p.kind === 'ndb' ? 'navaid' : 'fix' }))
    // The whole route at first, with the aeroplane where it starts
    return { state: s ? own ?? along(plan, s.nm) : plan.scenario.steps.find((x) => x.state)?.state ?? along(plan, 0), focus: s ? undefined : middle(plan), route: plan.line, markers, icon: plan.scenario.aircraft.icon, chart: plan.altitudeFt >= 18000 ? 'ifr-high' : plan.rules === 'IFR' ? 'ifr-low' : 'sectional',
      zoom: s ? 10 : fitZoom(plan.line, w, h) }
  }, [plan, stops, open, editing, near, parking])

  if (!plan || editing) return (
    <ChartPage view={view} share={['26%', '38%']}>
      <div className="pl" ref={top}>
        <h1 tabIndex={-1}>Plan a flight</h1>
        <p className="pl-intro">Enter a route to see the airspace, who you’ll talk to and what you’ll say. Then practice it.</p>
        <form className="pl-form" onSubmit={(e) => { e.preventDefault(); void work(draft, {}) }}>
          <div><label className="k-label" htmlFor="route">Route</label>
            <textarea id="route" className="k-input" rows={2} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={`${home || 'KAPF'} KSRQ`} value={draft.route} aria-describedby="route-h" aria-invalid={issues.length > 0 || undefined}
              onChange={(e) => setDraft({ route: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void work(draft, {}) } }} />
            <p id="route-h" className="k-help">Airports, VORs, fixes and airways. You can paste a filed flight plan.</p></div>
          {issues.length > 0 && <ul className="pl-err" role="alert">{issues.map((x, i) => <li key={i}><Icon name="caution" /><p>{x.message}{x.suggestion && ` ${x.suggestion}`}</p></li>)}</ul>}
          <div className="pl-pair">
            <SegmentedControl label="Rules" value={draft.rules || 'VFR'} onChange={(rules) => setDraft({ rules })} options={[{ value: 'VFR', label: 'VFR' }, { value: 'IFR', label: 'IFR' }]} />
            <Field label="Altitude" inputMode="numeric" placeholder="We’ll suggest one" value={draft.alt} onChange={(e) => setDraft({ alt: e.target.value })} />
          </div>
          {busy ? <Busy {...busy} /> : <div className="pl-go"><Button look="primary" size="large" type="submit">Work out the flight</Button>{plan && <TextButton onClick={() => usePlan.setState({ editing: false })}>Back to {plan.departure.ident} to {plan.destination.ident}</TextButton>}</div>}
        </form>
        {!busy && <><h2>{routes.length ? 'Recent routes' : 'Try one of these'}</h2>
          <ul className="k-rows">{routes.length ? routes.slice(0, 5).map((r) => <li key={r.route}><Row onClick={() => start(r.route)} title={r.title} detail={r.route} /></li>)
            : EXAMPLES.map((x) => <li key={x.route}><Row onClick={() => start(x.route)} title={x.route} detail={x.about} /></li>)}</ul></>}
      </div>
    </ChartPage>
  )

  const park = (from?: string, to?: string) => usePlan.setState({ plan: plan.withRamps(from ?? plan.ramps.from, to ?? plan.ramps.to) })
  const fly = () => { saveFlight(plan.scenario); go(`/fly/${plan.scenario.id}`) }
  if (parking) {
    const way = plan.scenario.steps.find((x) => x.type === 'hear' && x.role === 'ground' && /taxi via/.test(x.text)), taxi = way?.type === 'hear' ? /taxi via (.+)\.$/.exec(way.text)?.[1] : ''
    return (
      <ChartPage tall view={view} share={['44%', '52%']} onMarker={(id) => park(id)}
        over={<IconButton look="solid" icon="back" label="Back to the plan" onClick={() => setParking(false)} />}
        footer={<div className="pl-foot"><Button look="primary" size="large" onClick={fly}>Start here</Button></div>}>
        <div className="pl">
          <h1 tabIndex={-1}>Where are you parked?</h1>
          <p className="pl-sum">Pick a ramp at {plan.departure.name}, here or on the map. Ground will clear you to taxi from there.</p>
          <ul className="k-rows pl-ramps">{plan.ramps.departure.map((r) => { const on = r.id === plan.ramps.from; return (
            <li key={r.id}><Row onClick={() => park(r.id)} current={on} title={r.name} detail={on && taxi ? `To runway ${plan.runways.departure.replace(/^0/, '')} via ${taxi}` : `${cap(r.side)} side of the airport`} trailing={on ? <Icon name="check" /> : undefined} /></li>) })}</ul>
          <p className="pl-src">Ramps and taxiways come from the FAA’s airport map. Closures and today’s taxi flow aren’t included.</p>
        </div>
      </ChartPage>
    )
  }

  const redo = (d: Partial<Draft>, a: Adjust = {}) => { const next = { ...draft, ...d }; setDraft(d); void work(next, { ...adjust, ...a }) }
  const windy = (r: RunwayChoice) => (r.headwindKt === undefined ? r.id : `${r.id}, ${r.headwindKt < 0 ? `tailwind ${Math.round(-r.headwindKt)}` : `headwind ${Math.round(r.headwindKt)}`}`)
  const ready = plan.frequencies.filter((f) => f.phase === 'any')
  return (
    <ChartPage tall view={view} share={['28%', '40%']}
      over={<IconButton look="solid" icon="pencil" label="Change the route" onClick={() => usePlan.setState({ editing: true })} />}
      footer={<div className="pl-foot"><Button look="primary" size="large" disabled={!!busy} onClick={() => (plan.ramps.departure.length > 1 ? setParking(true) : fly())}>Fly this route</Button><Button size="large" onClick={() => setCard(true)}>Comm card</Button></div>}>
      <div className="pl" ref={top}>
        <h1 tabIndex={-1}>{plan.departure.ident} to {plan.destination.ident}</h1>
        <p className="pl-sum">{Math.round(plan.distanceNm)} nm, {spanTime(plan.eteMin)} at {plan.tas} knots without wind. {plan.points.length > 2 && `Via ${plan.points.slice(1, -1).map((p) => p.ident).join(', ')}.`}</p>
        <Notes list={plan.notes.filter((n) => !aside(n)).sort((a) => (a.level === 'stop' ? -1 : 1))} />
        <div className="pl-adjust">
          <div className="pl-pair">
            <SegmentedControl label="Rules" value={plan.rules} onChange={(rules) => redo({ rules, alt: '' }, { approach: undefined })} options={[{ value: 'VFR', label: 'VFR' }, { value: 'IFR', label: 'IFR' }]} />
            <Altitude key={plan.altitudeFt} ft={plan.altitudeFt} onSet={(alt) => redo({ alt })} />
            <Pick label={`Takeoff, ${plan.departure.ident}`} value={plan.runways.departure} options={plan.runways.departureOptions.map((r) => [r.id, windy(r)])} onPick={(v) => redo({}, { runways: { ...adjust.runways, departure: v } })} />
            <Pick label={`Landing, ${plan.destination.ident}`} value={plan.runways.arrival} options={plan.runways.arrivalOptions.map((r) => [r.id, windy(r)])} onPick={(v) => redo({}, { runways: { ...adjust.runways, arrival: v }, approach: undefined })} />
          </div>
          {(plan.ramps.departure.length > 1 || plan.ramps.arrival.length > 1) && <div className="pl-pair">
            {plan.ramps.departure.length > 1 && <Pick label={`Parked at ${plan.departure.ident}`} value={plan.ramps.from!} options={plan.ramps.departure.map((r) => [r.id, r.name])} onPick={(v) => park(v)} />}
            {plan.ramps.arrival.length > 1 && <Pick label={`Going to park at ${plan.destination.ident}`} value={plan.ramps.to!} options={plan.ramps.arrival.map((r) => [r.id, r.name])} onPick={(v) => park(undefined, v)} />}
          </div>}
          {plan.rules === 'IFR' && plan.approaches.length > 0 && <Pick label="Approach" value={plan.approach ?? 'visual'} options={[...plan.approaches.filter((a) => a !== 'visual').map((a): [string, string] => [a, a]), ['visual', 'Visual approach']]} onPick={(approach) => redo({}, { approach })} />}
        </div>
        {busy && <Busy {...busy} />}
        {issues.length > 0 && <ul className="pl-err pl-notes" role="alert">{issues.map((x, i) => <li key={i}><Icon name="caution" /><p>{x.message}{x.suggestion && ` ${x.suggestion}`}</p></li>)}</ul>}
        <div className={busy ? 'pl-stale' : undefined}>
          <h2>The flight, in order</h2>
          <ul className="k-rows pl-warm"><li><Row onClick={() => { saveFlight(plan.scenario); go(`/learn/before/${plan.scenario.id}`) }} leading={<Icon name="clock" />} title="Five-minute warm-up" detail="Just the calls you’d least like to fumble on this route" trailing={<Icon name="forward" />} /></li></ul>
          <div className="pl-strip">{stops.map((s) => <StopItem key={s.id} s={s} say={say} cs={plan.scenario.aircraft} open={open === s.id} onOpen={(o) => setOpen((c) => (o ? s.id : c === s.id ? null : c))} />)}</div>
          {ready.length > 0 && <><h2>Also have ready</h2><ul className="k-rows">{ready.map((r) => <li key={r.id}><Row title={r.station} detail={r.note} trailing={r.mhz && <span className="pl-mhz">{r.mhz}</span>} /></li>)}</ul></>}
          {plan.nearby.length > 0 && <><h2>Close by, not entered</h2><ul className="pl-quiet">{plan.nearby.map((n, i) => <li key={i}>{n.text}</li>)}</ul></>}
          <h2>Before you rely on it</h2>
          <Notes list={plan.notes.filter((n) => aside(n))} />
          <h2>Where this comes from</h2>
          <ul className="pl-quiet">{plan.sources.map((s) => <li key={s.name}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}, {s.live ? `checked just now (${s.date})` : s.date}</li>)}
            <li>For training only, not for navigation. Check current charts, NOTAMs and frequencies before you fly.</li></ul>
        </div>
      </div>
      <Sheet open={card} onClose={() => setCard(false)} title="Comm card" footer={<div className="pl-foot">
        <Button look="primary" onClick={() => { navigator.clipboard.writeText(cardText(plan, stops, say)).then(() => toast('Comm card copied'), () => toast('Copying is blocked in this browser. Print it instead.')) }}>Copy as text</Button><Button onClick={() => print()}>Print</Button></div>}>
        <Card plan={plan} stops={stops} say={say} />
      </Sheet>
      {createPortal(<div className="print-only" aria-hidden="true"><Card plan={plan} stops={stops} say={say} /></div>, document.body)}
    </ChartPage>
  )
}

/** Notes about how old the data is matter before a real flight, not before practice, so they wait below the strip. */
const aside = (n: Note) => n.level === 'info' || (n.level === 'caution' && /saved FAA data/i.test(n.text))
const Notes = ({ list }: { list: Note[] }) => list.length > 0 && <ul className="pl-notes">{list.map((n, i) => (
  <li key={i} className="pl-note" data-l={n.level}><Icon name={n.level === 'info' ? 'info' : 'caution'} size={20} /><p>{n.text}{n.url && <> <a href={n.url} target="_blank" rel="noreferrer">Open the source</a></>}</p></li>
))}</ul>

const Busy = ({ step, done, of }: { step: string; done: number; of: number }) => (
  <div className="pl-busy" role="status"><p>{step}</p><div aria-hidden="true"><i style={{ transform: `scaleX(${of ? Math.max(0.04, done / of) : 0.04})` }} /></div></div>
)
function Pick({ label, value, options, onPick }: { label: string; value: string; options: [string, string][]; onPick: (v: string) => void }) {
  const id = `pick-${label.replace(/\W+/g, '-')}`
  return <div><label className="k-label" htmlFor={id}>{label}</label><span className="lib-select"><select id={id} value={value} onChange={(e) => onPick(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><Icon name="down" size={18} /></span></div>
}
/** Works out the flight again when you leave the field, not on every digit. */
function Altitude({ ft, onSet }: { ft: number; onSet: (v: string) => void }) {
  const [v, setV] = useState(ft.toLocaleString('en-US'))
  const commit = () => { const n = v.replace(/\D/g, ''); if (n && Number(n) !== ft) onSet(n); else setV(ft.toLocaleString('en-US')) }
  return <Field label="Altitude, feet" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

function StopItem({ s, say, cs, open, onOpen }: { s: Stop; say: (t: string) => string; cs: { callsign: string; short?: string }; open: boolean; onOpen: (o: boolean) => void }) {
  const at = s.nm >= 1 ? `At ${Math.round(s.nm)} nm` : ''
  if (s.kind === 'airspace') {
    const h = s.hit
    return (
      <details className="pl-stop" data-k="airspace" open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
        <summary><span className="pl-dot" /><span><b>{spaceName(h)}</b><small>{[at || 'From the start', NEED[h.need]].filter(Boolean).join('. ')}</small></span><Icon name="down" size={18} /></summary>
        <div className="pl-in"><p>{h.requirement}</p>
          <p>{SPACE[h.type] ?? h.type} from {h.floor} to {h.ceiling}. You’re at {altitude(h.altitudeFt)}, inside from {Math.round(h.enterNm)} to {Math.round(h.exitNm)} nm along the route.{h.schedule ? ` In effect: ${h.schedule}.` : ''}</p>
          <p className="pl-src"><a href={h.url} target="_blank" rel="noreferrer">Read the rule</a>. Boundary: {h.source}</p></div>
      </details>
    )
  }
  const r = s.row, calls = s.steps.filter((x) => x.type === 'talk').length
  const lead = r.role === 'weather' ? 'Hear the weather before you call' : calls ? `${calls} ${calls === 1 ? 'call' : 'calls'} to make` : r.role === 'ctaf' ? 'When the tower is closed' : r.role === 'approach' || r.role === 'center' ? 'You may be handed to this sector' : 'Have it ready'
  return (
    <details className="pl-stop" open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary><span className="pl-dot" /><span><b>{r.station}</b><small>{[at, lead].filter(Boolean).join('. ')}</small></span><span className="pl-mhz">{r.mhz ?? 'Look up'}{r.expected && r.mhz && <small>expected</small>}</span></summary>
      <div className="pl-in">
        {s.steps.map((x) => x.type === 'hear' ? <p key={x.id} className="pl-line"><small>{x.station}</small>{say(x.text)}<Hear name={x.station} line={{ text: x.text, say: x.say, role: x.role, station: x.station, cs }} /></p>
          : x.type === 'talk' ? <p key={x.id} className="pl-line" data-by="you"><small>You</small>{say(x.ideal)}<Hear name="your call" line={{ text: x.ideal, role: 'pilot', station: 'You', cs }} /></p>
          : <p key={x.id}>{x.question} {x.options.find((o) => o.correct)?.text}</p>)}
        {r.note && <p>{r.note}</p>}
        <p className="pl-src">Frequency: {r.source}, {r.date}</p>
      </div>
    </details>
  )
}
const NEED = { clearance: 'You need a clearance to enter', 'two-way': 'Talk to them before you enter', permission: 'You need permission to enter', equipment: 'Equipment required', procedure: 'Special procedure', awareness: 'Know it’s there' }

function Card({ plan, stops, say }: { plan: FlightPlan; stops: Stop[]; say: (t: string) => string }) {
  return (
    <div className="card">
      <h3>{plan.departure.ident} to {plan.destination.ident}</h3>
      <p>{plan.scenario.aircraft.callsign}, {plan.rules}, {altitude(plan.altitudeFt)}, {Math.round(plan.distanceNm)} nm, {spanTime(plan.eteMin)}. {plan.points.map((p) => p.ident).join(' ')}</p>
      <table><tbody>{stops.map((s) => s.kind === 'airspace'
        ? <tr key={s.id}><td>{s.nm < 1 ? 'Start' : `${Math.round(s.nm)} nm`}</td><td><b>{spaceName(s.hit)}</b>{NEED[s.hit.need]}. {cap(s.hit.floor)} to {s.hit.ceiling}.</td></tr>
        : <tr key={s.id}><td>{s.row.mhz ?? 'Look up'}</td><td><b>{s.row.station}{s.row.expected && ' (expected)'}</b>{s.steps.filter((x) => x.type === 'talk').map((x) => <p key={x.id}>{say(x.ideal)}</p>)}</td></tr>)}
        {plan.frequencies.filter((f) => f.phase === 'any' && f.mhz).map((f) => <tr key={f.id}><td>{f.mhz}</td><td><b>{f.station}</b></td></tr>)}</tbody></table>
      <p className="card-foot">{EXAMPLES_NOTE}</p>
      <p className="card-foot">Radio Calls. For training only, not for navigation. Check current charts, NOTAMs and frequencies before you fly.</p>
    </div>
  )
}
