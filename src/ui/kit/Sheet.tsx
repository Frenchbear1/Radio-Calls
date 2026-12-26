import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { IconButton } from './controls'

const phone = () => matchMedia('(max-width: 699px)').matches
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Phone: bottom sheet with a grab handle; drag down to dismiss follows the finger 1:1 and locks the content's own scrolling.
 * 700px and up: a centred panel with no handle. Esc, the backdrop and the close button always work.
 * Put data-no-drag on anything inside that needs its own vertical drag.
 */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  return shown ? <Body open={open} onClose={onClose} onGone={() => setShown(false)} title={title} footer={footer}>{children}</Body> : null
}

function Body({ open, onClose, onGone, title, children, footer }: { open: boolean; onClose: () => void; onGone: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const scrim = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const cb = useRef({ onClose, onGone })
  cb.current = { onClose, onGone }
  const from = useRef(0)       // where the finger left it, so leaving continues from there
  const id = useId()

  useEffect(() => {
    const d = dlg.current!
    if (!d.open) d.showModal()
    if (still()) return
    const slide = phone()
    panel.current!.animate(slide ? [{ transform: 'translateY(100%)' }, { transform: 'none' }] : [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: slide ? 260 : 160, easing: 'cubic-bezier(0.2,0.7,0.2,1)' })
    scrim.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 })
  }, [])

  useEffect(() => {
    if (open) return
    const p = panel.current!, s = scrim.current!
    const done = () => { dlg.current?.close(); cb.current.onGone() }
    if (still()) { done(); return }
    const y = from.current
    const left = Math.max(0.25, 1 - y / p.offsetHeight)
    const a = p.animate(phone() ? [{ transform: `translateY(${y}px)` }, { transform: 'translateY(100%)' }] : [{ opacity: 1 }, { opacity: 0 }],
      { duration: phone() ? 220 * left : 130, easing: 'ease-out', fill: 'forwards' })
    s.animate([{ opacity: s.style.opacity || 1 }, { opacity: 0 }], { duration: 200 * left, fill: 'forwards' })
    a.onfinish = done
    return () => { a.onfinish = null; a.cancel() }
  }, [open])

  useEffect(() => {
    const p = panel.current!, body = scroller.current!, sc = scrim.current!
    let y0 = 0, x0 = 0, dy = 0, state: 'idle' | 'maybe' | 'drag' | 'no' = 'idle', id = -1
    let trail: { t: number; y: number }[] = []
    const atTop = (t: EventTarget | null) => {
      let el = t as HTMLElement | null
      while (el && el !== p) { if (el.scrollTop > 0) return false; el = el.parentElement }
      return true
    }
    const start = (t: EventTarget | null, x: number, y: number) => {
      if (!phone() || (t as HTMLElement).closest?.('[data-no-drag], input[type=range], textarea')) { state = 'no'; return }
      state = atTop(t) ? 'maybe' : 'no'; y0 = y; x0 = x; dy = 0; trail = [{ t: performance.now(), y }]
    }
    const move = (x: number, y: number): boolean => {
      if (state === 'maybe') {
        const v = y - y0, h = Math.abs(x - x0)
        if (Math.abs(v) < 4 && h < 4) return false
        if (v <= 0 || h > v) { state = 'no'; return false }
        state = 'drag'; y0 = y; body.style.overflow = 'hidden'
      }
      if (state !== 'drag') return false
      dy = Math.max(0, y - y0)
      p.style.transform = `translateY(${dy}px)`
      sc.style.opacity = String(1 - 0.85 * Math.min(1, dy / p.offsetHeight))
      trail.push({ t: performance.now(), y }); if (trail.length > 6) trail.shift()
      return true
    }
    const end = (cancelled = false) => {
      const was = state; state = 'idle'
      if (was !== 'drag') return
      body.style.overflow = ''
      const a = trail[0], b = trail[trail.length - 1]
      const v = performance.now() - b.t > 80 ? 0 : (b.y - a.y) / Math.max(1, b.t - a.t)
      if (!cancelled && (v > 0.5 || (dy > p.offsetHeight * 0.35 && v > -0.2))) { from.current = dy; cb.current.onClose(); return }
      p.style.transform = ''; sc.style.opacity = ''
      if (!still()) p.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2,0.7,0.2,1)' })
    }
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) start(e.target, e.touches[0].clientX, e.touches[0].clientY); else end(true) }
    const tm = (e: TouchEvent) => { if (move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault() }
    const te = () => end()
    const tc = () => end(true)
    // Mouse and pen drag from the handle only, so text stays selectable.
    const pd = (e: PointerEvent) => { if (e.pointerType === 'touch' || !(e.target as HTMLElement).closest('.k-sheet-top') || (e.target as HTMLElement).closest('button')) return; id = e.pointerId; p.setPointerCapture(id); start(e.target, e.clientX, e.clientY) }
    const pm = (e: PointerEvent) => { if (e.pointerId === id) move(e.clientX, e.clientY) }
    const pu = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; end() } }
    p.addEventListener('touchstart', ts, { passive: true }); p.addEventListener('touchmove', tm, { passive: false })
    p.addEventListener('touchend', te); p.addEventListener('touchcancel', tc)
    p.addEventListener('pointerdown', pd); p.addEventListener('pointermove', pm); p.addEventListener('pointerup', pu); p.addEventListener('pointercancel', pu)
    return () => {
      p.removeEventListener('touchstart', ts); p.removeEventListener('touchmove', tm); p.removeEventListener('touchend', te); p.removeEventListener('touchcancel', tc)
      p.removeEventListener('pointerdown', pd); p.removeEventListener('pointermove', pm); p.removeEventListener('pointerup', pu); p.removeEventListener('pointercancel', pu)
    }
  }, [])

  return (
    <dialog ref={dlg} className="k-sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div ref={scrim} className="k-sheet-scrim" onClick={onClose} />
      <div ref={panel} className="k-sheet-panel">
        <div className="k-sheet-top">
          <span className="k-sheet-handle" aria-hidden="true" />
          <h2 id={id}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        <div ref={scroller} className="k-sheet-body">{children}</div>
        {footer && <div className="k-sheet-foot">{footer}</div>}
      </div>
    </dialog>
  )
}
