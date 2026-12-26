/** Writes `traffic` into the scenario packs from plans.ts, and nothing else, under the same lock as edit-scenario.ts.
 *  npx tsx scripts/traffic/place.ts [--dry] [scenario-id or pack prefix...] */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Scenario } from '../../src/core/types.ts'
import { build, root } from './lib.ts'
import { PLANS } from './plans.ts'

const dry = process.argv.includes('--dry'), only = process.argv.slice(2).filter(a => !a.startsWith('-'))
const dir = join(root, 'content/scenarios'), left = new Set(Object.keys(PLANS).filter(id => !only.length || only.some(o => id.startsWith(o))))
let changed = 0
for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const file = join(dir, f), lock = file + '.lock'
  if (!(JSON.parse(readFileSync(file, 'utf8')) as Scenario[]).some(s => left.has(s.id))) continue
  if (!dry) for (let i = 0; ; i++) { try { mkdirSync(lock); break } catch { if (i > 300) throw new Error('locked: ' + lock); await new Promise(r => setTimeout(r, 100)) } }
  try {
    const all = JSON.parse(readFileSync(file, 'utf8')) as Scenario[]
    let n = 0
    for (const s of all) {
      if (!left.delete(s.id)) continue
      const traffic = build(s, PLANS[s.id])
      if (JSON.stringify(traffic) !== JSON.stringify(s.traffic)) { s.traffic = traffic; n++ }
    }
    if (n && !dry) { writeFileSync(file + '.tmp', JSON.stringify(all, null, 2) + '\n'); renameSync(file + '.tmp', file) }
    changed += n
    if (n) console.log(`${f}: ${n} scenarios`)
  } finally { if (!dry) rmdirSync(lock) }
}
console.log(`${changed} ${dry ? 'would change' : 'changed'}`)
if (left.size) console.log('no such scenario:', [...left].join(', '))
