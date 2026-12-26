import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { CHARTS, type ChartKind } from './faa'

/** The design tokens the canvas needs as plain values, plus the diagram's own pavement tones. */
export const PALETTE = {
  light: {
    paper: '#F3F5EC', panel: '#FFFFFF', ink: '#14262B', ink2: '#52656A', line: '#CFD8CC', them: '#0B5A92', you: '#A81E5E',
    ground: '#DFE9D2', apron: '#CDD5CF', taxiway: '#B4BFBA', edge: '#93A19B', runway: '#26373D', turf: '#A9C08D', paint: '#FFFFFF',
    vfrB: '#0B5A92', vfrC: '#A81E5E',
  },
  night: {
    paper: '#10201F', panel: '#172B2A', ink: '#E8EFE6', ink2: '#9DB0AC', line: '#2A4240', them: '#6DB6EA', you: '#F07FB0',
    ground: '#172E2A', apron: '#2A403E', taxiway: '#3C5552', edge: '#57726E', runway: '#050B0C', turf: '#31502F', paint: '#DCE6DF',
    vfrB: '#6DB6EA', vfrC: '#F07FB0',
  },
} as const
export type Theme = keyof typeof PALETTE

const FONT = ['Jost Semibold', 'Jost Variable'] // first name only sets the weight; the second is the real family
const byZoom = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as never
const metres = (m: number) => {
  // Width in px of something m metres across (latitude 38, close enough for line weights)
  const px = (z: number) => m / (78271.517 * 0.788 / 2 ** z)
  return ['interpolate', ['exponential', 2], ['zoom'], 10, px(10), 18, px(18)] as never
}

export const chartTiles = (chart: string) => `faachart://${chart}/{z}/{y}/{x}`

export const RASTERS = ['sectional', 'tac', 'ifr-low', 'ifr-high'] as const

/** Night keeps the chart's hues but turns its paper dark: lightness is inverted, then hue spun back. */
function rasterPaint(theme: Theme, vfr: boolean) {
  // close in, a printed chart is only a blur: the airport diagram takes over
  const opacity = byZoom(11.6, 1, 12.3, 0)
  return theme === 'light'
    ? { 'raster-opacity': opacity, 'raster-saturation': vfr ? -0.12 : 0, 'raster-contrast': 0, 'raster-brightness-min': 0, 'raster-brightness-max': 1, 'raster-hue-rotate': 0, 'raster-fade-duration': 180 }
    : { 'raster-opacity': opacity, 'raster-saturation': vfr ? -0.3 : -0.2, 'raster-contrast': vfr ? 0.05 : 0, 'raster-brightness-min': 0.94, 'raster-brightness-max': 0.1, 'raster-hue-rotate': 180, 'raster-fade-duration': 180 }
}

