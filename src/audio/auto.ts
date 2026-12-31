/**
 * AWOS and ASOS: a computer picks recorded words off a list, so it's flat, evenly spaced and never in a hurry.
 * ATIS is read by a person and goes through the ordinary voices.
 */
import type { Line } from './ids.ts'
import type { Piece } from './assemble.ts'

export const AUTO_VOICE = 'auto'
export const isAutomated = (l: Pick<Line, 'role' | 'station'>) => l.role === 'atis' && /\b(?:AWOS|ASOS)\b/.test(l.station)

/** The field name is a clip of its own. The rest comes from one short word list. */
export function splitReport(text: string): { name: string; report: string } {
  const m = /^(.*?),? ?(automated weather observation\b.*)$/is.exec(text)
  return m ? { name: m[1].trim(), report: m[2] } : { name: '', report: text }
}

/** The machine leaves the same gap after every word, a longer one after every item. */
export const machineGaps = (ps: Piece[]): Piece[] => ps.map(p => ({ ...p, gap: p.gap >= 180 ? 430 : p.gap >= 70 ? 200 : 45 }))
