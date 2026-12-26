/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fillCallsign, grade, toSpoken } from '../../core/index'
import type { Scenario } from '../../core/types'
import { buildPlan, type FlightPlan, type PlanInput } from '../index'
import type { Fetcher } from '../live'
import { parseMetar } from '../wx'
import { distNm, makeTrack, pointAt } from '../geo'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const cache = new Map<string, unknown>()
export const load = async (f: string) => { if (!cache.has(f)) cache.set(f, JSON.parse(readFileSync(at(`../../../public/data/${f}`), 'utf8'))); return cache.get(f) }
export const live = JSON.parse(readFileSync(at('./fixtures/live.json'), 'utf8'))
export const metars = JSON.parse(readFileSync(at('./fixtures/metar.json'), 'utf8')) as Record<string, unknown>[]
const wx = Object.fromEntries(metars.map(m => [String(m.icaoId), parseMetar(m)]))
const now = new Date('2026-12-26T07:00:00Z')

export const plan = (input: PlanInput, fetcher: Fetcher | null = null, weather = true): Promise<FlightPlan> =>
  buildPlan(input, () => {}, { load, fetcher, weather: async () => (weather ? wx : {}), now })

/** Answers the planner's live requests from the captured replies. */
export const fakeFaa: Fetcher = async url => {
  const u = new URL(url), where = u.searchParams.get('where') ?? '', empty = { type: 'FeatureCollection', features: [] }
  if (url.includes('/Class_Airspace/')) return live.classAirspace
  if (url.includes('/Services/')) return where.includes('RCAG') ? live.rcag : { ...live.atis, features: live.atis.features.filter((f: { properties: { IDENT: string } }) => where.includes(`'${f.properties.IDENT}'`)) }
  if (url.includes('/Frequencies/')) return live.frequencies
  return empty
}

/** Everything the learner is asked to say has to be gradable and score full marks. */
export function badCalls(s: Scenario): string[] {
  const out: string[] = []
  for (const st of s.steps) if (st.type === 'talk') for (const [text, min] of [[st.ideal, 100], ...(st.alternates ?? []).map(a => [a, 90] as const)] as const) {
    for (const t of [fillCallsign(text, s.aircraft), toSpoken(text, s.aircraft)]) {
      const g = grade(t, st, s)
      if (g.score < min || !g.pass) out.push(`${s.id} ${st.id} ${g.score} "${t}": ${g.elements.filter(e => e.status !== 'hit').map(e => e.element.label).join(', ')}`)
    }
  }
  return out
}

/** Problems a flight instructor would stop the lesson for. */
export function unsafe(p: FlightPlan): string[] {
  const out: string[] = [], steps = p.scenario.steps, t = makeTrack(p.points), id = `${p.id} ${p.altitudeFt} ff=${p.flightFollowing}`
  const along = (q: { lat: number; lon: number }) => { let best = 0, bd = Infinity; for (let d = 0; d <= t.total; d += 0.5) { const n = distNm(pointAt(t, d), q); if (n < bd) { bd = n; best = d } } return best }
  const text = steps.map(s => (s.type === 'hear' ? s.text : s.type === 'talk' ? s.ideal : ''))
  let last = 0
  const pos = steps.map(s => { if (s.state && ['climb', 'cruise', 'descent'].includes(s.state.phase)) last = along(s.state); return last })
  if (p.rules === 'VFR') {
    let from = 0
    for (const h of p.airspace.filter(a => a.type === 'B')) {
      const i = text.findIndex((x, n) => n >= from && steps[n].type === 'hear' && /cleared (through|to enter|out of) Bravo/.test(x))
      if (i < 0) out.push(`${id}: enters ${h.name} with no clearance`)
      else { if (h.enterNm > 0.5 && pos[i] > h.enterNm + 1) out.push(`${id}: cleared into ${h.name} at ${pos[i]}, already inside from ${h.enterNm.toFixed(1)}`); from = i + 1 }
    }
    if (!p.flightFollowing || !text.some(x => /radar contact/.test(x))) for (const h of p.airspace.filter(a => (a.type === 'C' || a.type === 'D') && a.enterNm > 0.5)) {
      const c = p.scenario.steps.findIndex((s, n) => s.type === 'talk' && !/traffic$/.test(s.to) && !/Ground|Clearance/.test(s.to) && s.freq !== undefined && pos[n] <= h.enterNm + 1 && pos[n] > 0)
      if (c < 0 && h.enterNm > 3) out.push(`${id}: enters ${h.name} at ${h.enterNm.toFixed(1)} without calling anyone`)
    }
  }
  steps.forEach((s, i) => { // {cs} on first contact with a new station would be wrong
    if (s.type === 'talk' && !/traffic$/.test(s.to)) {
      const first = !steps.slice(0, i).some(q => (q.type === 'talk' && q.to === s.to) || (q.type === 'hear' && q.station === s.to))
      if (first && s.ideal.includes('{cs}')) out.push(`${id} ${s.id}: short call sign on first contact with ${s.to}`)
    }
    if (/undefined|NaN|\bnull\b/.test(JSON.stringify(s)) || /\{(?!CS\}|cs\})| {2}|\b1 miles\b/.test(text[i] + (s.situation ?? ''))) out.push(`${id} ${s.id}: broken text ${JSON.stringify(s).slice(0, 200)}`)
    if (s.state && (!Number.isFinite(s.state.lat + s.state.lon + s.state.altFt) || s.state.hdg < 1 || s.state.hdg > 360)) out.push(`${id} ${s.id}: bad position`)
  })
  return out
}
