/** Tokens -> points on the earth, airways expanded. */
import { distNm, destination, norm360 } from './geo'
import { declination } from './magvar'
import type { Data } from './data'
import type { Live } from './live'
import type { LatLon } from '../core/types'
import { PlanError, type Note, type PlanIssue, type RoutePoint } from './types'
import { title } from './text'

const AIRWAY = /^(?:[VJQTABGRLMY]|[A-Z]{2})\d{1,3}$/
const PROCEDURE = /^([A-Z]{3,5})\d[A-Z]?$/

export interface Resolved { points: RoutePoint[]; notes: Note[]; procedures: string[] }

export async function resolveRoute(tokens: string[], data: Data, live: Live | null): Promise<Resolved> {
  const notes: Note[] = [], issues: PlanIssue[] = [], procedures: string[] = []
  const pts: RoutePoint[] = []
  type Pending = { airway: string }
  let pending: Pending[] = []
  const last = tokens.length - 1

  for (let i = 0; i <= last; i++) {
    const tok = tokens[i], prev = pts[pts.length - 1]
    if (i > 0 && i < last && AIRWAY.test(tok) && data.airways(tok).length) { pending.push({ airway: tok }); continue }
    const nearTo = prev ?? (await anchor(tokens, i, data))
    const found = await lookup(tok, i === 0 || i === last, data, nearTo) ?? (live ? await liveLookup(tok, live, nearTo) : null)
    if (!found) {
      const proc = PROCEDURE.exec(tok)
      if (proc && i > 0 && i < last) {
        procedures.push(tok)
        const base = await lookup(proc[1], false, data, prev)
        if (base && !pts.some(p => p.ident === base.ident) && distNm(base, prev) < 400) { pts.push(base) }
        notes.push({ level: 'info', text: `${tok} is a published procedure. The line on the map is approximate there; fly the chart.` })
        continue
      }
      if (AIRWAY.test(tok) && i > 0 && i < last) issues.push({ token: tok, message: `Couldn't find airway ${tok}.`, suggestion: 'Check the number, or list the fixes instead.' })
      else issues.push({ token: tok, message: `Couldn't find ${tok}.`, suggestion: await suggest(tok, i === 0 || i === last, data) })
      continue
    }
    if (pending.length && prev) {
      const r = expandAirways(pending.map(p => p.airway), prev, found, data)
      if ('issue' in r) issues.push(r.issue)
      else { pts.push(...r.points); notes.push(...r.notes) }
      pending = []
      if (pts[pts.length - 1]?.ident === found.ident && distNm(pts[pts.length - 1], found) < 1) {
        // the airway already ended here: keep the typed point, with its airway label
        const e = pts.pop()!; found.via = e.via; found.meaFt = e.meaFt
      }
    }
    if (prev && prev.ident === found.ident && distNm(prev, found) < 0.1) continue
    pts.push(found)
  }
  if (issues.length) throw new PlanError(issues)
  if (pts.length < 2) throw new PlanError([{ message: 'A route needs at least a departure and a destination.', suggestion: 'For example: KAPF KFMY KSRQ.' }])
  for (const [p, which] of [[pts[0], 'start'], [pts[pts.length - 1], 'end']] as const) {
    if (p.kind !== 'airport') issues.push({ token: p.ident, message: `The route has to ${which} at an airport, and ${p.ident} is a ${LABEL[p.kind]}.`, suggestion: data.airport('K' + p.ident) ? `Did you mean K${p.ident}?` : undefined })
  }
  if (issues.length) throw new PlanError(issues)
  // An identifier resolved to the wrong continent shows up as a huge detour
  for (let i = 1; i < pts.length - 1; i++) {
    const extra = distNm(pts[i - 1], pts[i]) + distNm(pts[i], pts[i + 1]) - distNm(pts[i - 1], pts[i + 1])
    if (extra > 400) notes.push({ level: 'caution', text: `${pts[i].ident} takes you ${Math.round(extra)} miles out of the way. Check it's the one you meant.` })
  }
  return { points: pts, notes, procedures }
}

