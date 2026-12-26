import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { HearStep, Scenario } from '../../core/types'
import { booth, type BoothClip, type Line } from '../../audio'
import { levelLabel, loadIndex, loadScenario, searchScenarios, type ScenarioInfo } from '../../content'
import { callsignFor, useStore } from '../../store'
import { Button, Empty, Field, Icon, IconButton, Row, Screen, SearchField, TextButton, toast } from '../kit'
import { audio, core } from '../session/deps'
import '../library/library.css'
import './settings.css'

const LIMIT = 45_000
export default function Booth({ pick }: { pick?: string }) {
  return pick ? <Lines id={pick} /> : <Choose />
}

function useClips() {
  const [clips, setClips] = useState<BoothClip[] | null>(null)
  useEffect(() => {
    let live = true
    const load = () => { booth.list().then((c) => { if (live) setClips(c) }, () => { if (live) setClips([]) }) }
    load()
    const off = booth.onChange(load)
    return () => { live = false; off() }
  }, [])
  return clips
}

function Choose() {
  const [index, setIndex] = useState<ScenarioInfo[]>([])
  const [q, setQ] = useState('')
  const query = useDeferredValue(q.trim())
  const clips = useClips()
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => { loadIndex().then(setIndex, () => {}) }, [])
  const found = useMemo(() => searchScenarios(index, query).slice(0, 12), [index, query])
  const save = async () => {
    try {
      const url = URL.createObjectURL(await booth.export()), a = document.createElement('a')
      a.href = url; a.download = 'radio-calls-voices.json'; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch { toast('The recordings couldn’t be read, so no file was saved.') }
  }
  const bring = async (f?: File) => {
    if (!f) return
    try { const n = await booth.import(f); toast(n === 1 ? '1 recording added' : `${n} recordings added`) } catch (e) { toast((e as Error).message) }
    if (file.current) file.current.value = ''
  }
  return (
    <Screen title="Voice booth" back={{ label: 'Settings', to: '/settings' }} intro="Choose a scenario, read its lines aloud, and it will play your recordings with the radio sound added. They stay on this device unless you save them to a file.">
      <SearchField label="Find a scenario to record" placeholder="Find a scenario" value={q} onChange={setQ} />
      <ul className="k-rows" style={{ marginTop: 10 }}>{found.map((s) => <li key={s.id}><Row href={`#/settings/voices/${s.id}`} title={s.title} detail={`${s.airport}, ${levelLabel(s.level)}`} trailing={<Icon name="forward" />} /></li>)}</ul>
      {query && index.length > 0 && !found.length && <Empty title={`Nothing matches “${query}”`} action={<Button onClick={() => setQ('')}>Clear search</Button>} />}
      <div className="st" style={{ marginTop: 32 }}><section><h2>Recordings on this device</h2>
        {clips?.length ? <ul className="k-rows">{clips.map((c) => <li key={c.key}><Row title={c.spoken} detail={`${c.station}${c.who ? `, read by ${c.who}` : ''}`} trailing={<IconButton icon="trash" label={`Delete the recording: ${c.spoken}`} onClick={() => void booth.remove(c.key).then(() => toast('Recording deleted'))} />} /></li>)}</ul>
          : <p>None yet.</p>}
        <div className="bt-go" style={{ marginTop: 14 }}>
          {!!clips?.length && <Button onClick={() => void save()}>Save all to a file</Button>}
          <Button onClick={() => file.current?.click()}>Add from a file</Button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void bring(e.target.files?.[0])} />
        </div></section></div>
    </Screen>
  )
}

