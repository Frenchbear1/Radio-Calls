/** Weather parsing and runway choice. */
import { norm360, turn } from './geo'
import type { Airport, RunwayChoice, Weather } from './types'

/** One METAR object as returned by /api/wx (the aviationweather.gov JSON shape). */
export function parseMetar(m: Record<string, unknown> | undefined): Weather | undefined {
  if (!m || typeof m.rawOb !== 'string') return undefined
  const raw = m.rawOb, wind = /\b(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?KT\b/.exec(raw)
  const alt = /\bA(\d{2})(\d{2})\b/.exec(raw), cl = Array.isArray(m.clouds) ? (m.clouds as { cover?: string; base?: number | null }[]) : []
  const ceil = cl.filter(c => /BKN|OVC|VV|OVX/.test(c.cover ?? '') && typeof c.base === 'number').map(c => c.base as number)
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
  const kt = wind ? Number(wind[2]) : (n(m.wspd) ?? 0)
  const WORD: Record<string, string> = { FEW: 'few clouds at', SCT: 'scattered clouds at', BKN: 'broken', OVC: 'overcast' }
  let first = true
  const clouds = cl.filter(c => typeof c.base === 'number' && c.cover && WORD[c.cover]).map(c => {
    const h = (c.base as number).toLocaleString('en-US')
    if (c.cover === 'FEW' || c.cover === 'SCT') return `${WORD[c.cover]} ${h}`
    const lead = first ? 'ceiling ' : ''; first = false
    return `${lead}${h} ${WORD[c.cover!]}`
  }).join(', ')
  return {
    station: String(m.icaoId ?? raw.split(' ')[0]), raw, observed: typeof m.reportTime === 'string' ? m.reportTime : '',
    windDir: !wind || wind[1] === 'VRB' || kt === 0 ? null : Number(wind[1]), windKt: kt, gustKt: wind?.[3] ? Number(wind[3]) : undefined,
    visSm: m.visib === undefined || m.visib === null ? undefined : String(m.visib), ceilingFt: ceil.length ? Math.min(...ceil) : undefined,
    clouds: clouds || 'sky clear', tempC: n(m.temp), dewC: n(m.dewp),
    altimeter: alt ? `${alt[1]}.${alt[2]}` : n(m.altim) ? (n(m.altim)! / 33.8639).toFixed(2) : undefined,
    category: /^(VFR|MVFR|IFR|LIFR)$/.test(String(m.fltCat)) ? (m.fltCat as Weather['category']) : undefined,
    taf: typeof m.rawTaf === 'string' ? m.rawTaf : undefined,
  }
}

/** Runways best first: wind first, then length, pavement and an ILS. METAR wind is true, so compare with true headings. */
export function rankRunways(a: Airport, wx: Weather | undefined, courseTrue?: number): RunwayChoice[] {
  const longest = Math.max(1, ...a.runways.map(r => r.lengthFt)), kt = wx ? Math.max(wx.windKt, wx.gustKt ?? 0) : 0
  return a.runways.map(r => {
    const known = !!wx && (wx.windDir !== null || wx.windKt === 0)
    const off = wx && wx.windDir !== null ? turn(r.headingTrue, wx.windDir) * (Math.PI / 180) : 0
    const head = known ? (wx!.windDir === null ? 0 : wx!.windKt * Math.cos(off)) : undefined
    const cross = known ? (wx!.windDir === null ? 0 : Math.abs(wx!.windKt * Math.sin(off))) : undefined
    let score = (r.lengthFt / longest) * 6 + (r.paved ? 1.5 : 0) + (r.ils ? 1 : 0)
    // With no wind to go on, take the runway that points roughly the way you're flying
    if (kt < 4 && courseTrue !== undefined) score += 1.5 * Math.cos(turn(r.headingTrue, courseTrue) * (Math.PI / 180))
    if (kt >= 4 && head !== undefined) score += Math.max(-20, Math.min(12, head)) - 0.3 * (cross ?? 0)
    return { r: { ...r, headwindKt: head === undefined ? undefined : Math.round(head) || 0, crosswindKt: cross === undefined ? undefined : Math.round(cross) || 0 }, score }
  }).sort((x, y) => y.score - x.score || x.r.id.localeCompare(y.r.id)).map(x => x.r)
}

/** METAR direction (true) as tower or ATIS would read it (magnetic, nearest ten). */
export const magWind = (trueDir: number, dec: number) => norm360(Math.round((trueDir - dec) / 10) * 10) || 360
