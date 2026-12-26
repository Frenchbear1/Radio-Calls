/**
 * Everything that has to be spoken, as JSON for render.py.
 *   npx tsx scripts/voice/lines.ts [scenario-dir]  ->  { rev, voices, cast, csVoices, jobs: [{id,voice,engine,sid,rate,text,kind,rank}] }
 * A station keeps the voice it was first given (read back from the manifest), and stations that meet in
 * one scenario are given different voices.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { castKey, clipId, hasCallsign, isBlocked, parts, poolFor, rateFor, REV, spokenLine, hash, VOICES, type Line } from '../../src/audio/ids.ts'
import { assemble, normPhrase } from '../../src/audio/assemble.ts'
import { packs } from './bank.ts'
import type { Scenario } from '../../src/core/types.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const dir = process.argv[2] || path.join(root, 'content/scenarios')
const mf = path.join(root, 'public/voice/manifest.json')
const cast: Record<string, string> = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')).cast ?? {} : {}

const scenarios: (Scenario & { rank: number })[] = []
const bad: string[] = []
const ORDER = ['ppl', 'ifr', 'com', 'emergency', 'abnormal', 'atp']
const rankOf = (f: string) => { const i = ORDER.findIndex(o => f.startsWith(o)); return i < 0 ? ORDER.length : i }
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort((a, b) => rankOf(a) - rankOf(b) || (a < b ? -1 : 1))) {
  try { for (const s of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) scenarios.push({ ...s, rank: rankOf(f) }) } catch { bad.push(f) }
}
// Lessons: what they hear and the call they're shown. Then the warm-up calls, read from the page that plays them.
type Lesson = { id: string; aircraft: Scenario['aircraft']; say?: { hear?: object[]; ideal: string }[] }
const you = { type: 'hear', role: 'pilot', station: 'You' }
const lesson = (id: string, aircraft: Scenario['aircraft'], steps: object[]) => scenarios.push({ id, aircraft, rank: 0, steps } as unknown as Scenario & { rank: number })
if (!process.argv[2]) {
  for (const l of JSON.parse(fs.readFileSync(path.join(root, 'content/lessons/lessons.json'), 'utf8')) as Lesson[])
    lesson(l.id, l.aircraft, (l.say ?? []).flatMap(s => [...(s.hear ?? []).map(h => ({ ...h, type: 'hear' })), { ...you, text: s.ideal }]))
  const plane = { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT', type: 'Cessna 172S', icon: 'single', customisable: true } as const
  const src = fs.readFileSync(path.join(root, 'src/ui/learn/First.tsx'), 'utf8')
  const warm = [...src.slice(src.indexOf('const LINES'), src.indexOf('\n]')).matchAll(/say: '([^']+)'/g)].map(m => m[1])
  if (!warm.length) bad.push('First.tsx')
  lesson('warmup', plane, warm.map(text => ({ ...you, text })))
}

// Cast: least-used voice in the pool that nobody else in this scenario has.
const used: Record<string, number> = {}
for (const v of Object.values(cast)) used[v] = (used[v] || 0) + 1
for (const s of scenarios) {
  const here = new Set<string>()
  const who = [...new Set(s.steps.flatMap(t => t.type === 'hear' && !isBlocked(t) ? [castKey(t.role, t.station)] : []))]
  for (const k of who) if (cast[k]) here.add(VOICES[cast[k]].kin)
  for (const k of who) {
    if (cast[k]) continue
    const [role, station] = k.split('|') as [Line['role'], string]
    const pool = Object.keys(VOICES).filter(v => VOICES[v].pool === poolFor(role, station))
    const met = (v: string) => +here.has(VOICES[v].kin)
    pool.sort((a, b) => met(a) - met(b) || (used[a] || 0) - (used[b] || 0) || (hash(a + k) < hash(b + k) ? -1 : 1))
    cast[k] = pool[0]; here.add(VOICES[pool[0]].kin); used[pool[0]] = (used[pool[0]] || 0) + 1
  }
}
cast[castKey('pilot', 'You')] = 'you'

// "Hear the call" is built from the word bank. Only calls with words the bank lacks need recording whole.
const bank = new Map<string, { mid: boolean; end: boolean }>()
{ const p = packs(); for (const [w, t] of [...p.cs, ...p.core, ...p.names]) { const k = normPhrase(w), e = bank.get(k) ?? { mid: false, end: false }; e[t] = true; bank.set(k, e) } }

interface Job { id: string; voice: string; engine: string; sid: number | string; rate: number; text: string; kind: 'line' | 'atis' | 'part' | 'ideal'; rank: number }
const jobs = new Map<string, Job>()
const csVoices = new Set<string>()
const add = (voice: string, rate: number, text: string, kind: Job['kind'], rank: number) => {
  if (!/[a-z]/i.test(text)) return
  const id = clipId(voice, rate, text), was = jobs.get(id)
  if (!was || rank < was.rank) jobs.set(id, { id, voice, engine: VOICES[voice].engine, sid: VOICES[voice].sid, rate, text, kind, rank })
}
for (const s of scenarios) for (const t of s.steps) {
  if (t.type === 'talk') {
    const text = spokenLine({ text: t.ideal, role: 'pilot', station: 'You', cs: s.aircraft })
    if (!assemble(text, w => bank.get(w)).ok) add('you', rateFor('pilot', 'You', 'you'), text, 'ideal', s.rank)
    continue
  }
  if (t.type !== 'hear') continue
  const l: Line = { text: t.text, say: t.say, role: t.role, station: t.station, cs: s.aircraft }
  if (isBlocked(l)) continue
  const voice = cast[castKey(t.role, t.station)], rate = rateFor(t.role, t.station, voice)
  add(voice, rate, spokenLine(l), t.role === 'atis' ? 'atis' : 'line', s.rank)
  if (s.aircraft.customisable && hasCallsign(l)) {
    csVoices.add(voice)
    for (const p of parts(l)) if ('say' in p) add(voice, rate, p.say, 'part', s.rank)
  }
}
process.stdout.write(JSON.stringify({ rev: REV, voices: VOICES, cast, csVoices: [...csVoices].sort(), bad, scenarios: scenarios.length, jobs: [...jobs.values()] }))
