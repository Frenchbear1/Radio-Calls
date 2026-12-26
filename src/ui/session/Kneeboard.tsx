import { useEffect, useRef, useState } from 'react'
import { IconButton, SegmentedControl, TextButton } from '../kit'
import { useStore } from '../../store'

type Stroke = { w: number; pts: [number, number, number][] }
const CRAFT = [['C', 'Cleared to'], ['R', 'Route'], ['A', 'Altitude'], ['F', 'Frequency'], ['T', 'Transponder']]
/* Kept for as long as the app is open, so closing the pad never loses a clearance. */
let strokes: Stroke[] = []

/** A pad over the chart. Finger, Pencil or mouse; once a Pencil has been used the palm is ignored. */
export function Kneeboard({ onClose }: { onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cur = useRef<Stroke | null>(null)
  const pen = useRef(false)
  const who = useRef(-1)
  const [page, setPage] = useState<'craft' | 'blank'>('craft')
  const [n, setN] = useState(strokes.length)
  const theme = useStore((s) => s.settings.theme)

  const ctxOf = () => canvas.current!.getContext('2d')!
  const seg = (c: CanvasRenderingContext2D, s: Stroke, from: number) => {
    for (let i = Math.max(1, from); i < s.pts.length; i++) {
      const [x0, y0] = s.pts[i - 1], [x, y, p] = s.pts[i]
      c.lineWidth = s.w * (0.6 + p * 0.9); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x, y); c.stroke()
    }
    if (s.pts.length === 1) { const [x, y] = s.pts[0]; c.beginPath(); c.arc(x, y, s.w * 0.7, 0, 7); c.fill() }
  }
  const redraw = () => {
    const el = canvas.current!, c = ctxOf(), d = Math.min(3, devicePixelRatio || 1), r = el.getBoundingClientRect()
    if (el.width !== Math.round(r.width * d) || el.height !== Math.round(r.height * d)) { el.width = Math.round(r.width * d); el.height = Math.round(r.height * d) }
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, r.width, r.height)
    c.lineCap = c.lineJoin = 'round'
    c.strokeStyle = c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink')
    strokes.forEach((s) => seg(c, s, 1))
  }
  useEffect(() => { const ro = new ResizeObserver(redraw); ro.observe(canvas.current!); return () => ro.disconnect() }, [])
  useEffect(() => { const t = setTimeout(redraw, 60); return () => clearTimeout(t) }, [theme])

  const at = (e: { clientX: number; clientY: number; pressure: number; pointerType: string }): [number, number, number] => {
    const r = canvas.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top, e.pointerType === 'pen' ? e.pressure : 0.5]
  }
  return (
    <section className="knee" aria-label="Kneeboard">
      <header>
        <SegmentedControl hideLabel label="Page" value={page} onChange={setPage} options={[{ value: 'craft', label: 'CRAFT' }, { value: 'blank', label: 'Blank' }]} />
        <span className="knee-tools">
          <IconButton icon="undo" label="Undo" disabled={!n} onClick={() => { strokes.pop(); setN(strokes.length); redraw() }} />
          <TextButton disabled={!n} onClick={() => { strokes = []; setN(0); redraw() }}>Clear</TextButton>
          <IconButton icon="close" label="Close the kneeboard" onClick={onClose} />
        </span>
      </header>
      <div className={`knee-page knee-${page}`}>
        {page === 'craft' && <ol aria-hidden="true">{CRAFT.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ol>}
        <canvas ref={canvas} role="img" aria-label="Writing area"
          onPointerDown={(e) => {
            if (e.pointerType === 'pen') pen.current = true
            else if (pen.current && e.pointerType === 'touch') return
            if (cur.current) return
            e.currentTarget.setPointerCapture(e.pointerId); who.current = e.pointerId
            cur.current = { w: 2.6, pts: [at(e)] }
          }}
          onPointerMove={(e) => {
            const s = cur.current
            if (!s || e.pointerId !== who.current) return
            const from = s.pts.length
            const many = e.nativeEvent.getCoalescedEvents?.() ?? []
            for (const x of many.length ? many : [e.nativeEvent]) s.pts.push(at(x))
            seg(ctxOf(), s, from)
          }}
          onPointerUp={(e) => { const s = cur.current; if (!s || e.pointerId !== who.current) return; cur.current = null; strokes.push(s); if (s.pts.length === 1) seg(ctxOf(), s, 1); setN(strokes.length) }}
          onPointerCancel={() => { cur.current = null; redraw() }} />
      </div>
    </section>
  )
}
