/**
 * Builds the offline data used by flight-plan mode, from the MIT-licensed @squawk/*-data packages
 * (pre-processed FAA NASR / CIFP cycles; the FAA data itself is public domain).
 *
 *   mkdir -p ../ext/squawk && cd ../ext/squawk
 *   for p in airport airspace airway fix navaid procedure; do
 *     npm pack --ignore-scripts @squawk/$p-data
 *   done
 *   for f in *.tgz; do mkdir -p ${f%.tgz}; tar xzf $f -C ${f%.tgz}; done
 *   cd - && npx tsx scripts/build-freqs.ts [../ext/squawk]
 *
 * Writes public/data/freqs.json, nav.json, nav-fix-<A-Z>.json, nav-airspace.json, nav-iap.json
 */
import { readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = process.argv[2] ?? join(root, '../ext/squawk')
const out = join(root, 'public/data')
mkdirSync(out, { recursive: true })

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
function load(kind: string, file: string): Any {
  const dirs = readdirSync(src).filter(d => d.startsWith(`squawk-${kind}-data-`) && !d.endsWith('.tgz')).sort()
  if (!dirs.length) throw new Error(`Missing @squawk/${kind}-data in ${src}. See the header of this script.`)
  return JSON.parse(gunzipSync(readFileSync(join(src, dirs[dirs.length - 1], 'package/data', file))).toString())
}
function save(name: string, data: unknown) {
  const text = JSON.stringify(data)
  writeFileSync(join(out, name), text)
  return [text.length, gzipSync(text).length]
}
const r4 = (n: number) => Math.round(n * 1e4) / 1e4
const e4 = (n: number) => Math.round(n * 1e4)
const sizes: Record<string, number[]> = {}

/* ---------- airports + frequencies ---------- */
const ap = load('airport', 'airports.json.gz')
const cycle: string = ap.meta.nasrCycleDate
const SOURCE = 'FAA NASR 28-day subscription'

/** Reduce NASR's free-form "use" to the handful the planner needs. */
function kindCodes(use: string, providerType: string): string[] {
  if (providerType === 'RCAG') return ['CTR']
  if (providerType === 'RCO' || providerType === 'FSS') return ['FSS']
  if (providerType === 'ASOS_AWOS') return ['WX']
  if (/\b(DP|STAR)\b/.test(use)) return []
  const codes: string[] = []
  if (/ATIS/.test(use)) codes.push('ATIS')
  if (/^CTAF/.test(use)) codes.push('CTAF')
  if (/^UNICOM/.test(use)) codes.push('UNIC')
  if (/^CD\b/.test(use)) codes.push('CD')
  if (/^GND\b/.test(use)) codes.push('GND')
  if (/^LCL\b/.test(use)) codes.push('TWR')
  if (/^CLASS B/.test(use)) codes.push('CLB')
  if (/^CLASS C/.test(use)) codes.push('CLC')
  if (/^TRSA/.test(use)) codes.push('TRSA')
  if (/APCH/.test(use)) codes.push('APP')
  if (/\bDEP/.test(use)) codes.push('DEP')
  return codes
}
const RANK: Record<string, number> = { P: 0, '': 1, S: 2 }
const airports: Record<string, unknown> = {}
let nf = 0
for (const a of ap.records) {
  if (a.status !== 'OPEN') continue
  const freqs: Any[] = []
  for (const f of a.frequencies) {
    if (f.frequencyMhz < 118 || f.frequencyMhz >= 137 || f.frequencyMhz === 121.5) continue
    const rank = RANK[(/\/([PS])\b/.exec(f.use)?.[1] ?? '')]
    for (const code of kindCodes(f.use, f.providerType)) {
      const kind = code === 'WX' ? (/ASOS/.test(f.use) ? 'ASOS' : 'AWOS') : code
      freqs.push({ row: [kind, f.frequencyMhz, f.sectorization ?? '', f.provider ?? ''], rank })
    }
  }
  if (a.useType !== 'PUBLIC' && !a.icao && !freqs.length) continue
  if (/HELIPORT/.test(a.facilityType) && !freqs.length && !a.icao) continue
  freqs.sort((x, y) => x.rank - y.rank)
  const rows: Any[] = []
  for (const { row } of freqs) if (!rows.some(r => r[0] === row[0] && r[1] === row[1] && r[2] === row[2])) rows.push(row)
  nf += rows.length
  const named = a.frequencies.find((f: Any) => f.callSign && f.providerType !== 'RCO' && f.providerType !== 'FSS')
  const runways: Any[] = []
  for (const r of a.runways) for (const e of r.ends) {
    if (/^H/.test(e.id)) continue
    runways.push([e.id, e.trueHeadingDeg ?? -1, r.lengthFt ?? 0, e.rightTraffic ? 1 : 0, e.ils ? 1 : 0, r4(e.lat ?? 0), r4(e.lon ?? 0), /ASPH|CONC/.test(r.surfaceType ?? '') ? 1 : 0])
  }
  airports[a.icao ?? a.faaId] = [
    a.faaId, a.name, a.city, a.state ?? '', r4(a.lat), r4(a.lon), Math.round(a.elevationFt), a.artccId,
    a.towerType === 'NON-ATCT' ? 0 : 1, named?.callSign ?? '',
    a.frequencies.find((f: Any) => f.approachCallSign)?.approachCallSign ?? '',
    a.trafficPatternAltitudeFtAgl ?? 0, a.useType === 'PUBLIC' ? 1 : 0, runways, rows,
  ]
}
sizes['freqs.json'] = save('freqs.json', { cycle, source: SOURCE, airports })

/* ---------- navaids + airways ---------- */
const nv = load('navaid', 'navaids.json.gz')
const TYPES = /VOR|TACAN|NDB|DME/
const navaids = nv.records.filter((n: Any) => TYPES.test(n.type) && !/SHUTDOWN|DECOMMISSIONED/.test(n.status ?? ''))
  .map((n: Any) => [n.identifier, n.name, n.type, r4(n.lat), r4(n.lon), n.frequencyMhz ?? n.frequencyKhz ?? 0])
const aw = load('airway', 'airways.json.gz')
const airways = aw.records.filter((r: Any) => /^[A-Z]{1,2}\d+$/.test(r.designation)).map((r: Any) => [
  r.designation, r.region,
  r.waypoints.map((w: Any) => [w.identifier ?? '', e4(w.lat), e4(w.lon), w.minimumEnrouteAltitudeFt ?? 0]),
])
sizes['nav.json'] = save('nav.json', { cycle, source: SOURCE, navaids, airways })

/* ---------- fixes, one file per first letter ---------- */
for (const f of readdirSync(out)) if (/^nav-fix-/.test(f)) rmSync(join(out, f))
const fx = load('fix', 'fixes.json.gz')
const byLetter = new Map<string, Any[]>()
for (const f of fx.records) {
  if (!/^[A-Z]{2,5}$/.test(f.identifier)) continue
  const k = f.identifier[0]
  if (!byLetter.has(k)) byLetter.set(k, [])
  byLetter.get(k)!.push(f)
}
for (const [k, list] of byLetter) {
  list.sort((a, b) => (a.identifier < b.identifier ? -1 : 1))
  sizes[`nav-fix-${k}.json`] = save(`nav-fix-${k}.json`, { cycle, ids: list.map(f => f.identifier).join(' '), pos: list.flatMap(f => [e4(f.lat), e4(f.lon)]) })
}

/* ---------- airspace ---------- */
const as = load('airspace', 'airspace.geojson.gz')
const KEEP = new Set(['CLASS_B', 'CLASS_C', 'CLASS_D', 'MOA', 'RESTRICTED', 'PROHIBITED', 'WARNING', 'ALERT', 'NSA', 'ARTCC'])
type P = [number, number]
/** Douglas-Peucker. Tolerance in degrees; keeps shelves within about 100 ft of the published line. */
function simplify(ring: P[], tol: number): P[] {
  if (ring.length < 5) return ring
  const keep = new Uint8Array(ring.length)
  keep[0] = keep[ring.length - 1] = 1
  let far = 1, fd = -1
  ring.forEach((p, i) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > fd) { fd = d; far = i } })
  keep[far] = 1
  const stack: P[] = [[0, far], [far, ring.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()!
    let best = -1, bd = tol
    const [ax, ay] = ring[i], dx = ring[j][0] - ax, dy = ring[j][1] - ay, len = Math.hypot(dx, dy)
    for (let k = i + 1; k < j; k++) {
      const d = len ? Math.abs((ring[k][0] - ax) * dy - (ring[k][1] - ay) * dx) / len : Math.hypot(ring[k][0] - ax, ring[k][1] - ay)
      if (d > bd) { bd = d; best = k }
    }
    if (best > 0) { keep[best] = 1; stack.push([i, best], [best, j]) }
  }
  return ring.filter((_, i) => keep[i])
}
function pack(ring: P[], tol: number): number[] {
  const o: number[] = []; let px = 0, py = 0
  for (const [x, y] of simplify(ring, tol)) { const X = Math.round(x * 1e5), Y = Math.round(y * 1e5); o.push(X - px, Y - py); px = X; py = Y }
  return o
}
const lim = (l: Any) => [l.valueFt, l.reference === 'MSL' ? 0 : 1, l.inclusive === false ? 0 : 1]
const spaces = as.features.filter((f: Any) => KEEP.has(f.properties.type) && !(f.properties.type === 'ARTCC' && f.properties.artccStratum !== 'LOW')).map((f: Any) => {
  const p = f.properties, tol = p.type === 'ARTCC' ? 0.005 : 0.0003
  return [p.type, p.name, p.identifier, lim(p.floor), lim(p.ceiling), p.scheduleDescription ?? '', p.controllingFacility ?? '', f.geometry.coordinates.map((r: P[]) => pack(r, tol))]
})
sizes['nav-airspace.json'] = save('nav-airspace.json', { cycle, source: SOURCE, spaces })

