import { useEffect, useMemo, useRef, useState } from 'react'
import type { LatLon } from '../core/types'
import { airportsNear, loadAirports, type Airport } from './data'
import { CHARTS, tileUrl } from './faa'
import { FT_M, turn } from './geo'
import { Credit, Marker, Plane, Traffic } from './parts'
import { useShowTraffic } from './trafficPref'
import { variationAt } from './variation'
import { onGround, poseOf } from './path'
import { NO_PADDING, type ChartMapProps } from './props'
import { PALETTE } from './style'

const mercY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2
const mercX = (lon: number) => (lon + 180) / 360

/** Without the flying chart, named traffic sits where the latest step put it. */
function lastPlaces({ scenario, step }: NonNullable<ChartMapProps['traffic']>) {
  const n = scenario.steps.findIndex(s => s.id === step)
  return (scenario.traffic ?? []).flatMap(a => {
    const s = a.anchors.findLast(k => scenario.steps.findIndex(x => x.id === k.step) <= n)
    return s ? [{ a, s }] : []
  })
}

/**
 * The chart without WebGL: still tiles, runways, route and aeroplane. Also what shows for the moment the
 * real map takes to load (`loading`), when it skips the tiles.
 */
export default function StaticChart({ state, focus, plane: planeShown = true, route, chart, zoom, icon, talker, markers, traffic, padding = NO_PADDING, theme, onMarker, loading }: ChartMapProps & { loading?: boolean }) {
  const box = useRef<HTMLDivElement>(null), plane = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [airports, setAirports] = useState<Airport[]>([])
  const c = PALETTE[theme]
  const showTraffic = useShowTraffic()

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current!)
    let live = true
    loadAirports().then(a => { if (live) setAirports(a) }, () => {})
    return () => { live = false; ro.disconnect() }
  }, [])

  const here = focus ?? state ?? { lat: 39.5, lon: -96.5 }
  const world = 512 * 2 ** (state ? zoom : 3.4)
  const cx = padding.left + (size.w - padding.left - padding.right) / 2, cy = padding.top + (size.h - padding.top - padding.bottom) / 2
  const at = (p: LatLon) => ({ x: cx + turn(0, p.lon - here.lon) / 360 * world, y: cy + (mercY(p.lat) - mercY(here.lat)) * world })
  const shown = useMemo(() => (zoom > 8 ? airportsNear(airports, here, 6000 / 2 ** (zoom - 3)) : []).slice(0, 60),
    [airports, here.lat, here.lon, zoom]) // eslint-disable-line react-hooks/exhaustive-deps

  const tiles: { key: string; href: string; x: number; y: number; s: number }[] = []
  if (!loading && chart !== 'none' && size.w && state) {
    const spec = CHARTS[chart], z = Math.max(spec.min, Math.min(spec.max, Math.round(zoom + 1))), n = 2 ** z, s = world / n
    const x0 = Math.floor(mercX(here.lon) * n - cx / s), x1 = Math.floor(mercX(here.lon) * n + (size.w - cx) / s)
    const y0 = Math.floor(mercY(here.lat) * n - cy / s), y1 = Math.floor(mercY(here.lat) * n + (size.h - cy) / s)
    if ((x1 - x0) * (y1 - y0) < 200) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      tiles.push({ key: `${z}/${y}/${x}`, href: tileUrl(chart, z, y, ((x % n) + n) % n), x: cx + (x - mercX(here.lon) * n) * s, y: cy + (y - mercY(here.lat) * n) * s, s })
    }
  }
  const pxPerM = world / (40075017 * Math.cos((here.lat * Math.PI) / 180))
  const pose = state && poseOf(state)
  useEffect(() => {
    if (!plane.current || !pose || !size.w) return
    const q = at(pose)
    plane.current.style.transform = `translate(${q.x}px,${q.y}px) rotate(${pose.hdg}deg)`
    plane.current.style.setProperty('--size', state && onGround(state) ? '0.78' : '1')
    plane.current.style.visibility = planeShown ? 'visible' : 'hidden'
  })
  const from = talker?.who === 'them' ? talker.at && at(talker.at) : { x: cx, y: cy }

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0 }} role={loading ? undefined : 'region'} aria-label={loading ? undefined : 'Chart'}>
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
        <g style={theme === 'night' ? { filter: 'invert(0.9) hue-rotate(180deg)' } : undefined} opacity={zoom >= 12.2 ? 0 : 1}>
          {tiles.map(t => <image key={t.key} href={t.href} x={t.x} y={t.y} width={t.s + 0.5} height={t.s + 0.5} preserveAspectRatio="none" onError={e => { e.currentTarget.style.display = 'none' }} />)}
        </g>
        {shown.map(({ airport: a }) => {
          const p = at(a)
          return (
            <g key={a.id}>
              {a.runways.map(r => {
                const [u, v] = r.ends.map(at)
                return <line key={r.ends[0].ident} x1={u.x} y1={u.y} x2={v.x} y2={v.y} stroke={zoom > 11.5 ? c.runway : c.ink2} strokeWidth={Math.max(2, r.widthFt * FT_M * pxPerM)} />
              })}
              {zoom < 12
                ? <text x={p.x} y={p.y + 20} textAnchor="middle" fontSize="13" fontFamily="Jost Variable, sans-serif" fill={c.ink2} stroke={c.paper} strokeWidth="3" paintOrder="stroke">{a.local}</text>
                : a.runways.flatMap(r => r.ends).filter(e => /^\d/.test(e.ident)).map(e => {
                    const q = at(e), o = ((e.hdgTrue + 180) * Math.PI) / 180
                    return <text key={e.ident} x={q.x + Math.sin(o) * 18} y={q.y - Math.cos(o) * 18 + 5} textAnchor="middle" fontSize="16" fontWeight="600" fontFamily="Jost Variable, sans-serif" fill={c.ink} stroke={c.paper} strokeWidth="4" paintOrder="stroke">{e.ident}</text>
                  })}
            </g>
          )
        })}
        {route && route.length > 1 && <polyline points={route.map(p => { const q = at(p); return `${q.x},${q.y}` }).join(' ')} fill="none" stroke={c.you} strokeWidth="2.4" strokeDasharray="0.1 5" strokeLinecap="round" />}
        {talker && state && from && <circle cx={from.x} cy={from.y} r={talker.who === 'you' ? 24 : 14} fill="none" stroke={talker.who === 'you' ? c.you : c.them} strokeWidth="1.5" opacity="0.7" />}
      </svg>
      {!loading && size.w > 0 && markers?.map(m => {
        const q = at(m)
        return <Marker key={m.id} m={m} onMarker={onMarker} style={{ transform: `translate(${q.x}px,${q.y}px)` }} />
      })}
      {!loading && size.w > 0 && showTraffic && traffic && lastPlaces(traffic).map(({ a, s }) => {
        const q = at(s)
        return <Traffic key={a.id} a={a} style={{ visibility: 'visible', transform: `translate(${q.x}px,${q.y}px)`, '--turn': `${s.hdg + variationAt(s.lat, s.lon)}deg` } as React.CSSProperties} />
      })}
      <Plane icon={icon} ref={plane} />
      {!loading && <Credit chart={chart} padding={padding} />}
    </div>
  )
}
