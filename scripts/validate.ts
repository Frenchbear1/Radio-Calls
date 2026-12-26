/**
 * Checks scenario files. npx tsx scripts/validate.ts [files...]   (no files = every pack)
 * Errors fail the run; warnings are for a human to judge.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { customCallsign, fillCallsign, grade, toSpoken } from '../src/core/index.ts'
import { trafficProblems } from './traffic/check.ts'
import type { GradeResult, TalkStep } from '../src/core/types.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'content/scenarios')
const packs = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).map(f => join(dir, f)) : []
const args = process.argv.slice(2).filter(a => !a.startsWith('-')).map(a => resolve(a))
const files = args.length ? args : packs

type J = Record<string, any>
let errors = 0, warnings = 0, scenarios = 0, talks = 0
let where = ''
const err = (at: string, m: string) => { errors++; console.log(`ERROR ${where}${at ? ' ' + at : ''}: ${m}`) }
const warn = (at: string, m: string) => { warnings++; console.log(`warn  ${where}${at ? ' ' + at : ''}: ${m}`) }

const LEVELS = ['private', 'instrument', 'commercial', 'atp']
const CATS = 'radio-basics preflight-weather ground departure pattern nontowered enroute airspace arrival approach holding clearance special-ops airline oceanic abnormal emergency lost-comm'.split(' ')
const ROLES = 'atis clearance ground tower departure approach center fss unicom traffic ramp company oceanic guard crew pilot'.split(' ')
const PHASES = 'ramp taxi runway climb cruise descent pattern approach hold final'.split(' ')
const KINDS: Record<string, 'string' | 'number' | null> = { callsign: null, facility: 'string', runway: 'string', altitude: 'number', heading: 'number', speed: 'number', frequency: 'string', squawk: 'string', altimeter: 'string', atis: 'string', taxiway: 'string', time: 'string', number: 'number', phrase: null }
const KEYS = {
  scenario: 'id title level category difficulty minutes summary skills aircraft place route asOf brief steps traffic debrief refs',
  hear: 'type id state situation freq role station text say trap',
  talk: 'type id state situation freq to ideal alternates elements forbidden allowShortCallsign hint tip refs',
  decide: 'type id state situation freq question options refs',
}
const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const keys = (o: J, k: keyof typeof KEYS, at: string) => { const ok = KEYS[k].split(' '); for (const x of Object.keys(o)) if (!ok.includes(x)) err(at, `unknown field "${x}"`) }

const csv = (name: string) => { const p = resolve(root, '../ext/ourairports', name); return existsSync(p) ? readFileSync(p, 'utf8').split('\n').slice(1) : null }
const cell = (l: string) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map(m => m[2] ?? m[1])
const airports = new Map<string, { lat: number; lon: number; ident: string }>()
for (const l of csv('airports.csv') ?? []) { const c = cell(l); if (c[1]) { const a = { lat: +c[4], lon: +c[5], ident: c[1] }; airports.set(c[1], a); if (c[15] && !airports.has(c[15])) airports.set(c[15], a) } }
const runways = new Map<string, Set<string>>()
for (const l of csv('runways.csv') ?? []) { const c = cell(l); if (!c[2]) continue; const s = runways.get(c[2]) ?? new Set(); for (const r of [c[8], c[14]]) if (r) s.add(r.replace(/^0/, '')); runways.set(c[2], s) }

const sources = new Set<string>()
const sp = join(root, 'content/reference/sources.json')
if (existsSync(sp)) try { const j = JSON.parse(readFileSync(sp, 'utf8')); for (const s of Array.isArray(j) ? j : Array.isArray(j.sources) ? j.sources : Object.entries(j.sources ?? j).map(([id, v]) => ({ id, ...(v as J) }))) for (const k of [s.id, s.key, s.src]) if (k) sources.add(k) } catch { /* someone is mid-write */ }

const nm = (a: J, b: J) => 60 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180))