const LABEL = { airport: 'airport', vor: 'VOR', ndb: 'NDB', fix: 'fix', coordinate: 'coordinate' }

async function anchor(tokens: string[], i: number, data: Data): Promise<LatLon | undefined> {
  for (const t of tokens.slice(i + 1)) { const a = /^[KP][A-Z0-9]{3}$/.test(t) && data.airport(t); if (a) return a }
  return undefined
}
const nearest = <T extends LatLon>(list: T[], to?: LatLon): T | undefined =>
  to ? [...list].sort((a, b) => distNm(a, to) - distNm(b, to))[0] : list[0]

async function lookup(tok: string, endpoint: boolean, data: Data, near?: LatLon): Promise<RoutePoint | null> {
  const coord = coordinate(tok)
  if (coord) return { ident: tok, kind: 'coordinate', ...coord }
  const ap = (): RoutePoint | null => {
    const a = data.airport(tok)
    return a ? { ident: a.ident, kind: 'airport', name: a.name, lat: a.lat, lon: a.lon } : null
  }
  if (endpoint || tok.length === 4 || /\d/.test(tok)) { const a = ap(); if (a) return a }
  const navs = data.navaids(tok).map(n => ({ ident: n[0], kind: /NDB/.test(n[2]) && !/VOR/.test(n[2]) ? 'ndb' as const : 'vor' as const, name: title(n[1]), lat: n[3], lon: n[4] }))
  const fixes = (await data.fixes(tok)).map(p => ({ ident: tok, kind: 'fix' as const, ...p }))
  const vor = nearest(navs.filter(n => n.kind === 'vor'), near)
  if (vor && (!near || distNm(vor, near) < 1500)) return vor
  const best = nearest([...navs, ...fixes], near)
  if (best) return best
  const place = /^([A-Z]{2,5})(\d{3})(\d{3})$/.exec(tok) // LAL180020 = 20 nm on the 180 radial
  if (place) {
    const base = await lookup(place[1], false, data, near)
    if (base) return { ident: tok, kind: 'coordinate', ...destination(base, norm360(Number(place[2]) + declination(base.lat, base.lon)), Number(place[3])) }
  }
  return ap()
}

async function liveLookup(tok: string, live: Live, near?: LatLon): Promise<RoutePoint | null> {
  if (!/^[A-Z]{2,5}$/.test(tok)) return null
  try {
    const hit = nearest(await live.point(tok), near)
    return hit ? { ident: tok, ...hit } : null
  } catch { return null }
}

function coordinate(t: string): LatLon | null {
  let m = /^(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)$/.exec(t)
  if (m) return { lat: +m[1], lon: +m[2] }
  m = /^(\d{2})(\d{2})?([NS])\/?(\d{3})(\d{2})?([EW])$/.exec(t)
  if (!m) return null
  return { lat: (+m[1] + (+(m[2] ?? 0)) / 60) * (m[3] === 'S' ? -1 : 1), lon: (+m[4] + (+(m[5] ?? 0)) / 60) * (m[6] === 'W' ? -1 : 1) }
}

async function suggest(tok: string, endpoint: boolean, data: Data): Promise<string> {
  if (/^[A-Z]{3}$/.test(tok) && data.airport('K' + tok)) return `Did you mean K${tok}?`
  const tries = new Set<string>()
  for (let i = 0; i < tok.length - 1; i++) tries.add(tok.slice(0, i) + tok[i + 1] + tok[i] + tok.slice(i + 2)) // swapped letters
  if (tok.length === 5) for (let i = 0; i < 5; i++) tries.add(tok.slice(0, i) + tok.slice(i + 1))
  tries.delete(tok)
  const hits = [...tries].filter(t => (t.length === 4 && data.airport(t)) || (!endpoint && data.navaids(t).length))
  if (hits.length) return `Did you mean ${hits.slice(0, 2).join(' or ')}?`
  return endpoint ? 'Use the airport identifier, like KAPF or X01.' : 'Check the spelling, or leave it out and go direct.'
}

