/** Builds src/content/scenario-index.json: the small list the library, home and progress screens search. Run after changing content/scenarios. */
import { readdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Scenario } from '../src/core/types.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'content/scenarios')
const out = join(root, 'src/content/scenario-index.json')
const LEVELS = ['private', 'instrument', 'commercial', 'atp']
const items: object[] = []
const seen = new Map<string, string>()
let bad = 0
const complain = (m: string) => { console.error(m); bad++ }

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const pack = file.slice(0, -5)
  let list: Scenario[]
  try { list = JSON.parse(readFileSync(join(dir, file), 'utf8')); if (!Array.isArray(list)) throw new Error('not an array') }
  catch (e) { complain(`skipped ${file}: ${(e as Error).message}`); continue }
  for (const s of list) {
    if (seen.has(s.id)) { complain(`duplicate id ${s.id} in ${file} and ${seen.get(s.id)}`); continue }
    const at = s.steps?.find((x) => x.state)?.state ?? s.route?.[0]
    if (!at) complain(`${s.id}: no position, so it has no place on the chart`)
    seen.set(s.id, file)
    const talks = s.steps.filter((x) => x.type === 'talk')
    items.push({
      id: s.id, pack, title: s.title, level: s.level, category: s.category, difficulty: s.difficulty, minutes: s.minutes,
      summary: s.summary, skills: s.skills, airport: s.place.airport, place: s.place.name,
      at: at ? [+at.lat.toFixed(4), +at.lon.toFixed(4)] : null,
      kinds: [...new Set(talks.flatMap((x) => x.elements.map((e) => e.kind)))],
      calls: talks.length,
      say: talks.map((x) => x.ideal.replace(/\{cs\}[,.]?\s*/gi, '')).join(' ').toLowerCase(),
    })
  }
}
items.sort((a: any, b: any) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.difficulty - b.difficulty || a.id.localeCompare(b.id))
writeFileSync(out + '.tmp', JSON.stringify(items))
renameSync(out + '.tmp', out)
console.log(`${items.length} scenarios indexed${bad ? `, ${bad} problems` : ''}`)
if (process.argv.includes('--strict') && bad) process.exit(1)
