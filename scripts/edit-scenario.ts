/** Safe concurrent edit: re-reads the pack under a lock, applies one change to one scenario, writes atomically.
 *  npx tsx scripts/edit-scenario.ts <pack.json> <scenario-id> <patch.js>
 *  patch.js: `export default (s) => { s.steps[2].text = '...'; }` (mutate, or return a replacement) */
import { readFileSync, writeFileSync, renameSync, mkdirSync, rmdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const [file, id, patch] = process.argv.slice(2)
const fn = (await import(pathToFileURL(resolve(patch)).href)).default
const lock = file + '.lock'
for (let i = 0; ; i++) { try { mkdirSync(lock); break } catch { if (i > 300) throw new Error('locked: ' + lock); await new Promise(r => setTimeout(r, 100)) } }
try {
  const all = JSON.parse(readFileSync(file, 'utf8'))
  const k = all.findIndex((s: { id: string }) => s.id === id)
  if (k < 0) throw new Error('no scenario ' + id)
  all[k] = fn(all[k]) ?? all[k]
  writeFileSync(file + '.tmp', JSON.stringify(all, null, 2) + '\n'); renameSync(file + '.tmp', file)
  console.log('updated', id)
} finally { rmdirSync(lock) }
