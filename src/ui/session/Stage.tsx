import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import type { AircraftState, LatLon, Scenario } from '../../core/types'
import { IconButton, SegmentedControl, Sheet, Toggle } from '../kit'
import { useStore } from '../../store'
import { go } from '../shell/router'
import { useTheme } from '../shell/theme'
import { ChartMap } from './deps'
import { Kneeboard } from './Kneeboard'
import { level } from './mic'
import { distanceNm } from '../../map/geo'
import { chartFor } from '../home/ChartPage'
import { usePrefs } from '../settings/prefs'
import type { TrafficFeed } from '../../map/props'
import { setShowTraffic, useShowTraffic } from '../../map/trafficPref'
import './session.css'

class ChartGuard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? <p className="chart-off">The chart didn’t load. The radio still works.</p> : this.props.children }
}

export interface ChartInfo { state: AircraftState; route?: LatLon[]; chart: Scenario['place']['chart']; zoom: number; icon: Scenario['aircraft']['icon']; who: 'you' | 'them' | null; from?: LatLon; traffic?: TrafficFeed }

/** Without a drawn route the plane would cross three states between drills. Lift it and set it down instead. On the ground the chart finds its own way. */
function useStepped(next: AircraftState, route?: LatLon[]): AircraftState | null {
  const [shown, setShown] = useState<AircraftState | null>(next)
  const last = useRef(next)
  useEffect(() => {
    const a = last.current; last.current = next
    if (a === next) return
    const hop = !route?.length && distanceNm(a, next) > 60
    if (!hop) { setShown(next); return }
    setShown(null)
    const t = setTimeout(() => setShown(next), 180)
    return () => clearTimeout(t)
  }, [next, route])
  return shown
}

/** The chart reads the voice level itself each frame, so talking never re-renders the page. */
export function Chart({ info, padding }: { info: ChartInfo; padding: { top: number; right: number; bottom: number; left: number } }) {
  const theme = useTheme()
  const state = useStepped(info.state, info.route)
  const pref = usePrefs((s) => s.chart)
  const airspace = useStore((s) => s.settings.airspace)
  return (
    <ChartGuard>
      <Suspense fallback={null}>
        <ChartMap state={state} route={info.route} chart={chartFor(info.chart, pref)} zoom={info.zoom} icon={info.icon} follow airspace={airspace} traffic={info.traffic} padding={padding} theme={theme}
          talker={info.who ? { who: info.who, at: info.from, level: () => level.value } : null} />
      </Suspense>
    </ChartGuard>
  )
}

/** Chart edge to edge with the radio on it. Phone upright: radio below. Anything wide: radio docked right. */
export function Stage({ info, title, exit, tall, children }: { info: ChartInfo; title: string; exit: { label: string; to: string }; tall?: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const [pad, setPad] = useState({ top: 64, right: 0, bottom: 0, left: 0 })
  const [knee, setKnee] = useState(false)
  const [opts, setOpts] = useState(false)
  useEffect(() => {
    const measure = () => {
      const a = root.current?.getBoundingClientRect(), b = (dock.current?.firstElementChild ?? dock.current)?.getBoundingClientRect()
      if (!a || !b) return
      const side = b.left - a.left > a.width * 0.2
      const p = side ? { top: 24, right: Math.round(a.right - b.left), bottom: 24, left: 0 } : { top: 64, right: 0, bottom: Math.min(Math.round(a.bottom - b.top), Math.round(a.height * 0.7)), left: 0 }
      setPad((o) => (o.top === p.top && o.right === p.right && o.bottom === p.bottom ? o : p))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(root.current!); ro.observe(dock.current!)
    // the panel is as tall as its content, and is swapped as the flight goes on
    let panel: Element | null = null
    const follow = () => { const p = dock.current?.firstElementChild ?? null; if (p !== panel) { if (panel) ro.unobserve(panel); if (p) ro.observe(p); panel = p } measure() }
    const mo = new MutationObserver(follow)
    mo.observe(dock.current!, { childList: true }); follow()
    return () => { ro.disconnect(); mo.disconnect() }
  }, [])
  return (
    <div ref={root} className="stage" data-tall={tall || undefined}>
      <div className="stage-chart"><Chart info={info} padding={pad} /></div>
      <header className="stage-top">
        <IconButton look="solid" icon="close" label={exit.label} onClick={() => go(exit.to)} />
        <h1 tabIndex={-1}>{title}</h1>
        <span className="stage-tools">
          <IconButton look="solid" icon="notepad" label="Kneeboard" aria-expanded={knee} onClick={() => setKnee(!knee)} />
          <IconButton look="solid" icon="sliders" label="Radio options" aria-haspopup="dialog" onClick={() => setOpts(true)} />
        </span>
      </header>
      {knee && <Kneeboard onClose={() => setKnee(false)} />}
      <div ref={dock} className="stage-radio">{children}</div>
      <Options open={opts} onClose={() => setOpts(false)} />
    </div>
  )
}

function Options({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore((x) => x.settings), set = useStore((x) => x.set)
  const traffic = useShowTraffic()
  return (
    <Sheet open={open} onClose={onClose} title="Radio options">
      <div className="opts">
        <SegmentedControl label="Captions" value={s.captions} onChange={(captions) => set({ captions })} options={[{ value: 'on', label: 'On' }, { value: 'after', label: 'After I answer' }, { value: 'off', label: 'Off' }]} />
        <SegmentedControl label="How fast they talk" value={s.rate < 0.95 ? 'slow' : s.rate > 1.05 ? 'fast' : 'normal'} onChange={(v) => set({ rate: v === 'slow' ? 0.85 : v === 'fast' ? 1.2 : 1 })} options={[{ value: 'slow', label: 'Slower' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Busy' }]} />
        <Toggle label="Hands-free" help="Moves on by itself when a call passes" checked={s.handsFree} onChange={(handsFree) => set({ handsFree })} />
        <Toggle label="Tap to lock the key" help="A quick tap keeps it down until you tap again" checked={s.tapToLock} onChange={(tapToLock) => set({ tapToLock })} />
        <Toggle label="Type instead of talking" checked={s.typing} onChange={(typing) => set({ typing })} />
        <Toggle label="Hide traffic" help="Other aircraft stay off the chart, so you work from the radio alone" checked={!traffic} onChange={(hide) => setShowTraffic(!hide)} />
        <Toggle label="Outline airspace on the chart" checked={s.airspace} onChange={(airspace) => set({ airspace })} />
        <p className="opts-keys only-keys">Keyboard: hold Space to talk, Enter for next, R for say again, H for help, T to type.</p>
      </div>
    </Sheet>
  )
}
