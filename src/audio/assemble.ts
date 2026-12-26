/** Joins word-bank phrases into a line. Pure, so it can be tested and ported. */

export type Tone = 'mid' | 'end'
export interface Piece { phrase: string; tone: Tone; /** silence after, ms */ gap: number }
export type Has = (phrase: string) => { mid: boolean; end: boolean } | undefined
export type Assembly = { ok: true; pieces: Piece[] } | { ok: false; missing: string[] }

export const normPhrase = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, ' ')
  .replace(/\balfa\b/g, 'alpha').replace(/\bjuliett\b/g, 'juliet').replace(/\s+/g, ' ').trim()

/** Longest phrase in the bank, in words. Bounds the search. */
export const MAX_WORDS = 12
const GAP = { none: 14, comma: 95, stop: 210 }

interface Word { w: string; after: 'none' | 'comma' | 'stop' }
export function words(spoken: string): Word[] {
  const out: Word[] = []
  for (const raw of spoken.split(/\s+/)) {
    const bits = normPhrase(raw).split(' ').filter(Boolean)
    const after = /[.!?]["')]*$/.test(raw) ? 'stop' : /[,;:]["')]*$/.test(raw) ? 'comma' : 'none'
    if (!bits.length) { if (out.length && after !== 'none' && out[out.length - 1].after === 'none') out[out.length - 1].after = after; continue }
    bits.forEach((w, i) => out.push({ w, after: i === bits.length - 1 ? after : 'none' }))
  }
  return out
}

/**
 * Fewest pieces wins, because every join is a chance to sound stitched. A phrase may run over a comma
 * (it was recorded that way) but never over a full stop. last = tone for the end of the text.
 */
export function assemble(spoken: string, has: Has, last: Tone = 'end'): Assembly {
  const ws = words(spoken), n = ws.length
  if (!n) return { ok: false, missing: [] }
  const best: { cost: number; from: number; piece: Piece }[] = Array(n + 1)
  const cost = (i: number) => (i === 0 ? 0 : best[i]?.cost ?? Infinity)
  const covered = Array<boolean>(n).fill(false)
  for (let i = 0; i < n; i++) {
    let phrase = '', commas = 0
    for (let j = i; j < n && j < i + MAX_WORDS; j++) {
      phrase += (phrase ? ' ' : '') + ws[j].w
      const found = has(phrase)
      if (found && (found.mid || found.end)) {
        for (let k = i; k <= j; k++) covered[k] = true
        const atEnd = j === n - 1, want: Tone = atEnd ? last : ws[j].after === 'stop' ? 'end' : 'mid'
        const tone: Tone = found[want] ? want : want === 'mid' ? 'end' : 'mid'
        const c = cost(i) + 1 + (tone === want ? 0 : 0.4) + commas * 0.1
        if (c < (best[j + 1]?.cost ?? Infinity)) best[j + 1] = { cost: c, from: i, piece: { phrase, tone, gap: atEnd ? 0 : GAP[ws[j].after] } }
      }
      if (ws[j].after === 'stop') break
      if (ws[j].after === 'comma') commas++
    }
  }
  if (cost(n) === Infinity) return { ok: false, missing: [...new Set(ws.filter((_, i) => !covered[i]).map(x => x.w))] }
  const pieces: Piece[] = []
  for (let i = n; i > 0; i = best[i].from) pieces.unshift(best[i].piece)
  return { ok: true, pieces }
}