function refs(list: unknown, at: string, required: boolean) {
  if (!Array.isArray(list) || !list.length) { if (required) err(at, 'needs at least one ref'); return }
  list.forEach((r, i) => ref(r, `${at} refs[${i}]`))
}
function ref(r: J, at: string) {
  if (!r || !str(r.src) || !str(r.para)) return err(at, 'ref needs src and para')
  if (!/^https?:\/\/[^\s]+\.[^\s]+/.test(r.url ?? '')) err(at, `ref url is not a web address: ${r.url}`)
  if (sources.size && !sources.has(r.src)) warn(at, `src "${r.src}" is not in content/reference/sources.json`)
}
function prose(o: unknown, at: string) {
  if (typeof o === 'string') {
    if (/^https?:/.test(o)) return
    if (o.includes('\u2014')) warn(at, `em dash: "${clip(o)}"`)
    if (/!(?!=)/.test(o)) warn(at, `exclamation mark: "${clip(o)}"`)
  } else if (Array.isArray(o)) o.forEach((v, i) => prose(v, `${at}[${i}]`))
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) prose(v, at ? `${at}.${k}` : k)
}
const clip = (s: string) => s.length > 70 ? s.slice(0, 67) + '...' : s
const explain = (g: GradeResult) => [...g.elements.filter(e => e.status !== 'hit').map(e => `${e.status} "${e.element.label}" (${e.element.kind}${'value' in e.element ? ' ' + e.element.value : e.element.kind === 'phrase' ? ': ' + e.element.any.join(' | ') : ''})${e.heard ? ` heard "${e.heard}"` : ''}`), ...g.forbidden.map(f => `says forbidden "${f.any[0]}"`)].join('; ')

function element(e: J, at: string) {
  if (!(e.kind in KINDS)) return err(at, `unknown kind "${e.kind}"`)
  if (!str(e.label)) err(at, 'needs a label')
  if (!['critical', 'standard', 'nice'].includes(e.weight)) err(at, `weight must be critical, standard or nice, not "${e.weight}"`)
  const t = KINDS[e.kind]
  if (t && typeof e.value !== t) return err(at, `${e.kind} value must be a ${t}, got ${JSON.stringify(e.value)}`)
  const v = String(e.value)
  const bad = (re: RegExp, eg: string) => { if (!re.test(v)) err(at, `${e.kind} "${v}" should look like ${eg}`) }
  if (e.kind === 'runway') bad(/^([1-9]|[12]\d|3[0-6])[LRC]?$/, '23 or 5L (no leading zero)')
  if (e.kind === 'frequency') bad(/^\d{3}\.\d{1,3}$|^\d{4,5}$/, '124.75')
  if (e.kind === 'squawk') bad(/^[0-7]{4}$/, '4271 (digits 0-7)')
  if (e.kind === 'altimeter') bad(/^(2[89]|3[01])\.\d\d$/, '30.02')
  if (e.kind === 'atis') bad(/^[A-Z]$/, 'B')
  if (e.kind === 'taxiway') bad(/^[A-Z]{1,2}\d{0,2}$/, 'A or B3')
  if (e.kind === 'time') bad(/^\d{4}$/, '1530')
  if (e.kind === 'heading' && !(e.value >= 1 && e.value <= 360)) err(at, `heading ${v} is outside 1-360`)
  if (e.kind === 'altitude' && (e.value < 100 || e.value > 60000)) err(at, `altitude ${v} should be in feet`)
  if (e.kind === 'phrase') {
    if (!Array.isArray(e.any) || !e.any.length || !e.any.every(str)) return err(at, 'phrase needs any: [wordings]')
    for (const p of e.any) { if (p !== p.toLowerCase()) err(at, `phrase must be lowercase: "${p}"`); if (/\d/.test(p)) warn(at, `phrase has digits, use a number element: "${p}"`) }
    if (e.any.length < 3) warn(at, `only ${e.any.length} wording${e.any.length > 1 ? 's' : ''} for "${e.label}"; aim for 3 or more`)
  }
  if (e.weight === 'critical' && !e.why) warn(at, `critical element "${e.label}" has no why`)
  if (e.ref) ref(e.ref, at)
}

