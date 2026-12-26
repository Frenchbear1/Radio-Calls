/**
 * Everything that has to be spoken, as JSON for render.py.
 *   npx tsx scripts/voice/lines.ts [scenario-dir]  ->  { rev, voices, cast, csVoices, jobs: [{id,voice,sid,rate,text,kind}] }
 * A station keeps the voice it was first given (read back from the manifest), and stations that meet in
 * one scenario are given different voices.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { castKey, clipId, hasCallsign, isBlocked, parts, poolFor, rateFor, REV, spokenLine, hash, VOICES, type Line } from '../../src/audio/ids.ts'
import type { Scenario } from '../../src/core/types.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const dir = process.argv[2] || path.join(root, 'content/scenarios')
const mf = path.join(root, 'public/voice/manifest.json')
const cast: Record<string, string> = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')).cast ?? {} : {}

const scenarios: Scenario[] = []
const bad: string[] = []
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  try { scenarios.push(...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) } catch { bad.push(f) }
}

// Cast: least-used voice in the pool that nobody else in this scenario has.
const used: Record<string, number> = {}
for (const v of Object.values(cast)) used[v] = (used[v] || 0) + 1
for (const s of scenarios) {
  const here = new Set<string>()
  const who = [...new Set(s.steps.flatMap(t => t.type === 'hear' && !isBlocked(t) ? [castKey(t.role, t.station)] : []))]
  for (const k of who) if (cast[k]) here.add(cast[k])
  for (const k of who) {
    if (cast[k]) continue
    const [role, station] = k.split('|') as [Line['role'], string]
    const pool = Object.keys(VOICES).filter(v => VOICES[v].pool === poolFor(role, station))
    pool.sort((a, b) => (+here.has(a) - +here.has(b)) || ((used[a] || 0) - (used[b] || 0)) || (hash(a + k) < hash(b + k) ? -1 : 1))
    cast[k] = pool[0]; here.add(pool[0]); used[pool[0]] = (used[pool[0]] || 0) + 1
  }
}

cast[castKey('pilot', 'You')] = 'you'

const jobs = new Map<string, { id: string; voice: string; sid: number; rate: number; text: string; kind: string }>()
const csVoices = new Set<string>()
for (const s of scenarios) for (const t of s.steps) {
  if (t.type === 'talk') {
    // "Play the call": the model answer, in the learner's stand-in voice.
    const text = spokenLine({ text: t.ideal, role: 'pilot', station: 'You', cs: s.aircraft }), rate = rateFor('pilot', 'You'), id = clipId('you', rate, text)
    if (!jobs.has(id)) jobs.set(id, { id, voice: 'you', sid: VOICES.you.sid, rate, text, kind: 'ideal' })
    continue
  }
  if (t.type !== 'hear') continue
  const l: Line = { text: t.text, say: t.say, role: t.role, station: t.station, cs: s.aircraft }
  if (isBlocked(l)) continue
  const voice = cast[castKey(t.role, t.station)], rate = rateFor(t.role, t.station)
  const add = (text: string, kind: string) => {
    if (!/[a-z]/i.test(text)) return
    const id = clipId(voice, rate, text)
    if (!jobs.has(id) || kind === 'line') jobs.set(id, { id, voice, sid: VOICES[voice].sid, rate, text, kind: t.role === 'atis' ? 'atis' : kind })
  }
  add(spokenLine(l), 'line')
  if (s.aircraft.customisable && hasCallsign(l)) {
    csVoices.add(voice)
    for (const p of parts(l)) if ('say' in p) add(p.say, 'part')
  }
}
process.stdout.write(JSON.stringify({ rev: REV, voices: VOICES, cast, csVoices: [...csVoices].sort(), bad, scenarios: scenarios.length, jobs: [...jobs.values()] }))
