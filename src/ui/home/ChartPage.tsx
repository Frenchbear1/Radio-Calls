import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import type { AircraftState, LatLon, Scenario } from '../../core/types'
import { useStore } from '../../store'
import { useTheme } from '../shell/theme'
import { ChartMap } from '../session/deps'
import { usePrefs } from '../settings/prefs'
import './ChartPage.css'

export interface Marker { id: string; lat: number; lon: number; label: string; kind: string }
export interface View { state: AircraftState; route?: LatLon[]; chart: Scenario['place']['chart']; zoom: number; icon?: Scenario['aircraft']['icon']; markers?: Marker[]; /** Centre here rather than on the aeroplane */ focus?: LatLon; /** False: no aeroplane, there's no flight yet */ plane?: boolean }

class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? null : this.props.children }
}

/** The learner's chart choice wins over the scenario's, except that instrument charts stay where the scenario needs one. */
export const chartFor = (own: Scenario['place']['chart'], pref: string): Scenario['place']['chart'] =>
  pref === 'auto' || (own.startsWith('ifr') && pref !== 'none') ? own : (pref as Scenario['place']['chart'])

const NONE = { top: 0, right: 0, bottom: 0, left: 0 }
export function Chart({ view, padding = NONE, onMarker }: { view: View; padding?: typeof NONE; onMarker?: (id: string) => void }) {
  const theme = useTheme()
  const airspace = useStore((s) => s.settings.airspace)
  const pref = usePrefs((s) => s.chart)
  return (
    <Guard><Suspense fallback={null}>
      <ChartMap state={view.state} focus={view.focus} plane={view.plane} route={view.route ?? []} chart={chartFor(view.chart, pref)} zoom={view.zoom} icon={view.icon ?? 'single'} follow talker={null}
        airspace={airspace} markers={view.markers ?? []} padding={padding} theme={theme} onMarker={onMarker} />
    </Suspense></Guard>
  )
}

export function ChartPage({ view, over, footer, tall, share, children, onMarker }: {
  view: View | null; over?: ReactNode; footer?: ReactNode; /** Panel keeps full height on wide screens */ tall?: boolean
  /** Chart's share of the height when upright, [phone, tablet] */ share?: [string, string]; children: ReactNode; onMarker?: (id: string) => void
}) {
  const box = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null)
  const [pad, setPad] = useState(NONE)
  useEffect(() => {
    const measure = () => {
      const a = box.current!.getBoundingClientRect(), b = panel.current!.getBoundingClientRect()
      const beside = b.left > a.left + 40
      const right = beside ? Math.max(0, Math.round(a.right - b.left)) : 0
      const bottom = beside ? 0 : Math.max(0, Math.round(a.bottom - b.top))
      setPad((o) => (o.right === right && o.bottom === bottom ? o : { ...NONE, right, bottom }))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(box.current!); ro.observe(panel.current!); measure()
    return () => ro.disconnect()
  }, [])
  return (
    <div className="cp">
      <div className={tall ? 'cp-in cp-tall' : 'cp-in'} style={share && ({ '--cp-chart': share[0], '--cp-chart-tall': share[1] } as React.CSSProperties)}>
        <div ref={box} className="cp-chart">{view && <Chart view={view} padding={pad} onMarker={onMarker} />}</div>
        {over && <div className="cp-over">{over}</div>}
        <section ref={panel} className="cp-panel"><div className="cp-scroll">{children}</div>{footer && <div className="cp-foot">{footer}</div>}</section>
      </div>
    </div>
  )
}
