/**
 * Builds public/data/airports.json from the OurAirports CSV dump (public domain).
 *   npx tsx scripts/build-airports.ts /path/to/ourairports
 * The output format is documented in src/map/data.ts.
 *
 * OurAirports has no public/private flag, so private strips are recognised by the FAA's
 * private-use identifier shapes (00AA, FL12, 2FA1) and left out unless they have a tower or CTAF.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2] ?? '../ext/ourairports'
const out = process.argv[3] ?? 'public/data/airports.json'
type Rec = Record<string, string>

function parseCsv(file: string): Rec[] {
  const s = readFileSync(join(dir, file), 'utf8')
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const head = rows.shift()!
  return rows.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])))
}

const group = (rows: Rec[]) => {
  const m = new Map<string, Rec[]>()
  for (const r of rows) m.set(r.airport_ident, [...(m.get(r.airport_ident) ?? []), r])
  return m
}
const runways = group(parseCsv('runways.csv'))
const freqs = group(parseCsv('airport-frequencies.csv'))
const num = (v: string) => (v.trim() === '' || !Number.isFinite(+v) ? null : +v)
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d
const PRIVATE = /^(\d{2}[A-Z]{2}|[A-Z]{2}\d{2}|\d[A-Z]{2}\d)$/
const COUNTRIES = new Set(['US', 'PR', 'VI', 'GU', 'AS', 'MP'])

const surface = (s: string) =>
  /ASP|CON|PEM|BIT|PAVED|TAR/i.test(s) ? 'p' : /TURF|GRASS|GRS|SOD/i.test(s) ? 't' : /WATER/i.test(s) ? 'w' : s ? 'g' : ''

const airports: unknown[][] = []
let estimated = 0
for (const a of parseCsv('airports.csv')) {
  if (!COUNTRIES.has(a.iso_country) || !/^(small|medium|large)_airport$/.test(a.type)) continue
  const types = new Set((freqs.get(a.ident) ?? []).map(f => f.type))
  const local = a.local_code || a.ident
  if (PRIVATE.test(local) && !types.has('TWR') && !types.has('CTAF')) continue
  const lat = +a.latitude_deg, lon = +a.longitude_deg
  const rwys: unknown[][] = []
  for (const r of runways.get(a.ident) ?? []) {
    if (r.closed === '1' || /^H/i.test(r.le_ident)) continue
    const len = num(r.length_ft)
    if (!len || !r.le_ident) continue
    let ends = [r.le_latitude_deg, r.le_longitude_deg, r.he_latitude_deg, r.he_longitude_deg].map(num)
    let est = 0
    if (ends.some(v => v === null)) {
      // No surveyed ends: centre the runway on the airport and use its number. Marked estimated.
      const n = parseInt(r.le_ident, 10)
      if (!Number.isFinite(n)) continue
      const hdg = num(r.le_heading_degT) ?? n * 10
      const half = len / 2 / 364567 // degrees of latitude
      const dy = Math.cos(hdg * Math.PI / 180) * half
      const dx = Math.sin(hdg * Math.PI / 180) * half / Math.cos(lat * Math.PI / 180)
      ends = [lat - dy, lon - dx, lat + dy, lon + dx]
      est = 1
      estimated++
    }
    const [la1, lo1, la2, lo2] = ends as number[]
    // True heading from the ends themselves: more precise than the rounded column.
    const y = Math.sin((lo2 - lo1) * Math.PI / 180) * Math.cos(la2 * Math.PI / 180)
    const x = Math.cos(la1 * Math.PI / 180) * Math.sin(la2 * Math.PI / 180)
      - Math.sin(la1 * Math.PI / 180) * Math.cos(la2 * Math.PI / 180) * Math.cos((lo2 - lo1) * Math.PI / 180)
    rwys.push([
      r.le_ident, r.he_ident, len, num(r.width_ft) ?? 0, surface(r.surface),
      round(la1, 5), round(lo1, 5), round(la2, 5), round(lo2, 5),
      round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360, 1),
      num(r.le_displaced_threshold_ft) ?? 0, num(r.he_displaced_threshold_ft) ?? 0, est,
    ])
  }
  if (!rwys.length) continue
  rwys.sort((p, q) => (q[2] as number) - (p[2] as number))
  airports.push([
    a.icao_code || (/^[KP][A-Z]{3}$/.test(a.gps_code) ? a.gps_code : local), local, a.name, a.municipality,
    a.iso_country === 'US' ? a.iso_region.slice(3) : a.iso_country, round(lat, 5), round(lon, 5), num(a.elevation_ft) ?? 0,
    types.has('TWR') ? 1 : 0, rwys,
  ])
}
const ids = new Set<unknown>()
const unique = airports.filter(a => !ids.has(a[0]) && ids.add(a[0]))
airports.length = 0
airports.push(...unique)
airports.sort((p, q) => String(p[0]).localeCompare(String(q[0])))
const json = JSON.stringify({ v: 1, source: 'OurAirports', airports })
writeFileSync(out, json)
console.log(`${airports.length} airports, ${estimated} estimated runways, ${(json.length / 1024).toFixed(0)} kB`)
