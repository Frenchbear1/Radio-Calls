/** npx tsx scripts/traffic/audit.ts [pack.json or id prefix...] [--list]   Fails when any traffic contradicts the radio. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Scenario } from '../../src/core/types.ts'
import { ambientTraffic } from '../../src/traffic/ambient.ts'
import { flyThrough, OFF_CHART, trafficProblems } from './check.ts'
import { airports, build, root } from './lib.ts'
import { PLANS } from './plans.ts'

const args = process.argv.slice(2), list = args.includes('--list'), planned = args.includes('--plans'), only = args.filter(a => !a.startsWith('-')).map(a => a.replace(/.*\//, ''))
const MENTIONS = /\btraffic, |\bfollow(ing)? (the|a) |number (two|three)\b|o'clock|holding in position|traffic (is|ahead|landing|departing)/i
const dir = join(root, 'content/scenarios')
let errors = 0, warnings = 0, story = 0, background = 0, craft = 0, count = 0
const unplaced: string[] = []
for (const f of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  for (const s of JSON.parse(readFileSync(join(dir, f), 'utf8')) as Scenario[]) {
    if (only.length && !only.some(o => f === o || s.id.startsWith(o))) continue
    count++
    if (planned && PLANS[s.id]) s.traffic = build(s, PLANS[s.id])
    const extra = ambientTraffic(s, airports), all = [...(s.traffic ?? []), ...extra]
    if (s.traffic?.length) { story++; craft += s.traffic.length }
    if (extra.length) { background++; if (list) console.log(`      ${s.id}: background ${extra.map(a => `${a.callsign} (${a.then}${a.runway ? ' ' + a.runway : ''})`).join(', ')}`) }
    for (const p of [...trafficProblems(s), ...(all.length ? [...flyThrough(s, all), ...flyThrough(s, all, 0, true)] : [])]) {
      if (p.error) errors++; else warnings++
      console.log(`${p.error ? 'ERROR' : 'warn '} ${f} > ${s.id} ${p.at}: ${p.message}`)
    }
    if (!s.traffic?.length && !(s.id in OFF_CHART) && s.steps.some(x => (x.type === 'hear' && x.role === 'traffic') || MENTIONS.test(x.type === 'hear' ? x.text : x.situation ?? ''))) unplaced.push(s.id)
  }
}
if (unplaced.length) console.log(`\nMention other aircraft or use the words, with nobody placed (read these by eye):\n  ${unplaced.join('\n  ')}`)
console.log(`\n${count} scenarios: ${story} with named traffic (${craft} aircraft), ${background} with background traffic. ${errors} errors, ${warnings} warnings`)
process.exit(errors ? 1 : 0)
