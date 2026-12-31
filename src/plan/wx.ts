/** Weather parsing and runway choice. */
import { norm360, turn } from './geo'
import type { Airport, RunwayChoice, Weather } from './types'

const FALL: Record<string, string> = { RA: 'rain', SN: 'snow', DZ: 'drizzle', BR: 'mist', HZ: 'haze', FG: 'fog', FU: 'smoke', PL: 'ice pellets', GR: 'hail', UP: 'unknown precipitation' }
/** "-TSRA BR" -> "thunderstorm, light rain, mist". Anything it can't say properly is left out. */
export const fallingWords = (s: string) => [...new Set(s.split(/\s+/).flatMap(g => {
  if (/^VC(TS|SH)$/.test(g)) return [g === 'VCTS' ? 'thunderstorm in the vicinity' : 'showers in the vicinity']
  const m = /^([-+]?)(TS|SH|FZ|BL)?((?:RA|SN|DZ|BR|HZ|FG|FU|PL|GR|UP)*)$/.exec(g)
  if (!m || !(m[2] || m[3])) return []
  const what = m[3].match(/../g) ?? [], pre = m[2] === 'FZ' ? 'freezing ' : m[2] === 'BL' ? 'blowing ' : ''
  return [...(m[2] === 'TS' ? ['thunderstorm'] : []), ...what.map((w, i) => `${i === 0 && /RA|SN|DZ|PL/.test(w) ? (m[1] === '-' ? 'light ' : m[1] === '+' ? 'heavy ' : '') : ''}${i === 0 ? pre : ''}${FALL[w]}${m[2] === 'SH' ? ' showers' : ''}`)]
}))].join(', ')
const PART: Record<string, string> = { '0.06': 'one sixteenth', '0.12': 'one eighth', '0.13': 'one eighth', '0.25': 'one quarter', '0.5': 'one half', '0.75': 'three quarters' }
/** Visibility the way it's read aloud: 2.5 -> "2 and one half". */
export function visWords(v: string): string {
  const s = v.replace('+', ''), n = Number(s)
  if (!Number.isFinite(n)) return s
  const whole = Math.floor(n), part = PART[String(Math.round((n - whole) * 100) / 100)]
  return !part ? String(n) : whole ? `${whole} and ${part}` : part
}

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
    clouds: clouds || 'sky clear', falling: typeof m.wxString === 'string' ? fallingWords(m.wxString) || undefined : undefined, tempC: n(m.temp), dewC: n(m.dewp),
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