export function layers(theme: Theme): LayerSpecification[] {
  const c = PALETTE[theme], night = theme === 'night'
  const suffix = night ? '-night' : ''
  const appear = byZoom(11.6, 0, 12.5, 1)
  const kind = (...k: string[]) => ['in', ['get', 'kind'], ['literal', k]] as never
  const halo = { 'text-halo-color': c.paper, 'text-halo-width': 1.8 }
  const list: unknown[] = [
    { id: 'paper', type: 'background', paint: { 'background-color': c.paper } },
    { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': c.line, 'line-width': 1 } },
    { id: 'base-runway', type: 'line', source: 'airports-runways', minzoom: 8.5, layout: { 'line-cap': 'butt' },
      paint: { 'line-color': c.ink2, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 9, 1.6, 12, 3, 16, 24] } },
    { id: 'base-airport', type: 'circle', source: 'airports', minzoom: 5, maxzoom: 11.5,
      filter: ['any', ['get', 'towered'], ['>', ['get', 'len'], 6000], ['>=', ['zoom'], 7.5]],
      paint: { 'circle-radius': byZoom(5, 1.6, 9, 4), 'circle-color': ['case', ['get', 'towered'], c.ink2, c.paper], 'circle-stroke-color': c.ink2, 'circle-stroke-width': 1.4 } },
    { id: 'base-label', type: 'symbol', source: 'airports', minzoom: 7,
      layout: { 'text-field': ['get', 'id'], 'text-font': FONT, 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 0.6], 'symbol-sort-key': ['-', 0, ['get', 'len']] },
      paint: { 'text-color': c.ink2, ...halo } },
    ...RASTERS.map(r => ({
      id: `chart-${r}`, type: 'raster', source: `chart-${r}`, layout: { visibility: 'none' }, paint: rasterPaint(theme, r === 'sectional' || r === 'tac'),
    })),

    { id: 'here', type: 'fill', source: 'airspace', filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'fill-color': ['match', ['get', 'ink'], 'blue', c.vfrB, c.vfrC], 'fill-opacity': night ? 0.16 : 0.1 } },

    { id: 'patch', type: 'fill', source: 'patch', minzoom: 11.6, paint: { 'fill-color': c.ground, 'fill-opacity': appear, 'fill-antialias': true } },
    { id: 'patch-edge', type: 'line', source: 'patch', minzoom: 11.6, paint: { 'line-color': c.ground, 'line-width': 22, 'line-blur': 20, 'line-opacity': appear } },
    { id: 'apron', type: 'fill', source: 'pavement', minzoom: 11.6, filter: kind('apron'), paint: { 'fill-color': c.apron, 'fill-opacity': appear } },
    { id: 'taxiway-edge', type: 'line', source: 'pavement', minzoom: 12.5, filter: kind('taxiway'), paint: { 'line-color': c.edge, 'line-width': byZoom(12.5, 0.6, 16, 2.4), 'line-opacity': appear } },
    { id: 'taxiway', type: 'fill', source: 'pavement', minzoom: 11.6, filter: kind('taxiway'), paint: { 'fill-color': c.taxiway, 'fill-opacity': appear } },
    { id: 'runway-edge', type: 'line', source: 'runways', minzoom: 11.6, layout: { 'line-join': 'miter' },
      paint: { 'line-color': ['case', ['get', 'paved'], night ? c.paint : c.runway, c.turf], 'line-width': night ? 2 : 1.4, 'line-opacity': appear } },
    { id: 'runway', type: 'fill', source: 'runways', minzoom: 11.6, paint: { 'fill-color': ['case', ['get', 'paved'], c.runway, c.turf], 'fill-opacity': appear } },
    { id: 'paint', type: 'fill', source: 'paint', minzoom: 13.6, paint: { 'fill-color': c.paint, 'fill-opacity': byZoom(13.6, 0, 14.4, 0.95) } },
    { id: 'numbers-painted', type: 'symbol', source: 'numbers', minzoom: 15.2, filter: ['has', 'painted'],
      layout: { 'text-field': ['get', 'ident'], 'text-font': FONT, 'text-size': metres(22), 'text-rotate': ['get', 'hdg'], 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': c.paint } },

    { id: 'airspace-soft', type: 'line', source: 'airspace', minzoom: 7, filter: kind('E700-edge'), layout: { 'line-join': 'round' },
      paint: { 'line-color': c.vfrC, 'line-width': byZoom(7, 4, 11, 12), 'line-offset': byZoom(7, 2, 11, 6), 'line-blur': byZoom(7, 3, 11, 9), 'line-opacity': 0.4 } },
    { id: 'airspace-casing', type: 'line', source: 'airspace', filter: kind('B', 'C', 'D', 'E'), paint: { 'line-color': c.paper, 'line-width': byZoom(7, 2.5, 11, 5), 'line-opacity': 0.65 } },
    { id: 'airspace-solid', type: 'line', source: 'airspace', filter: kind('B', 'C'), layout: { 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'kind'], 'B', c.vfrB, c.vfrC], 'line-width': byZoom(7, 1.2, 11, 2.6) } },
    { id: 'airspace-dashed', type: 'line', source: 'airspace', filter: kind('D', 'E'),
      paint: { 'line-color': ['match', ['get', 'kind'], 'D', c.vfrB, c.vfrC], 'line-width': byZoom(7, 1, 11, 2), 'line-dasharray': [4, 2.5] } },
    ...(['blue', 'magenta'] as const).map(ink => ({
      id: `airspace-hatch-${ink}`, type: 'line', source: 'airspace', minzoom: 6, filter: ['all', kind('SUA-edge'), ['==', ['get', 'ink'], ink]],
      paint: { 'line-pattern': `hatch-${ink}${suffix}`, 'line-width': 9, 'line-offset': 4.5 },
    })),

    { id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c.panel, 'line-width': 6, 'line-opacity': 0.8 } },
    { id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c.you, 'line-width': 2.4, 'line-dasharray': [0.1, 2.2] } },
    { id: 'trail', type: 'line', source: 'trail', layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-width': 3.6, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, alpha(c.you, 0), 0.5, alpha(c.you, 0.45), 1, c.you] } },

    { id: 'taxiway-letters', type: 'symbol', source: 'letters', minzoom: 13.4,
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': byZoom(13.4, 13, 16, 19), 'symbol-sort-key': ['get', 'rank'], 'text-padding': 3 },
      paint: { 'text-color': c.ink, ...halo, 'text-halo-width': 2 } },
    { id: 'runway-numbers', type: 'symbol', source: 'numbers', minzoom: 12, filter: ['!', ['has', 'painted']],
      layout: { 'text-field': ['get', 'ident'], 'text-font': FONT, 'text-size': byZoom(12, 13, 14, 18, 16, 24), 'text-offset': ['get', 'off'], 'symbol-sort-key': ['get', 'rank'], 'text-padding': 1 },
      paint: { 'text-color': c.ink, ...halo, 'text-halo-width': 2.2 } },
    { id: 'airspace-label', type: 'symbol', source: 'airspace-labels', minzoom: 8.2,
      layout: { 'text-field': ['get', 'text'], 'text-font': FONT, 'text-size': byZoom(8, 13, 11, 16), 'text-line-height': 1, 'text-padding': 6 },
      paint: { 'text-color': ['match', ['get', 'ink'], 'blue', c.vfrB, c.vfrC], ...halo } },
  ]
  return list as LayerSpecification[]
}