type Way = { ident: string; lat: number; lon: number; mea: number }
type Expansion = { points: RoutePoint[]; notes: Note[] } | { issue: PlanIssue }

/** Join each airway where it makes sense, follow it, and hand over at the shared fix or the shortest link. */
function expandAirways(names: string[], from: RoutePoint, to: RoutePoint, data: Data): Expansion {
  const notes: Note[] = [], points: RoutePoint[] = []
  let at: RoutePoint = from
  for (let k = 0; k < names.length; k++) {
    const name = names[k]
    const ways: Way[][] = data.airways(name).map(a => a[2].map(w => ({ ident: w[0], lat: w[1] / 1e4, lon: w[2] / 1e4, mea: w[3] })))
    const nextWays: Way[][] | null = k + 1 < names.length ? data.airways(names[k + 1]).map(a => a[2].map(w => ({ ident: w[0], lat: w[1] / 1e4, lon: w[2] / 1e4, mea: w[3] }))) : null
    let best: { cost: number; way: Way[]; i: number; j: number } | null = null
    for (const way of ways) {
      const cum = [0]
      for (let i = 1; i < way.length; i++) cum[i] = cum[i - 1] + distNm(way[i - 1], way[i])
      const onAt = way.findIndex(w => w.ident && w.ident === at.ident && distNm(w, at) < 1)
      const exits = nextWays
        ? way.map((w, j) => (w.ident && nextWays.some(n => n.some(x => x.ident === w.ident && distNm(x, w) < 1)) ? j : -1)).filter(j => j >= 0)
        : (() => { const j = way.findIndex(w => w.ident === to.ident && distNm(w, to) < 1); return j >= 0 ? [j] : way.map((_, n) => n) })()
      for (const i of onAt >= 0 ? [onAt] : way.map((_, n) => n)) for (const j of exits) {
        // Off-airway miles cost extra, or the cheapest answer is always to skip the airway and go direct
        const cost = 3 * distNm(at, way[i]) + Math.abs(cum[j] - cum[i]) + 3 * distNm(way[j], to)
        if (i !== j && (!best || cost < best.cost)) best = { cost, way, i, j }
      }
    }
    if (!best) return { issue: { token: name, message: nextWays ? `${name} and ${names[k + 1]} don't meet.` : `Couldn't join ${name} between ${from.ident} and ${to.ident}.`, suggestion: 'Name the fix where you change over.' } }
    const { way, i, j } = best, dir = i < j ? 1 : -1
    if (distNm(way[i], at) > 1) {
      if (distNm(way[i], at) > 150) return { issue: { token: name, message: `${name} doesn't come near ${at.ident}.`, suggestion: 'Name the fix where you join it.' } }
      if (at.kind !== 'airport') notes.push({ level: 'caution', text: `${at.ident} isn't on ${name}, so the route joins it at ${way[i].ident}.` })
      else notes.push({ level: 'info', text: `You didn't say where you join ${name}, so the route picks it up at ${way[i].ident}.` })
      points.push(point(way[i], undefined, data))
    }
    for (let n = i + dir; ; n += dir) {
      const seg = dir > 0 ? way[n - 1] : way[n]
      if (way[n].ident) points.push({ ...point(way[n], name, data), meaFt: seg.mea || undefined })
      if (n === j) break
    }
    const end = points[points.length - 1]
    if (!nextWays && distNm(end, to) > 1 && to.kind !== 'airport') notes.push({ level: 'caution', text: `${to.ident} isn't on ${name}, so the route leaves it at ${end.ident}.` })
    at = end
  }
  return { points, notes }
}
function point(w: Way, via: string | undefined, data: Data): RoutePoint {
  const nav = data.navaids(w.ident).find(n => distNm({ lat: n[3], lon: n[4] }, w) < 2)
  return { ident: w.ident, kind: nav ? (/NDB/.test(nav[2]) && !/VOR/.test(nav[2]) ? 'ndb' : 'vor') : 'fix', name: nav ? title(nav[1]) : undefined, lat: w.lat, lon: w.lon, via, expanded: true }
}