function talk(s: TalkStep & J, sc: J, at: string) {
  talks++
  for (const k of ['to', 'situation', 'ideal', 'hint'] as const) if (!str(s[k])) err(at, `needs ${k}`)
  refs(s.refs, at, true)
  if (!Array.isArray(s.elements) || !s.elements.length) return err(at, 'needs elements')
  const before = errors
  s.elements.forEach((e, i) => element(e as J, `${at} elements[${i}]`))
  for (const [i, f] of (s.forbidden ?? []).entries()) if (!Array.isArray(f.any) || !f.any.length || !str(f.why)) err(`${at} forbidden[${i}]`, 'needs any and why')
  if (s.elements.length < 2 || s.elements.length > 8) warn(at, `${s.elements.length} elements; the guide says 2 to 8`)
  if (!s.elements.some(e => e.weight === 'critical')) warn(at, 'no critical element')
  if (!str(s.ideal) || errors > before || !str(sc.aircraft?.callsign)) return
  if (!s.elements.some(e => e.kind === 'callsign') && /\{cs\}/i.test(s.ideal)) warn(at, 'ideal uses the callsign but no callsign element grades it')
  const planes = [sc.aircraft]
  if (sc.aircraft.customisable) { const c = customCallsign('N52136', sc.aircraft.callsign.replace(/\s*\S+$/, '')); if (c) planes.push({ ...sc.aircraft, ...c }) }
  const check = (label: string, text: string, min: number) => {
    for (const aircraft of planes) for (const [form, t] of [['as written', fillCallsign(text, aircraft)], ['as spoken', toSpoken(text, aircraft)]] as const) {
      const g = grade(t, s, { aircraft })
      if (g.score < min) { err(at, `${label} grades ${g.score} (needs ${min}) ${form}: ${explain(g)}\n        "${t}"`); return }
      if (!g.pass) { err(at, `${label} does not pass ${form}: ${explain(g)}\n        "${t}"`); return }
    }
  }
  check('ideal', s.ideal, 100)
  ;(s.alternates ?? []).forEach((a, i) => check(`alternates[${i}]`, a, 90))
  for (const [k, t] of [['ideal', s.ideal], ...(s.alternates ?? []).map((a, i) => [`alternates[${i}]`, a])] as [string, string][]) {
    if (/\bplease\b/i.test(t)) warn(at, `${k} says "please"`)
    literal(t, sc, `${at} ${k}`)
  }
}
function literal(t: string, sc: J, at: string) {
  if (/position and hold/i.test(t)) err(at, 'says "position and hold"; use "line up and wait"')
  const cs = sc.aircraft?.callsign
  if (!str(cs)) return
  const out = t.replace(/\{cs\}/gi, '')
  if (out.includes(cs) || (sc.aircraft.short && out.includes(sc.aircraft.short))) (sc.aircraft.customisable ? err : warn)(at, 'writes our callsign out; use {CS} or {cs}')
  const odd = /\{(?!CS\}|cs\})[^}]*\}/.exec(t)
  if (odd) err(at, `unknown placeholder ${odd[0]}`)
}

const ids = new Map<string, string>()
for (const f of packs) if (!files.includes(f)) try { for (const s of JSON.parse(readFileSync(f, 'utf8'))) if (s?.id) ids.set(s.id, basename(f)) } catch { /* another writer's draft */ }