export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}

function graticule() {
  const lines: [number, number][][] = []
  for (let lon = -180; lon <= 180; lon++) lines.push([[lon, -80], [lon, 80]])
  for (let lat = -80; lat <= 80; lat++) lines.push([[-180, lat], [180, lat]])
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'MultiLineString' as const, coordinates: lines } }
}

export function buildStyle(theme: Theme, sharp: boolean): StyleSpecification {
  const empty = { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } }
  const sources: StyleSpecification['sources'] = {
    graticule: { type: 'geojson', data: graticule(), maxzoom: 9 },
    trail: { ...empty, lineMetrics: true },
  }
  for (const id of ['airports', 'airports-runways', 'patch', 'pavement', 'runways', 'paint', 'numbers', 'letters', 'airspace', 'airspace-labels', 'route']) sources[id] = { ...empty }
  for (const r of RASTERS) {
    sources[`chart-${r}`] = {
      type: 'raster', tiles: [chartTiles(r)],
      // On dense screens fetch one level deeper: the print stays the same size but gets sharp.
      tileSize: sharp ? 128 : 256, minzoom: CHARTS[r].min, maxzoom: CHARTS[r].max,
    }
  }
  return { version: 8, sources, layers: layers(theme), transition: { duration: 200, delay: 0 } }
}

export const visibleRasters = (chart: ChartKind): readonly string[] =>
  chart === 'none' ? [] : chart === 'tac' ? ['sectional', 'tac'] : [chart]

/** Edge line with ticks pointing inward, as special use airspace is charted. */
export function hatchImage(color: string, dpr = 2): ImageData {
  const w = 7 * dpr, h = 9 * dpr
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, h - 1.8 * dpr, w, 1.8 * dpr) // the pattern's lower edge lands on the line's left, which is the outside
  g.fillRect(0, 0, 1.5 * dpr, h)
  return g.getImageData(0, 0, w, h)
}
