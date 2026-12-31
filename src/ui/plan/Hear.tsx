import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { TextButton, toast } from '../kit'
import { audio, type Line } from '../session/deps'

/** Plays one line of the plan. A new voice downloads the first time, so it says so while you wait. */
export function Hear({ line, name }: { line: Line; name: string }) {
  const rate = useStore((s) => s.settings.rate)
  const [at, setAt] = useState<'off' | 'getting' | 'on'>('off')
  const run = useRef(0), busy = useRef(false)
  useEffect(() => () => { run.current++; if (busy.current) audio.stopSpeaking() }, [])
  const press = async () => {
    const mine = ++run.current
    if (at !== 'off') { audio.stopSpeaking(); busy.current = false; setAt('off'); return }
    busy.current = true; setAt('getting')
    try {
      await audio.unlockAudio()
      if (run.current !== mine) return
      const { voiced } = await audio.speak(line, { rate, onStart: () => { if (run.current === mine) setAt('on') } })
      if (run.current === mine && !voiced) toast(navigator.onLine ? 'There’s no voice for this line yet' : 'Connect once to download this voice')
    } catch { if (run.current === mine) toast('The sound didn’t play. Try again.') }
    if (run.current === mine) { busy.current = false; setAt('off') }
  }
  return <TextButton className="pl-hear" icon={at === 'off' ? 'speaker' : 'stop'} aria-label={`${at === 'off' ? 'Hear' : 'Stop'} ${name}`} onClick={() => void press()}>{at === 'off' ? 'Hear it' : at === 'getting' ? 'Getting the voice' : 'Stop'}</TextButton>
}
