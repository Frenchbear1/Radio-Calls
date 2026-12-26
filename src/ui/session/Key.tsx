import { useEffect, useRef } from 'react'
import { Icon, toast } from '../kit'
import { useStore } from '../../store'
import { level } from './mic'

const QUICK = 330
const inField = (e: Event) => !!(e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')

/**
 * The transmit key. Hold to talk; a quick tap keeps it down until the next tap; Space does the same.
 * Screen readers and Enter toggle it, since they can't hold.
 */
export function Key({ on, busy, enabled, onDown, onUp, label }: { on: boolean; busy: boolean; enabled: boolean; onDown: () => void; onUp: (cancel?: boolean) => void; label: string }) {
  const lock = useStore((s) => s.settings.tapToLock)
  const ring = useRef<HTMLSpanElement>(null)
  const st = useRef({ on, enabled, lock, onDown, onUp }); st.current = { on, enabled, lock, onDown, onUp }
  const press = useRef<{ t: number; stops: boolean } | null>(null)

  const down = () => {
    if (press.current) return
    const s = st.current
    if (s.on) { press.current = { t: 0, stops: true }; return }
    if (!s.enabled) return
    press.current = { t: performance.now(), stops: false }
    navigator.vibrate?.(12)
    s.onDown()
  }
  const up = (cancel = false) => {
    const p = press.current, s = st.current
    press.current = null
    if (!p) return
    if (!p.stops && performance.now() - p.t < QUICK && !cancel) {
      if (s.lock) return                       // stays down until the next tap
      s.onUp(true); toast('Hold the key down while you talk.'); return
    }
    s.onUp(false)
  }
  const fns = useRef({ down, up }); fns.current = { down, up }

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.altKey || e.ctrlKey || e.metaKey || inField(e) || document.querySelector('dialog[open]')) return
      const t = e.target as HTMLElement
      if (t.closest?.('button, a, [role=switch]') && !t.closest('.key')) return
      e.preventDefault()
      if (!e.repeat) fns.current.down()
    }
    const uu = (e: KeyboardEvent) => { if (e.code === 'Space' && press.current) { e.preventDefault(); fns.current.up() } }
    const lost = () => { if (press.current) fns.current.up() }
    addEventListener('keydown', dn); addEventListener('keyup', uu); addEventListener('blur', lost)
    const off = level.on((l) => ring.current?.style.setProperty('--l', l.toFixed(3)))
    return () => { removeEventListener('keydown', dn); removeEventListener('keyup', uu); removeEventListener('blur', lost); off() }
  }, [])

  return (
    <button type="button" className="key" data-on={on || undefined} aria-pressed={on} aria-disabled={!enabled && !on} aria-busy={busy || undefined} aria-label={label}
      onPointerDown={(e) => { if (e.button) return; try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ } down() }}
      onPointerUp={() => up()} onPointerCancel={() => up()} onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (e.detail === 0) { if (on) onUp(false); else if (enabled) onDown() } }}
      onKeyDown={(e) => { if (e.key === ' ') e.preventDefault() }} onKeyUp={(e) => { if (e.key === ' ') e.preventDefault() }}>
      <span ref={ring} className="key-ring" aria-hidden="true" />
      <span className="key-cap"><Icon name="mic" size={34} /></span>
    </button>
  )
}
