import { Component, lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react'
import './chart.css'
import type { ChartMapProps } from './props'
import StaticChart from './StaticChart'
import { PALETTE } from './style'

export type { ChartMapProps, ChartMarker, Padding, Talker } from './props'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

let gl: boolean | undefined
function hasWebGL() {
  if (gl === undefined) {
    try {
      const context = document.createElement('canvas').getContext('webgl2')
      gl = context !== null
      context?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch { gl = false }
  }
  return gl
}

/** If the map code cannot load or start, the plain chart takes its place rather than an empty screen. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

/**
 * The chart that fills the page: FAA charts, a live airport diagram close in, the aeroplane, and voices
 * crossing between them. Fills its nearest positioned ancestor. The map itself loads as its own chunk.
 */
export default function ChartMap(props: ChartMapProps) {
  const [webgl] = useState(hasWebGL)
  const c = PALETTE[props.theme]
  const vars = { '--c-paper': c.paper, '--c-panel': c.panel, '--c-ink': c.ink, '--c-you': c.you, '--c-them': c.them } as CSSProperties
  return (
    <div className="chart" data-theme={props.theme} style={vars}>
      {webgl
        ? <Guard fallback={<StaticChart {...props} />}>
            <Suspense fallback={<StaticChart {...props} loading />}><ChartCanvas {...props} /></Suspense>
          </Guard>
        : <StaticChart {...props} />}
    </div>
  )
}
