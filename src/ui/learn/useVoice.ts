import { useCallback, useEffect, useRef, useState } from 'react'
import { audio, core, type Line } from '../session/deps'
import { level } from '../session/mic'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Splits at commas where it can, never more than four words at a time: about what you'd take in by ear. */
function groups(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(/(?<=[,.])\s+/)) { const w = part.split(/\s+/); for (let i = 0; i < w.length; i += 4) out.push(w.slice(i, i + 4).join(' ')) }
  return out
}

/**
 * Plays a line for ear practice. With a recording the words stay hidden. Without one they pass by a few at a time at
 * speaking pace and are gone, so it's still memory you're using.
 */
export function useVoice() {
  const run = useRef(0)
  const [on, setOn] = useState(false)
  const [passing, setPassing] = useState('')
  const stop = useCallback(() => { run.current++; audio.stopSpeaking(); level.set(0); setOn(false); setPassing('') }, [])
  useEffect(() => stop, [stop])
  /** Resolves false if something else took over. */
  const play = useCallback(async (line: Line, rate = 1): Promise<boolean> => {
    const mine = ++run.current
    audio.stopSpeaking(); setOn(true); setPassing('')
    const r = await audio.speak(line, { rate, onLevel: (l) => { if (run.current === mine) level.set(l) } }).catch(() => ({ voiced: false }))
    if (run.current !== mine) return false
    if (!r.voiced) for (const g of groups(line.cs ? core.fillCallsign(line.text, line.cs) : line.text)) {
      setPassing(g)
      const end = performance.now() + g.split(' ').reduce((n, w) => n + 230 + 35 * w.length, 0) / rate
      while (performance.now() < end) { level.set(0.3 + 0.35 * Math.abs(Math.sin(performance.now() / 170))); await wait(50); if (run.current !== mine) return false }
    }
    level.set(0); setOn(false); setPassing('')
    return true
  }, [])
  return { play, stop, on, passing }
}
