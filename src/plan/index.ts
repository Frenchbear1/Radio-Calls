/** Flight-plan mode: route text in, airspace + frequencies + a playable Scenario out. */
import type { LatLon } from '../core/types'
import { Data, type Iap, type Loader, type Space } from './data'
import { Live, defaultFetcher, type CenterSite, type Fetcher } from './live'
import { parseRoute } from './parse'
import { resolveRoute } from './resolve'
import { courseTrue, destination, distNm, makeTrack, norm360, pointAt, type Profile, type Track } from './geo'
import { declination } from './magvar'
import { makeCraft } from './aircraft'
import { findAirspace, fixedSpaces, offlineTrsa } from './airspace'
import { facilities, frequencyList, pick } from './freqs'
import { parseMetar, rankRunways } from './wx'
import { buildScenario } from './scenario'
import { REF } from './refs'
import { ramps, taxiTo } from './ground'
import { loadSurface, type AirportSurface } from '../map/faa'
import { feet, mhz, rwy } from './text'
import { PlanError, type Airport, type FlightPlan, type FreqRow, type Leg, type PlanInput, type Progress, type Rules, type Runway, type RunwayChoice, type SourceInfo, type Weather } from './types'

export * from './types'
export { parseRoute } from './parse'

type WxMap = Record<string, Weather | undefined>
export interface PlanDeps {
  load?: Loader
  /** null = work offline */
  fetcher?: Fetcher | null
  weather?: (ids: string[]) => Promise<WxMap>
  now?: Date
  /** Surveyed pavement by FAA id */
  surface?: (faaId: string) => Promise<AirportSurface>
}

async function wxFromApi(ids: string[]): Promise<WxMap> {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000)
  try {
    const r = await fetch(`/api/wx?ids=${ids.join(',')}`, { signal: ctl.signal })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = (await r.json()) as { stations?: Record<string, unknown>[] }
    return Object.fromEntries((j.stations ?? []).map(s => [String(s.icaoId), parseMetar(s)]))
  } finally { clearTimeout(t) }
}

let shared: Data | null = null
const NASR = 'https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/'

