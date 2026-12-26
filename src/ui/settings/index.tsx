import { useState } from 'react'
import { LEVELS } from '../../content'
import type { Level } from '../../core/types'
import { useStore, validTail, type CaptionMode, type ThemeChoice } from '../../store'
import { findAirport } from '../../map/data'
import { Button, Field, Icon, Row, Screen, SegmentedControl, TextButton, Toggle } from '../kit'
import { setPrefs, usePrefs, type Prefs } from './prefs'
import { credits } from './credits'
import Booth from './Booth'
import './settings.css'

export default function Settings({ params }: { params: string[] }) {
  return params[0] === 'voices' ? <Booth pick={params[1]} /> : <Main />
}

function Main() {
  const { settings: s, set } = useStore()
  const p = usePrefs()
  const near = (v: number, steps: number[]) => String(steps.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)))
  return (
    <Screen title="Settings">
      <div className="st">
        <section><h2>You and your aircraft</h2>
          <div className="st-stack">
            <Aircraft />
            <SegmentedControl<Level> label="Working toward" value={p.goal || 'private'} onChange={(goal) => setPrefs({ goal })} options={LEVELS.map((l) => ({ value: l.id, label: l.short }))} />
          </div></section>
        <section><h2>Voices and radio</h2>
          <div className="st-stack">
            <SegmentedControl label="How fast they talk" value={near(s.rate, [0.85, 1, 1.2])} onChange={(v) => set({ rate: Number(v) })} options={[{ value: '0.85', label: 'Slower' }, { value: '1', label: 'Normal' }, { value: '1.2', label: 'Busy' }]} />
            <SegmentedControl label="Radio sound" value={near(p.radio, [0, 0.75, 1])} onChange={(v) => setPrefs({ radio: Number(v) })} options={[{ value: '0', label: 'Clear' }, { value: '0.75', label: 'Normal' }, { value: '1', label: 'Scratchy' }]} />
            <Toggle label="Hear yourself while you talk" help="Use headphones, or the microphone will pick itself up" checked={p.hearSelf} onChange={(hearSelf) => setPrefs({ hearSelf })} />
          </div></section>
        <section><h2>Practice</h2>
          <div className="st-stack">
            <SegmentedControl<CaptionMode> label="Captions" value={s.captions} onChange={(captions) => set({ captions })} options={[{ value: 'on', label: 'On' }, { value: 'after', label: 'After I answer' }, { value: 'off', label: 'Off' }]} />
            <Toggle label="Hands-free" help="Moves on by itself when a call passes" checked={s.handsFree} onChange={(handsFree) => set({ handsFree })} />
            <Toggle label="Tap to lock the key" help="A quick tap keeps it down until you tap again" checked={s.tapToLock} onChange={(tapToLock) => set({ tapToLock })} />
            <Toggle label="Type instead of talking" checked={s.typing} onChange={(typing) => set({ typing })} />
          </div></section>
        <section><h2>Chart and theme</h2>
          <div className="st-stack">
            <SegmentedControl<ThemeChoice> label="Theme" value={s.theme} onChange={(theme) => set({ theme })} options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'night', label: 'Night' }]} />
            <SegmentedControl<Prefs['chart']> label="Chart" value={p.chart === 'ifr-low' ? 'auto' : p.chart} onChange={(chart) => setPrefs({ chart })} options={[{ value: 'auto', label: 'Best fit' }, { value: 'sectional', label: 'Sectional' }, { value: 'tac', label: 'Terminal' }, { value: 'none', label: 'Plain' }]} />
            <Toggle label="Outline airspace on the chart" checked={s.airspace} onChange={(airspace) => set({ airspace })} />
          </div></section>
        <section><h2>Voice booth</h2><ul className="k-rows"><li><Row href="#/settings/voices" title="Record the controllers yourself" detail="Read any line aloud, or have a friend do it, and scenarios will play that voice" trailing={<Icon name="forward" />} /></li></ul></section>
        <section><h2>About Radio Calls</h2>
          <div className="st-text">
            <p><b>For training only, not for navigation.</b> Frequencies, runways and airspace change. Fly with current charts and the word of the controller you’re talking to.</p>
            <p>Radio Calls is free, and its code is public. Your scores and settings stay in this browser.</p>
          </div>
          <div><Button href="#/progress">Back up or clear your progress</Button></div>
        </section>
        <Credits />
      </div>
    </Screen>
  )
}

function Aircraft() {
  const { settings: s, set } = useStore()
  const home = usePrefs((x) => x.home)
  const [tail, setTail] = useState(s.tail), [field, setField] = useState(home)
  const [bad, setBad] = useState<{ tail?: string; home?: string; name?: string }>({})
  const saveTail = () => {
    const t = tail.trim().toUpperCase()
    if (t && !validTail(t)) { setBad((b) => ({ ...b, tail: 'That isn’t a US N-number, so it wasn’t saved. It looks like N738VT, never with I or O.' })); return }
    const full = t && !t.startsWith('N') ? `N${t}` : t
    setTail(full); set({ tail: full }); setBad((b) => ({ ...b, tail: undefined }))
  }
  const saveHome = async () => {
    const h = field.trim().toUpperCase()
    if (!h) { setPrefs({ home: '' }); setBad((b) => ({ ...b, home: undefined, name: undefined })); return }
    try {
      const a = await findAirport(h)
      if (!a) { setBad((b) => ({ ...b, home: `No US airport called ${h}, so it wasn’t saved. Use its code, such as KAPF or X01.`, name: undefined })); return }
      setField(a.id); setPrefs({ home: a.id }); setBad((b) => ({ ...b, home: undefined, name: a.name }))
    } catch { setPrefs({ home: h }) }
  }
  return (
    <div className="st-pair">
      <Field label="N-number" placeholder="N738VT" value={tail} maxLength={7} autoCapitalize="characters" autoComplete="off" spellCheck={false} error={bad.tail} help="Used wherever a scenario lets you fly your own aircraft" onChange={(e) => setTail(e.target.value.toUpperCase())} onBlur={saveTail} />
      <Field label="Said as" placeholder="Skyhawk" value={s.make} maxLength={20} autoCapitalize="words" autoComplete="off" help="The type you say before the number" onChange={(e) => set({ make: e.target.value })} />
      <Field label="Home airport" placeholder="KAPF" value={field} maxLength={5} autoCapitalize="characters" autoComplete="off" spellCheck={false} error={bad.home} help={bad.name ?? 'Route planning starts here'} onChange={(e) => setField(e.target.value.toUpperCase())} onBlur={() => void saveHome()} />
    </div>
  )
}

function Credits() {
  const [all, setAll] = useState(false)
  return (
    <section><h2>Credits</h2>
      <ul className="st-credits">{(all ? credits : credits.slice(0, 4)).map((c) => <li key={c.name}><a href={c.url} target="_blank" rel="noreferrer">{c.name}</a>. {c.what} {c.licence}.</li>)}</ul>
      {!all && <TextButton onClick={() => setAll(true)}>Show all credits and licenses</TextButton>}
    </section>
  )
}
