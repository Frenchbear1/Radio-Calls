import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TrafficAircraft } from '../core/types'
import { ChartEngine } from './engine'
import { Credit, Marker, Plane, Traffic } from './parts'
import { NO_PADDING, type ChartMapProps } from './props'
import { useShowTraffic } from './trafficPref'

const HOME = { lat: 39.5, lon: -96.5 }

export default function ChartCanvas({
  state, own = null, focus = null, plane: planeShown = true, route, chart, zoom, icon, follow = true, talker = null, airspace = false, markers, padding = NO_PADDING, traffic = null, theme, onMarker,
}: ChartMapProps) {
  const box = useRef<HTMLDivElement>(null), rings = useRef<HTMLCanvasElement>(null), plane = useRef<HTMLDivElement>(null)
  const [engine, setEngine] = useState<ChartEngine | null>(null)
  const [away, setAway] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)
  const [others, setOthers] = useState<readonly TrafficAircraft[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const showTraffic = useShowTraffic()
  const planes = useRef(new Map<string, HTMLElement>())
  const els = useRef(new Map<string, HTMLElement>())
  const first = useRef({ state, focus, zoom, theme, padding }) // only to open on; the effects below keep it current

  useEffect(() => {
    const now = first.current
    let e: ChartEngine
    try {
      e = new ChartEngine({
        container: box.current!, overlay: rings.current!, plane: plane.current!,
        theme: now.theme, zoom: now.state ? now.zoom : 3.4, center: now.focus ?? now.state ?? HOME, padding: now.padding,
        onAway: setAway, onTraffic: list => { setOthers(list); setOpen(null) },
      })
    } catch (error) { setFailed(error); return }
    setEngine(e)
    return () => { setEngine(null); e.destroy() }
  }, [])

  // Order matters: the route must be known before the state that flies along it.
  useLayoutEffect(() => engine?.setTheme(theme), [engine, theme])
  useLayoutEffect(() => engine?.setChart(chart), [engine, chart])
  useLayoutEffect(() => engine?.setRoute(route), [engine, route])
  const { top, right, bottom, left } = padding
  useLayoutEffect(() => engine?.setPadding({ top, right, bottom, left }), [engine, top, right, bottom, left])
  useLayoutEffect(() => engine?.setZoom(zoom), [engine, zoom])
  useLayoutEffect(() => engine?.setFollow(follow), [engine, follow])
  useLayoutEffect(() => engine?.setFocus(focus), [engine, focus])
  useLayoutEffect(() => engine?.setPlaneShown(planeShown), [engine, planeShown])
  useLayoutEffect(() => engine?.setOwn(own), [engine, own])
  useLayoutEffect(() => engine?.setState(state), [engine, state])
  const feed = showTraffic ? traffic : null
  // After the state: traffic flies in step with the learner's own aeroplane.
  useLayoutEffect(() => engine?.setTraffic(feed && { scenario: feed.scenario, step: feed.step, speaking: feed.speaking }), [engine, feed?.scenario, feed?.step, feed?.speaking]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => engine?.setTrafficEls(planes.current), [engine, others, open])
  useLayoutEffect(() => engine?.setAirspace(airspace), [engine, airspace])
  useLayoutEffect(() => engine?.setTalker(talker), [engine, talker])
  useLayoutEffect(() => {
    engine?.setPlaced((markers ?? []).flatMap(m => { const el = els.current.get(m.id); return el ? [{ lat: m.lat, lon: m.lon, el }] : [] }))
  }, [engine, markers])
  const keep = useCallback((id: string) => (el: HTMLElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id) }, [])

  if (failed) throw failed
  return (
    <>
      <div className="chart-gl" ref={box} onClick={() => setOpen(null)} />
      <canvas className="chart-rings" ref={rings} aria-hidden="true" />
      {markers?.map(m => <Marker key={m.id} m={m} onMarker={onMarker} set={keep(m.id)} style={{ visibility: 'hidden' }} />)}
      {others.map(a => <Traffic key={a.id} a={a} open={open === a.id} onToggle={() => setOpen(o => (o === a.id ? null : a.id))}
        set={el => { if (el) planes.current.set(a.id, el); else planes.current.delete(a.id) }} />)}
      <Plane icon={icon} ref={plane} />
      <Credit chart={chart} padding={padding} />
      {away && follow && state && (
        <button type="button" className="chart-recenter" onClick={() => engine?.recenter()}
          style={{ left: `calc(${padding.left}px + max(16px, env(safe-area-inset-left)))`, bottom: `calc(${bottom + 34}px + ${bottom ? '0px' : 'env(safe-area-inset-bottom)'})` }}>
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="5.5" /><path d="M11 1.5v4M11 16.5v4M1.5 11h4M16.5 11h4" />
          </svg>
          Recenter
        </button>
      )}
    </>
  )
}