for (const file of files) {
  where = basename(file)
  let list: unknown
  try { list = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { err('', `cannot read: ${(e as Error).message}`); continue }
  if (!Array.isArray(list)) { err('', 'file must be an array of scenarios'); continue }
  list.forEach((sc: J, n) => {
    scenarios++
    where = `${basename(file)} > ${sc?.id ?? `#${n}`}`
    if (!sc || typeof sc !== 'object') return err('', 'not an object')
    try { scenario(sc, basename(file)) } catch (e) { err('', `malformed: ${(e as Error).message}`) }
  })
}

function scenario(sc: J, file: string) {
  keys(sc, 'scenario', '')
  if (!str(sc.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sc.id)) err('', `id must be kebab-case: ${sc.id}`)
  if (ids.has(sc.id)) err('', `id already used in ${ids.get(sc.id)}`)
  ids.set(sc.id, file)
  for (const k of ['title', 'summary', 'brief', 'asOf']) if (!str(sc[k])) err('', `needs ${k}`)
  if (!LEVELS.includes(sc.level)) err('', `level "${sc.level}" is not one of ${LEVELS.join(', ')}`)
  if (!CATS.includes(sc.category)) err('', `category "${sc.category}" is not one of ${CATS.join(', ')}`)
  if (![1, 2, 3].includes(sc.difficulty)) err('', 'difficulty must be 1, 2 or 3')
  if (!(sc.minutes > 0)) err('', 'minutes must be a positive number')
  if ((sc.summary ?? '').length > 160) err('', `summary is ${sc.summary.length} characters; limit 160`)
  if (str(sc.asOf) && !/^\d{4}-\d{2}$/.test(sc.asOf)) err('', 'asOf must look like 2026-12')
  if (!Array.isArray(sc.skills) || !sc.skills.length) err('', 'needs skills')
  const a = sc.aircraft ?? {}
  if (!str(a.callsign) || !str(a.type)) err('aircraft', 'needs callsign and type')
  if (!['single', 'twin', 'jet', 'heavy', 'heli', 'glider'].includes(a.icon)) err('aircraft', `icon "${a.icon}" is not allowed`)
  if (typeof a.customisable !== 'boolean') err('aircraft', 'customisable must be true or false')
  const p = sc.place ?? {}
  if (!str(p.airport) || !str(p.name)) err('place', 'needs airport and name')
  if (!['sectional', 'tac', 'ifr-low', 'ifr-high', 'none'].includes(p.chart)) err('place', `chart "${p.chart}" is not allowed`)
  if (!(p.zoom >= 3 && p.zoom <= 16)) err('place', 'zoom should be 7 to 14')
  const ap = airports.get(p.airport)
  if (airports.size && str(p.airport) && !ap) warn('place', `airport ${p.airport} is not in the airport list`)
  refs(sc.refs, '', true)
  if (!Array.isArray(sc.debrief) || !sc.debrief.length) err('', 'needs debrief points')
  else { if (sc.debrief.length < 2 || sc.debrief.length > 5) warn('debrief', `${sc.debrief.length} points; the guide says 2 to 5`); sc.debrief.forEach((d: J, i: number) => { if (!str(d.point)) err(`debrief[${i}]`, 'needs a point'); if (d.ref) ref(d.ref, `debrief[${i}]`) }) }
  prose(sc, '')
  if (Array.isArray(sc.steps)) for (const p of trafficProblems(sc as Parameters<typeof trafficProblems>[0])) (p.error ? err : warn)(p.at, p.message)
  if (!Array.isArray(sc.steps) || !sc.steps.length) return err('', 'needs steps')
  if (sc.steps.length < 3 || sc.steps.length > 12) warn('', `${sc.steps.length} steps; the guide says 3 to 12`)
  if (!sc.steps.some((s: J) => s.type === 'talk')) err('', 'needs at least one talk step')
  const seen = new Set<string>()
  let last: J | null = null, lastId = ''
  for (const s of sc.steps as J[]) {
    const at = `> ${s.id ?? '?'}`
    if (!str(s.id)) err(at, 'step needs an id'); else if (seen.has(s.id)) err(at, 'step id repeated'); else seen.add(s.id)
    if (!(s.type in KEYS) || s.type === 'scenario') { err(at, `type "${s.type}" must be hear, talk or decide`); continue }
    keys(s, s.type as 'hear', at)
    if (s.state) {
      const st = s.state
      if (!(Math.abs(st.lat) <= 90 && Math.abs(st.lon) <= 180) || typeof st.altFt !== 'number') err(at, 'state needs lat, lon and altFt')
      if (!(st.hdg >= 0 && st.hdg <= 360)) err(at, `state hdg ${st.hdg} is outside 1-360`)
      if (!PHASES.includes(st.phase)) err(at, `state phase "${st.phase}" is not allowed`)
      const far = sc.category === 'oceanic' || sc.category === 'airline' || a.icon === 'jet' || a.icon === 'heavy' ? 400 : 40
      if (last) {
        const d = nm(last, st), ground = (x: J) => ['ramp', 'taxi', 'runway'].includes(x.phase)
        if (d > far) warn(at, `aircraft jumps ${Math.round(d)} NM since ${lastId}`)
        else if (ground(last) && ground(st) && d > 4) warn(at, `aircraft taxis ${d.toFixed(1)} NM since ${lastId}`)
        if (Math.abs(st.altFt - last.altFt) > (far > 40 ? 25000 : 8000)) warn(at, `altitude jumps ${Math.abs(st.altFt - last.altFt)} ft since ${lastId}`)
      } else if (ap && nm(ap, st) > (far > 40 ? 2500 : 120)) warn(at, `first position is ${Math.round(nm(ap, st))} NM from ${p.airport}`)
      if (ap && ['taxi', 'runway', 'ramp'].includes(st.phase) && nm(ap, st) > 5 && nm(ap, st) < 25) warn(at, `on the ground but ${nm(ap, st).toFixed(1)} NM from ${p.airport}`)
      last = st; lastId = s.id
    } else if (!last && s === sc.steps[0]) warn(at, 'first step has no state, so the map has nowhere to start')
    if (s.type === 'hear') {
      if (!ROLES.includes(s.role)) err(at, `role "${s.role}" is not allowed`)
      if (!str(s.station) || !str(s.text)) { err(at, 'needs station and text'); continue }
      literal(s.text, sc, at)
      if (/\bplease\b/i.test(s.text) && s.role !== 'crew' && s.role !== 'company') warn(at, 'line says "please"')
      if (/[0-9]/.test(toSpoken(s.say ?? s.text, a))) warn(at, `digits left in speech: "${clip(toSpoken(s.say ?? s.text, a))}"`)
      if (!['traffic', 'atis', 'crew', 'company', 'unicom', 'guard', 'pilot'].includes(s.role) && !/\{cs\}/i.test(s.text) && !s.trap && !/\d/.test(s.text)) warn(at, 'controller line names no aircraft')
    } else if (s.type === 'talk') talk(s as unknown as TalkStep & J, sc, at)
    else {
      if (!str(s.situation) || !str(s.question)) err(at, 'needs situation and question')
      refs(s.refs, at, true)
      const o = s.options
      if (!Array.isArray(o) || o.length < 2 || o.length > 4) { err(at, 'needs 2 to 4 options'); continue }
      const right = o.filter((x: J) => x.correct === true).length
      if (right !== 1) err(at, `${right} options are marked correct; needs exactly one`)
      o.forEach((x: J, i: number) => { if (!str(x.text) || !str(x.why)) err(`${at} options[${i}]`, 'needs text and why') })
    }
    const rw = ap && runways.get(ap.ident)
    if (rw?.size && s.type === 'talk') for (const e of (s.elements ?? []) as J[]) if (e.kind === 'runway' && !rw.has(String(e.value))) warn(at, `runway ${e.value} is not at ${p.airport} (has ${[...rw].join(', ')})`)
  }
}
console.log(`${files.length} file${files.length === 1 ? '' : 's'}, ${scenarios} scenarios, ${talks} calls: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`)
process.exit(errors ? 1 : 0)
