/**
 * What the automated weather voice needs: one word list, and a clip per field name.
 *   npx tsx scripts/voice/auto.ts  ->  { words: [], extra: [], names: [{ id, text }] }     (rendered by auto.py)
 * extra = weather words the two ATIS readers didn't have.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DIGIT_NAMES } from '../../src/core/lexicon.ts'
import { toSpoken } from '../../src/core/speech.ts'
import { hash } from '../../src/audio/ids.ts'
import { splitReport } from '../../src/audio/auto.ts'
import { airportName } from '../../src/plan/text.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const parts = ['one sixteenth', 'one eighth', 'one quarter', 'one half', 'three quarters']
const fall = ['rain', 'snow', 'drizzle', 'ice pellets'].flatMap(w => [w, `light ${w}`, `heavy ${w}`, `${w} showers`, `light ${w} showers`, `heavy ${w} showers`])
  .concat(['mist', 'haze', 'fog', 'smoke', 'hail', 'unknown precipitation', 'thunderstorm', 'thunderstorm in the vicinity', 'showers in the vicinity', 'freezing fog', 'freezing rain', 'light freezing rain',
    'heavy freezing rain', 'freezing drizzle', 'light freezing drizzle', 'heavy freezing drizzle', 'blowing snow', 'light blowing snow', 'heavy blowing snow'])
const words = [...DIGIT_NAMES, 'nine', 'automated weather observation', 'zulu', 'wind', 'wind calm', 'wind variable at', 'at', 'gust', 'visibility', 'and', ...parts, ...fall, 'sky condition', 'clear below',
  'few clouds at', 'scattered clouds at', 'broken', 'overcast', 'ceiling', 'thousand', 'hundred', 'temperature', 'dewpoint', 'dew point', 'minus', 'celsius', 'altimeter']
/** Ramps, for the pilot's first call to ground */
const places = ['at the', 'general aviation ramp', 'general aviation parking', 'main ramp', 'terminal ramp', 'FBO ramp', 'air cargo ramp', 'cargo ramp', 'large aircraft parking ramp', 'ramp by taxiway', 'taxi to the ramp via', 'to the ramp',
  ...['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'].flatMap(d => [`${d} ramp`, d]), 'ready to taxi', 'cross runway', 'hold short of runway', 'taxi via', 'back taxi', 'clear of runway']
const extra = [...parts, ...parts.map(p => `and ${p}`), ...fall, ...places]

const names = new Map<string, string>()
const add = (n: string) => { if (n) names.set(hash(n), toSpoken(n.replace(/[()]/g, ' ')).replace(/\s+/g, ' ').trim()) }
const f = JSON.parse(fs.readFileSync(path.join(root, 'public/data/freqs.json'), 'utf8')).airports as Record<string, unknown[]>
for (const r of Object.values(f)) {
  if (!(r[14] as string[][]).some(x => x[0] === 'AWOS' || x[0] === 'ASOS')) continue
  const n = airportName(String(r[1]))
  add(/\b(airport|field|airpark|base|airfield|jetport)\b/i.test(n) ? n : `${n.split('/')[0].trim()} Airport`)   // same rule as fieldName in src/plan/scenario.ts
}
for (const p of fs.readdirSync(path.join(root, 'content/scenarios')).filter(x => x.endsWith('.json')))
  for (const s of JSON.parse(fs.readFileSync(path.join(root, 'content/scenarios', p), 'utf8'))) for (const x of s.steps) if (x.role === 'atis' && /AWOS|ASOS/.test(x.station)) add(splitReport(x.text).name)
process.stdout.write(JSON.stringify({ words: [...new Set(words)], extra: [...new Set(extra)], names: [...names].map(([id, text]) => ({ id, text })) }))
