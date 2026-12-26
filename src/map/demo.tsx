/** Development bench for the chart: open /src/map/demo.html under `npm run dev`. Not part of the build. */
import '@fontsource-variable/jost'
import '@fontsource/b612'
import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AircraftState } from '../core/types'
import ChartMap, { type ChartMapProps, type Talker } from './ChartMap'
import { getAirspaceAt } from './faa'

const VDF: AircraftState[] = [
  { lat: 28.0087, lon: -82.3483, altFt: 22, hdg: 280, phase: 'ramp' },
  { lat: 28.0128, lon: -82.34915, altFt: 22, hdg: 3, phase: 'taxi', ktas: 15 },
  { lat: 28.0131, lon: -82.34957, altFt: 22, hdg: 186, phase: 'runway' },
  { lat: 27.985, lon: -82.35, altFt: 900, hdg: 186, phase: 'climb', ktas: 80 },
  { lat: 27.99, lon: -82.325, altFt: 1000, hdg: 6, phase: 'pattern', ktas: 90 },
  { lat: 28.03, lon: -82.33, altFt: 900, hdg: 280, phase: 'pattern', ktas: 80 },
  { lat: 27.9, lon: -82.12, altFt: 2500, hdg: 130, phase: 'cruise', ktas: 115 },
]
const TOWER = { lat: 27.9755, lon: -82.5332 }
const q = new URLSearchParams(location.search)

function Bench() {
  const [i, setI] = useState(Number(q.get('i') ?? 0))
  const [theme, setTheme] = useState<ChartMapProps['theme']>((q.get('theme') as 'night') ?? 'light')
  const [chart, setChart] = useState<ChartMapProps['chart']>((q.get('chart') as 'tac') ?? 'sectional')
  const [zoom, setZoom] = useState(Number(q.get('zoom') ?? 14))
  const [icon, setIcon] = useState<ChartMapProps['icon']>((q.get('icon') as 'jet') ?? 'single')
  const [who, setWho] = useState<Talker['who'] | null>((q.get('talk') as 'you') ?? null)
  const [airspace, setAirspace] = useState(q.has('airspace'))
  const [box, setBox] = useState({ w: innerWidth, h: innerHeight })
  useEffect(() => {
    const f = () => setBox({ w: innerWidth, h: innerHeight })
    addEventListener('resize', f)
    Object.assign(window, { bench: { setI, setTheme, setChart, setZoom, setIcon, setWho, setAirspace, getAirspaceAt } })
    return () => removeEventListener('resize', f)
  }, [])
  const wide = box.w > 1000, portrait = !wide
  const padding = useMemo(() => (wide ? { top: 0, left: 0, bottom: 0, right: 440 } : { top: 0, left: 0, right: 0, bottom: Math.round(box.h * (box.w < 600 ? 0.58 : 0.5)) }), [wide, box])
  const talker = useMemo<Talker | null>(() => who && {
    who, at: TOWER, level: () => 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 190)) + 0.25 * Math.abs(Math.sin(performance.now() / 71)),
  }, [who])
  const markers = useMemo(() => [
    { id: 't1', lat: 28.0195, lon: -82.3305, label: 'Cherokee 41P', kind: 'traffic', hdg: 225 },
    { id: 'a1', lat: 27.9893, lon: -82.0186, label: 'Lakeland', kind: 'airport' },
  ], [])
  const route = useMemo(() => [VDF[3], { lat: 27.96, lon: -82.3 }, VDF[6], { lat: 27.9, lon: -81.9 }], [])
  const dark = theme === 'night'
  return (
    <>
      <ChartMap state={VDF[i]} route={route} chart={chart} zoom={zoom} icon={icon} talker={talker} airspace={airspace}
        markers={markers} padding={padding} theme={theme} onMarker={id => console.info('marker', id)} />
      <div className="bench" style={{ background: dark ? '#172B2A' : '#fff', ...(portrait ? { left: 8, right: 8, bottom: 8, height: padding.bottom - 16 } : { right: 16, top: 16, bottom: 16, width: 408 }) }}>
        <button onClick={() => setI(n => (n + 1) % VDF.length)}>Next state</button>
        <button onClick={() => setTheme(dark ? 'light' : 'night')}>Theme</button>
        <button onClick={() => setWho('you')}>You</button><button onClick={() => setWho('them')}>Them</button><button onClick={() => setWho(null)}>Quiet</button>
        <button onClick={() => setAirspace(a => !a)}>Airspace</button>
        <button onClick={() => setZoom(z => z + 1)}>In</button><button onClick={() => setZoom(z => z - 1)}>Out</button>
        <select value={chart} onChange={e => setChart(e.target.value as 'tac')}>{['sectional', 'tac', 'ifr-low', 'ifr-high', 'none'].map(c => <option key={c}>{c}</option>)}</select>
        <select value={icon} onChange={e => setIcon(e.target.value as 'jet')}>{['single', 'twin', 'jet', 'heavy', 'heli', 'glider'].map(c => <option key={c}>{c}</option>)}</select>
      </div>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<StrictMode><Bench /></StrictMode>)