/* ---------- instrument approaches ---------- */
const pr = load('procedure', 'procedures.json.gz')
const iap: Record<string, Any[]> = {}
const sid: Record<string, string[]> = {}, star: Record<string, string[]> = {}
for (const p of pr.records) {
  for (const a of p.airports) {
    if (p.type !== 'IAP') { const t = p.type === 'SID' ? sid : star; (t[a] ??= []).push(p.identifier); continue }
    const legs = p.commonRoutes.flatMap((c: Any) => c.legs)
    const faf = legs.find((l: Any) => l.isFinalApproachFix) ?? null
    ;(iap[a] ??= []).push([p.name, p.identifier, p.runway ?? '', faf ? [faf.fixIdentifier, r4(faf.lat ?? 0), r4(faf.lon ?? 0), faf.altitudeConstraint?.primaryFt ?? 0] : 0])
  }
}
sizes['nav-iap.json'] = save('nav-iap.json', { cycle: pr.meta.cifpCycleDate, source: 'FAA CIFP', iap, sid, star })

console.log(`NASR ${cycle}: ${Object.keys(airports).length} airports, ${nf} frequencies, ${navaids.length} navaids, ${airways.length} airways, ${spaces.length} airspaces`)
let g = 0
for (const [n, [a, b]] of Object.entries(sizes)) { g += b; if (!/fix-/.test(n)) console.log(n.padEnd(20), (a / 1024).toFixed(0) + ' KB', (b / 1024).toFixed(0) + ' KB gzip') }
console.log('all fixes gzip', (Object.entries(sizes).filter(([n]) => /fix-/.test(n)).reduce((s, [, v]) => s + v[1], 0) / 1024).toFixed(0), 'KB; total', (g / 1024).toFixed(0), 'KB')