function Lines({ id }: { id: string }) {
  const [s, setS] = useState<Scenario | null | undefined>()
  const [failed, setFailed] = useState(false)
  const settings = useStore((x) => x.settings)
  const clips = useClips()
  const [who, setWho] = useState('')
  const [now, setNow] = useState<{ step: string; phase: 'opening' | 'on' | 'playing' } | null>(null)
  const [note, setNote] = useState('')
  const rec = useRef<Awaited<ReturnType<typeof booth.record>> | null>(null)
  const bar = useRef<HTMLElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const gone = useRef(false)
  useEffect(() => { loadScenario(id).then((x) => setS(x ?? null), () => setFailed(true)) }, [id])
  useEffect(() => { gone.current = false; return () => { gone.current = true; clearTimeout(timer.current); rec.current?.cancel(); rec.current = null; audio.stopSpeaking() } }, [])

  const back = { label: 'Voice booth', to: '/settings/voices' }
  if (failed) return <Screen title="This scenario didn’t download" back={back}><p>Check your connection, then open it again.</p></Screen>
  if (s === undefined) return <Screen title="" back={back}><div aria-busy="true" /></Screen>
  if (s === null) return <Screen title="No scenario by that name" back={back} />
  const cs = callsignFor(s.aircraft, settings)
  const lines = s.steps.filter((x): x is HearStep => x.type === 'hear')
  const lineOf = (x: HearStep): Line => ({ text: x.text, say: x.say, role: x.role, station: x.station, cs })
  const have = new Set(clips?.map((c) => c.key))

  const stop = async (x: HearStep) => {
    const r = rec.current
    if (!r) return
    rec.current = null; clearTimeout(timer.current)
    try { await booth.save(lineOf(x), await r.stop(), who.trim() || undefined); toast('Recorded') } catch (e) { setNote((e as Error).message || 'That take wasn’t saved. Try it again.') }
    if (!gone.current) setNow(null)
  }
  const start = async (x: HearStep) => {
    audio.stopSpeaking(); setNote(''); setNow({ step: x.id, phase: 'opening' })
    try {
      await audio.unlockAudio()
      const r = await booth.record((l) => { if (bar.current) bar.current.style.transform = `scaleX(${l})` })
      if (gone.current) { r.cancel(); return }
      rec.current = r; setNow({ step: x.id, phase: 'on' })
      timer.current = setTimeout(() => void stop(x), LIMIT)
    } catch (e) { setNow(null); setNote((e as Error).message || 'The microphone didn’t start. Try again.') }
  }
  const play = async (x: HearStep) => {
    setNow({ step: x.id, phase: 'playing' })
    try { await audio.unlockAudio(); await audio.speak(lineOf(x)) } catch { setNote('That recording didn’t play.') }
    if (!gone.current) setNow((n) => (n?.step === x.id && n.phase === 'playing' ? null : n))
  }
  return (
    <Screen title={s.title} back={back} intro="Read each line as the person named above it. Aim for a brisk, even pace.">
      <Field label="Who’s reading" placeholder="Optional" value={who} maxLength={40} onChange={(e) => setWho(e.target.value)} />
      {note && <p className="k-error" role="alert"><Icon name="caution" size={16} />{note}</p>}
      {lines.length === 0 ? <Empty title="Nobody else talks in this scenario" action={<Button href="#/settings/voices">Choose another</Button>} /> : lines.map((x) => {
        const mine = now?.step === x.id ? now.phase : null, done = have.has(booth.key(lineOf(x)))
        return (
          <section key={x.id} className="bt-item">
            <h2>{x.station}</h2>
            <p className="bt-line">{core.fillCallsign(x.text, cs)}</p>
            {mine === 'on' && <div className="bt-bar" aria-hidden="true"><i ref={bar} /></div>}
            <div className="bt-go">
              {mine === 'on' ? <Button icon="stop" look="primary" onClick={() => void stop(x)}>Stop and keep</Button>
                : <Button icon="mic" disabled={!!now} onClick={() => void start(x)}>{mine === 'opening' ? 'Opening the microphone' : done ? 'Record again' : 'Record'}</Button>}
              {done && mine !== 'on' && <TextButton icon="play" disabled={!!now} onClick={() => void play(x)}>Play</TextButton>}
              {done && <span className="lib-state" data-s="passed"><Icon name="check" size={18} />Recorded</span>}
            </div>
          </section>
        )
      })}
    </Screen>
  )
}