export async function buildPlan(input: PlanInput, onProgress: Progress = () => {}, deps: PlanDeps = {}): Promise<FlightPlan> {
  const say = (step: string, done: number) => onProgress({ step, done, of: 5 })
  const fail = (message: string, suggestion?: string, token?: string) => new PlanError([{ message, suggestion, token }])
  if (!input.route.trim()) throw fail('Type a route first.', 'For example: KAPF KFMY KSRQ.')
  say('Reading the route', 0)
  const data = deps.load ? new Data(deps.load) : (shared ??= new Data())
  try { await data.init() } catch { throw fail("Couldn't load the airport data.", 'Check your connection and try again.') }
  const offline = deps.fetcher === null || (deps.fetcher === undefined && typeof navigator !== 'undefined' && navigator.onLine === false)
  const live = offline ? null : new Live(deps.fetcher ?? defaultFetcher)

  const parsed = parseRoute(input.route)
  const { points, notes, procedures } = await resolveRoute(parsed.tokens, data, live)
  for (const w of parsed.ignored) notes.push({ level: 'info', text: / then /.test(w) ? `This flight plan is filed ${w}. The practice run uses the first part's rules throughout.` : `Skipped "${w}" in the route.` })
  const rules: Rules = input.rules ?? parsed.rules ?? 'VFR', ifr = rules === 'IFR'
  const typeText = input.aircraftType || parsed.type
  const craft = makeCraft(input.callsign || parsed.callsign, typeText, input.tas ?? parsed.tas)
  const dep = data.airport(points[0].ident)!, dest = data.airport(points[points.length - 1].ident)!
  const track = makeTrack(points), high = Math.max(dep.elevFt, dest.elevFt)
  if (track.total < 1) throw fail('The departure and destination are the same place.', 'Add a turning point, like KAPF KIMM KAPF.')
  if (track.total > 3500) throw fail(`That route is ${Math.round(track.total).toLocaleString('en-US')} miles long.`, 'Check the identifiers.')
  for (const a of [dep, dest]) if (!a.runways.length) throw fail(`${a.name} has no land runway in the data, and the practice calls don't cover water or helipad operations yet.`, undefined, a.ident)
  for (const p of points.slice(1, -1)) if (p.kind === 'airport') notes.push({ level: 'info', text: `${p.ident} is treated as a point you fly over, not a stop.` })

  /* legs */
  const legs: Leg[] = points.slice(1).map((p, i) => {
    const a = points[i], t = courseTrue(a, p), nm = distNm(a, p)
    return { from: a.ident, to: p.ident, via: p.via, distanceNm: Math.round(nm * 10) / 10, trueCourse: Math.round(t) || 360, magCourse: Math.round(norm360(t - declination(a.lat, a.lon, deps.now))) || 360, eteMin: Math.round((nm / craft.tas) * 600) / 10 }
  })
  const east = norm360(courseTrue(dep, dest) - declination(dep.lat, dep.lon, deps.now)) < 180, mea = Math.max(0, ...points.map(p => p.meaFt ?? 0))

  /* altitude */
  let altitudeFt = input.altitudeFt ?? parsed.altitudeFt
  if (altitudeFt !== undefined && !(altitudeFt >= 500 && altitudeFt <= 60000)) throw fail(`${altitudeFt} feet isn't an altitude we can plan.`, 'Use something like 4500 or FL230.')
  if (altitudeFt === undefined) {
    altitudeFt = defaultAltitude(ifr, east, track.total, high, mea, craft.aircraft.icon === 'jet')
    notes.push({ level: 'info', text: `No altitude given, so this uses ${feet(altitudeFt)}.` })
  }
  const alt = altitudeFt
  if (alt < high + 500) throw fail(`${feet(alt)} feet is too low for this route.`, `${dep.elevFt > dest.elevFt ? dep.name : dest.name} is at ${feet(high)} feet.`)
  if (!ifr && alt >= 18000) notes.push({ level: 'stop', text: "VFR isn't allowed at 18,000 feet and above. File IFR or go lower.", url: REF.r135.url })
  else if (!ifr && alt > high + 3000) {
    const wrong = legs.filter(l => l.distanceNm > 5 && !vfrLevelOk(l.magCourse, alt))
    if (wrong.length) notes.push({ level: 'caution', text: `${feet(alt)} doesn't match the VFR cruising altitudes for ${wrong.length === legs.length ? 'your course' : `${wrong[0].from} to ${wrong[0].to}`}. More than 3,000 feet above the ground, magnetic courses 0 to 179 use odd thousands plus 500, and 180 to 359 use even thousands plus 500.`, url: REF.vfrAlt.url })
  }
  if (ifr && mea > alt) notes.push({ level: 'caution', text: `The minimum en route altitude on your airway is ${feet(mea)}, above your ${feet(alt)}.` })
  if (!craft.known && typeText) notes.push({ level: 'info', text: `We don't have performance figures for ${typeText}, so climb and descent are typical of a light single.` })
  const prof = makeProfile(track, dep, dest, alt, craft.tas, craft.climbFpm, craft.descentFpm)

  /* Weather, airspace, Center sites and ATIS load side by side. Any of them can fail on its own. */
  say('Checking weather and airspace', 1)
  const box = bounds(track.pts, 1), wantWx = input.weather !== false && (!offline || !!deps.weather), none = () => Promise.reject(new Error('offline'))
  const survey = deps.surface ?? (deps.fetcher === undefined && !offline ? loadSurface : undefined)
  const pave = (id: string) => (survey ? Promise.race([survey(id), new Promise<never>((_, no) => setTimeout(no, 8000, new Error('slow')))]) : none())
  const [wxR, asR, ctR, atR, apR, dgR, agR] = await Promise.allSettled([
    wantWx ? (deps.weather ?? wxFromApi)([...new Set([dep.ident, dest.ident])].filter(i => /^[A-Z][A-Z0-9]{3}$/.test(i))) : Promise.resolve<WxMap>({}),
    live ? live.airspace(track) : none(), live ? live.centers(box) : none(), live ? live.atis([dep.faaId, dest.faaId]) : none(),
    ifr ? data.procedures() : Promise.resolve(null), pave(dep.faaId), pave(dest.faaId),
  ])
  const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : undefined)
  const wx = ok(wxR) ?? {}, weather = { departure: wx[dep.ident], destination: wx[dest.ident] }
  if (!weather.departure && !weather.destination) notes.push({ level: 'info', text: 'No live weather, so the wind is made up for practice and the runway is a guess. Pick a different runway if you like.' })
  for (const [w, a] of [[weather.departure, dep], [weather.destination, dest]] as const) if (!ifr && (w?.category === 'IFR' || w?.category === 'LIFR')) notes.push({ level: 'stop', text: `${a.ident} is reporting ${w.category} weather, too low for this VFR flight.` })

  /* airspace */
  say('Working out the airspace', 2)
  const liveSpaces = ok(asR)
  let spaces: Space[]
  if (liveSpaces) spaces = [...liveSpaces]
  else {
    try { spaces = (await data.spaces()).filter(s => overlaps(s.poly.box, box)) } catch { throw fail("Couldn't load the airspace data.", 'Check your connection and try again.') }
    spaces.push(...offlineTrsa(data, track))
    notes.push({ level: 'caution', text: `Live airspace wasn't available, so this uses saved FAA data from ${data.cycle}. Check a current chart.` })
  }
  spaces.push(...fixedSpaces(data, !liveSpaces))
  const ground = (nm: number) => data.near(pointAt(track, nm), 30, [])[0]?.airport.elevFt ?? Math.round(dep.elevFt + ((dest.elevFt - dep.elevFt) * nm) / track.total)
  const { hits, nearby } = findAirspace(spaces, track, prof, rules, ground, data)
  hits.push(...classA(track, prof, ifr)); hits.sort((a, b) => a.enterNm - b.enterNm)
  for (const h of hits) {
    if (h.need === 'procedure') notes.push({ level: 'stop', text: `${h.name}: ${h.requirement}`, url: h.url })
    else if (h.type === 'PROHIBITED') notes.push({ level: 'stop', text: `Your route goes through ${h.name}. ${h.requirement}`, url: h.url })
    else if (h.type === 'RESTRICTED') notes.push({ level: 'caution', text: `Your route goes through ${h.name} at ${feet(h.altitudeFt)}. ${h.requirement}`, url: h.url })
  }
  notes.push({ level: 'info', text: "Temporary flight restrictions and NOTAMs aren't included. Get a full briefing before you fly.", url: 'https://tfr.faa.gov/' })

  /* runways and frequencies */
  say('Finding the frequencies', 3)
  const depOpts = rankRunways(dep, weather.departure, courseTrue(dep, pointAt(track, 15))), arrOpts = rankRunways(dest, weather.destination, courseTrue(pointAt(track, track.total - 15), dest))
  const depRwy = choose(depOpts, input.runways?.departure, dep); let destRwy = choose(arrOpts, input.runways?.arrival, dest)
  const centers: CenterSite[] = ok(ctR) ?? [], segs = facilities(track, prof, dep, dest, data, centers), ff = !ifr && input.flightFollowing !== false
  const alone = !ifr && !ff
  const frequencies = frequencyList(dep, dest, segs, track, data, alone, ok(atR) ?? {}, today(deps.now))
  if (alone) crossings(hits, track, data, frequencies, dest.towered)
  if (frequencies.some(r => r.mhz && !r.confirmed)) notes.push({ level: 'caution', text: `Most frequencies come from saved FAA data (${data.cycle}). Check them in the current chart supplement before you use one in flight.` })

  /* approach */
  let approach: Iap | 'visual' | undefined, approaches: string[] = []
  const file = ok(apR) ?? null
  if (ifr) {
    const all = file?.iap[dest.ident] ?? file?.iap[dest.faaId] ?? [], list = rankApproaches(all, destRwy), want = input.approach?.trim().toUpperCase()
    approaches = [...list.map(a => a[0]), 'visual']
    approach = want === 'VISUAL' ? 'visual' : want ? list.find(a => a[0].toUpperCase() === want) : (list.find(a => a[2] === destRwy.id) ?? 'visual')
    if (!approach) throw fail(`Couldn't find ${input.approach} at ${dest.ident}.`, `Published there: ${approaches.slice(0, 5).join(', ')}.`, input.approach)
    if (approach === 'visual' && !want) notes.push({ level: 'info', text: `No instrument approach is listed for runway ${rwy(destRwy.id)} at ${dest.ident}, so the practice run uses a visual approach.` })
    if (approach !== 'visual') { const id = approach[2], r = arrOpts.find(o => o.id === id); if (r) destRwy = { ...r } }
  }
  const sids = file?.sid[dep.ident] ?? [], stars = file?.star[dest.ident] ?? [], sid = procedures.find(p => sids.includes(p))
  if (ifr && file) for (const p of procedures) if (!sids.includes(p) && !stars.includes(p)) notes.push({ level: 'caution', text: `${p} isn't in the ${file.cycle} procedures for ${dep.ident} or ${dest.ident}. It may have a new number.` })

  /* calls */
  say('Writing the calls', 4)
  const id = `plan-${dep.ident}-${dest.ident}-${rules}`.toLowerCase(), title = `${dep.ident} to ${dest.ident}, ${rules}`, line: LatLon[] = points.map(p => ({ lat: p.lat, lon: p.lon }))
  const atisFreq = (phase: 'departure' | 'arrival') => {
    const row = frequencies.find(r => r.role === 'weather' && r.phase === phase), kind = (['ATIS', 'ASOS', 'AWOS'] as const).find(k => row?.station.endsWith(k))
    return row?.mhz && kind ? { mhz: row.mhz, kind } : undefined
  }
  const dg = ok(dgR), ag = ok(agR), depRamps = dg ? ramps(dg) : [], arrRamps = ag ? ramps(ag) : []
  const before = notes.length
  const finish = (from?: string, to?: string): FlightPlan => {
  notes.length = before
  const start = depRamps.find(r => r.id === from) ?? depRamps[0], park = arrRamps.find(r => r.id === to) ?? arrRamps[0]
  const out = start && dg && taxiTo(dg, start, depRwy, depRwy.id)
  // Same spot as landing() in scenario.ts, then the way back to the ramp
  const slow = destination(destRwy, destRwy.headingTrue, (destRwy.lengthFt / 6076) * 0.65)
  const back = park && ag && taxiTo(ag, park, slow, destRwy.id)
  const built = buildScenario({ start, park, out: out || undefined, back: back || undefined, id, title, rules, ff, cruiseFt: alt, aircraft: craft.aircraft, dep, dest, depRwy, destRwy, points, line, track, prof, hits, segs, wx: { dep: weather.departure, dest: weather.destination }, approach, sid, atisFreq, data })
  notes.push(...built.notes)

  const seen = weather.departure?.observed || weather.destination?.observed
  const sources: SourceInfo[] = [
    { name: 'Airports, frequencies, navaids, fixes and airways: FAA NASR', date: data.cycle, live: false, url: NASR },
    liveSpaces ? { name: 'Airspace: FAA Aeronautical Data', date: today(deps.now), live: true, url: 'https://adds-faa.opendata.arcgis.com/' } : { name: 'Airspace: FAA NASR', date: data.cycle, live: false, url: NASR },
    ...(seen ? [{ name: 'Weather: aviationweather.gov', date: seen, live: true, url: 'https://aviationweather.gov/' }] : []),
    ...(ifr && file ? [{ name: 'Approaches: FAA CIFP', date: file.cycle, live: false }] : []),
    ...(depRamps.length || arrRamps.length ? [{ name: 'Ramps and taxiways: FAA airport mapping', date: today(deps.now), live: true, url: 'https://adds-faa.opendata.arcgis.com/' }] : []),
  ]
  const order = { stop: 0, caution: 1, info: 2 }
  return {
    id, title, rules, altitudeFt: alt, tas: craft.tas, flightFollowing: ff, aircraft: craft.aircraft, points, legs, line,
    distanceNm: Math.round(track.total * 10) / 10, eteMin: Math.round((track.total / craft.tas) * 60), profile: prof, departure: dep, destination: dest,
    runways: { departure: depRwy.id, arrival: destRwy.id, departureOptions: depOpts, arrivalOptions: arrOpts },
    approaches, approach: approach === 'visual' ? 'visual' : approach?.[0], weather, airspace: hits, nearby, frequencies, scenario: built.scenario, ramps: { departure: depRamps, arrival: arrRamps, from: start?.id, to: park?.id }, withRamps: finish,
    notes: notes.filter((n, i) => notes.findIndex(m => m.text === n.text) === i).sort((a, b) => order[a.level] - order[b.level]), sources,
  }
  }
  const plan = finish()
  say('Done', 5)
  return plan
}

