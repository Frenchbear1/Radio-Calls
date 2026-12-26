import { aircraftSize, aircraftSvg } from './aircraft'
import { useMemo, type Ref } from 'react'
import type { TrafficAircraft } from '../core/types'
import type { ChartMapProps, ChartMarker, Padding } from './props'

export function Plane({ icon, ref }: { icon: ChartMapProps['icon']; ref?: Ref<HTMLDivElement> }) {
  const html = useMemo(() => ({ __html: aircraftSvg(icon) }), [icon])
  const px = aircraftSize(icon)
  return (
    <div className="chart-plane" ref={ref} style={{ visibility: 'hidden' }}>
      <span style={{ width: px, height: px }} dangerouslySetInnerHTML={html} />
    </div>
  )
}

/** Someone else's aeroplane: smaller, in plain ink. Tap it for a data tag like the one on a traffic display. */
export function Traffic({ a, open = false, onToggle, set, style }: {
  a: Pick<TrafficAircraft, 'callsign' | 'type' | 'icon'>
  open?: boolean
  onToggle?: () => void
  set?: (el: HTMLElement | null) => void
  style?: React.CSSProperties
}) {
  const html = useMemo(() => ({ __html: aircraftSvg(a.icon) }), [a.icon]), px = Math.round(aircraftSize(a.icon) * 0.62)
  return (
    <div className="chart-traffic" ref={set} style={{ visibility: 'hidden', ...style }} data-open={open ? '' : undefined}>
      <button type="button" aria-label={`Traffic: ${a.callsign}`} aria-expanded={open} onClick={onToggle}>
        <span style={{ width: px, height: px }} dangerouslySetInnerHTML={html} />
      </button>
      {open && <p><b>{a.callsign}</b>{a.type !== a.callsign && <span>{a.type}</span>}<span data-rel="" /></p>}
    </div>
  )
}

function Symbol({ m }: { m: ChartMarker }) {
  const line = { fill: 'var(--c-panel)', stroke: 'currentColor', strokeWidth: 2, strokeLinejoin: 'round' as const }
  switch (m.kind) {
    case 'traffic': return <path d="M13 3 20.5 22 13 18 5.5 22Z" transform={`rotate(${m.hdg ?? 0} 13 13)`} {...line} fill="currentColor" stroke="var(--c-panel)" />
    case 'airport': return <><circle cx="13" cy="13" r="8.5" {...line} /><path d="M9 17 17 9" {...line} strokeWidth={3} /></>
    case 'fix': return <path d="M13 4.5 21.5 20H4.5Z" {...line} />
    case 'navaid': return <><path d="M8.5 5h9L22 13l-4.5 8h-9L4 13Z" {...line} /><circle cx="13" cy="13" r="2" fill="currentColor" /></>
    case 'station': return <><circle cx="13" cy="13" r="8.5" {...line} /><circle cx="13" cy="13" r="3" fill="currentColor" /></>
    default: return <circle cx="13" cy="13" r="6" {...line} strokeWidth={3} />
  }
}

const KIND: Record<string, string> = { traffic: 'Traffic', airport: 'Airport', fix: 'Fix', navaid: 'Navaid', station: 'Station' }

export function Marker({ m, onMarker, set, style }: {
  m: ChartMarker
  onMarker?: (id: string) => void
  set?: (el: HTMLElement | null) => void
  style?: React.CSSProperties
}) {
  const inner = <><svg viewBox="0 0 26 26" aria-hidden="true"><Symbol m={m} /></svg><span>{m.label}</span></>
  const name = KIND[m.kind] ? `${KIND[m.kind]}: ${m.label}` : m.label
  return onMarker
    ? <button type="button" className="chart-marker" ref={set} style={style} aria-label={name} onClick={() => onMarker(m.id)}>{inner}</button>
    : <div className="chart-marker" ref={set} style={style} role="img" aria-label={name}>{inner}</div>
}

export function Credit({ chart, padding }: { chart: ChartMapProps['chart']; padding: Padding }) {
  return (
    <p className="chart-credit" style={{ left: `calc(${padding.left}px + max(8px, env(safe-area-inset-left)))`, bottom: padding.bottom ? padding.bottom + 6 : 'max(6px, env(safe-area-inset-bottom))' }}>
      {chart === 'none' ? 'Not for navigation' : 'FAA chart, not for navigation'}
    </p>
  )
}