const today = (d = new Date()) => d.toISOString().slice(0, 10)
const overlaps = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]
function bounds(p: LatLon[], pad: number): [number, number, number, number] {
  const la = p.map(q => q.lat), lo = p.map(q => q.lon)
  return [Math.min(...lo) - pad, Math.min(...la) - pad, Math.max(...lo) + pad, Math.max(...la) + pad]
}
/** Without flight following the pilot calls each Class B, C and D facility directly. */
function crossings(hits: FlightPlan['airspace'], track: Track, data: Data, rows: FreqRow[], toTower: boolean) {
  for (const h of hits) {
    const a = 'BCD'.includes(h.type) && h.enterNm > 0.5 && (h.exitNm < track.total - 0.5 || !toTower) ? data.airport(h.id.split(':')[1]) : undefined
    if (!a) continue
    const t = h.type === 'D', fr = pick(a, t ? ['TWR'] : h.type === 'B' ? ['CLB', 'APP'] : ['CLC', 'APP'], data, pointAt(track, Math.max(3, h.enterNm - (t || h.type === 'C' ? 5 : 6))), h.altitudeFt)
    const at = rows.findIndex(r => r.phase !== 'departure' && r.atNm >= h.enterNm)
    rows.splice(at < 0 ? rows.length : at, 0, { id: `x${Math.round(h.enterNm * 10)}`, role: t ? 'tower' : 'approach', station: t ? `${a.spoken} Tower` : `${a.approachName || a.spoken} Approach`, mhz: fr && mhz(fr.mhz), expected: !t, phase: 'enroute', atNm: h.enterNm, confirmed: false, note: fr ? `Call before you enter ${h.name}` : 'Not in the data. Check the chart supplement.', source: `FAA NASR ${data.cycle}`, date: data.cycle })
  }
}
function choose(opts: RunwayChoice[], want: string | undefined, a: Airport): Runway {
  if (!want) return { ...opts[0] }
  const pad = (s: string) => s.replace(/^(\d)([LRC]?)$/, '0$1$2'), id = pad(want.trim().toUpperCase().replace(/^(RWY|RUNWAY)\s*/, '')), hit = opts.find(o => pad(o.id) === id)
  if (!hit) throw new PlanError([{ token: want, message: `${a.ident} has no runway ${want}.`, suggestion: `It has ${opts.map(o => rwy(o.id)).join(', ')}.` }])
  return { ...hit }
}
const vfrLevelOk = (course: number, alt: number) => alt % 1000 === 500 && (Math.floor(alt / 1000) % 2 === 1) === (course % 360 < 180)
function defaultAltitude(ifr: boolean, east: boolean, nm: number, elev: number, mea: number, jet: boolean): number {
  const target = Math.max(elev + (nm < 25 ? 2000 : nm < 60 ? 3500 : 5000), mea, jet ? Math.min(35000, 10000 + nm * 60) : 0)
  if (ifr) { const a = Math.ceil(target / 1000) * 1000; return (a / 1000) % 2 === (east ? 1 : 0) ? a : a + 1000 }
  if (target <= elev + 3000) return Math.max(1500, Math.ceil(target / 500) * 500)
  const a = Math.min(17500, Math.floor(target / 1000) * 1000 + 500)
  return (Math.floor(a / 1000) % 2 === 1) === east ? a : a >= 16500 ? a - 1000 : a + 1000
}
/** Climb, level, descend to pattern altitude 3 miles out, land. Short legs top out lower. */
export function makeProfile(t: Track, dep: Airport, dest: Airport, cruise: number, tas: number, climbFpm: number, descFpm: number): Profile {
  const D = t.total, last = Math.min(3, D * 0.2), room = D - last, pat = Math.min(dest.patternAltFt, Math.max(cruise, dest.elevFt + 500))
  const up = (climbFpm * 60) / (tas * 0.75), down = (descFpm * 60) / tas // feet per nm
  const needs = (p: number) => Math.max(0, p - dep.elevFt) / up + Math.max(0, p - pat) / down
  let peak = cruise
  if (needs(peak) > room) {
    let lo = Math.min(cruise, Math.max(pat, dep.elevFt)), hi = cruise
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (needs(m) > room) hi = m; else lo = m }
    peak = lo
  }
  const toc = Math.min(room, (peak - dep.elevFt) / up), tod = Math.max(toc, room - Math.max(0, peak - pat) / down)
  return { d: [0, toc, tod, room, D], alt: [dep.elevFt, peak, peak, Math.min(pat, peak), dest.elevFt] }
}
const KIND_RANK = [/^ILS/, /^RNAV/, /^GPS/, /^LOC/, /^VOR/, /^NDB/, /./]
function rankApproaches(all: Iap[], r: Runway): Iap[] {
  const score = (a: Iap) => (a[2] === r.id ? 0 : 100) + KIND_RANK.findIndex(k => k.test(a[0])) + (a[3] ? 0 : 5)
  // RNP AR approaches need special authorization, so they're left out
  return all.filter(a => !/RNP/.test(a[0]) && a[2]).sort((x, y) => score(x) - score(y))
}
function classA(t: Track, p: Profile, ifr: boolean): FlightPlan['airspace'] {
  const i = p.alt.findIndex(a => a >= 18000)
  if (i < 1) return []
  const at = (k: number) => p.d[k - 1] + ((18000 - p.alt[k - 1]) / (p.alt[k] - p.alt[k - 1])) * (p.d[k] - p.d[k - 1])
  const a = at(i), j = p.alt.findIndex((h, k) => k > i && h < 18000), z = j < 0 ? t.total : at(j)
  return [{ id: 'A:US', type: 'A', name: 'Class A', floor: 'FL180', ceiling: 'FL600', floorFt: 18000, ceilingFt: 60000, enterNm: a, exitNm: z, enter: pointAt(t, a), exit: pointAt(t, z), altitudeFt: 18000, requirement: ifr ? 'IFR clearance required, which this flight plan has. Set 29.92 at 18,000.' : 'VFR flight is not allowed here. File IFR or stay below 18,000 feet.', need: 'clearance', url: REF.r135.url, source: '14 CFR 91.135' }]
}
